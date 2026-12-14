// Veículos: lista e ficha de cada um.
import { OLEO, consumo, doVeiculo, gastoPorMes, kmAtual, resumoPorVeiculo, statusOleo, todosTrechos } from './calculos.js';
import { estado, nomeVeiculo, ordenarVeiculos, veiculo } from './estado.js';
import { intervalo } from './filtros.js';
import { data as fmtData, hoje, km as fmtKm, mes, moeda, numero } from './formato.js';
import { formAbastecimento, formManutencao, formVeiculo } from './formularios.js';
import { SERIES, colunas } from './graficos.js';
import { cartaoOleo } from './painel.js';
import { barraPaginas, paginar } from './paginacao.js';
import { botao, h, icone, situacao } from './ui.js';

export function lista() {
  const d = estado.dados, dia = hoje(), ano = intervalo('este-ano', dia);
  const resumo = new Map(resumoPorVeiculo(d, ano).map((r) => [r.veiculo.id, r]));
  const vs = ordenarVeiculos(d.veiculos).sort((a, b) => (a.ativo === false) - (b.ativo === false));
  return h('div', { class: 'pagina' },
    h('div', { class: 'topo' }, h('h1', {}, 'Veículos'), h('div', { class: 'acoes' }, botao('Novo veículo', { ico: 'mais', classe: 'primario', onclick: () => formVeiculo() }))),
    vs.length ? h('div', { class: 'grade', style: { gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' } }, ...vs.map((v) => {
      const s = statusOleo(v.id, d, dia), r = resumo.get(v.id), kmL = consumo(d.abastecimentos, v.id);
      const ult = doVeiculo(d.abastecimentos, v.id).at(-1);
      return h('a', { class: `cartao veiculo${v.ativo === false ? ' inativo' : ''}`, href: `#/veiculos/${v.id}` },
        h('div', { class: 'linha1' },
          h('div', {}, h('div', { class: 'nome' }, nomeVeiculo(v.id, { placa: false })), h('div', { class: 'mini' }, h('span', { class: 'placa' }, v.placa), ` · ${[v.fabricante, v.ano].filter(Boolean).join(' · ')}`)),
          v.ativo === false ? h('span', { class: 'situacao sem-registro' }, 'Fora de uso') : situacao(s.status)),
        h('div', { class: 'dados' },
          h('div', {}, 'Km atual', h('b', {}, fmtKm(kmAtual(v.id, d.abastecimentos, d.manutencoes)) || '—')),
          h('div', {}, 'Consumo médio', h('b', {}, kmL ? `${numero(kmL, 1)} km/L` : '—')),
          h('div', {}, 'Gasto no ano', h('b', {}, moeda(r?.total ?? 0))),
          h('div', {}, 'Último abastecimento', h('b', {}, ult ? fmtData(ult.data) : '—'))));
    })) : h('p', { class: 'vazio' }, 'Nenhum veículo cadastrado.'));
}

