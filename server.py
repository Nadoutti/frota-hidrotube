#!/usr/bin/env python3
"""Servidor local da Frota Hidrotube: arquivos estáticos e API sobre a pasta de dados.

Só usa a biblioteca padrão. Uso:
    server.py              sobe o servidor
    server.py --open       sobe (se ainda não estiver no ar) e abre o app numa janela
    server.py --instalar   cria os atalhos na Área de Trabalho, no menu Iniciar e na inicialização do Windows

Variáveis de ambiente:
    FROTA_DIR    pasta dos dados (padrão: Documentos/Frota Hidrotube)
    FROTA_PORT   porta (padrão 8794)
    FROTA_SEED   pasta com os dados da primeira vez (padrão: dados-iniciais/, gerada da planilha antiga)
"""
import io
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import traceback
import urllib.parse
import urllib.request
import webbrowser
import zipfile
from datetime import date, datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
SEED = Path(os.environ.get("FROTA_SEED") or ROOT / "dados-iniciais")
HOST = "127.0.0.1"
PORT = int(os.environ.get("FROTA_PORT") or 8794)
MAX_BODY = 8 * 1024 * 1024
LOCK = threading.RLock()
APP = "Frota Hidrotube"

COLECOES = ("veiculos", "listas", "abastecimentos", "manutencoes")
LISTAS = ("posto", "oficina", "servico", "oleo")
# Campo dos registros que guarda o nome de cada lista
USO_LISTA = {"posto": [("abastecimentos", "posto")], "oficina": [("manutencoes", "oficina")],
             "servico": [("manutencoes", "servico")], "oleo": [("manutencoes", "oleo")]}
CONFIG_PADRAO = {"alertaKm": 1000, "alertaDias": 15, "oleoMeses": 6, "oleoKmPadrao": 10000, "backupsMantidos": 30}
LISTAS_PADRAO = {"posto": ["Outros"], "oficina": ["Outros"],
                 "servico": ["Mecânica", "Elétrica", "Pneus", "Troca de óleo", "Acessórios", "Lavagem"],
                 "oleo": ["Óleo 15W40"]}


# ---------- pastas ----------

def documents_dir():
    if os.name == "nt":
        import ctypes
        import uuid
        guid = uuid.UUID("{FDD39AD0-238F-46AF-ADB4-6C85480369C7}").bytes_le  # FOLDERID_Documents
        out = ctypes.c_wchar_p()
        if ctypes.windll.shell32.SHGetKnownFolderPath(guid, 0, None, ctypes.byref(out)) == 0:
            path = Path(out.value)
            ctypes.windll.ole32.CoTaskMemFree(out)
            return path
    for name in ("Documents", "Documentos", "documents"):
        if (Path.home() / name).is_dir():
            return Path.home() / name
    return Path.home() / "Documents"


DADOS = Path(os.environ.get("FROTA_DIR") or documents_dir() / APP).expanduser()
BACKUPS = DADOS / "backups"
LIXEIRA = DADOS / ".lixeira"


class ApiError(Exception):
    def __init__(self, status, error, **extra):
        super().__init__(error)
        self.status = status
        self.body = {"error": error, **extra}


def retry(fn):
    """No Windows, antivírus e OneDrive podem prender o arquivo por um instante."""
    for attempt in range(5):
        try:
            return fn()
        except PermissionError:
            if attempt == 4:
                raise
            time.sleep(0.1)


def atomic_write(path, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".tmp-")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(payload)
            f.flush()
            os.fsync(f.fileno())
        retry(lambda: os.replace(tmp, path))
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


def log(msg):
    """Com pythonw não há terminal: os erros vão para um arquivo na pasta de dados."""
    try:
        path = DADOS / "servidor.log"
        if path.exists() and path.stat().st_size > 1024 * 1024:
            path.unlink()
        with open(path, "a", encoding="utf-8") as f:
            f.write(f"{datetime.now():%Y-%m-%d %H:%M:%S} {msg}\n")
    except OSError:
        pass


# ---------- dados ----------

def arquivo(nome):
    return DADOS / f"{nome}.json"


def ler(nome):
    path = arquivo(nome)
    if not path.exists():
        return {} if nome == "config" else []
    return json.loads(path.read_bytes().decode("utf-8"))


