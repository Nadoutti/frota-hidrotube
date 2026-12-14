#!/usr/bin/env python3
"""Lê a planilha antiga (Controle de veículos 2026.xlsm) e gera os dados iniciais do app.

Uso:
    python ferramentas/importar_planilha.py "refs/Controle de veículos 2026.xlsm" dados-iniciais

Só usa a biblioteca padrão. Não muda a planilha. Os registros que parecem errados não são
corrigidos: entram como estão, e o app os mostra na tela "Conferir".
"""
import json
import re
import sys
import zipfile
from datetime import date, timedelta
from pathlib import Path
from xml.etree import ElementTree as ET

NS = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
      "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships"}
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"

# Nomes da planilha → nomes padronizados no app
SERVICOS = {"eletrica": "Elétrica", "acessorios": "Acessórios", "mecanica": "Mecânica",
            "alinhamento -balanceamento": "Alinhamento e balanceamento", "parabrisa": "Para-brisa"}
TIPOS = {"automovel": "Automóvel", "leve": "Leve", "pesado": "Pesado"}
# Combustível deduzido do preço por litro pago em 2026 (diesel ~5,69; os outros abasteceram gasolina e etanol)
COMBUSTIVEL = {"F-350": "Diesel", "Sprinter": "Diesel", "13-180": "Diesel", "Yaris": "Flex", "Cronos": "Flex"}
OLEO = "Troca de óleo"


def sem_acento(s):
    return s.lower().translate(str.maketrans("áàâãéêíóôõúç", "aaaaeeiooouc"))


def padrao(nome, mapa):
    nome = (nome or "").strip()
    return mapa.get(sem_acento(nome), nome)


def oficina(nome):
    nome = (nome or "").strip()
    return "Outros" if nome.upper() == "OUTROS" else nome


class Planilha:
    def __init__(self, caminho):
        self.zip = zipfile.ZipFile(caminho)
        ss = ET.fromstring(self.zip.read("xl/sharedStrings.xml"))
        self.textos = ["".join(t.text or "" for t in si.iter(f"{{{NS['s']}}}t")) for si in ss.findall("s:si", NS)]
        wb = ET.fromstring(self.zip.read("xl/workbook.xml"))
        rels = ET.fromstring(self.zip.read("xl/_rels/workbook.xml.rels"))
        alvo = {r.get("Id"): r.get("Target") for r in rels}
        self.abas = {s.get("name"): "xl/" + alvo[s.get(REL)] for s in wb.find("s:sheets", NS)}

    def linhas(self, aba, primeira):
        """{número da linha: {coluna: valor}} a partir da linha `primeira`."""
        xml = ET.fromstring(self.zip.read(self.abas[aba]))
        out = {}
        for row in xml.find("s:sheetData", NS):
            n = int(row.get("r"))
            if n < primeira:
                continue
            cel = {}
            for c in row.findall("s:c", NS):
                v = c.find("s:v", NS)
                if v is None or v.text is None:
                    continue
                col = re.sub(r"\d", "", c.get("r"))
                val = v.text
                if c.get("t") == "s":
                    val = self.textos[int(val)]
                elif c.get("t") in ("str", "e"):
                    pass
                else:
                    val = float(val)
                cel[col] = val
            if cel:
                out[n] = cel
        return out


def data(v):
    return (date(1899, 12, 30) + timedelta(days=int(v))).isoformat()


def num(v, casas=2):
    return round(float(v), casas) if isinstance(v, float) else None


def km_da_descricao(texto):
    """'KM: 495.468' → 495468. Só números com 5 dígitos ou mais, para não pegar '80 MIL KM'."""
    m = re.search(r"\bKM\s*:?\s*(\d{2,3}(?:\.\d{3})+|\d{5,})", texto or "", re.I)
    return int(m.group(1).replace(".", "")) if m else None


