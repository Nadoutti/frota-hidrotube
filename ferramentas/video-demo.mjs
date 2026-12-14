#!/usr/bin/env node
// Grava um vídeo de demonstração do app passando por todas as funções.
//
// Uso:  node ferramentas/video-demo.mjs        → dist/video/frota-hidrotube-demo.webm
// Precisa do ffmpeg do Playwright uma vez:  npx playwright-core install ffmpeg
//
// Veículos, motoristas, postos, oficinas, serviços e óleos são os cadastros de verdade (dados-iniciais/).
// Os gastos (abastecimentos e manutenções) são inventados. Tudo roda numa pasta temporária:
// nada encosta em Documentos\Frota Hidrotube.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { navegador } from './navegador.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CADASTROS = join(ROOT, 'dados-iniciais');
const SAIDA = join(ROOT, 'dist', 'video');
const LARG = 1440, ALT = 900;

// ---------------------------------------------------------------- gastos inventados

// Como cada veículo roda: km por litro, km por dia e hodômetro no começo do período.
const USO = {
  v9: { kmL: 8.4, kmDia: 80, km0: 813800, oleo: 'Óleo 15W40', falta: 600 }, // troca próxima
  v10: { kmL: 8.5, kmDia: 60, km0: 654600, oleo: 'Óleo 15W40', falta: 5200, semTipoAntes: true },
  v11: { kmL: 8.9, kmDia: 110, km0: 486500, oleo: 'Óleo 15W40', falta: -700 }, // troca vencida
  v12: { kmL: 9.0, kmDia: 130, km0: 94400, oleo: 'Elaion F50 D2 5W30 -Transit', falta: 7100 },
  v13: { kmL: 11.5, kmDia: 95, km0: 87100, oleo: 'SHELL HELIX 5W30', falta: 4300 },
  v14: { kmL: 5.3, kmDia: 40, km0: 436600 }, // sem registro de troca
  v15: { kmL: 11.6, kmDia: 150, km0: 24900, oleo: 'Lubrax 5W30', falta: 8200 },
  v16: { kmL: 11.4, kmDia: 70, km0: 16700 }, // sem registro de troca
};
const SERVICOS = {
  'Mecânica': [['Adriano - Mecanico', 'Macro Autopeças'], [180, 1600], ['Troca das pastilhas de freio', 'Regulagem da embreagem', 'Troca do amortecedor', 'Revisão da suspensão']],
  'Elétrica': [['Bego Auto Eletrica', 'Eletrovel'], [60, 700], ['Troca da bateria', 'Conserto do farol', 'Revisão do alternador', 'Troca de lâmpadas']],
  'Pneus': [['Borracharia', 'Boldrini Pneus'], [40, 2400], ['Conserto de furo', 'Dois pneus novos', 'Rodízio dos pneus']],
  'Alinhamento e balanceamento': [['Balbon - Alinhamento', 'Peninha - Alinhamento'], [90, 260], ['Alinhamento e balanceamento']],
  'Lavagem': [['Rafa - Lavagem'], [50, 150], ['Lavagem completa']],
  'Lataria e pintura': [['Funilaria Tavares'], [250, 1800], ['Reparo no para-choque', 'Pintura da porta']],
};

