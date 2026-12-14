import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { closeBrowser, startApp } from './helpers.mjs';

after(closeBrowser);

const hojeISO = () => new Date().toISOString().slice(0, 10);

/** Preenche um campo pelo rótulo dentro da janela aberta. */
const campo = (page, rotulo) => page.locator('dialog .campo', { hasText: rotulo }).locator('input, select, textarea').first();

test('painel mostra os veículos e a situação da troca de óleo', async (t) => {
  const app = await startApp();
  t.after(() => app.stop());
  await app.abrir();
  const cartoes = app.page.locator('.oleo');
  assert.equal(await cartoes.count(), 2);
  // F-350: troca com 10.000 km, intervalo 10.000, hoje com 12.800 km → em dia
  const f350 = cartoes.filter({ hasText: 'Ismael' });
  assert.match(await f350.innerText(), /Em dia/);
  assert.match(await f350.innerText(), /Faltam 7\.200 km|vence em/);
  assert.match(await cartoes.filter({ hasText: 'Marco' }).innerText(), /Sem registro/);
  assert.deepEqual(app.errors, []);
});

test('abastecimento: calcula os litros, barra hodômetro menor e salva no disco', async (t) => {
  const app = await startApp();
  t.after(() => app.stop());
  const { page } = app;
  await app.abrir('abastecimentos');
  await page.getByRole('button', { name: 'Abastecimento' }).click();
  await campo(page, 'Veículo').selectOption('v1');
  await campo(page, 'Posto').selectOption('Auto Posto Anavec');
  await campo(page, 'Valor total').fill('230,00');
  await campo(page, 'Preço por litro').fill('5,75');
  assert.equal(await campo(page, 'Litros').inputValue(), '40,00');
  await campo(page, 'Hodômetro').fill('12.000'); // menor que 12.800
  await page.getByRole('button', { name: 'Salvar' }).click();
  assert.match(await page.locator('dialog .msg.erro').innerText(), /precisa ser maior que o do abastecimento/);
  assert.equal(app.ler('abastecimentos').length, 8);

  await campo(page, 'Hodômetro').fill('13.200');
  assert.match(await page.locator('dialog .previa').innerText(), /400 km · Consumo: 10,0 km\/L/);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await page.locator('dialog').waitFor({ state: 'detached' });
  const salvo = app.ler('abastecimentos').find((a) => a.hodometro === 13200);
  assert.deepEqual([salvo.valor, salvo.precoLitro, salvo.litros, salvo.data], [230, 5.75, 40, hojeISO()]);
  assert.match(await page.locator('tbody tr').first().innerText(), /13\.200/);
  assert.deepEqual(app.errors, []);
});

test('consumo fora do normal pede confirmação antes de salvar', async (t) => {
  const app = await startApp();
  t.after(() => app.stop());
  const { page } = app;
  await app.abrir('abastecimentos');
  await page.getByRole('button', { name: 'Abastecimento' }).click();
  await campo(page, 'Veículo').selectOption('v1');
  await campo(page, 'Posto').selectOption('Auto Posto Anavec');
  await campo(page, 'Litros').fill('10');
  await campo(page, 'Preço por litro').fill('5');
  await campo(page, 'Hodômetro').fill('13200'); // 400 km com 10 L = 40 km/L
  await page.getByRole('button', { name: 'Salvar' }).click();
  assert.match(await page.locator('dialog .msg.aviso').innerText(), /40,0 km\/L; o normal deste veículo é 10,0 km\/L/);
  assert.equal(app.ler('abastecimentos').length, 8);
  await page.getByRole('button', { name: 'Salvar mesmo assim' }).click();
  await page.locator('dialog').waitFor({ state: 'detached' });
  assert.equal(app.ler('abastecimentos').length, 9);
});

test('troca de óleo nova: cadastra óleo novo e o painel atualiza', async (t) => {
  const app = await startApp();
  t.after(() => app.stop());
  const { page } = app;
  await app.abrir();
  await page.locator('.oleo', { hasText: 'Marco' }).getByRole('button', { name: 'Registrar troca de óleo' }).click();
  assert.equal(await campo(page, 'Tipo de serviço').inputValue(), 'Troca de óleo');
  await campo(page, 'Oficina').selectOption('Adriano - Mecanico');
  await campo(page, 'Custo').fill('350');
  await campo(page, 'Hodômetro').fill('50000');
  await page.locator('dialog .grupo-oleo select').selectOption('__novo__');
  await page.getByPlaceholder('Nome do tipo de óleo novo').fill('Selenia 5W30');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await page.locator('dialog').waitFor({ state: 'detached' });
  const m = app.ler('manutencoes').find((x) => x.veiculo === 'v2');
  assert.deepEqual([m.servico, m.oleo, m.hodometro, m.custo], ['Troca de óleo', 'Selenia 5W30', 50000, 350]);
  assert.ok(app.ler('listas').some((l) => l.lista === 'oleo' && l.nome === 'Selenia 5W30' && l.intervaloKm === 10000));
  assert.match(await page.locator('.oleo', { hasText: 'Marco' }).innerText(), /Em dia/);
});