def gravar(nome, valor):
    backup_do_dia()
    atomic_write(arquivo(nome), json.dumps(valor, ensure_ascii=False, indent=1).encode("utf-8"))


def novo_id(prefixo):
    return prefixo + secrets.token_hex(5)


def preparar():
    """Na primeira vez, cria a pasta com os dados iniciais (da planilha antiga) ou com listas básicas."""
    with LOCK:
        DADOS.mkdir(parents=True, exist_ok=True)
        if any(arquivo(n).exists() for n in COLECOES):
            return
        if SEED.is_dir() and (SEED / "veiculos.json").exists():
            for n in COLECOES:
                if (SEED / f"{n}.json").exists():
                    atomic_write(arquivo(n), (SEED / f"{n}.json").read_bytes())
        else:
            listas = [{"id": novo_id("l"), "lista": t, "nome": nome, "ativo": True, "rev": 1,
                       **({"intervaloKm": 10000} if t == "oleo" else {})}
                      for t, nomes in LISTAS_PADRAO.items() for nome in nomes]
            atomic_write(arquivo("listas"), json.dumps(listas, ensure_ascii=False, indent=1).encode("utf-8"))


def config():
    return {**CONFIG_PADRAO, **{k: v for k, v in ler("config").items() if k in CONFIG_PADRAO}}


def tudo():
    return {**{n: ler(n) for n in COLECOES}, "config": config(), "pasta": str(DADOS)}


# ---------- validação ----------

DATA = re.compile(r"\d{4}-\d{2}-\d{2}$")


def texto(item, campo, obrigatorio=False, maximo=2000):
    v = item.get(campo)
    if v is None and not obrigatorio:
        return
    if not isinstance(v, str) or len(v) > maximo or (obrigatorio and not v.strip()):
        raise ApiError(400, "invalid", campo=campo)


def numero(item, campo, obrigatorio=False, minimo=0):
    v = item.get(campo)
    if v is None and not obrigatorio:
        return
    if isinstance(v, bool) or not isinstance(v, (int, float)) or v < minimo:
        raise ApiError(400, "invalid", campo=campo)


def data_valida(item, campo):
    v = item.get(campo)
    try:
        if not (isinstance(v, str) and DATA.match(v)):
            raise ValueError
        date.fromisoformat(v)
    except ValueError:
        raise ApiError(400, "invalid", campo=campo)


def validar(colecao, item, dados):
    if colecao == "veiculos":
        texto(item, "placa", True, 20)
        for c in ("fabricante", "modelo", "motorista", "tipo", "combustivel", "obs"):
            texto(item, c)
        numero(item, "ano")
        outro = next((v for v in dados if v["placa"].upper() == item["placa"].strip().upper() and v["id"] != item["id"]), None)
        if outro:
            raise ApiError(409, "duplicate", campo="placa")
        return
    if colecao == "listas":
        if item.get("lista") not in LISTAS:
            raise ApiError(400, "invalid", campo="lista")
        texto(item, "nome", True, 200)
        numero(item, "intervaloKm")
        igual = next((x for x in dados if x["lista"] == item["lista"] and x["id"] != item["id"]
                      and x["nome"].casefold() == item["nome"].strip().casefold()), None)
        if igual:
            raise ApiError(409, "duplicate", campo="nome")
        return
    data_valida(item, "data")
    veiculos = {v["id"] for v in ler("veiculos")}
    if item.get("veiculo") not in veiculos:
        raise ApiError(400, "invalid", campo="veiculo")
    for c in ("obs", "descricao", "posto", "oficina", "servico", "oleo"):
        texto(item, c)
    numero(item, "hodometro")
    if colecao == "abastecimentos":
        numero(item, "hodometro", True)
        for c in ("valor", "precoLitro", "litros"):
            numero(item, c, True)
    else:
        numero(item, "custo")


# ---------- operações ----------

