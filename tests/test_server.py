import io
import json
import os
import shutil
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
TMP = Path(tempfile.mkdtemp())
os.environ["FROTA_DIR"] = str(TMP / "dados")
import server  # noqa: E402

server.SEED = TMP / "sem-dados-iniciais"  # os testes não usam os dados da empresa


def tearDownModule():
    shutil.rmtree(TMP, ignore_errors=True)


class ServidorTest(unittest.TestCase):
    def setUp(self):
        shutil.rmtree(server.DADOS, ignore_errors=True)
        server.preparar()
        self.srv = server.make_server(0)
        self.port = self.srv.server_address[1]
        threading.Thread(target=self.srv.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True).start()

    def tearDown(self):
        self.srv.shutdown()
        self.srv.server_close()

    def call(self, method, route, body=None, headers=None, raw=False):
        url = f"http://127.0.0.1:{self.port}{route}"
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(url, data, {"Content-Type": "application/json", **(headers or {})}, method=method)
        try:
            with urllib.request.urlopen(req) as r:
                conteudo = r.read()
                return r.status, (conteudo if raw else json.loads(conteudo))
        except urllib.error.HTTPError as e:
            with e:
                return e.code, json.loads(e.read())

    def veiculo(self, placa="ABC1D23"):
        return self.call("PUT", "/api/registro?colecao=veiculos", {"placa": placa, "modelo": "F-350"})[1]["item"]

    def abastecimento(self, vid, **extra):
        item = {"data": "2026-01-10", "veiculo": vid, "posto": "Outros", "valor": 100.0, "precoLitro": 5.0,
                "litros": 20.0, "hodometro": 1000, "tanqueCheio": True, **extra}
        return self.call("PUT", "/api/registro?colecao=abastecimentos", item)

    def test_primeira_vez_cria_listas_basicas(self):
        status, d = self.call("GET", "/api/dados")
        self.assertEqual(status, 200)
        self.assertEqual(d["veiculos"], [])
        self.assertIn("Troca de óleo", [x["nome"] for x in d["listas"] if x["lista"] == "servico"])
        self.assertEqual(d["config"]["alertaKm"], 1000)

    def test_dados_iniciais_da_planilha(self):
        seed = TMP / "seed"
        seed.mkdir(exist_ok=True)
        (seed / "veiculos.json").write_text(json.dumps([{"id": "v1", "placa": "X", "rev": 1}]), encoding="utf-8")
        shutil.rmtree(server.DADOS)
        antigo, server.SEED = server.SEED, seed
        try:
            server.preparar()
        finally:
            server.SEED = antigo
        self.assertEqual(self.call("GET", "/api/dados")[1]["veiculos"][0]["placa"], "X")

    def test_cria_edita_e_detecta_conflito(self):
        v = self.veiculo()
        self.assertEqual(v["rev"], 1)
        status, r = self.call("PUT", "/api/registro?colecao=veiculos", {**v, "motorista": "Ismael"})
        self.assertEqual((status, r["item"]["rev"]), (200, 2))
        status, r = self.call("PUT", "/api/registro?colecao=veiculos", {**v, "motorista": "Outro"})  # rev velha
        self.assertEqual((status, r["error"], r["atual"]["motorista"]), (409, "conflict", "Ismael"))
        gravado = json.loads((server.DADOS / "veiculos.json").read_text(encoding="utf-8"))
        self.assertEqual(gravado[0]["motorista"], "Ismael")

    def test_placa_repetida(self):
        self.veiculo("ABC1D23")
        status, r = self.call("PUT", "/api/registro?colecao=veiculos", {"placa": "abc1d23 ", "modelo": "X"})
        self.assertEqual((status, r["campo"]), (409, "placa"))

    def test_valida_abastecimento(self):
        v = self.veiculo()
        self.assertEqual(self.abastecimento(v["id"])[0], 200)
        for ruim in ({"data": "2026-13-01"}, {"veiculo": "nao-existe"}, {"hodometro": None}, {"valor": "100"}, {"litros": -1}):
            status, r = self.abastecimento(v["id"], **ruim)
            self.assertEqual(status, 400, ruim)
        self.assertEqual(self.call("PUT", "/api/registro?colecao=outra", {})[0], 400)

    def test_apagar_vai_para_lixeira_e_nao_apaga_veiculo_em_uso(self):
        v = self.veiculo()
        a = self.abastecimento(v["id"])[1]["item"]
        status, r = self.call("POST", "/api/apagar", {"colecao": "veiculos", "id": v["id"], "rev": v["rev"]})
        self.assertEqual((status, r["error"]), (409, "in use"))
        self.assertEqual(self.call("POST", "/api/apagar", {"colecao": "abastecimentos", "id": a["id"], "rev": a["rev"]})[0], 200)
        lixo = (server.LIXEIRA / "abastecimentos.jsonl").read_text(encoding="utf-8").splitlines()
        self.assertEqual(json.loads(lixo[0])["item"]["id"], a["id"])
        self.assertEqual(self.call("POST", "/api/apagar", {"colecao": "veiculos", "id": v["id"], "rev": v["rev"]})[0], 200)

    def test_renomear_item_de_lista_atualiza_lancamentos(self):
        v = self.veiculo()
        posto = next(x for x in self.call("GET", "/api/dados")[1]["listas"] if x["nome"] == "Outros" and x["lista"] == "posto")
        self.abastecimento(v["id"], posto="Outros")
        status, r = self.call("PUT", "/api/registro?colecao=listas", {**posto, "nome": "Posto Central"})
        self.assertEqual((status, r["renomeados"]), (200, ["abastecimentos"]))
        self.assertEqual(self.call("GET", "/api/dados")[1]["abastecimentos"][0]["posto"], "Posto Central")

    def test_config(self):
        self.assertEqual(self.call("PUT", "/api/config", {"alertaKm": 1500})[1]["config"]["alertaKm"], 1500)
        self.assertEqual(self.call("PUT", "/api/config", {"alertaKm": 0})[0], 400)
        self.assertEqual(self.call("PUT", "/api/config", {"outra": 1})[0], 400)
        self.assertEqual(self.call("GET", "/api/dados")[1]["config"]["alertaKm"], 1500)

    def test_backup_do_dia_e_restaurar(self):
        v = self.veiculo()  # primeira gravação: guarda como estava antes
        self.call("PUT", "/api/registro?colecao=veiculos", {**v, "motorista": "Novo"})
        nomes = [b["nome"] for b in self.call("GET", "/api/backups")[1]["backups"]]
        self.assertEqual(len(nomes), 1)
        with zipfile.ZipFile(server.BACKUPS / nomes[0]) as z:
            self.assertNotIn("veiculos.json", z.namelist())  # antes do primeiro veículo não havia o arquivo
        manual = self.call("POST", "/api/backups")[1]["nome"]
        self.call("PUT", "/api/registro?colecao=veiculos", {**v, "rev": 2, "motorista": "Depois"})
        self.assertEqual(self.call("POST", "/api/restaurar", {"nome": manual})[0], 200)
        self.assertEqual(self.call("GET", "/api/dados")[1]["veiculos"][0]["motorista"], "Novo")
        self.assertTrue(any("antes-de-restaurar" in b["nome"] for b in self.call("GET", "/api/backups")[1]["backups"]))
        self.assertEqual(self.call("POST", "/api/restaurar", {"nome": "../veiculos.json"})[0], 400)

    def test_excel(self):
        abas = [{"nome": "Teste", "colunas": ["Data", "Valor", "Texto"], "tipos": ["data", "moeda"],
                 "linhas": [["2026-03-02", 10.5, "a < b & c"], [None, 1, True]]}]
        status, raw = self.call("POST", "/api/excel?nome=frota", abas, raw=True)
        self.assertEqual(status, 200)
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            folha = z.read("xl/worksheets/sheet1.xml").decode()
            self.assertIn('<c r="A2" s="1"><v>46083</v></c>', folha)
            self.assertIn("a &lt; b &amp; c", folha)
            self.assertIn("Sim", folha)
            self.assertIn('name="Teste"', z.read("xl/workbook.xml").decode())

    def test_recusa_outros_sites(self):
        status, _ = self.call("GET", "/api/dados", headers={"Origin": "http://exemplo.com"})
        self.assertEqual(status, 403)
        status, _ = self.call("GET", "/api/dados", headers={"Host": "exemplo.com"})
        self.assertEqual(status, 403)

    def test_arquivos_estaticos(self):
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}/js/app.js")
        with urllib.request.urlopen(req) as r:
            self.assertTrue(r.headers["Content-Type"].startswith("text/javascript"))


class ImportadorTest(unittest.TestCase):
    def test_km_da_descricao(self):
        sys.path.insert(0, str(ROOT / "ferramentas"))
        from importar_planilha import km_da_descricao
        self.assertEqual(km_da_descricao("ALINHAMENTO KM 103.342"), 103342)
        self.assertEqual(km_da_descricao("PASTILHA KM: 112661"), 112661)
        self.assertIsNone(km_da_descricao("REVISÃO 80 MIL KM"))


if __name__ == "__main__":
    unittest.main()
