// Tira capturas de tela de cada página (para revisar o visual). Uso: node ferramentas/capturas.mjs <url> <pasta>
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { navegador } from './navegador.mjs';

const [url = 'http://127.0.0.1:8794/', pasta = 'capturas'] = process.argv.slice(2);
mkdirSync(pasta, { recursive: true });
const browser = await chromium.launch({ executablePath: navegador() });
const page = await browser.newPage({ viewport: { width: 1366, height: 860 } });
const erros = [];
page.on('pageerror', (e) => erros.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
const paginas = ['painel', 'abastecimentos', 'manutencoes', 'veiculos', 'veiculos/v15', 'relatorios', 'conferir', 'cadastros'];
for (const p of paginas) {
  await page.goto(`${url}#/${p}`);
  await page.waitForFunction(() => window.frota?.pronto);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(pasta, `${p.replace('/', '-')}.png`), fullPage: true });
}
await browser.close();
console.log(erros.length ? `Erros:\n${erros.join('\n')}` : 'Sem erros no console.');
