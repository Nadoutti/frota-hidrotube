// Gera os ícones PNG (PWA) e o .ico (atalhos do Windows) a partir de static/icon.svg, usando o Edge/Chromium.
// Uso: npm run icones
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { navegador } from './navegador.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const svg = readFileSync(join(ROOT, 'static/icon.svg'), 'utf8');
const browser = await chromium.launch({ executablePath: navegador() });
const page = await browser.newPage();

async function png(tamanho) {
  await page.setViewportSize({ width: tamanho, height: tamanho });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${tamanho}" height="${tamanho}" `)}</body></html>`);
  return page.screenshot({ omitBackground: true });
}

for (const t of [192, 512]) writeFileSync(join(ROOT, `static/img/icone-${t}.png`), await png(t));

// .ico com PNGs dentro (aceito pelo Windows Vista em diante)
const tamanhos = [16, 24, 32, 48, 64, 256], imgs = [];
for (const t of tamanhos) imgs.push(await png(t));
const cab = Buffer.alloc(6 + 16 * imgs.length);
cab.writeUInt16LE(0, 0); cab.writeUInt16LE(1, 2); cab.writeUInt16LE(imgs.length, 4);
let pos = cab.length;
imgs.forEach((img, i) => {
  const o = 6 + 16 * i, t = tamanhos[i] === 256 ? 0 : tamanhos[i];
  cab.writeUInt8(t, o); cab.writeUInt8(t, o + 1); cab.writeUInt8(0, o + 2); cab.writeUInt8(0, o + 3);
  cab.writeUInt16LE(1, o + 4); cab.writeUInt16LE(32, o + 6); cab.writeUInt32LE(img.length, o + 8); cab.writeUInt32LE(pos, o + 12);
  pos += img.length;
});
writeFileSync(join(ROOT, 'static/img/icone.ico'), Buffer.concat([cab, ...imgs]));
await browser.close();
console.log('Ícones gerados em static/img/');
