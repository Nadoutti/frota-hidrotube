// Cadastros (postos, oficinas, serviços, óleos), configurações dos alertas e cópias de segurança.
import { api, explicar } from './api.js';
import { OLEO } from './calculos.js';
import { apagar, carregar, estado, itensLista, salvar, salvarConfig } from './estado.js';
import { lerNumero, numero } from './formato.js';
import { exportarExcel } from './excel.js';
import { avisar, botao, campo, confirmar, h, icone, janela } from './ui.js';

const LISTAS = [
  ['posto', 'Postos', 'Onde a frota abastece.'],
  ['oficina', 'Oficinas e lojas', 'Onde é feita a manutenção ou comprada a peça.'],
  ['servico', 'Tipos de serviço', 'Usados para separar os gastos de manutenção.'],
  ['oleo', 'Tipos de óleo', 'Com o intervalo de troca em km.'],
];

async function tentar(fn, ok) {
  try { await fn(); if (ok) avisar(ok); } catch (err) { avisar(explicar(err), { erro: true }); }
}

function editarItem(item) {
  const nome = h('input', { type: 'text', value: item?.nome ?? '' });
  const intervalo = h('input', { type: 'text', inputmode: 'numeric', value: item?.intervaloKm ? numero(item.intervaloKm) : numero(estado.dados.config.oleoKmPadrao) });
  const caixa = h('div', { class: 'mensagens' });
  janela({
    titulo: `Editar ${item.nome}`,
    montar(corpo) {
      corpo.append(campo('Nome', nome, { largo: item.lista !== 'oleo', ajuda: 'Os lançamentos que usam este nome são atualizados junto.' }));
      if (item.lista === 'oleo') corpo.append(campo('Troca a cada (km)', intervalo));
      corpo.append(caixa);
    },
    async enviar() {
      const novo = { ...item, nome: nome.value.trim() };
      if (!novo.nome) { caixa.replaceChildren(h('div', { class: 'msg erro' }, 'Informe o nome.')); return false; }
      if (item.lista === 'oleo') {
        const km = lerNumero(intervalo.value);
        if (!(km >= 500)) { caixa.replaceChildren(h('div', { class: 'msg erro' }, 'Informe o intervalo em km.')); return false; }
        novo.intervaloKm = km;
      }
      try { await salvar('listas', novo); avisar('Cadastro atualizado.'); return true; } catch (err) {
        caixa.replaceChildren(h('div', { class: 'msg erro' }, explicar(err))); return false;
      }
    },
  });
}

function blocoLista([tipo, titulo, sub]) {
  const itens = itensLista(tipo, { todos: true });
  const novo = h('input', { type: 'text', placeholder: tipo === 'oleo' ? 'Nome do óleo' : 'Nome' });
  const adicionar = () => {
    const nome = novo.value.trim();
    if (!nome) return novo.focus();
    tentar(() => salvar('listas', { lista: tipo, nome, ativo: true, ...(tipo === 'oleo' ? { intervaloKm: estado.dados.config.oleoKmPadrao } : {}) }), `"${nome}" cadastrado.`);
  };
  novo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); adicionar(); } });
  return h('section', { class: 'cartao' },
    h('h2', {}, titulo), h('p', { class: 'sub' }, sub),
    h('ul', { class: 'lista-itens' }, ...itens.map((l) => {
      const fixo = tipo === 'servico' && l.nome === OLEO;
      return h('li', { class: l.ativo === false ? 'inativo' : '' },
        h('span', { class: 'nome' }, l.nome, tipo === 'oleo' ? h('div', { class: 'mini' }, `Troca a cada ${numero(l.intervaloKm ?? estado.dados.config.oleoKmPadrao)} km`) : null),
        fixo ? h('span', { class: 'mini' }, 'fixo') : [
          h('button', { type: 'button', class: 'btn icone', title: 'Editar', 'aria-label': `Editar ${l.nome}`, onclick: () => editarItem(l) }, icone('lapis')),
          h('button', { type: 'button', class: 'btn icone', title: l.ativo === false ? 'Voltar a usar' : 'Parar de mostrar nas listas', 'aria-label': `${l.ativo === false ? 'Reativar' : 'Desativar'} ${l.nome}`,
            onclick: () => tentar(() => salvar('listas', { ...l, ativo: l.ativo === false })) }, icone(l.ativo === false ? 'play' : 'pausa')),
          h('button', { type: 'button', class: 'btn icone', title: 'Apagar', 'aria-label': `Apagar ${l.nome}`,
            onclick: async () => { if (await confirmar(`Apagar "${l.nome}"?`, { sim: 'Apagar', perigo: true })) tentar(() => apagar('listas', l), `"${l.nome}" apagado.`); } }, icone('lixo'))]);
    })),
    h('div', { class: 'add' }, novo, botao('Adicionar', { ico: 'mais', onclick: adicionar })));
}