def salvar(colecao, item):
    if colecao not in COLECOES or not isinstance(item, dict):
        raise ApiError(400, "bad request")
    with LOCK:
        dados = ler(colecao)
        item = {k: v for k, v in item.items() if k != "rev"} | {"rev": item.get("rev")}
        if not item.get("id"):
            item["id"] = novo_id(colecao[0])
        if not isinstance(item["id"], str) or not re.fullmatch(r"[\w-]{1,40}", item["id"]):
            raise ApiError(400, "invalid", campo="id")
        pos = next((i for i, x in enumerate(dados) if x["id"] == item["id"]), None)
        atual = dados[pos] if pos is not None else None
        if atual and item["rev"] != atual.get("rev"):
            raise ApiError(409, "conflict", atual=atual)
        validar(colecao, item, dados)
        item["rev"] = (atual.get("rev") or 0) + 1 if atual else 1
        if atual is None:
            dados.append(item)
        else:
            dados[pos] = item
        renomeados = []
        if colecao == "listas" and atual and atual["nome"] != item["nome"]:
            renomeados = renomear(item["lista"], atual["nome"], item["nome"])
        gravar(colecao, dados)
    return {"item": item, "renomeados": renomeados}


def renomear(lista, antigo, novo):
    """Troca o nome nos registros que usam o item da lista. Devolve as coleções mudadas."""
    mudadas = []
    for colecao, campo in USO_LISTA[lista]:
        dados = ler(colecao)
        n = 0
        for x in dados:
            if x.get(campo) == antigo:
                x[campo] = novo
                x["rev"] = (x.get("rev") or 0) + 1
                n += 1
        if n:
            gravar(colecao, dados)
            mudadas.append(colecao)
    return mudadas


def em_uso(colecao, item):
    if colecao == "veiculos":
        return any(x["veiculo"] == item["id"] for c in ("abastecimentos", "manutencoes") for x in ler(c))
    if colecao == "listas":
        return any(x.get(campo) == item["nome"] for c, campo in USO_LISTA[item["lista"]] for x in ler(c))
    return False


def apagar(colecao, id_, rev):
    if colecao not in COLECOES:
        raise ApiError(400, "bad request")
    with LOCK:
        dados = ler(colecao)
        item = next((x for x in dados if x["id"] == id_), None)
        if item is None:
            raise ApiError(404, "not found")
        if item.get("rev") != rev:
            raise ApiError(409, "conflict", atual=item)
        if em_uso(colecao, item):
            raise ApiError(409, "in use")
        LIXEIRA.mkdir(parents=True, exist_ok=True)
        with open(LIXEIRA / f"{colecao}.jsonl", "a", encoding="utf-8") as f:
            f.write(json.dumps({"apagado": datetime.now().isoformat(timespec="seconds"), "item": item}, ensure_ascii=False) + "\n")
        gravar(colecao, [x for x in dados if x["id"] != id_])
    return {"item": item}


def salvar_config(valores):
    if not isinstance(valores, dict):
        raise ApiError(400, "bad request")
    with LOCK:
        novo = config()
        for k, v in valores.items():
            if k not in CONFIG_PADRAO or isinstance(v, bool) or not isinstance(v, int) or v < 1:
                raise ApiError(400, "invalid", campo=k)
            novo[k] = v
        gravar("config", novo)
    return {"config": novo}


# ---------- backups ----------

def backups():
    BACKUPS.mkdir(parents=True, exist_ok=True)
    zips = sorted(BACKUPS.glob("frota-*.zip"), reverse=True)
    return [{"nome": z.name, "tamanho": z.stat().st_size} for z in zips]


def fazer_backup(nome):
    BACKUPS.mkdir(parents=True, exist_ok=True)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for n in (*COLECOES, "config"):
            if arquivo(n).exists():
                z.write(arquivo(n), f"{n}.json")
    atomic_write(BACKUPS / nome, buf.getvalue())
    limite = config()["backupsMantidos"]
    for velho in [z for z in sorted(BACKUPS.glob("frota-*.zip"), reverse=True)][limite:]:
        velho.unlink(missing_ok=True)
    return nome


def backup_do_dia():
    """Antes da primeira gravação do dia, guarda como os dados estavam."""
    nome = f"frota-{date.today():%Y-%m-%d}.zip"
    if not (BACKUPS / nome).exists() and any(arquivo(n).exists() for n in COLECOES):
        fazer_backup(nome)


