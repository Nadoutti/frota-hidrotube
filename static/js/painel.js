// Página inicial: trocas de óleo, gastos do mês e o que precisa de atenção.
import { OLEO, paraConferir, resumoPorVeiculo, statusOleo } from './calculos.js';
import { estado, nomeVeiculo, veiculosAtivos } from './estado.js';
import { intervalo } from './filtros.js';
import { data as fmtData, hoje, km as fmtKm, moeda, numero, plural } from './formato.js';
import { botaoNovaManutencao, botaoNovoAbastecimento, formAbastecimento, formManutencao } from './formularios.js';
import { botao, h, icone, situacao } from './ui.js';

const ORDEM = { vencido: 0, proximo: 1, 'sem-registro': 2, 'em-dia': 3 };

/** Frases da troca de óleo: [principal, detalhe]. */
export function frasesOleo(s, config) {
  if (s.status === 'sem-registro') return ['Nenhuma troca registrada', 'Registre a última troca para o app avisar a próxima.'];
  const kmTxt = s.kmRestantes === null ? null
    : s.kmRestantes > 0 ? `Faltam ${fmtKm(s.kmRestantes)}` : `Passou ${fmtKm(-s.kmRestantes)}`;
  const dTxt = s.diasRestantes > 0 ? `vence em ${plural(s.diasRestantes, 'dia', 'dias')} (${fmtData(s.proxData)})`
    : s.diasRestantes === 0 ? `vence hoje (${fmtData(s.proxData)})` : `venceu há ${plural(-s.diasRestantes, 'dia', 'dias')} (${fmtData(s.proxData)})`;
  // a principal é a mais urgente: o que já passou, ou o que está mais perto do limite de aviso
  const urgKm = s.kmRestantes === null ? Infinity : s.kmRestantes / config.alertaKm;
  const urgDia = s.diasRestantes / config.alertaDias;
  const ultima = `Última troca: ${fmtData(s.ultima.data)}${s.base ? `, com ${fmtKm(s.base)}${s.estimado ? ' (estimado)' : ''}` : ''}.`;
  if (urgKm <= urgDia && kmTxt) return [kmTxt, `Por tempo, ${dTxt}. ${ultima}`];
  return [dTxt[0].toUpperCase() + dTxt.slice(1), `${kmTxt ? `${kmTxt}. ` : ''}${ultima}`];
}

export function cartaoOleo(v, s, config) {
  const [principal, detalhe] = frasesOleo(s, config);
  return h('div', { class: `cartao oleo ${s.status}` },
    h('div', { class: 'cab' },
      h('a', { href: `#/veiculos/${v.id}`, class: 'veic', style: { textDecoration: 'none' } }, nomeVeiculo(v.id, { placa: false }), h('div', { class: 'mini placa' }, v.placa)),
      situacao(s.status)),
    h('div', { class: 'falta' }, principal),
    h('div', { class: 'det' }, detalhe),
    s.status !== 'em-dia' ? h('div', {}, botao('Registrar troca de óleo', { ico: 'gota', classe: 'peq', onclick: () => formManutencao(null, { veiculo: v.id, servico: OLEO }) })) : null);
}

function stat(rotulo, valor, detalhe, { alerta = false, href = null } = {}) {
  return h(href ? 'a' : 'div', { class: `cartao stat${alerta ? ' alerta' : ''}`, href },
    h('div', { class: 'rot' }, rotulo), h('div', { class: 'val' }, valor), detalhe ? h('div', { class: 'delta' }, detalhe) : null);
}