test('conferir: marca como certo e some da lista', async (t) => {
  const { dadosTeste } = await import('./helpers.mjs');
  const dados = dadosTeste();
  dados.abastecimentos[5].hodometro = 11000; // o anterior tem 11.600 km: o hodômetro volta
  const app = await startApp({ dados });
  t.after(() => app.stop());
  const { page } = app;
  await app.abrir('conferir');
  assert.equal(await page.locator('#nav .contador').innerText(), await page.locator('.conferir').count().then(String));
  const item = page.locator('.conferir', { hasText: 'O hodômetro voltou' });
  assert.equal(await item.count(), 1);
  await item.getByRole('button', { name: 'Está certo' }).click();
  await page.locator('.conferir', { hasText: 'O hodômetro voltou' }).waitFor({ state: 'detached' });
  assert.equal(app.ler('abastecimentos').find((a) => a.id === 'a5').conferido, true);
});

test('apagar com desfazer', async (t) => {
  const app = await startApp();
  t.after(() => app.stop());
  const { page } = app;
  await app.abrir('manutencoes?periodo=tudo');
  await page.locator('tbody tr').first().click();
  await page.getByRole('button', { name: 'Apagar' }).click();
  await page.locator('dialog').last().getByRole('button', { name: 'Apagar' }).click();
  await page.getByText('Manutenção apagada.').waitFor();
  assert.equal(app.ler('manutencoes').length, 0);
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await page.locator('tbody tr').first().waitFor();
  assert.equal(app.ler('manutencoes').length, 1);
});

test('exporta para Excel e relatórios não dão erro', async (t) => {
  const app = await startApp();
  t.after(() => app.stop());
  const { page } = app;
  await app.abrir('relatorios?periodo=tudo');
  assert.match(await page.locator('.stat').first().innerText(), /R\$\s*2\.000,00/); // 8×200 + 400
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar para Excel' }).click()]);
  assert.match(download.suggestedFilename(), /^frota-hidrotube-\d{4}-\d{2}-\d{2}\.xlsx$/);
  const bytes = readFileSync(await download.path());
  assert.equal(bytes.subarray(0, 2).toString(), 'PK');
  for (const rota of ['veiculos', 'veiculos/v1', 'cadastros', 'manutencoes', 'conferir']) await app.abrir(rota);
  assert.deepEqual(app.errors, []);
});

test('PWA: manifesto e service worker', async (t) => {
  const app = await startApp();
  t.after(() => app.stop());
  await app.abrir();
  const manifest = await (await fetch(`${app.url}manifest.webmanifest`)).json();
  assert.equal(manifest.display, 'standalone');
  assert.ok(await app.page.evaluate(async () => !!(await navigator.serviceWorker.ready)));
});

test('tabelas paginadas: 25 por página, troca de página e volta para a 1ª ao filtrar', async (t) => {
  const { dadosTeste } = await import('./helpers.mjs');
  const dados = dadosTeste();
  const base = Date.now() - 200 * 86400000;
  dados.abastecimentos = Array.from({ length: 60 }, (_, i) => ({
    id: `a${i}`, data: new Date(base + i * 3 * 86400000).toISOString().slice(0, 10), veiculo: 'v1', posto: 'Auto Posto Anavec',
    valor: 200, precoLitro: 5, litros: 40, hodometro: 10000 + i * 400, tanqueCheio: true, rev: 1 }));
  const app = await startApp({ dados });
  t.after(() => app.stop());
  const { page } = app;
  await app.abrir('abastecimentos?periodo=tudo');
  assert.equal(await page.locator('tbody tr').count(), 25);
  assert.match(await page.locator('.paginas').innerText(), /Mostrando 1–25 de 60 abastecimentos/);
  await page.getByRole('button', { name: 'Próxima' }).click();
  assert.match(page.url(), /pagina=2/);
  assert.match(await page.locator('.paginas').innerText(), /Mostrando 26–50 de 60/);
  assert.equal(await page.locator('.paginas [aria-current="page"]').innerText(), '2');
  await page.getByRole('button', { name: 'Página 3' }).click();
  assert.equal(await page.locator('tbody tr').count(), 10);
  assert.equal(await page.getByRole('button', { name: 'Próxima' }).isDisabled(), true);
  await page.locator('.paginas select').selectOption('100');
  assert.equal(await page.locator('tbody tr').count(), 60);
  assert.equal(await page.locator('.paginas .botoes-pagina button').count(), 3); // anterior, 1, próxima
  await page.locator('.paginas select').selectOption('25');
  await page.getByRole('button', { name: 'Página 3' }).click();
  await page.locator('.filtros select').first().selectOption('este-ano'); // filtro novo → página 1
  assert.doesNotMatch(page.url(), /pagina=/);
  assert.deepEqual(app.errors, []);
});

test('nenhum canto arredondado', async (t) => {
  const app = await startApp();
  t.after(() => app.stop());
  const { page } = app;
  await app.abrir();
  await page.getByRole('button', { name: 'Abastecimento' }).click();
  const arredondados = await page.evaluate(() => [...document.querySelectorAll('body *')]
    .filter((e) => { const r = getComputedStyle(e); return ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius'].some((k) => r[k] !== '0px'); })
    .map((e) => `${e.tagName.toLowerCase()}.${e.className?.baseVal ?? e.className}`));
  assert.deepEqual(arredondados, []);
});
