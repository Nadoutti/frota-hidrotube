// Paginação das tabelas. A página fica no endereço (?pagina=2); o tamanho da página fica guardado no navegador.
import { numero } from './formato.js';
import { h, icone, selecao } from './ui.js';

const TAMANHOS = [25, 50, 100];
const CHAVE = 'frota:porPagina';

export function porPagina() {
  const n = Number(localStorage.getItem(CHAVE));
  return TAMANHOS.includes(n) ? n : TAMANHOS[0];
}

/** Corta a lista na página pedida em params ('pagina'). */
export function paginar(lista, params, tamanho = porPagina()) {
  const total = lista.length, paginas = Math.max(1, Math.ceil(total / tamanho));
  const pagina = Math.min(paginas, Math.max(1, Number.parseInt(params.get('pagina'), 10) || 1));
  const ini = (pagina - 1) * tamanho;
  return { itens: lista.slice(ini, ini + tamanho), pagina, paginas, total, de: total ? ini + 1 : 0, ate: Math.min(total, ini + tamanho) };
}

/** Números a mostrar: 1 … 4 5 6 … 20 */
export function numerosPagina(pagina, paginas) {
  const set = new Set([1, paginas, pagina - 1, pagina, pagina + 1].filter((n) => n >= 1 && n <= paginas));
  const ns = [...set].sort((a, b) => a - b), out = [];
  ns.forEach((n, i) => {
    if (i && n - ns[i - 1] === 2) out.push(n - 1);
    else if (i && n - ns[i - 1] > 2) out.push(null);
    out.push(n);
  });
  return out;
}

/**
 * Barra de paginação. ir(n) troca de página; mudouTamanho() redesenha depois de trocar o tamanho.
 * Não aparece se a lista inteira cabe numa página e o tamanho é o menor.
 */
export function barraPaginas(p, ir, mudouTamanho, { nome = 'itens' } = {}) {
  if (p.total <= TAMANHOS[0]) return null;
  const tam = selecao(TAMANHOS.map((n) => [String(n), `${n} por página`]), String(porPagina()), { 'aria-label': 'Itens por página' });
  tam.addEventListener('change', () => { localStorage.setItem(CHAVE, tam.value); mudouTamanho(); });
  const btn = (texto, n, props = {}) => h('button', { type: 'button', class: 'btn peq', disabled: n === null || n < 1 || n > p.paginas, onclick: () => ir(n), ...props }, texto);
  return h('nav', { class: 'paginas', 'aria-label': 'Páginas' },
    h('span', { class: 'mini' }, `Mostrando ${numero(p.de)}–${numero(p.ate)} de ${numero(p.total)} ${nome}`),
    h('div', { class: 'botoes-pagina' },
      btn([icone('voltar'), 'Anterior'], p.pagina - 1),
      ...numerosPagina(p.pagina, p.paginas).map((n) => (n === null ? h('span', { class: 'reticencias' }, '…')
        : btn(String(n), n, { 'aria-current': n === p.pagina ? 'page' : null, 'aria-label': `Página ${n}`, class: `btn peq num${n === p.pagina ? ' atual' : ''}` }))),
      btn(['Próxima', icone('avancar')], p.pagina + 1)),
    tam);
}
