// Relatórios: gastos por mês, por veículo e por serviço, consumo e custo por km.
import { gastoPorMes, gastoPorServico, resumoPorVeiculo } from './calculos.js';
import { estado, nomeVeiculo, ordenarVeiculos } from './estado.js';
import { barraFiltros, lerFiltros } from './filtros.js';
import { mes, moeda, numero } from './formato.js';
import { exportarExcel } from './excel.js';
import { SERIES, barras, colunas } from './graficos.js';
import { botao, h } from './ui.js';

const UM = { nome: 'Valor', cor: 'var(--serie-1)' };

export function render(params, { mudar }) {
  const d = estado.dados, f = lerFiltros(params, 'este-ano');
  const vs = ordenarVeiculos(d.veiculos).filter((v) => !f.veiculo || v.id === f.veiculo);
  const resumo = resumoPorVeiculo({ ...d, veiculos: vs }, f).filter((r) => r.total > 0 || r.veiculo.ativo !== false);
  const meses = gastoPorMes(d, f), servicos = gastoPorServico(d, f);
  const tot = resumo.reduce((t, r) => ({ comb: t.comb + r.combustivel, man: t.man + r.manutencao, km: t.km + r.kmRodados, l: t.l + r.litros }), { comb: 0, man: 0, km: 0, l: 0 });
  const nome = (r) => nomeVeiculo(r.veiculo.id, { placa: false });

  return h('div', { class: 'pagina' },
    h('div', { class: 'topo' }, h('h1', {}, 'Relatórios'),
      h('div', { class: 'acoes' }, botao('Exportar para Excel', { ico: 'baixar', onclick: () => exportarExcel(f) }))),
    barraFiltros(f, mudar),

    h('div', { class: 'grade g4' },
      ...[['Total gasto', moeda(tot.comb + tot.man)], ['Combustível', moeda(tot.comb)], ['Manutenção', moeda(tot.man)],
        ['Custo por km', tot.km ? moeda((tot.comb + tot.man) / tot.km) : '—']]
        .map(([r, v]) => h('div', { class: 'cartao stat' }, h('div', { class: 'rot' }, r), h('div', { class: 'val' }, v)))),

    h('section', { class: 'secao cartao' },
      h('h2', {}, 'Gasto por mês'),
      colunas({ categorias: meses.map((m) => ({ rotulo: mes(m.mes), valores: [m.combustivel, m.manutencao] })), series: [SERIES.combustivel, SERIES.manutencao], fmt: moeda })),

    h('div', { class: 'grade g2 secao' },
      h('section', { class: 'cartao' },
        h('h2', {}, 'Gasto por veículo'),
        barras({ linhas: [...resumo].sort((a, b) => b.total - a.total).map((r) => ({ rotulo: nome(r), titulo: `${nome(r)} (${r.veiculo.placa})`, valores: [r.combustivel, r.manutencao] })),
          series: [SERIES.combustivel, SERIES.manutencao], fmt: moeda })),
      h('section', { class: 'cartao' },
        h('h2', {}, 'Manutenção por tipo de serviço'),
        barras({ linhas: servicos.map((s) => ({ rotulo: s.servico, titulo: `${s.servico} (${s.vezes}×)`, valores: [s.total] })), series: [UM], fmt: moeda }))),

    h('div', { class: 'grade g2 secao' },
      h('section', { class: 'cartao' },
        h('h2', {}, 'Consumo médio'),
        h('p', { class: 'sub' }, 'Km por litro, de tanque cheio a tanque cheio. Compare cada veículo com ele mesmo: caminhão e carro gastam diferente.'),
        barras({ linhas: [...resumo].filter((r) => r.kmL).sort((a, b) => b.kmL - a.kmL).map((r) => ({ rotulo: nome(r), valores: [r.kmL] })),
          series: [{ nome: 'Km/L', cor: 'var(--serie-1)' }], fmt: (v) => `${numero(v, 1)} km/L` })),
      h('section', { class: 'cartao' },
        h('h2', {}, 'Custo por km'),
        h('p', { class: 'sub' }, 'Combustível mais manutenção, dividido pelos km rodados no período.'),
        barras({ linhas: [...resumo].filter((r) => r.custoKm).sort((a, b) => b.custoKm - a.custoKm).map((r) => ({ rotulo: nome(r), valores: [r.custoKm] })),
          series: [{ nome: 'R$/km', cor: 'var(--serie-1)' }], fmt: (v) => `${moeda(v)}/km` }))),

    h('section', { class: 'secao' },
      h('h2', {}, 'Resumo por veículo'),
      h('div', { class: 'tabela-wrap', style: { marginTop: '10px' } }, h('table', {},
        h('thead', {}, h('tr', {}, ...['Veículo', 'Combustível', 'Manutenção', 'Total', 'Km rodados', 'Litros', 'Km/L', 'R$/L', 'R$/km'].map((c, i) => h('th', { class: i ? 'n' : '' }, c)))),
        h('tbody', {}, ...resumo.map((r) => h('tr', { class: 'clicavel', onclick: () => { location.hash = `#/veiculos/${r.veiculo.id}`; } },
          h('td', {}, nome(r), h('div', { class: 'mini placa' }, r.veiculo.placa)),
          h('td', { class: 'n' }, moeda(r.combustivel)), h('td', { class: 'n' }, moeda(r.manutencao)), h('td', { class: 'n' }, h('b', {}, moeda(r.total))),
          h('td', { class: 'n' }, numero(r.kmRodados)), h('td', { class: 'n' }, numero(r.litros, 0)),
          h('td', { class: 'n' }, r.kmL ? numero(r.kmL, 1) : '—'), h('td', { class: 'n' }, r.precoMedio ? numero(r.precoMedio, 2) : '—'),
          h('td', { class: 'n' }, r.custoKm ? numero(r.custoKm, 2) : '—')))),
        h('tfoot', {}, h('tr', {}, h('td', {}, 'Total'), h('td', { class: 'n' }, moeda(tot.comb)), h('td', { class: 'n' }, moeda(tot.man)),
          h('td', { class: 'n' }, moeda(tot.comb + tot.man)), h('td', { class: 'n' }, numero(tot.km)), h('td', { class: 'n' }, numero(tot.l, 0)),
          h('td', {}), h('td', { class: 'n' }, tot.l ? numero(tot.comb / tot.l, 2) : '—'), h('td', { class: 'n' }, tot.km ? numero((tot.comb + tot.man) / tot.km, 2) : '—')))))));
}