function aleatorio(seed) { // mulberry32: sempre os mesmos números
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function montarDados(hojeISO) {
  if (!existsSync(join(CADASTROS, 'veiculos.json'))) throw new Error('Falta dados-iniciais/: rode antes ferramentas/importar_planilha.py');
  const veiculos = JSON.parse(readFileSync(join(CADASTROS, 'veiculos.json'), 'utf8'));
  const listas = JSON.parse(readFileSync(join(CADASTROS, 'listas.json'), 'utf8'));
  const existe = (lista, nome) => listas.some((l) => l.lista === lista && l.nome === nome);
  const postos = listas.filter((l) => l.lista === 'posto').map((l) => l.nome);

  const r = aleatorio(2026), entre = (a, b) => a + (b - a) * r(), umDe = (xs) => xs[Math.floor(r() * xs.length)];
  const DIA = 86400000, hoje = Date.parse(`${hojeISO}T00:00:00Z`), inicio = hoje - 300 * DIA;
  const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
  let n = 0, m = 0;

  const abastecimentos = [], porV = {};
  for (const v of veiculos) {
    const u = USO[v.id];
    if (!u) continue;
    let ms = inicio + Math.floor(entre(0, 4)) * DIA, km = u.km0;
    const lista = (porV[v.id] = []);
    for (;;) {
      const gap = Math.round(entre(4, 8));
      ms += gap * DIA;
      if (ms >= hoje) break; // hoje fica livre para o lançamento do vídeo
      const kmSeg = Math.round(u.kmDia * gap * entre(0.85, 1.15));
      km += kmSeg;
      const base = v.combustivel === 'Diesel' ? 6.35 : 4.05;
      const preco = +(base + ((ms - inicio) / (300 * DIA)) * 0.25 + entre(-0.04, 0.04)).toFixed(2);
      const litros = +(kmSeg / (u.kmL * entre(0.94, 1.06))).toFixed(2);
      const posto = r() < 0.85 ? postos[0] : umDe(postos);
      const a = { id: `a${++n}`, data: iso(ms), veiculo: v.id, posto, valor: +(litros * preco).toFixed(2), precoLitro: preco, litros, hodometro: km, tanqueCheio: true, obs: '', rev: 1 };
      lista.push(a);
      abastecimentos.push(a);
    }
  }
  const kmFinal = (vid) => porV[vid].at(-1).hodometro;
  const kmEm = (vid, data) => porV[vid].filter((a) => a.data <= data).at(-1)?.hodometro ?? null;

  const manutencoes = [];
  const troca = (vid, faltando, oleo, extra = {}) => { // troca com o hodômetro que deixa "faltando" km para a próxima
    const alvo = kmFinal(vid) - 10000 + faltando;
    const antes = porV[vid].filter((a) => a.hodometro <= alvo).at(-1);
    if (!antes) return;
    manutencoes.push({ id: `m${++m}`, data: antes.data, veiculo: vid, oficina: r() < 0.6 ? 'Adriano - Mecanico' : 'Lubricenter', servico: 'Troca de óleo',
      descricao: 'Troca de óleo e filtro', custo: Math.round(entre(260, 560)), hodometro: alvo, oleo, filtroOleo: true, filtroAr: r() < 0.4, filtroCombustivel: r() < 0.3, obs: '', rev: 1, ...extra });
  };
  for (const [vid, u] of Object.entries(USO)) {
    if (!u.oleo || !porV[vid]) continue;
    troca(vid, u.falta - 10000, u.semTipoAntes ? null : u.oleo, u.semTipoAntes ? { descricao: 'Troca de óleo' } : {});
    troca(vid, u.falta, u.oleo);
  }
  const comLoja = Object.entries(SERVICOS).filter(([s]) => existe('servico', s));
  const vids = Object.keys(porV);
  for (let i = 0; i < 30; i++) {
    const [servico, [lojas, [min, max], descricoes]] = umDe(comLoja);
    const vid = umDe(vids), data = iso(inicio + Math.floor(entre(10, 299)) * DIA);
    const oficina = lojas.find((l) => existe('oficina', l)) ? umDe(lojas.filter((l) => existe('oficina', l))) : 'Outros';
    manutencoes.push({ id: `m${++m}`, data, veiculo: vid, oficina, servico, descricao: umDe(descricoes), custo: Math.round(entre(min, max)),
      hodometro: r() < 0.5 ? kmEm(vid, data) : null, obs: '', rev: 1 });
  }
  manutencoes.sort((a, b) => a.data.localeCompare(b.data));

  // Dois erros de digitação para a tela Conferir.
  const cronos = porV.v15, i = cronos.length - 12, correto = cronos[i].hodometro;
  cronos[i].hodometro = cronos[i - 1].hodometro - 410; // hodômetro voltou
  const sprinter = porV.v12.at(-20);
  sprinter.litros = +(sprinter.litros * 0.45).toFixed(2); // não completou o tanque, mas ficou como cheio
  sprinter.valor = +(sprinter.litros * sprinter.precoLitro).toFixed(2);

  return { dados: { veiculos, listas, abastecimentos, manutencoes }, kmFinal, hodometroCorreto: correto };
}

// ---------------------------------------------------------------- cursor no vídeo

// O vídeo do navegador não mostra o mouse: desenha um cursor que segue os eventos do mouse.
// É um popover, para ficar por cima das janelas (dialog) também.
const CURSOR = () => {
  const montar = () => {
    if (document.getElementById('demo-cursor')) return;
    document.head.append(Object.assign(document.createElement('style'), { textContent: `
      #demo-cursor { position: fixed; inset: auto; left: 0; top: 0; margin: 0; border: 0; padding: 0; width: 26px; height: 26px; overflow: visible;
        background: transparent; pointer-events: none; transform: translate(-100px, -100px); }
      #demo-cursor svg { width: 26px; height: 26px; filter: drop-shadow(0 2px 3px rgba(0,0,0,.35)); }
      #demo-cursor .pulso { position: absolute; left: -14px; top: -14px; width: 28px; height: 28px; border: 3px solid #c41e3a; opacity: 0; }
      #demo-cursor.clique .pulso { animation: demo-pulso .4s ease-out; }
      @keyframes demo-pulso { from { opacity: 1; transform: scale(.4); } to { opacity: 0; transform: scale(1.5); } }` }));
    const cursor = Object.assign(document.createElement('div'), { id: 'demo-cursor', popover: 'manual' });
    cursor.innerHTML = '<div class="pulso"></div><svg viewBox="0 0 24 24"><path d="M3 2l7.5 19 2.6-7.9L21 10.5z" fill="#fff" stroke="#051628" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.body.append(cursor);
    const topo = () => { try { cursor.hidePopover(); } catch {} cursor.showPopover(); };
    topo();
    addEventListener('mousemove', (e) => { cursor.style.transform = `translate(${e.clientX - 3}px, ${e.clientY - 2}px)`; }, true);
    addEventListener('mousedown', () => { cursor.classList.remove('clique'); void cursor.offsetWidth; cursor.classList.add('clique'); }, true);
    // No vídeo os dados ficam numa pasta temporária; mostra onde ficam numa instalação normal.
    const pastaNormal = () => {
      for (const p of document.querySelectorAll('p.sub')) {
        if (p.textContent.includes('frota-video-')) p.textContent = 'Os dados ficam em Documentos\\Frota Hidrotube. As cópias ficam em Documentos\\Frota Hidrotube\\backups.';
      }
    };
    // Janela nova abre por cima de tudo: devolve o cursor para o topo.
    new MutationObserver(() => { pastaNormal(); requestAnimationFrame(topo); })
      .observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
};

// ---------------------------------------------------------------- roteiro

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((done) => {
  const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); });
});