def importar(caminho):
    p = Planilha(caminho)
    origem = lambda aba, n: f"Planilha 2026, aba {aba}, linha {n}"

    # ---------- veículos ----------
    veiculos, por_placa = [], {}
    for n, c in p.linhas("2. CADASTRO DE VEÍCULOS", 9).items():
        if "B" not in c:
            continue
        modelo, _, motorista = str(c.get("D", "")).partition(" - ")
        v = {"id": f"v{n}", "placa": c["B"].strip().upper(), "fabricante": c.get("C", "").strip(),
             "modelo": modelo.strip(), "motorista": motorista.strip(),
             "tipo": padrao(c.get("E"), TIPOS), "ano": int(c["F"]) if "F" in c else None,
             "combustivel": COMBUSTIVEL.get(modelo.strip(), ""), "ativo": True, "obs": "",
             "importado": origem("2. CADASTRO DE VEÍCULOS", n)}
        veiculos.append(v)
        por_placa[v["placa"]] = v["id"]

    def veiculo(placa):
        return por_placa[str(placa).strip().upper()]

    # ---------- listas ----------
    listas, vistos = [], set()

    def lista(tipo, nome, **extra):
        nome = (nome or "").strip()
        chave = (tipo, sem_acento(nome))
        if nome and chave not in vistos:
            vistos.add(chave)
            listas.append({"id": f"{tipo}-{len(listas) + 1}", "lista": tipo, "nome": nome, "ativo": True, **extra})

    for n, c in p.linhas("3. CADASTROS GERAIS", 8).items():
        if "A" in c and n < 21:
            lista("oleo", c["A"], intervaloKm=int(c.get("B") or 10000))
        if "D" in c and n < 21:
            lista("servico", padrao(c["D"], SERVICOS))
        if "A" in c and n > 21:
            lista("posto", c["A"])
        if "D" in c and n > 21:
            lista("oficina", oficina(c["D"]))
    lista("servico", OLEO)

    # ---------- abastecimentos ----------
    abastecimentos = []
    for n, c in p.linhas("4. ABASTECIMENTOS", 8).items():
        if "B" not in c:
            continue
        valor, preco = num(c.get("F")), num(c.get("G"), 3)
        abastecimentos.append({
            "id": f"a{n}", "data": data(c["A"]), "veiculo": veiculo(c["B"]), "posto": c.get("E", "").strip(),
            "valor": valor, "precoLitro": preco, "litros": round(valor / preco, 3) if valor and preco else None,
            "hodometro": int(c["I"]), "tanqueCheio": True, "obs": "",
            "importado": origem("4. ABASTECIMENTOS", n)})
        lista("posto", c.get("E"))

    # ---------- manutenções ----------
    manutencoes = []
    for n, c in p.linhas("5. MANUTENÇÕES", 8).items():
        if "B" not in c:
            continue
        desc = str(c.get("G", "")).strip()
        servico = padrao(c.get("F"), SERVICOS)
        m = {"id": f"m{n}", "data": data(c["A"]), "veiculo": veiculo(c["B"]), "oficina": oficina(c.get("E")),
             "servico": servico, "descricao": desc, "custo": num(c.get("H")), "hodometro": km_da_descricao(desc),
             "obs": "", "importado": origem("5. MANUTENÇÕES", n)}
        if m["hodometro"]:
            m["obs"] = "Hodômetro tirado da descrição."
        # Trocas de óleo lançadas como manutenção, sem registro na aba de óleo: viram troca de óleo
        if re.search(r"TROCA [ÓO]LEO COMPLETA|LITROS [ÓO]LEO", desc, re.I):
            m.update(servico=OLEO, oleo=None, filtroOleo=True, filtroCombustivel=None, filtroAr=None)
            m["obs"] = (m["obs"] + " Era \"" + servico + "\" na planilha; virou troca de óleo.").strip()
        manutencoes.append(m)
        lista("servico", m["servico"])
        lista("oficina", m["oficina"])

    for n, c in p.linhas("6. TROCAS DE ÓLEO", 8).items():
        if "B" not in c:
            continue
        sim = lambda col: {"Sim": True, "Não": False}.get(c.get(col))
        oleo = c.get("F", "").strip() or None
        m = {"id": f"o{n}", "data": data(c["A"]), "veiculo": veiculo(c["B"]), "oficina": oficina(c.get("E")),
             "servico": OLEO, "descricao": str(c.get("H", "")).strip(), "custo": num(c.get("K")),
             "hodometro": int(c["L"]) if "L" in c else None, "oleo": oleo,
             "filtroOleo": sim("I"), "filtroCombustivel": sim("J"), "filtroAr": None, "obs": "",
             "importado": origem("6. TROCAS DE ÓLEO", n)}
        if not oleo:
            m["obs"] = "Sem tipo de óleo na planilha (talvez seja só a mão de obra da troca anterior)."
        manutencoes.append(m)
        lista("oficina", m["oficina"])

    for coll in (abastecimentos, manutencoes):
        coll.sort(key=lambda x: (x["data"], x["id"]))
    for coll in (veiculos, listas, abastecimentos, manutencoes):
        for x in coll:
            x["rev"] = 1
    return {"veiculos": veiculos, "listas": listas, "abastecimentos": abastecimentos, "manutencoes": manutencoes}


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    dados = importar(sys.argv[1])
    saida = Path(sys.argv[2])
    saida.mkdir(parents=True, exist_ok=True)
    for nome, itens in dados.items():
        (saida / f"{nome}.json").write_text(json.dumps(itens, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"{nome}: {len(itens)}")


if __name__ == "__main__":
    main()
