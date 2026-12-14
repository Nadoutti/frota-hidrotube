// Filtros de período e veículo, guardados no endereço (#/pagina?de=...&ate=...&veiculo=...).
import { ordenarVeiculos, estado, nomeVeiculo } from './estado.js';
import { hoje, somarMeses } from './formato.js';
import { h, selecao } from './ui.js';

export const PERIODOS = [
  ['este-mes', 'Este mês'], ['mes-passado', 'Mês passado'], ['3-meses', 'Últimos 3 meses'], ['12-meses', 'Últimos 12 meses'],
  ['este-ano', 'Este ano'], ['ano-passado', 'Ano passado'], ['tudo', 'Tudo'], ['personalizado', 'Escolher datas…'],
];

/** Período pré-definido → { de, ate } (inclusive). */
export function intervalo(periodo, dia = hoje()) {
  const ano = dia.slice(0, 4), mes1 = `${dia.slice(0, 7)}-01`;
  const fimMes = (iso) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7), 0)).toISOString().slice(0, 10);
  switch (periodo) {
    case 'este-mes': return { de: mes1, ate: dia };
    case 'mes-passado': { const de = somarMeses(mes1, -1); return { de, ate: fimMes(de) }; }
    case '3-meses': return { de: somarMeses(mes1, -2), ate: dia };
    case '12-meses': return { de: somarMeses(mes1, -11), ate: dia };
    case 'este-ano': return { de: `${ano}-01-01`, ate: dia };
    case 'ano-passado': return { de: `${+ano - 1}-01-01`, ate: `${+ano - 1}-12-31` };
    default: return { de: '', ate: '' };
  }
}

/** Lê os filtros do endereço. */
export function lerFiltros(params, padrao = 'tudo') {
  const periodo = params.get('periodo') || padrao;
  const base = periodo === 'personalizado' ? { de: params.get('de') || '', ate: params.get('ate') || '' } : intervalo(periodo);
  return { periodo, ...base, veiculo: params.get('veiculo') || '', busca: params.get('busca') || '' };
}

/** Linha de filtros. mudar(novos) troca o endereço. */
export function barraFiltros(f, mudar, { veiculo = true, busca = false, extra = [] } = {}) {
  const per = selecao(PERIODOS, f.periodo);
  per.addEventListener('change', () => mudar({ periodo: per.value, de: f.de, ate: f.ate }));
  const itens = [h('label', {}, 'Período', per)];
  if (f.periodo === 'personalizado') {
    const de = h('input', { type: 'date', value: f.de }), ate = h('input', { type: 'date', value: f.ate });
    de.addEventListener('change', () => mudar({ de: de.value }));
    ate.addEventListener('change', () => mudar({ ate: ate.value }));
    itens.push(h('label', {}, 'De', de), h('label', {}, 'Até', ate));
  }
  if (veiculo) {
    const vs = ordenarVeiculos(estado.dados.veiculos);
    const sel = selecao([['', 'Todos os veículos'], ...vs.map((v) => [v.id, nomeVeiculo(v.id)])], f.veiculo);
    sel.addEventListener('change', () => mudar({ veiculo: sel.value }));
    itens.push(h('label', {}, 'Veículo', sel));
  }
  if (busca) {
    const b = h('input', { type: 'search', value: f.busca, placeholder: 'Procurar…' });
    let t;
    b.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => mudar({ busca: b.value }, { foco: 'busca' }), 300); });
    itens.push(h('label', { class: 'busca' }, 'Procurar', b));
  }
  return h('div', { class: 'filtros' }, ...itens, ...extra);
}

export const dentro = (f) => (x) => (!f.de || x.data >= f.de) && (!f.ate || x.data <= f.ate) && (!f.veiculo || x.veiculo === f.veiculo);
