// Listas de abastecimentos e de manutenções, com filtros.
import { OLEO, paraConferir, todosTrechos } from './calculos.js';
import { estado, itensLista, nomeVeiculo } from './estado.js';
import { barraFiltros, dentro, lerFiltros } from './filtros.js';
import { data as fmtData, moeda, numero, plural } from './formato.js';
import { botaoNovaManutencao, botaoNovoAbastecimento, formAbastecimento, formManutencao } from './formularios.js';
import { barraPaginas, paginar } from './paginacao.js';
import { h, icone, selecao } from './ui.js';

const semAcento = (s) => (s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const casa = (busca, ...campos) => !busca || campos.some((c) => semAcento(c).includes(semAcento(busca)));
const marcaConferir = () => h('span', { class: 'marca-aviso', title: 'Veja em "Conferir"' }, icone('alerta'), 'conferir');

export function abastecimentos(params, { mudar }) {
  const d = estado.dados, f = lerFiltros(params, 'este-ano');
  const t = todosTrechos(d.abastecimentos);
  const suspeitos = new Set(paraConferir(d).map((x) => x.id));
  const lista = d.abastecimentos.filter(dentro(f))
    .filter((a) => casa(f.busca, a.posto, a.obs, nomeVeiculo(a.veiculo)))
    .sort((a, b) => b.data.localeCompare(a.data) || b.hodometro - a.hodometro);
  const total = lista.reduce((s, a) => s + a.valor, 0), litros = lista.reduce((s, a) => s + a.litros, 0);
  const kmTotal = lista.reduce((s, a) => s + Math.max(0, t.get(a.id)?.km ?? 0), 0);
  const pag = paginar(lista, params);

  return h('div', { class: 'pagina' },
    h('div', { class: 'topo' }, h('h1', {}, 'Abastecimentos'), h('div', { class: 'acoes' }, botaoNovoAbastecimento({ veiculo: f.veiculo || null }))),
    barraFiltros(f, mudar, { busca: true }),
    h('p', { class: 'sub' }, `${plural(lista.length, 'abastecimento', 'abastecimentos')} · ${moeda(total)} · ${numero(litros, 0)} litros · ${numero(kmTotal)} km rodados${litros ? ` · preço médio ${moeda(total / litros)}/L` : ''}`),
    lista.length ? h('div', { class: 'tabela-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ...['Data', 'Veículo', 'Posto', 'Litros', 'R$/L', 'Valor', 'Hodômetro', 'Km rodados', 'Km/L', ''].map((c, i) => h('th', { class: i >= 3 && i <= 8 ? 'n' : '' }, c)))),
      h('tbody', {}, ...pag.itens.map((a) => {
        const tr = t.get(a.id);
        return h('tr', { class: 'clicavel', onclick: () => formAbastecimento(a) },
          h('td', { class: 'num' }, fmtData(a.data)),
          h('td', {}, nomeVeiculo(a.veiculo)),
          h('td', {}, a.posto),
          h('td', { class: 'n' }, numero(a.litros, 2)),
          h('td', { class: 'n' }, numero(a.precoLitro, 2)),
          h('td', { class: 'n' }, moeda(a.valor)),
          h('td', { class: 'n' }, numero(a.hodometro)),
          h('td', { class: 'n' }, tr?.km === null || tr?.km === undefined ? '—' : numero(tr.km)),
          h('td', { class: 'n' }, tr?.trecho ? numero(tr.trecho.kmL, 1) : a.tanqueCheio ? '—' : h('span', { class: 'mini', title: 'Não completou o tanque' }, 'parcial')),
          h('td', {}, suspeitos.has(a.id) ? marcaConferir() : null));
      })))) : h('p', { class: 'vazio' }, 'Nenhum abastecimento no período.'),
    barraPaginas(pag, (n) => mudar({ pagina: String(n) }), () => mudar({}), { nome: 'abastecimentos' }));
}

export function manutencoes(params, { mudar }) {
  const d = estado.dados, f = lerFiltros(params, 'este-ano'), servico = params.get('servico') || '';
  const suspeitos = new Set(paraConferir(d).map((x) => x.id));
  const lista = d.manutencoes.filter(dentro(f)).filter((m) => !servico || m.servico === servico)
    .filter((m) => casa(f.busca, m.descricao, m.oficina, m.servico, m.obs, nomeVeiculo(m.veiculo)))
    .sort((a, b) => b.data.localeCompare(a.data) || (b.hodometro ?? 0) - (a.hodometro ?? 0));
  const total = lista.reduce((s, m) => s + (m.custo || 0), 0);
  const pag = paginar(lista, params);
  const servicos = [...new Set([...itensLista('servico', { todos: true }).map((l) => l.nome), ...d.manutencoes.map((m) => m.servico)])].filter(Boolean).sort();
  const selServ = selecao([['', 'Todos'], ...servicos.map((s) => [s, s])], servico);
  selServ.addEventListener('change', () => mudar({ servico: selServ.value }));

  return h('div', { class: 'pagina' },
    h('div', { class: 'topo' }, h('h1', {}, 'Manutenções'), h('div', { class: 'acoes' }, botaoNovaManutencao({ veiculo: f.veiculo || null }))),
    barraFiltros(f, mudar, { busca: true, extra: [h('label', {}, 'Tipo de serviço', selServ)] }),
    h('p', { class: 'sub' }, `${plural(lista.length, 'manutenção', 'manutenções')} · ${moeda(total)}`),
    lista.length ? h('div', { class: 'tabela-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ...['Data', 'Veículo', 'Serviço', 'Oficina', 'Descrição', 'Hodômetro', 'Custo', ''].map((c, i) => h('th', { class: i === 5 || i === 6 ? 'n' : '' }, c)))),
      h('tbody', {}, ...pag.itens.map((m) => h('tr', { class: 'clicavel', onclick: () => formManutencao(m) },
        h('td', { class: 'num' }, fmtData(m.data)),
        h('td', {}, nomeVeiculo(m.veiculo)),
        h('td', {}, m.servico === OLEO ? h('b', {}, m.servico) : m.servico, m.oleo ? h('div', { class: 'mini' }, m.oleo) : null),
        h('td', {}, m.oficina || '—'),
        h('td', {}, h('div', { class: 'desc' }, m.descricao || '')),
        h('td', { class: 'n' }, m.hodometro ? numero(m.hodometro) : '—'),
        h('td', { class: 'n' }, moeda(m.custo)),
        h('td', {}, suspeitos.has(m.id) ? marcaConferir() : null)))),
      h('tfoot', {}, h('tr', {}, h('td', { colspan: 6 }, pag.paginas > 1 ? 'Total do período (todas as páginas)' : 'Total'), h('td', { class: 'n' }, moeda(total)), h('td', {})))))
      : h('p', { class: 'vazio' }, 'Nenhuma manutenção no período.'),
    barraPaginas(pag, (n) => mudar({ pagina: String(n) }), () => mudar({}), { nome: 'manutenções' }));
}
