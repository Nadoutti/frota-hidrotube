// Troca de telas pelo endereço (#/painel, #/abastecimentos, #/veiculos/<id>...) e redesenho quando os dados mudam.
import { explicar } from './api.js';
import { paraConferir } from './calculos.js';
import * as cadastros from './cadastros.js';
import * as conferir from './conferir.js';
import { aoMudar, carregar, estado } from './estado.js';
import * as lanc from './lancamentos.js';
import * as painel from './painel.js';
import * as relatorios from './relatorios.js';
import { h, icone } from './ui.js';
import * as veiculos from './veiculos.js';

const app = (window.frota = { estado, pronto: false }); // exposto para os testes e para depurar
const conteudo = document.querySelector('#conteudo');
const nav = document.querySelector('#nav');

const MENU = [
  ['painel', 'Painel', 'painel'],
  ['abastecimentos', 'Abastecimentos', 'bomba'],
  ['manutencoes', 'Manutenções', 'chave'],
  ['veiculos', 'Veículos', 'caminhao'],
  ['relatorios', 'Relatórios', 'grafico'],
  ['conferir', 'Conferir', 'alerta'],
  null,
  ['cadastros', 'Cadastros e ajustes', 'lista'],
];

function rota() {
  const [caminho, busca = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const partes = caminho.split('/').filter(Boolean);
  return { pagina: partes[0] || 'painel', id: partes[1] ? decodeURIComponent(partes[1]) : null, params: new URLSearchParams(busca) };
}

const ir = (hash) => { location.hash = hash; };

/** Troca alguns filtros no endereço, mantendo os outros. */
function mudar(novos, { foco = null } = {}) {
  const { pagina, id, params } = rota();
  if (!('pagina' in novos)) params.delete('pagina'); // filtro novo: volta para a primeira página
  for (const [k, v] of Object.entries(novos)) { if (v && !(k === 'pagina' && Number(v) === 1)) params.set(k, v); else params.delete(k); }
  focoDepois = foco;
  history.replaceState(null, '', `#/${pagina}${id ? `/${id}` : ''}${params.size ? `?${params}` : ''}`);
  desenhar();
  if ('pagina' in novos) {
    // nova página: leva o começo da tabela para o topo da tela
    const alvo = conteudo.querySelector('.tabela-wrap, .conferir');
    if (alvo && alvo.getBoundingClientRect().top < 0) alvo.scrollIntoView({ block: 'start' });
  }
}

let focoDepois = null, ultimaPagina = null;

function desenharMenu(pagina) {
  const n = estado.dados ? paraConferir(estado.dados).length : 0;
  nav.replaceChildren(...MENU.map((m) => (m === null ? h('div', { class: 'sep' }) : h('a', {
    href: `#/${m[0]}`, 'aria-current': m[0] === pagina ? 'page' : null,
  }, icone(m[2]), m[1], m[0] === 'conferir' && n ? h('span', { class: 'contador', 'aria-label': `${n} para conferir` }, n) : null))));
  const s = document.querySelector('#servidor');
  s.hidden = estado.online;
  s.textContent = 'O servidor do app não está respondendo. Feche o app e abra de novo pelo atalho da Área de Trabalho.';
}

function desenhar() {
  const { pagina, id, params } = rota();
  desenharMenu(pagina);
  if (!estado.dados) {
    conteudo.replaceChildren(h('div', { class: 'pagina' }, h('p', { class: 'vazio' }, estado.online ? 'Carregando…' : 'Não consegui falar com o servidor do app. Feche esta janela e abra o app de novo pelo atalho.')));
    return;
  }
  const ctx = { ir, mudar };
  const paginas = {
    painel: () => painel.render(params, ctx),
    abastecimentos: () => lanc.abastecimentos(params, ctx),
    manutencoes: () => lanc.manutencoes(params, ctx),
    veiculos: () => (id ? veiculos.ficha(id, params, ctx) : veiculos.lista(params, ctx)),
    relatorios: () => relatorios.render(params, ctx),
    conferir: () => conferir.render(params, ctx),
    cadastros: () => cadastros.render(params, ctx),
  };
  const y = window.scrollY, mesma = ultimaPagina === `${pagina}/${id}`;
  let el;
  try {
    el = (paginas[pagina] ?? paginas.painel)();
  } catch (err) {
    console.error(err);
    el = h('div', { class: 'pagina' }, h('p', { class: 'vazio' }, 'Algo deu errado ao mostrar esta tela.'), h('pre', { class: 'mini' }, String(err?.stack ?? err)));
  }
  conteudo.replaceChildren(el);
  document.title = `${(MENU.find((m) => m?.[0] === pagina) ?? MENU[0])[1]} · Frota Hidrotube`;
  if (mesma) window.scrollTo(0, y);
  else { window.scrollTo(0, 0); conteudo.focus({ preventScroll: true }); }
  ultimaPagina = `${pagina}/${id}`;
  if (focoDepois === 'busca') {
    const b = conteudo.querySelector('input[type=search]');
    b?.focus();
    b?.setSelectionRange(b.value.length, b.value.length);
  }
  focoDepois = null;
}

window.addEventListener('hashchange', desenhar);
aoMudar(desenhar);

// Ao voltar para a janela, relê do disco (outra janela pode ter mudado algo)
let relendo = false;
window.addEventListener('focus', async () => {
  if (relendo || document.querySelector('dialog[open]')) return;
  relendo = true;
  try { await carregar(); } catch { /* segue com o que tem */ } finally { relendo = false; }
});

(async () => {
  desenhar();
  try { await carregar(); } catch (err) { conteudo.replaceChildren(h('p', { class: 'vazio' }, explicar(err))); }
  app.pronto = true;
})();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
