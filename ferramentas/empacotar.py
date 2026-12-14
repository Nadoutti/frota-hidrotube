#!/usr/bin/env python3
"""Monta dist/FrotaHidrotube.zip: o app, os dados iniciais da planilha e um Python embutido.

Uso:
    python ferramentas/empacotar.py ["refs/Controle de veículos 2026.xlsm"] [--com-historico]

Por padrão leva só os cadastros da planilha (veículos, postos, oficinas, serviços, óleos):
abastecimentos e manutenções começam zerados. Com --com-historico leva também os gastos de 2026.

Quem recebe o ZIP só extrai a pasta e dá dois cliques em "Instalar atalhos.bat"; não precisa instalar nada.
"""
import shutil
import sys
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
PYTHON = "3.12.10"
EMBED = f"https://www.python.org/ftp/python/{PYTHON}/python-{PYTHON}-embed-amd64.zip"
ARQUIVOS = ["server.py", "Frota Hidrotube.bat", "Instalar atalhos.bat", "LEIAME.txt"]

sys.path.insert(0, str(ROOT / "ferramentas"))


def python_embutido():
    cache = DIST / "cache" / Path(EMBED).name
    if not cache.exists():
        cache.parent.mkdir(parents=True, exist_ok=True)
        print(f"Baixando {EMBED}")
        with urllib.request.urlopen(EMBED) as r, open(cache, "wb") as f:
            shutil.copyfileobj(r, f)
    return cache


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    com_historico = "--com-historico" in sys.argv
    planilha = Path(args[0]) if args else ROOT / "refs" / "Controle de veículos 2026.xlsm"
    pasta = DIST / "Frota Hidrotube"
    shutil.rmtree(pasta, ignore_errors=True)
    pasta.mkdir(parents=True)
    for nome in ARQUIVOS:
        shutil.copy2(ROOT / nome, pasta / nome)
    shutil.copytree(ROOT / "static", pasta / "static")

    if planilha.exists():
        import json
        from importar_planilha import importar
        dados = importar(planilha)
        if not com_historico:
            dados["abastecimentos"] = []
            dados["manutencoes"] = []
        (pasta / "dados-iniciais").mkdir()
        for nome, itens in dados.items():
            (pasta / "dados-iniciais" / f"{nome}.json").write_text(json.dumps(itens, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"Dados iniciais: {', '.join(f'{len(v)} {k}' for k, v in dados.items())}")
    else:
        print(f"Planilha não encontrada ({planilha}): o app começa vazio.")

    with zipfile.ZipFile(python_embutido()) as z:
        z.extractall(pasta / "python")

    saida = DIST / "FrotaHidrotube.zip"
    saida.unlink(missing_ok=True)
    with zipfile.ZipFile(saida, "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(pasta.rglob("*")):
            if f.is_file():
                z.write(f, Path("Frota Hidrotube") / f.relative_to(pasta))
    print(f"Pronto: {saida} ({saida.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