function blocoConfig() {
  const c = estado.dados.config;
  const CAMPOS = [
    ['alertaKm', 'Avisar troca de óleo quando faltarem (km)'], ['alertaDias', 'Ou quando faltarem (dias)'],
    ['oleoMeses', 'Trocar o óleo no máximo a cada (meses)'], ['oleoKmPadrao', 'Intervalo de troca padrão (km)'],
    ['backupsMantidos', 'Quantas cópias de segurança guardar'],
  ];
  const inputs = Object.fromEntries(CAMPOS.map(([k]) => [k, h('input', { type: 'text', inputmode: 'numeric', value: numero(c[k]) })]));
  return h('section', { class: 'cartao' },
    h('h2', {}, 'Alertas'),
    h('p', { class: 'sub' }, 'O intervalo padrão vale para trocas sem tipo de óleo; cada óleo pode ter o seu na lista acima.'),
    h('div', { class: 'config' }, ...CAMPOS.map(([k, r]) => campo(r, inputs[k]))),
    h('div', { style: { marginTop: '14px' } }, botao('Salvar alertas', { ico: 'ok', classe: 'escuro', onclick: () => {
      const valores = Object.fromEntries(CAMPOS.map(([k]) => [k, lerNumero(inputs[k].value)]));
      if (Object.values(valores).some((v) => !(Number.isInteger(v) && v > 0))) return avisar('Use só números inteiros maiores que zero.', { erro: true });
      tentar(() => salvarConfig(valores), 'Alertas salvos.');
    } })));
}

function blocoDados() {
  const lista = h('ul', { class: 'lista-itens' }, h('li', {}, 'Carregando…'));
  const pasta = h('p', { class: 'sub' });
  const atualizar = async () => {
    try {
      const { backups, pasta: p } = await api.backups();
      pasta.textContent = `Os dados ficam em ${estado.dados.pasta}. As cópias ficam em ${p}.`;
      lista.replaceChildren(...(backups.length ? backups.map((b) => {
        const m = b.nome.match(/frota-(\d{4})-(\d{2})-(\d{2})(?:-(\d{2})(\d{2})(\d{2}))?(-antes-de-restaurar)?/);
        const quando = m ? `${m[3]}/${m[2]}/${m[1]}${m[4] ? ` às ${m[4]}:${m[5]}` : ''}${m[7] ? ' (antes de restaurar)' : ''}` : b.nome;
        return h('li', {}, h('span', { class: 'nome' }, quando, h('span', { class: 'mini' }, ` · ${numero(b.tamanho / 1024)} KB`)),
          botao('Restaurar', { classe: 'peq', onclick: async () => {
            if (!(await confirmar(`Voltar os dados para como estavam em ${quando}? Os dados de agora são guardados numa cópia antes.`, { sim: 'Restaurar' }))) return;
            await tentar(async () => { await api.restaurar(b.nome); await carregar(); }, 'Dados restaurados.');
          } }));
      }) : [h('li', {}, 'Nenhuma cópia ainda. A primeira é feita no primeiro lançamento do dia.')]));
    } catch (err) { lista.replaceChildren(h('li', {}, explicar(err))); }
  };
  atualizar();
  return h('section', { class: 'cartao' },
    h('h2', {}, 'Dados e cópias de segurança'),
    h('p', { class: 'sub' }, 'Todo dia, antes do primeiro lançamento, o app guarda uma cópia de como os dados estavam.'),
    pasta,
    h('div', { class: 'atalhos', style: { marginBottom: '10px' } },
      botao('Exportar tudo para Excel', { ico: 'baixar', classe: 'escuro', onclick: () => exportarExcel() }),
      botao('Fazer cópia agora', { ico: 'ok', onclick: () => tentar(async () => { await api.backup(); await atualizar(); }, 'Cópia feita.') }),
      botao('Abrir pasta das cópias', { ico: 'pasta', onclick: () => tentar(() => api.abrirPasta('backups')) })),
    lista);
}

export function render() {
  return h('div', { class: 'pagina' },
    h('div', { class: 'topo' }, h('h1', {}, 'Cadastros e ajustes')),
    h('div', { class: 'listas' }, ...LISTAS.map(blocoLista)),
    h('div', { class: 'grade g2 secao' }, blocoConfig(), blocoDados()));
}
