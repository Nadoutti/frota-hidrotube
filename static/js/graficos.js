// Gráficos em HTML/CSS: colunas empilhadas por mês e barras horizontais.
// Regras: barras finas (até 24px), ponta arredondada de 4px, 2px entre segmentos, uma legenda
// quando há duas séries, dica ao passar o mouse ou focar, e sempre uma tabela com os mesmos números.
import { h } from './ui.js';

export const SERIES = { combustivel: { nome: 'Combustível', cor: 'var(--serie-1)' }, manutencao: { nome: 'Manutenção', cor: 'var(--serie-2)' } };

const dica = () => document.querySelector('#dica');

function mostrarDica(e, titulo, linhas) {
  const d = dica();
  d.replaceChildren(h('div', { class: 't' }, titulo),
    ...linhas.map(([cor, nome, valor]) => h('div', { class: 'l' }, cor ? h('i', { style: { background: cor } }) : null, h('b', {}, valor), h('span', {}, nome))));
  d.hidden = false;
  const r = e.type === 'focus' ? e.target.getBoundingClientRect() : null;
  const x = r ? r.left + r.width / 2 : e.clientX, y = r ? r.top : e.clientY;
  const { width, height } = d.getBoundingClientRect();
  d.style.left = `${Math.min(window.innerWidth - width - 8, Math.max(8, x + 14))}px`;
  d.style.top = `${Math.max(8, y - height - 12)}px`;
}
const esconderDica = () => { dica().hidden = true; };

function comDica(el, titulo, linhas) {
  el.tabIndex = 0;
  el.setAttribute('aria-label', `${titulo}: ${linhas.map(([, n, v]) => `${n} ${v}`).join(', ')}`);
  el.addEventListener('pointermove', (e) => mostrarDica(e, titulo, linhas));
  el.addEventListener('focus', (e) => mostrarDica(e, titulo, linhas));
  el.addEventListener('pointerleave', esconderDica);
  el.addEventListener('blur', esconderDica);
  return el;
}

const legenda = (series) => (series.length < 2 ? null
  : h('div', { class: 'legenda' }, ...series.map((s) => h('span', {}, h('i', { style: { background: s.cor } }), s.nome))));

/** Um número "redondo" para o topo do eixo. */
function topo(max) {
  if (max <= 0) return { topo: 1, passo: 1 };
  const bruto = max / 4, mag = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= bruto);
  return { topo: passo * Math.ceil(max / passo), passo };
}

function compacto(v) {
  if (v >= 1e6) return `${(v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  if (v >= 1e4) return `${(v / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} mil`;
  return v.toLocaleString('pt-BR');
}

function tabela(cabecalho, linhas) {
  return h('details', { class: 'tabela-grafico' }, h('summary', {}, 'Ver em tabela'),
    h('div', { class: 'tabela-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ...cabecalho.map((c, i) => h('th', { class: i ? 'n' : '' }, c)))),
      h('tbody', {}, ...linhas.map((l) => h('tr', {}, ...l.map((c, i) => h('td', { class: i ? 'n' : '' }, c))))))));
}

/**
 * Colunas empilhadas.
 * categorias: [{ rotulo, titulo, valores: [n por série] }]; series: [{ nome, cor }]; fmt: n → texto
 */
export function colunas({ categorias, series, fmt }) {
  if (!categorias.length) return h('p', { class: 'vazio' }, 'Nada no período.');
  const max = Math.max(...categorias.map((c) => c.valores.reduce((s, v) => s + v, 0)));
  const { topo: t, passo } = topo(max);
  const grades = [];
  for (let v = 0; v <= t + 1e-9; v += passo) grades.push(h('div', { class: 'grade-y', style: { bottom: `${(v / t) * 100}%` } }, h('span', {}, compacto(v))));
  const cols = categorias.map((c) => {
    const total = c.valores.reduce((s, v) => s + v, 0);
    const pilha = h('div', { class: 'pilha', style: { height: `${(total / t) * 100}%` } },
      ...c.valores.map((v, i) => (v > 0 ? h('div', { class: 'seg', style: { flex: `${v} 0 0`, background: series[i].cor, minHeight: '2px' } }) : null)));
    const linhas = c.valores.map((v, i) => [series[i].cor, series[i].nome, fmt(v)]);
    if (series.length > 1) linhas.push([null, 'Total', fmt(total)]);
    return comDica(h('div', { class: 'col' }, pilha), c.titulo ?? c.rotulo, linhas);
  });
  return h('div', { class: 'grafico' },
    legenda(series),
    h('div', { class: 'colunas' }, ...grades, h('div', { class: 'cols' }, ...cols)),
    h('div', { class: 'eixo-x' }, ...categorias.map((c) => h('span', {}, c.rotulo))),
    tabela(['', ...series.map((s) => s.nome), ...(series.length > 1 ? ['Total'] : [])],
      categorias.map((c) => [c.titulo ?? c.rotulo, ...c.valores.map(fmt), ...(series.length > 1 ? [fmt(c.valores.reduce((s, v) => s + v, 0))] : [])])));
}

/**
 * Barras horizontais (empilhadas se houver mais de uma série).
 * linhas: [{ rotulo, titulo?, valores: [n por série] }]; series: [{ nome, cor }]; fmt: n → texto
 */
export function barras({ linhas, series, fmt, fmtTotal = fmt }) {
  const validas = linhas.filter((l) => l.valores.some((v) => v > 0));
  if (!validas.length) return h('p', { class: 'vazio' }, 'Nada no período.');
  const max = Math.max(...validas.map((l) => l.valores.reduce((s, v) => s + v, 0)));
  return h('div', { class: 'grafico' },
    legenda(series),
    h('div', { class: 'barras' }, ...validas.flatMap((l) => {
      const total = l.valores.reduce((s, v) => s + v, 0);
      const dicaLinhas = l.valores.map((v, i) => [series[i].cor, series[i].nome, fmt(v)]);
      if (series.length > 1) dicaLinhas.push([null, 'Total', fmtTotal(total)]);
      const barra = comDica(h('div', { class: 'barra', style: { width: `max(3px, calc((100% - 130px) * ${total / max}))` } },
        ...l.valores.map((v, i) => (v > 0 ? h('div', { class: 'seg', style: { flex: `${v} 0 0`, background: series[i].cor, minWidth: '2px' } }) : null))),
      l.titulo ?? l.rotulo, dicaLinhas);
      return [h('div', { class: 'rot', title: l.titulo ?? l.rotulo }, l.rotulo), h('div', { class: 'trilho' }, barra, h('span', { class: 'valor' }, fmtTotal(total)))];
    })),
    tabela(['', ...series.map((s) => s.nome), ...(series.length > 1 ? ['Total'] : [])],
      validas.map((l) => [l.titulo ?? l.rotulo, ...l.valores.map(fmt), ...(series.length > 1 ? [fmtTotal(l.valores.reduce((s, v) => s + v, 0))] : [])])));
}