def backup_agora():
    with LOCK:
        return {"nome": fazer_backup(f"frota-{datetime.now():%Y-%m-%d-%H%M%S}.zip")}


def restaurar(nome):
    if not isinstance(nome, str) or not re.fullmatch(r"frota-[\d-]+\.zip", nome):
        raise ApiError(400, "invalid", campo="nome")
    path = BACKUPS / nome
    if not path.exists():
        raise ApiError(404, "not found")
    with LOCK:
        with zipfile.ZipFile(path) as z:
            conteudo = {n: z.read(f"{n}.json") for n in (*COLECOES, "config") if f"{n}.json" in z.namelist()}
        for n, raw in conteudo.items():
            json.loads(raw)  # só restaura o que for JSON válido
        fazer_backup(f"frota-{datetime.now():%Y-%m-%d-%H%M%S}-antes-de-restaurar.zip")
        for n, raw in conteudo.items():
            atomic_write(arquivo(n), raw)
    return {}


# ---------- Excel ----------

def coluna(i):
    s = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


def celula(ref, v, tipo):
    if v is None or v == "":
        return ""
    if tipo == "data" and isinstance(v, str) and DATA.match(v):
        serial = (date.fromisoformat(v) - date(1899, 12, 30)).days
        return f'<c r="{ref}" s="1"><v>{serial}</v></c>'
    if isinstance(v, bool):
        v = "Sim" if v else "Não"
    if isinstance(v, (int, float)):
        estilo = {"moeda": 2, "decimal": 4}.get(tipo, 0)
        return f'<c r="{ref}" s="{estilo}"><v>{v}</v></c>'
    return f'<c r="{ref}" t="inlineStr"><is><t xml:space="preserve">{escape(str(v))}</t></is></c>'


def planilha_xml(aba):
    tipos = aba.get("tipos") or []
    linhas = ['<row r="1">' + "".join(
        f'<c r="{coluna(i)}1" s="3" t="inlineStr"><is><t>{escape(str(c))}</t></is></c>'
        for i, c in enumerate(aba["colunas"])) + "</row>"]
    for n, linha in enumerate(aba["linhas"], start=2):
        linhas.append(f'<row r="{n}">' + "".join(
            celula(f"{coluna(i)}{n}", v, tipos[i] if i < len(tipos) else None) for i, v in enumerate(linha)) + "</row>")
    largura = "".join(f'<col min="{i + 1}" max="{i + 1}" width="{w}" customWidth="1"/>'
                      for i, w in enumerate(aba.get("larguras") or []))
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
            + (f"<cols>{largura}</cols>" if largura else "")
            + f'<sheetData>{"".join(linhas)}</sheetData>'
            + (f'<autoFilter ref="A1:{coluna(len(aba["colunas"]) - 1)}{len(aba["linhas"]) + 1}"/>' if aba["linhas"] else "")
            + "</worksheet>")


def excel(abas):
    """abas: [{nome, colunas, linhas, tipos?, larguras?}] → bytes de um .xlsx."""
    if not isinstance(abas, list) or not abas:
        raise ApiError(400, "bad request")
    for a in abas:
        if not (isinstance(a.get("nome"), str) and isinstance(a.get("colunas"), list) and isinstance(a.get("linhas"), list)):
            raise ApiError(400, "bad request")
    nomes = [re.sub(r"[\[\]:*?/\\]", "", a["nome"])[:31] or f"Aba{i + 1}" for i, a in enumerate(abas)]
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml",
                   '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                   '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                   '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                   '<Default Extension="xml" ContentType="application/xml"/>'
                   '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                   '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
                   + "".join(f'<Override PartName="/xl/worksheets/sheet{i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                             for i in range(len(abas)))
                   + "</Types>")
        z.writestr("_rels/.rels",
                   '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                   '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
                   "</Relationships>")
        z.writestr("xl/workbook.xml",
                   '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                   '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                   'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
                   + "".join(f'<sheet name="{escape(n)}" sheetId="{i + 1}" r:id="rId{i + 1}"/>' for i, n in enumerate(nomes))
                   + "</sheets></workbook>")
        z.writestr("xl/_rels/workbook.xml.rels",
                   '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                   '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   + "".join(f'<Relationship Id="rId{i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i + 1}.xml"/>'
                             for i in range(len(abas)))
                   + f'<Relationship Id="rId{len(abas) + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
                   "</Relationships>")
        # Estilos: 0 normal, 1 data, 2 moeda, 3 cabeçalho, 4 decimal
        z.writestr("xl/styles.xml",
                   '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                   '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                   '<numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00"/></numFmts>'
                   '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>'
                   '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>'
                   '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
                   '<fill><patternFill patternType="solid"><fgColor rgb="FF051628"/></patternFill></fill></fills>'
                   '<borders count="1"><border/></borders>'
                   '<cellStyleXfs count="1"><xf/></cellStyleXfs>'
                   '<cellXfs count="5"><xf/>'
                   '<xf numFmtId="14" applyNumberFormat="1"/>'
                   '<xf numFmtId="164" applyNumberFormat="1"/>'
                   '<xf fontId="1" fillId="2" applyFont="1" applyFill="1"/>'
                   '<xf numFmtId="4" applyNumberFormat="1"/></cellXfs>'
                   "</styleSheet>")
        for i, a in enumerate(abas):
            z.writestr(f"xl/worksheets/sheet{i + 1}.xml", planilha_xml(a))
    return buf.getvalue()