export function ficha(id, params, { ir, mudar }) {
  const d = estado.dados, v = veiculo(id), dia = hoje();
  if (!v) return h('div', { class: 'pagina' }, h('a', { class: 'voltar', href: '#/veiculos' }, icone('voltar'), 'Veículos'), h('p', { class: 'vazio' }, 'Veículo não encontrado.'));
  const aba = params.get('aba') || 'abastecimentos';
  const ano = intervalo('este-ano', dia), doze = intervalo('12-meses', dia);
  const [r] = resumoPorVeiculo({ ...d, veiculos: [v] }, ano);
  const s = statusOleo(id, d, dia);
  const t = todosTrechos(d.abastecimentos);
  const abs = doVeiculo(d.abastecimentos, id).reverse();
  const mans = d.manutencoes.filter((m) => m.veiculo === id).sort((a, b) => b.data.localeCompare(a.data));
  const meses = gastoPorMes(d, { ...doze, veiculo: id });
  const kmL = consumo(d.abastecimentos, id), kmL3 = consumo(d.abastecimentos, id, intervalo('3-meses', dia));
  const pagAbs = paginar(abs, params), pagMans = paginar(mans, params);

  const tabAbs = h('div', { class: 'tabela-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ...['Data', 'Posto', 'Litros', 'Valor', 'Hodômetro', 'Km rodados', 'Km/L'].map((c, i) => h('th', { class: i >= 2 ? 'n' : '' }, c)))),
    h('tbody', {}, ...pagAbs.itens.map((a) => {
      const tr = t.get(a.id);
      return h('tr', { class: 'clicavel', onclick: () => formAbastecimento(a) },
        h('td', { class: 'num' }, fmtData(a.data)), h('td', {}, a.posto), h('td', { class: 'n' }, numero(a.litros, 2)),
        h('td', { class: 'n' }, moeda(a.valor)), h('td', { class: 'n' }, numero(a.hodometro)),
        h('td', { class: 'n' }, tr?.km ?? '—'), h('td', { class: 'n' }, tr?.trecho ? numero(tr.trecho.kmL, 1) : a.tanqueCheio ? '—' : 'parcial'));
    }))));
  const tabMans = h('div', { class: 'tabela-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ...['Data', 'Serviço', 'Oficina', 'Descrição', 'Hodômetro', 'Custo'].map((c, i) => h('th', { class: i >= 4 ? 'n' : '' }, c)))),
    h('tbody', {}, ...pagMans.itens.map((m) => h('tr', { class: 'clicavel', onclick: () => formManutencao(m) },
      h('td', { class: 'num' }, fmtData(m.data)), h('td', {}, m.servico === OLEO ? h('b', {}, m.servico) : m.servico), h('td', {}, m.oficina || '—'),
      h('td', {}, h('div', { class: 'desc' }, m.descricao || '')), h('td', { class: 'n' }, m.hodometro ? numero(m.hodometro) : '—'), h('td', { class: 'n' }, moeda(m.custo)))))));
  const total = aba === 'abastecimentos' ? abs.length : mans.length;

  return h('div', { class: 'pagina' },
    h('a', { class: 'voltar', href: '#/veiculos' }, icone('voltar'), 'Veículos'),
    h('div', { class: 'topo' },
      h('h1', {}, nomeVeiculo(id, { placa: false }), h('small', {}, [v.placa, v.fabricante, v.ano, v.tipo, v.combustivel].filter(Boolean).join(' · ') + (v.ativo === false ? ' · fora de uso' : ''))),
      h('div', { class: 'acoes' },
        botao('Editar', { ico: 'lapis', onclick: () => formVeiculo(v, { depoisDeApagar: () => ir('#/veiculos') }) }),
        botao('Abastecimento', { ico: 'mais', classe: 'primario', onclick: () => formAbastecimento(null, { veiculo: id }) }),
        botao('Manutenção', { ico: 'mais', classe: 'primario', onclick: () => formManutencao(null, { veiculo: id }) }))),
    v.obs ? h('p', { class: 'sub' }, v.obs) : null,
    h('div', { class: 'grade g2' },
      cartaoOleo(v, s, d.config),
      h('div', { class: 'cartao' }, h('div', { class: 'ficha' },
        h('div', {}, h('span', {}, 'Km atual'), h('b', {}, fmtKm(s.kmAtual) || '—')),
        h('div', {}, h('span', {}, 'Consumo médio'), h('b', {}, kmL ? `${numero(kmL, 1)} km/L` : '—')),
        h('div', {}, h('span', {}, 'Consumo (3 meses)'), h('b', {}, kmL3 ? `${numero(kmL3, 1)} km/L` : '—')),
        h('div', {}, h('span', {}, 'Combustível no ano'), h('b', {}, moeda(r.combustivel))),
        h('div', {}, h('span', {}, 'Manutenção no ano'), h('b', {}, moeda(r.manutencao))),
        h('div', {}, h('span', {}, 'Custo por km no ano'), h('b', {}, r.custoKm ? moeda(r.custoKm) : '—'))))),
    h('section', { class: 'secao cartao' },
      h('h2', {}, 'Gasto por mês'), h('p', { class: 'sub' }, 'Últimos 12 meses'),
      colunas({ categorias: meses.map((m) => ({ rotulo: mes(m.mes), valores: [m.combustivel, m.manutencao] })), series: [SERIES.combustivel, SERIES.manutencao], fmt: moeda })),
    h('section', { class: 'secao' },
      h('div', { class: 'abas', role: 'tablist' },
        h('button', { role: 'tab', 'aria-selected': String(aba === 'abastecimentos'), onclick: () => ir(`#/veiculos/${id}?aba=abastecimentos`) }, `Abastecimentos (${abs.length})`),
        h('button', { role: 'tab', 'aria-selected': String(aba === 'manutencoes'), onclick: () => ir(`#/veiculos/${id}?aba=manutencoes`) }, `Manutenções (${mans.length})`)),
      total ? (aba === 'abastecimentos' ? tabAbs : tabMans) : h('p', { class: 'vazio' }, 'Nada lançado ainda.'),
      total ? barraPaginas(aba === 'abastecimentos' ? pagAbs : pagMans, (n) => mudar({ pagina: String(n) }), () => mudar({}),
        { nome: aba === 'abastecimentos' ? 'abastecimentos' : 'manutenções' }) : null));
}