async function main() {
  const { dados, kmFinal, hodometroCorreto } = montarDados(new Date().toLocaleDateString('sv'));

  const tmp = mkdtempSync(join(tmpdir(), 'frota-video-'));
  const seed = join(tmp, 'seed'), dir = join(tmp, 'dados'), videos = join(tmp, 'videos');
  mkdirSync(seed);
  for (const [nome, itens] of Object.entries(dados)) writeFileSync(join(seed, `${nome}.json`), JSON.stringify(itens));
  const port = await freePort(), url = `http://127.0.0.1:${port}/`;
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const servidor = spawn(python, [join(ROOT, 'server.py')], { stdio: 'ignore', env: { ...process.env, FROTA_PORT: port, FROTA_DIR: dir, FROTA_SEED: seed } });
  for (let i = 0; !(await fetch(`${url}api/status`).then((r) => r.ok, () => false)); i++) {
    if (i > 100) throw new Error('servidor não subiu');
    await esperar(50);
  }

  const browser = await chromium.launch({ executablePath: navegador(), args: ['--lang=pt-BR'] });
  // Abre a página antes de gravar, para o vídeo não começar com a tela em branco.
  const pre = await browser.newContext({ viewport: { width: LARG, height: ALT }, locale: 'pt-BR' });
  await (await pre.newPage()).goto(`${url}#/painel`);
  await pre.close();
  const context = await browser.newContext({
    viewport: { width: LARG, height: ALT }, locale: 'pt-BR', acceptDownloads: true,
    recordVideo: { dir: videos, size: { width: LARG, height: ALT } },
  });
  await context.addInitScript(CURSOR);
  const page = await context.newPage();
  const inicioGravacao = Date.now();
  const erros = [];
  page.on('pageerror', (e) => erros.push(e.message));

  // --- o cursor anda em curva suave (acelera e freia), a página rola suave, digitação natural
  let mx = LARG / 2, my = ALT / 2;
  const suave = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const irPara = async (x, y) => {
    const dist = Math.hypot(x - mx, y - my), passos = Math.max(10, Math.min(45, Math.round(dist / 14)));
    const curva = (r) => Math.sin(Math.PI * r) * Math.min(40, dist * 0.08); // leve arco, como a mão faz
    const nx = -(y - my) / (dist || 1), ny = (x - mx) / (dist || 1);
    for (let i = 1; i <= passos; i++) {
      const t = suave(i / passos);
      await page.mouse.move(mx + (x - mx) * t + nx * curva(t), my + (y - my) * t + ny * curva(t));
      await esperar(8);
    }
    mx = x; my = y;
  };
  const visivel = async (loc) => {
    const b = await loc.boundingBox();
    if (!b || b.y < 70 || b.y + b.height > ALT - 30) {
      await loc.evaluate((el) => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      await esperar(650);
    }
    return loc.boundingBox();
  };
  const mover = async (loc, pausa = 120) => {
    const b = await visivel(loc);
    await irPara(b.x + Math.min(b.width / 2, 70), b.y + b.height / 2);
    await esperar(pausa);
  };
  const clicar = async (loc, depois = 450) => { await mover(loc, 90); await page.mouse.down(); await esperar(60); await page.mouse.up(); await esperar(depois); };
  const digitar = async (loc, texto) => { await clicar(loc, 80); await page.keyboard.press('Control+A'); await page.keyboard.type(texto, { delay: 45 }); await esperar(250); };
  const escolher = async (loc, valor) => { await mover(loc, 150); await loc.selectOption(valor); await esperar(500); };
  const rolar = async (px) => { await page.evaluate((y) => scrollBy({ top: y, behavior: 'smooth' }), px); await esperar(700); };
  const topoPagina = async () => { await page.evaluate(() => scrollTo({ top: 0, behavior: 'smooth' })); await esperar(700); };
  const janela = () => page.locator('dialog[open]').last();
  const campo = (rotulo) => janela().locator('.campo', { hasText: rotulo }).locator('input, select, textarea').first();
  const menu = (nome) => page.locator('#nav a', { hasText: nome });
  const botao = (nome, onde = page) => onde.getByRole('button', { name: nome, exact: true });
  const filtro = (rotulo) => page.locator('.filtros label', { hasText: rotulo }).locator('select');
  const salvar = async () => {
    await clicar(botao('Salvar', janela()), 700);
    const mesmoAssim = botao('Salvar mesmo assim');
    if (await mesmoAssim.isVisible().catch(() => false)) await clicar(mesmoAssim, 700);
    await page.locator('dialog[open]').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  };

  await page.goto(`${url}#/painel`);
  await page.waitForFunction(() => window.frota?.pronto && document.getElementById('demo-cursor'));
  await page.mouse.move(mx, my);
  const corte = (Date.now() - inicioGravacao) / 1000; // o começo do vídeo é a tela em branco antes de carregar
  await esperar(1200);

  // 1. painel
  for (const s of await page.locator('.stat').all()) await mover(s, 350);
  await rolar(330);
  await mover(page.locator('.oleo', { hasText: 'Aurindo' }), 900);
  await mover(page.locator('.oleo', { hasText: 'Ismael' }), 900);
  await rolar(650);
  await esperar(700);
  await topoPagina();

  // 2. novo abastecimento (com o erro de hodômetro barrado)
  const km9 = kmFinal('v9');
  await clicar(botao('Abastecimento'));
  await escolher(campo('Veículo'), 'v9');
  await escolher(campo('Posto'), 'Auto Posto Anavec');
  await digitar(campo('Valor total'), '235,40');
  await digitar(campo('Preço por litro'), '6,59');
  await esperar(500);
  await digitar(campo('Hodômetro'), String(km9 - 300));
  await clicar(botao('Salvar', janela()), 1500);
  await digitar(campo('Hodômetro'), String(km9 + 300));
  await mover(janela().locator('.previa'), 1300);
  await salvar();
  await esperar(600);

  // 3. abastecimentos: filtros, busca, páginas, editar, apagar e desfazer
  await clicar(menu('Abastecimentos'), 900);
  await escolher(filtro('Período'), '3-meses');
  await escolher(filtro('Veículo'), 'v15');
  await esperar(600);
  await escolher(filtro('Veículo'), '');
  await digitar(page.locator('.filtros input[type=search]'), 'Outros');
  await esperar(900);
  await clicar(page.locator('.filtros input[type=search]'), 80);
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await esperar(500);
  await escolher(filtro('Período'), 'tudo');
  await mover(page.locator('.paginas'), 300);
  await clicar(botao('Próxima'), 700);
  await clicar(page.getByRole('button', { name: 'Página 3' }), 700);
  await escolher(page.locator('.paginas select'), '50');
  await escolher(page.locator('.paginas select'), '25');
  await clicar(page.getByRole('button', { name: 'Página 1', exact: true }), 600);
  await topoPagina();
  await clicar(page.locator('tbody tr').first(), 600);
  await digitar(campo('Observação'), 'Nota fiscal 4521');
  await salvar();
  await esperar(500);
  await clicar(page.locator('tbody tr').nth(1), 600);
  await clicar(botao('Apagar', janela()), 600);
  await clicar(botao('Apagar', janela()), 900);
  await clicar(botao('Desfazer'), 1100);

  // 4. manutenções
  await clicar(menu('Manutenções'), 900);
  await escolher(filtro('Tipo de serviço'), 'Pneus');
  await esperar(700);
  await escolher(filtro('Tipo de serviço'), '');
  await clicar(botao('Manutenção'));
  await escolher(campo('Veículo'), 'v14');
  await escolher(campo('Tipo de serviço'), 'Pneus');
  await escolher(campo('Oficina'), 'Boldrini Pneus');
  await digitar(campo('Custo'), '1280,00');
  await digitar(campo('Descrição'), 'Dois pneus traseiros novos');
  await esperar(500);
  await salvar();
  await esperar(500);
  await mover(page.locator('tfoot'), 1200);
  await topoPagina();

  // 5. troca de óleo vencida, registrada pelo cartão do painel
  await clicar(menu('Painel'), 800);
  const cartao = page.locator('.oleo', { hasText: 'Aurindo' });
  await mover(cartao, 500);
  await clicar(cartao.getByRole('button', { name: 'Registrar troca de óleo' }), 600);
  await escolher(campo('Oficina'), 'Lubricenter');
  await digitar(campo('Custo'), '480,00');
  await digitar(campo('Hodômetro'), String(kmFinal('v11') + 35));
  await escolher(janela().locator('.grupo-oleo select'), 'Óleo 15W40');
  await clicar(janela().locator('label.marcar', { hasText: 'Filtro de ar' }), 300);
  await mover(janela().locator('.previa'), 1300);
  await salvar();
  await mover(page.locator('.oleo', { hasText: 'Aurindo' }), 1500);
  await topoPagina();

  // 6. veículos
  await clicar(menu('Veículos'), 1000);
  await mover(page.locator('a.veiculo', { hasText: 'Cleiton' }), 500);
  await clicar(page.locator('a.veiculo', { hasText: 'Ismael' }), 1000);
  await rolar(480);
  await clicar(page.getByRole('tab', { name: /Manutenções/ }), 1000);
  await topoPagina();
  await clicar(botao('Editar'), 1300);
  await clicar(botao('Cancelar', janela()), 500);
  await clicar(menu('Veículos'), 700);
  await clicar(botao('Novo veículo'), 1200);
  await clicar(botao('Cancelar', janela()), 500);

  // 7. relatórios
  await clicar(menu('Relatórios'), 1000);
  for (const c of (await page.locator('.colunas .col').all()).slice(-5)) await mover(c, 380);
  await clicar(page.locator('summary', { hasText: 'Ver em tabela' }).first(), 1200);
  await clicar(page.locator('summary', { hasText: 'Ver em tabela' }).first(), 400);
  await rolar(420);
  for (const b of (await page.locator('.barras .barra').all()).slice(0, 3)) await mover(b, 450);
  await rolar(500);
  await esperar(600);
  await rolar(700);
  await esperar(1200);
  await topoPagina();
  await escolher(filtro('Veículo'), 'v12');
  await esperar(1000);
  await escolher(filtro('Veículo'), '');
  await Promise.all([page.waitForEvent('download'), clicar(botao('Exportar para Excel'), 1100)]);

  // 8. conferir
  await clicar(menu('Conferir'), 1000);
  await mover(page.locator('.conferir').first(), 700);
  const consumo = page.locator('.conferir').filter({ hasText: 'Sprinter' }).filter({ has: page.getByRole('button', { name: 'Não completou o tanque' }) }).first();
  await clicar(consumo.getByRole('button', { name: 'Não completou o tanque' }), 1100);
  const hod = page.locator('.conferir', { hasText: 'hodômetro voltou' }).first();
  await clicar(hod.getByRole('button', { name: 'Corrigir' }), 700);
  await digitar(campo('Hodômetro'), String(hodometroCorreto));
  await esperar(600);
  await salvar();
  await esperar(800);
  await clicar(page.locator('.conferir', { hasText: 'tipo de óleo' }).first().getByRole('button', { name: 'Está certo' }), 1300);

  // 9. cadastros e ajustes
  await clicar(menu('Cadastros'), 1000);
  await mover(page.locator('section', { has: page.locator('h2', { hasText: 'Oficinas' }) }), 500);
  await clicar(page.getByRole('button', { name: 'Editar Óleo 15W40' }), 1300);
  await clicar(botao('Cancelar', janela()), 400);
  const alertas = page.locator('section', { has: page.locator('h2', { hasText: 'Alertas' }) });
  await mover(alertas.locator('.campo', { hasText: 'faltarem (km)' }).locator('input'), 700);
  await clicar(botao('Fazer cópia agora'), 1200);
  await Promise.all([page.waitForEvent('download'), clicar(botao('Exportar tudo para Excel'), 1100)]);

  // 10. volta ao painel
  await clicar(menu('Painel'), 1800);

  const video = page.video();
  await context.close();
  await browser.close();
  servidor.kill();
  mkdirSync(SAIDA, { recursive: true });
  const destino = join(SAIDA, 'frota-hidrotube-demo.webm');
  rmSync(destino, { force: true });
  const bruto = await video.path();
  if (!cortar(bruto, destino, corte)) renameSync(bruto, destino);
  rmSync(tmp, { recursive: true, force: true });
  if (erros.length) console.warn('Erros na página:', erros);
  console.log(`Vídeo: ${destino}`);
}

// Corta o começo em branco e recomprime (VP9 fica bem menor que o VP8 do Playwright). Usa o ffmpeg do Playwright.
function cortar(origem, destino, segundos) {
  const base = join(process.env.LOCALAPPDATA ?? join(process.env.HOME ?? '', '.cache'), 'ms-playwright');
  const pasta = existsSync(base) ? readdirSync(base).filter((d) => d.startsWith('ffmpeg')).sort().at(-1) : null;
  const exe = pasta && readdirSync(join(base, pasta)).find((n) => n.startsWith('ffmpeg'));
  if (!exe) return false;
  const r = spawnSync(join(base, pasta, exe), ['-v', 'error', '-y', '-ss', segundos.toFixed(2), '-i', origem,
    '-c:v', 'libvpx-vp9', '-crf', '28', '-b:v', '0', '-deadline', 'good', '-cpu-used', '4', '-row-mt', '1', destino], { stdio: 'inherit' });
  return r.status === 0;
}

main().catch((e) => { console.error(e); process.exit(1); });