# ---------- HTTP ----------

class Handler(SimpleHTTPRequestHandler):
    # Tipos fixos: no Windows o Python lê do registro, que às vezes diz que .js é text/plain.
    extensions_map = {
        ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
        ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".ico": "image/x-icon",
        ".woff2": "font/woff2", ".ttf": "font/ttf", ".webmanifest": "application/manifest+json",
        "": "application/octet-stream",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(STATIC), **kwargs)

    def log_message(self, fmt, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Content-Language", "pt-BR")  # junto com translate="no", evita a oferta de tradução
        super().end_headers()

    def _local(self):
        # Só aceita pedidos feitos ao próprio localhost (bloqueia DNS rebinding e outros sites).
        port = self.server.server_address[1]
        hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        origin = self.headers.get("Origin")
        return self.headers.get("Host") in hosts and (origin is None or origin in {f"http://{h}" for h in hosts})

    def _send(self, status, body, tipo, extra=None):
        self.send_response(status)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(body)))
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _json(self, status, payload):
        self._send(status, json.dumps(payload, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

    def _body(self):
        size = int(self.headers.get("Content-Length") or 0)
        if size > MAX_BODY:
            raise ApiError(413, "too large")
        return self.rfile.read(size)

    def _api(self, method):
        url = urllib.parse.urlsplit(self.path)
        query = {k: v[0] for k, v in urllib.parse.parse_qs(url.query, keep_blank_values=True).items()}
        try:
            raw = self._body()
            if not self._local():
                raise ApiError(403, "forbidden")
            route = (method, url.path[len("/api/"):])
            if route == ("POST", "excel"):
                nome = re.sub(r'[^\w .-]', "", query.get("nome") or "frota") or "frota"
                return self._send(200, excel(json.loads(raw)),
                                  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                                  {"Content-Disposition": f'attachment; filename="{nome}.xlsx"'})
            self._json(200, self._answer(route, query, json.loads(raw) if raw else {}))
        except ApiError as e:
            self._json(e.status, e.body)
        except (ValueError, KeyError, TypeError, AttributeError):
            self._json(400, {"error": "bad request"})
        except OSError as e:
            log(traceback.format_exc())
            self._json(500, {"error": str(e)})

    def _answer(self, route, q, body):
        if route == ("GET", "status"):
            return {"app": APP}
        if route == ("GET", "dados"):
            return tudo()
        if route == ("PUT", "registro"):
            return salvar(q["colecao"], body)
        if route == ("POST", "apagar"):
            return apagar(body["colecao"], body["id"], body.get("rev"))
        if route == ("PUT", "config"):
            return salvar_config(body)
        if route == ("GET", "backups"):
            return {"backups": backups(), "pasta": str(BACKUPS)}
        if route == ("POST", "backups"):
            return backup_agora()
        if route == ("POST", "restaurar"):
            return restaurar(body["nome"])
        if route == ("POST", "abrir-pasta"):
            abrir_pasta(BACKUPS if body.get("qual") == "backups" else DADOS)
            return {}
        raise ApiError(404, "not found")

    def _static(self, method):
        if not self._local():
            return self._json(403, {"error": "forbidden"})
        getattr(super(), method)()

    def do_GET(self):
        self._api("GET") if self.path.startswith("/api/") else self._static("do_GET")

    def do_HEAD(self):
        self._static("do_HEAD")

    def do_PUT(self):
        self._api("PUT")

    def do_POST(self):
        self._api("POST")


def make_server(port):
    return ThreadingHTTPServer((HOST, port), Handler)


# ---------- abrir o app ----------

def abrir_pasta(path):
    path.mkdir(parents=True, exist_ok=True)
    if os.name == "nt":
        os.startfile(path)  # noqa: S606 (pasta nossa)
    else:
        subprocess.Popen(["xdg-open", str(path)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def browser_candidates():
    """Navegadores que abrem o app numa janela própria (modo --app). O Edge vem primeiro: já está em todo Windows."""
    found = []
    if os.name == "nt":
        for base in filter(None, map(os.environ.get, ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"))):
            found += [str(Path(base) / p) for p in ("Microsoft/Edge/Application/msedge.exe",
                                                     "Google/Chrome/Application/chrome.exe")]
    names = ["msedge", "chromium", "chromium-browser", "google-chrome-stable", "google-chrome", "chrome"]
    found += [shutil.which(n) for n in names]
    return [f for f in found if f and Path(f).is_file()]


def open_app(url):
    for exe in browser_candidates():
        try:
            subprocess.Popen([exe, f"--app={url}"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return
        except OSError:
            continue
    webbrowser.open(url)


def already_running(url):
    try:
        with urllib.request.urlopen(url + "api/status", timeout=1) as r:
            return r.status == 200 and json.loads(r.read()).get("app") == APP
    except (OSError, ValueError):
        return False


def instalar():
    """Atalhos na Área de Trabalho e no menu Iniciar (abrem o app) e na inicialização (só o servidor)."""
    if os.name != "nt":
        sys.exit("Os atalhos só são criados no Windows.")
    pythonw = Path(sys.executable).with_name("pythonw.exe")
    if not pythonw.exists():
        pythonw = Path(sys.executable)
    icone = ROOT / "static" / "img" / "icone.ico"
    script = ROOT / "server.py"
    q = lambda s: str(s).replace("'", "''")  # aspas simples dentro de texto do PowerShell
    atalhos = [("Desktop", f'"{script}" --open'), ("Programs", f'"{script}" --open'), ("Startup", f'"{script}"')]
    ps = ["$s = New-Object -ComObject WScript.Shell"]
    for pasta, args in atalhos:
        ps.append(
            f"$l = $s.CreateShortcut([Environment]::GetFolderPath('{pasta}') + '\\{APP}.lnk'); "
            f"$l.TargetPath = '{q(pythonw)}'; $l.Arguments = '{q(args)}'; $l.WorkingDirectory = '{q(ROOT)}'; "
            f"$l.IconLocation = '{q(icone)}'; $l.Description = '{APP}'; $l.Save()")
    subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", "; ".join(ps)], check=True)
    print("Atalhos criados: Área de Trabalho, menu Iniciar e inicialização do Windows.")


def main():
    if "--instalar" in sys.argv[1:]:
        return instalar()
    url = f"http://{HOST}:{PORT}/"
    want_open = "--open" in sys.argv[1:]
    # Checa antes de abrir a porta: no Windows dois servidores conseguem ocupar a mesma porta.
    if already_running(url):
        if want_open:
            open_app(url)
        else:
            print(f"O servidor já está rodando em {url}")
        return
    ThreadingHTTPServer.allow_reuse_address = os.name != "nt"
    try:
        srv = make_server(PORT)
    except OSError:
        log(f"porta {PORT} ocupada")
        print(f"Não consegui usar a porta {PORT}. Outro programa está usando? Tente FROTA_PORT=8795.")
        sys.exit(1)
    preparar()
    print(f"{APP} rodando em {url}\nDados em {DADOS}")
    if want_open:
        threading.Timer(0.3, open_app, args=(url,)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
