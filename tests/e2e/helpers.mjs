import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { navegador } from '../../ferramentas/navegador.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const PYTHON = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
let browser;

const freePort = () => new Promise((done) => {
  const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); });
});

/** Dados pequenos e previsíveis: dois veículos, abastecimentos a cada 400 km e uma troca de óleo. */
export function dadosTeste(hoje = new Date()) {
  const dia = (n) => new Date(hoje.getTime() - n * 86400000).toISOString().slice(0, 10);
  const abastecimentos = [];
  for (let i = 0; i < 8; i++) {
    abastecimentos.push({ id: `a${i}`, data: dia(40 - i * 5), veiculo: 'v1', posto: 'Auto Posto Anavec', valor: 200, precoLitro: 5, litros: 40,
      hodometro: 10000 + i * 400, tanqueCheio: true, obs: '', rev: 1 });
  }
  return {
    veiculos: [
      { id: 'v1', placa: 'DIY-0612', fabricante: 'Ford', modelo: 'F-350', motorista: 'Ismael', tipo: 'Leve', ano: 2003, combustivel: 'Diesel', ativo: true, rev: 1 },
      { id: 'v2', placa: 'TEG7A94', fabricante: 'Fiat', modelo: 'Cronos', motorista: 'Marco', tipo: 'Automóvel', ano: 2025, combustivel: 'Flex', ativo: true, rev: 1 },
    ],
    listas: [
      { id: 'l1', lista: 'posto', nome: 'Auto Posto Anavec', ativo: true, rev: 1 },
      { id: 'l2', lista: 'oficina', nome: 'Adriano - Mecanico', ativo: true, rev: 1 },
      { id: 'l3', lista: 'servico', nome: 'Mecânica', ativo: true, rev: 1 },
      { id: 'l4', lista: 'servico', nome: 'Troca de óleo', ativo: true, rev: 1 },
      { id: 'l5', lista: 'oleo', nome: 'Óleo 15W40', intervaloKm: 10000, ativo: true, rev: 1 },
    ],
    abastecimentos,
    manutencoes: [
      { id: 'm1', data: dia(40), veiculo: 'v1', oficina: 'Adriano - Mecanico', servico: 'Troca de óleo', descricao: '', custo: 400,
        hodometro: 10000, oleo: 'Óleo 15W40', filtroOleo: true, rev: 1 },
    ],
  };
}

/** Sobe o servidor com uma pasta temporária e abre uma página. */
export async function startApp({ dados = dadosTeste() } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), 'frota-'));
  const dir = join(tmp, 'dados'), seed = join(tmp, 'seed');
  mkdirSync(seed);
  for (const [nome, itens] of Object.entries(dados)) writeFileSync(join(seed, `${nome}.json`), JSON.stringify(itens));
  const port = await freePort(), url = `http://127.0.0.1:${port}/`;
  const proc = spawn(PYTHON, [join(ROOT, 'server.py')], { stdio: 'ignore', env: { ...process.env, FROTA_PORT: port, FROTA_DIR: dir, FROTA_SEED: seed } });
  for (let i = 0; ; i++) {
    if (await fetch(`${url}api/status`).then((r) => r.ok, () => false)) break;
    if (i > 100) throw new Error('servidor não subiu');
    await new Promise((r) => setTimeout(r, 50));
  }
  browser ??= await chromium.launch({ executablePath: navegador() });
  const context = await browser.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: true, locale: 'pt-BR' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return {
    page, url, dir, errors,
    ler: (nome) => JSON.parse(readFileSync(join(dir, `${nome}.json`), 'utf8')),
    async abrir(rota = 'painel') { await page.goto(`${url}#/${rota}`); await page.waitForFunction(() => window.frota?.pronto); },
    async stop() {
      await context.close();
      await new Promise((done) => { proc.once('exit', done); proc.kill(); });
      rmSync(tmp, { recursive: true, force: true });
    },
  };
}

export async function closeBrowser() { await browser?.close(); browser = null; }
