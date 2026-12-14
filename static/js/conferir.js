// Lançamentos que parecem errados: corrigir, ou marcar que está certo.
import { explicar } from './api.js';
import { paraConferir } from './calculos.js';
import { estado, nomeVeiculo, salvar } from './estado.js';
import { data as fmtData, moeda, numero, plural } from './formato.js';
import { formAbastecimento, formManutencao } from './formularios.js';
import { barraPaginas, paginar } from './paginacao.js';
import { avisar, botao, h, icone } from './ui.js';

function resumoItem(x, colecao) {
  if (colecao === 'abastecimentos') {
    return `Abastecimento: ${numero(x.litros, 1)} L, ${moeda(x.valor)}, hodômetro ${numero(x.hodometro)} km, posto ${x.posto}${x.tanqueCheio ? '' : ', sem completar'}`;
  }
  return `${x.servico}: ${moeda(x.custo)}${x.hodometro ? `, hodômetro ${numero(x.hodometro)} km` : ''}${x.oficina ? `, ${x.oficina}` : ''}`;
}

async function marcar(colecao, item, mudanca, texto) {
  try {
    await salvar(colecao, { ...item, ...mudanca });
    avisar(texto);
  } catch (err) {
    avisar(explicar(err), { erro: true });
  }
}

export function render(params, { mudar }) {
  const d = estado.dados, lista = paraConferir(d), pag = paginar(lista, params);
  return h('div', { class: 'pagina' },
    h('div', { class: 'topo' }, h('h1', {}, 'Conferir', h('small', {}, lista.length ? plural(lista.length, 'lançamento', 'lançamentos') + ' com valores que parecem errados' : 'Nada para conferir'))),
    h('div', { class: 'msg info', style: { marginBottom: '18px' } }, icone('info'), h('span', {},
      'O app não muda nada sozinho. Abra o lançamento e corrija o que estiver errado, ou marque "Está certo" se o valor for de verdade. ',
      'Consumo muito alto num abastecimento e muito baixo no seguinte costuma ser um abastecimento em que o tanque não foi completado.')),
    lista.length ? h('div', {}, ...pag.itens.map((p) => {
      const item = d[p.colecao].find((x) => x.id === p.id);
      const abrir = () => (p.colecao === 'abastecimentos' ? formAbastecimento(item) : formManutencao(item));
      return h('div', { class: 'cartao conferir' },
        h('div', {},
          h('div', { class: 'mini' }, `${fmtData(p.data)} · ${nomeVeiculo(p.veiculo)}`),
          h('div', { class: 'motivo' }, p.motivo),
          h('div', { class: 'mini' }, resumoItem(item, p.colecao), item.importado ? ` · veio da ${item.importado}` : '')),
        h('div', { class: 'botoes' },
          p.tipo === 'consumo-alto' && item.tanqueCheio
            ? botao('Não completou o tanque', { classe: 'peq', onclick: () => marcar(p.colecao, item, { tanqueCheio: false }, 'Marcado como abastecimento sem completar o tanque.') }) : null,
          botao('Corrigir', { ico: 'lapis', classe: 'peq', onclick: abrir }),
          botao('Está certo', { ico: 'ok', classe: 'peq', onclick: () => marcar(p.colecao, item, { conferido: true }, 'Marcado como conferido.') })));
    })) : h('p', { class: 'vazio' }, 'Nenhum lançamento com valor estranho.'),
    barraPaginas(pag, (n) => mudar({ pagina: String(n) }), () => mudar({}), { nome: 'lançamentos' }));
}