export function render() {
  const d = estado.dados, dia = hoje();
  const veiculos = veiculosAtivos();
  const oleos = veiculos.map((v) => ({ v, s: statusOleo(v.id, d, dia) })).sort((a, b) => ORDEM[a.s.status] - ORDEM[b.s.status] || (a.s.kmRestantes ?? 0) - (b.s.kmRestantes ?? 0));
  const atencao = oleos.filter((o) => o.s.status === 'vencido' || o.s.status === 'proximo').length;
  const conferir = paraConferir(d).length;

  const soma = (f) => resumoPorVeiculo({ ...d, veiculos }, f).reduce((t, r) => ({ comb: t.comb + r.combustivel, man: t.man + r.manutencao, km: t.km + r.kmRodados }), { comb: 0, man: 0, km: 0 });
  const mes = soma(intervalo('este-mes', dia)), passado = soma(intervalo('mes-passado', dia));
  const ultimos = [...d.abastecimentos.map((a) => ({ ...a, tipo: 'abastecimento' })), ...d.manutencoes.map((m) => ({ ...m, tipo: 'manutencao' }))]
    .sort((a, b) => b.data.localeCompare(a.data) || (b.rev ?? 0) - (a.rev ?? 0)).slice(0, 8);
  const ultimaData = ultimos[0]?.data;

  return h('div', { class: 'pagina' },
    h('div', { class: 'topo' },
      h('h1', {}, 'Painel', h('small', {}, new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))),
      h('div', { class: 'acoes atalhos' }, botaoNovoAbastecimento(), botaoNovaManutencao(),
        botao('Troca de óleo', { ico: 'gota', classe: 'escuro', onclick: () => formManutencao(null, { servico: OLEO }) }))),

    h('div', { class: 'grade g4' },
      stat('Trocas de óleo para fazer', numero(atencao), atencao ? 'Vencidas ou próximas' : 'Nenhuma pendente', { alerta: atencao > 0, href: '#/painel' }),
      stat('Lançamentos para conferir', numero(conferir), conferir ? 'Valores que parecem errados' : 'Tudo certo', { alerta: conferir > 0, href: '#/conferir' }),
      stat('Combustível este mês', moeda(mes.comb), `Mês passado: ${moeda(passado.comb)}`),
      stat('Manutenção este mês', moeda(mes.man), `Mês passado: ${moeda(passado.man)}`)),

    ultimaData && ultimaData < intervalo('mes-passado', dia).de
      ? h('div', { class: 'msg aviso', style: { marginTop: '16px' } }, icone('alerta'),
        h('span', {}, `O último lançamento é de ${fmtData(ultimaData)}. Os km e os alertas de óleo usam o último hodômetro lançado: lance os abastecimentos para eles ficarem certos.`))
      : null,

    h('section', { class: 'secao' },
      h('h2', {}, 'Troca de óleo'),
      h('p', { class: 'sub' }, `Avisa quando faltam ${fmtKm(d.config.alertaKm)} ou ${plural(d.config.alertaDias, 'dia', 'dias')}. A troca vence a cada intervalo do óleo ou a cada ${plural(d.config.oleoMeses, 'mês', 'meses')}, o que vier primeiro.`),
      oleos.length ? h('div', { class: 'grade', style: { gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))' } }, ...oleos.map(({ v, s }) => cartaoOleo(v, s, d.config)))
        : h('p', { class: 'vazio' }, 'Nenhum veículo cadastrado.')),

    h('section', { class: 'secao' },
      h('h2', {}, 'Últimos lançamentos'),
      ultimos.length ? h('div', { class: 'tabela-wrap', style: { marginTop: '10px' } }, h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, 'Data'), h('th', {}, 'Tipo'), h('th', {}, 'Veículo'), h('th', {}, 'Detalhe'), h('th', { class: 'n' }, 'Valor'))),
        h('tbody', {}, ...ultimos.map((x) => h('tr', { class: 'clicavel', onclick: () => (x.tipo === 'abastecimento' ? formAbastecimento(d.abastecimentos.find((a) => a.id === x.id)) : formManutencao(d.manutencoes.find((m) => m.id === x.id))) },
          h('td', { class: 'num' }, fmtData(x.data)),
          h('td', {}, x.tipo === 'abastecimento' ? 'Abastecimento' : x.servico),
          h('td', {}, nomeVeiculo(x.veiculo)),
          h('td', {}, x.tipo === 'abastecimento' ? `${numero(x.litros, 1)} L · ${x.posto}` : (x.oficina || x.descricao || '').slice(0, 60)),
          h('td', { class: 'n' }, moeda(x.tipo === 'abastecimento' ? x.valor : x.custo)))))))
        : h('p', { class: 'vazio' }, 'Nenhum lançamento ainda.')));
}
