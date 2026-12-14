// Janelas de lançamento: abastecimento, manutenção e veículo.
import { explicar } from './api.js';
import { OLEO, completarLitros, conferirAbastecimento, doVeiculo, kmAtual, kmNaData, statusOleo, trechos } from './calculos.js';
import { apagar, estado, itensLista, nomeVeiculo, restaurarItem, salvar, veiculosAtivos } from './estado.js';
import { data as fmtData, hoje, km as fmtKm, lerNumero, numero, somarMeses } from './formato.js';
import { avisar, botao, campo, confirmar, h, icone, janela, selecao } from './ui.js';

const NOVO = '__novo__';
const NOMES_LISTA = { posto: 'posto', oficina: 'oficina', servico: 'tipo de serviço', oleo: 'tipo de óleo' };

/** Seleção de um item de lista, com a opção de cadastrar um novo ali mesmo. */
function listaComNovo(tipo, valor, { vazio = 'Escolha…', onchange } = {}) {
  const itens = itensLista(tipo).map((l) => l.nome);
  if (valor && !itens.includes(valor)) itens.unshift(valor);
  const sel = selecao([['', vazio], ...itens.map((n) => [n, n]), [NOVO, `＋ Cadastrar ${NOMES_LISTA[tipo]} novo…`]], valor ?? '');
  const novo = h('input', { type: 'text', placeholder: `Nome do ${NOMES_LISTA[tipo]} novo`, hidden: true });
  sel.addEventListener('change', () => {
    novo.hidden = sel.value !== NOVO;
    if (!novo.hidden) novo.focus();
    onchange?.();
  });
  novo.addEventListener('input', () => onchange?.());
  const el = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } }, sel, novo);
  el.atual = () => (sel.value === NOVO ? novo.value.trim() : sel.value);
  /** Garante que o nome exista na lista (cadastra se for novo). */
  el.confirmar = async (extra = {}) => {
    const nome = el.atual();
    if (!nome || sel.value !== NOVO) return nome;
    const existe = estado.dados.listas.find((l) => l.lista === tipo && l.nome.toLowerCase() === nome.toLowerCase());
    if (existe) return existe.nome;
    await salvar('listas', { lista: tipo, nome, ativo: true, ...extra });
    return nome;
  };
  el.select = sel;
  return el;
}

const txt = (valor, props = {}) => h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: valor ?? '', ...props });
const numTxt = (v, casas) => (v === null || v === undefined ? '' : numero(v, casas));

function mensagens(caixa, erros = [], avisos = [], infos = []) {
  caixa.replaceChildren(
    ...erros.map((t) => h('div', { class: 'msg erro', role: 'alert' }, icone('vencido'), h('span', {}, t))),
    ...avisos.map((t) => h('div', { class: 'msg aviso' }, icone('alerta'), h('span', {}, t))),
    ...infos.map((t) => h('div', { class: 'msg info' }, icone('info'), h('span', {}, t))));
}

/** Botão "Apagar" para o rodapé de uma janela de edição, com "Desfazer" depois. */
function botaoApagar(colecao, item, pergunta, feito, depois) {
  return botao('Apagar', {
    ico: 'lixo', classe: 'perigo esq',
    onclick: async (e) => {
      const d = e.target.closest('dialog');
      if (!(await confirmar(`Apagar ${pergunta}?`, { sim: 'Apagar', perigo: true }))) return;
      try {
        await apagar(colecao, item);
        d.close();
        depois?.();
        avisar(feito, { acao: { texto: 'Desfazer', fn: () => restaurarItem(colecao, item).catch((err) => avisar(explicar(err), { erro: true })) } });
      } catch (err) {
        avisar(explicar(err), { erro: true });
      }
    },
  });
}

function opcoesVeiculo(atual) {
  const vs = veiculosAtivos();
  if (atual && !vs.some((v) => v.id === atual)) vs.unshift(estado.dados.veiculos.find((v) => v.id === atual));
  return [['', 'Escolha o veículo…'], ...vs.filter(Boolean).map((v) => [v.id, nomeVeiculo(v.id)])];
}

// ---------- abastecimento ----------

export function formAbastecimento(item = null, { veiculo = null } = {}) {
  const novo = !item;
  const a = item ?? { data: hoje(), veiculo: veiculo ?? '', posto: '', tanqueCheio: true };
  const f = {
    data: h('input', { type: 'date', value: a.data, max: hoje() }),
    veiculo: selecao(opcoesVeiculo(a.veiculo), a.veiculo),
    posto: null,
    valor: txt(numTxt(a.valor, 2), { placeholder: '0,00' }),
    preco: txt(numTxt(a.precoLitro, 2), { placeholder: '0,00' }),
    litros: txt(numTxt(a.litros, 2), { placeholder: '0,00' }),
    hodometro: txt(a.hodometro ? numero(a.hodometro) : '', { inputmode: 'numeric', placeholder: 'km do painel' }),
    cheio: h('input', { type: 'checkbox', checked: a.tanqueCheio !== false }),
    obs: h('textarea', { rows: 2, value: a.obs ?? '' }),
  };
  const caixa = h('div', { class: 'mensagens' });
  const previa = h('div', { class: 'previa', hidden: true });
  let cHod, jan, confirmouAvisos = false, ordem = ['litros', 'preco', 'valor']; // o primeiro é o calculado

  const ler = () => ({
    ...(item ?? {}), data: f.data.value, veiculo: f.veiculo.value, posto: f.posto.atual(),
    valor: lerNumero(f.valor.value), precoLitro: lerNumero(f.preco.value), litros: lerNumero(f.litros.value),
    hodometro: lerNumero(f.hodometro.value), tanqueCheio: f.cheio.checked, obs: f.obs.value.trim(),
    id: item?.id ?? '__novo',
  });

  function calcular(tocado) {
    ordem = [...ordem.filter((x) => x !== tocado), tocado];
    const alvo = ordem[0];
    const v = { valor: lerNumero(f.valor.value), precoLitro: lerNumero(f.preco.value), litros: lerNumero(f.litros.value) };
    const chave = { valor: 'valor', preco: 'precoLitro', litros: 'litros' }[alvo];
    const sem = { ...v, [chave]: null };
    const r = completarLitros(sem);
    if (r[chave] !== null && !Number.isNaN(r[chave])) f[alvo].value = numero(r[chave], alvo === 'valor' ? 2 : alvo === 'preco' ? 3 : 2);
  }

  function atualizar() {
    confirmouAvisos = false;
    if (jan) jan.salvarBtn.lastChild.textContent = 'Salvar';
    const x = ler(), abs = estado.dados.abastecimentos;
    const ult = doVeiculo(abs.filter((y) => y.id !== x.id && y.data <= (x.data || '9999')), x.veiculo).at(-1);
    cHod.ajuda(ult ? `Último: ${fmtKm(ult.hodometro)} em ${fmtData(ult.data)}` : '');
    mensagens(caixa);
    previa.hidden = true;
    if (!x.veiculo || !x.data || !(x.hodometro > 0) || !(x.litros > 0)) return;
    const lista = [...abs.filter((y) => y.id !== x.id && y.veiculo === x.veiculo), x].sort((p, q) => p.data.localeCompare(q.data) || p.hodometro - q.hodometro);
    const t = trechos(lista).get(x.id);
    const partes = [];
    if (t?.km !== null && t?.km >= 0) partes.push(`Desde o abastecimento anterior: ${fmtKm(t.km)}`);
    if (t?.trecho) partes.push(`Consumo: ${numero(t.trecho.kmL, 1)} km/L`);
    else if (!x.tanqueCheio) partes.push('Sem completar o tanque: o consumo entra na conta do próximo tanque cheio');
    if (partes.length) { previa.textContent = partes.join(' · '); previa.hidden = false; }
  }

  janela({
    titulo: novo ? 'Novo abastecimento' : 'Editar abastecimento',
    extras: novo ? [] : [botaoApagar('abastecimentos', item, 'este abastecimento', 'Abastecimento apagado.')],
    montar(corpo, j) {
      jan = j;
      f.posto = listaComNovo('posto', a.posto, { onchange: atualizar });
      cHod = campo('Hodômetro (km)', f.hodometro);
      corpo.append(
        campo('Data', f.data), campo('Veículo', f.veiculo),
        campo('Posto', f.posto), cHod,
        campo('Valor total (R$)', f.valor), campo('Preço por litro (R$)', f.preco),
        campo('Litros', f.litros, { ajuda: 'Preencha dois dos três; o outro é calculado.' }),
        h('label', { class: 'marcar' }, f.cheio, 'Completou o tanque'),
        campo('Observação', f.obs, { largo: true }),
        previa, caixa);
      for (const k of ['valor', 'preco', 'litros']) f[k].addEventListener('input', () => { calcular(k); atualizar(); });
      for (const k of ['data', 'veiculo', 'hodometro', 'cheio', 'obs']) f[k].addEventListener(k === 'veiculo' || k === 'cheio' ? 'change' : 'input', atualizar);
      atualizar();
    },
    async enviar({ salvarBtn }) {
      const x = ler(), erros = [];
      if (!x.data) erros.push('Informe a data.');
      if (x.data > hoje()) erros.push('A data não pode ser no futuro.');
      if (!x.veiculo) erros.push('Escolha o veículo.');
      if (!x.posto) erros.push('Escolha o posto.');
      for (const [k, nome] of [['valor', 'o valor total'], ['precoLitro', 'o preço por litro'], ['litros', 'os litros']]) {
        if (!(x[k] > 0)) erros.push(`Informe ${nome}.`);
      }
      if (!(x.hodometro > 0) || !Number.isInteger(x.hodometro)) erros.push('Informe o hodômetro em km, sem casas decimais.');
      if (erros.length) { mensagens(caixa, erros); return false; }
      const { erros: e2, avisos } = conferirAbastecimento(x, estado.dados.abastecimentos);
      if (e2.length) { mensagens(caixa, e2); return false; }
      if (avisos.length && !confirmouAvisos) {
        mensagens(caixa, [], avisos);
        confirmouAvisos = true;
        salvarBtn.lastChild.textContent = 'Salvar mesmo assim';
        return false;
      }
      try {
        x.posto = await f.posto.confirmar();
        if (x.id === '__novo') delete x.id;
        x.valor = Math.round(x.valor * 100) / 100;
        await salvar('abastecimentos', x);
        avisar(novo ? 'Abastecimento salvo.' : 'Abastecimento atualizado.');
        return true;
      } catch (err) {
        mensagens(caixa, [explicar(err)]);
        return false;
      }
    },
  });
}

// ---------- manutenção ----------

export function formManutencao(item = null, { veiculo = null, servico = null } = {}) {
  const novo = !item;
  const m = item ?? { data: hoje(), veiculo: veiculo ?? '', servico: servico ?? '', filtroOleo: true };
  const f = {
    data: h('input', { type: 'date', value: m.data, max: hoje() }),
    veiculo: selecao(opcoesVeiculo(m.veiculo), m.veiculo),
    custo: txt(numTxt(m.custo, 2), { placeholder: '0,00' }),
    hodometro: txt(m.hodometro ? numero(m.hodometro) : '', { inputmode: 'numeric', placeholder: 'km do painel' }),
    descricao: h('textarea', { rows: 3, value: m.descricao ?? '' }),
    obs: h('textarea', { rows: 2, value: m.obs ?? '' }),
    filtroOleo: h('input', { type: 'checkbox', checked: !!m.filtroOleo }),
    filtroComb: h('input', { type: 'checkbox', checked: !!m.filtroCombustivel }),
    filtroAr: h('input', { type: 'checkbox', checked: !!m.filtroAr }),
  };
  const caixa = h('div', { class: 'mensagens' });
  const grupoOleo = h('div', { class: 'grupo-oleo' });
  const infoOleo = h('div', { class: 'previa', style: { gridColumn: '1/-1' } });
  let cHod, jan, confirmouAvisos = false;

  const ler = () => ({
    ...(item ?? {}), data: f.data.value, veiculo: f.veiculo.value, servico: f.servico.atual(), oficina: f.oficina.atual(),
    custo: lerNumero(f.custo.value), hodometro: lerNumero(f.hodometro.value), descricao: f.descricao.value.trim(), obs: f.obs.value.trim(),
  });

  function atualizar() {
    confirmouAvisos = false;
    if (jan) jan.salvarBtn.lastChild.textContent = 'Salvar';
    const x = ler(), d = estado.dados;
    grupoOleo.hidden = x.servico !== OLEO;
    mensagens(caixa);
    if (x.veiculo && x.data) {
      const est = kmNaData(x.veiculo, x.data, d.abastecimentos), atual = kmAtual(x.veiculo, d.abastecimentos, d.manutencoes);
      cHod.ajuda(est ? `Pelos abastecimentos, perto de ${fmtKm(est)} nessa data.` : atual ? `Último hodômetro conhecido: ${fmtKm(atual)}.` : '');
    } else cHod.ajuda('');
    if (x.servico === OLEO) {
      const oleo = f.oleo.atual();
      const intervalo = d.listas.find((l) => l.lista === 'oleo' && l.nome === oleo)?.intervaloKm ?? d.config.oleoKmPadrao;
      const base = x.hodometro || (x.veiculo && x.data ? kmNaData(x.veiculo, x.data, d.abastecimentos) : null);
      const partes = [base ? `${fmtKm(base + intervalo)}${x.hodometro ? '' : ' (estimado)'}` : null, x.data ? `${fmtData(somarMeses(x.data, d.config.oleoMeses))}` : null].filter(Boolean);
      infoOleo.textContent = partes.length ? `Próxima troca: ${partes.join(' ou ')}, o que vier primeiro.` : '';
      infoOleo.hidden = !partes.length;
    }
  }

  janela({
    titulo: novo ? (servico === OLEO ? 'Nova troca de óleo' : 'Nova manutenção') : 'Editar manutenção',
    extras: novo ? [] : [botaoApagar('manutencoes', item, 'esta manutenção', 'Manutenção apagada.')],
    montar(corpo, j) {
      jan = j;
      f.servico = listaComNovo('servico', m.servico, { onchange: atualizar });
      f.oficina = listaComNovo('oficina', m.oficina, { onchange: atualizar });
      f.oleo = listaComNovo('oleo', m.oleo, { vazio: 'Não sei / outro', onchange: atualizar });
      cHod = campo('Hodômetro (km)', f.hodometro);
      grupoOleo.append(
        campo('Óleo', f.oleo),
        h('div', { class: 'checks', style: { gridColumn: 'auto', alignSelf: 'end' } },
          h('label', { class: 'marcar' }, f.filtroOleo, 'Filtro de óleo'),
          h('label', { class: 'marcar' }, f.filtroComb, 'Filtro de combustível'),
          h('label', { class: 'marcar' }, f.filtroAr, 'Filtro de ar')),
        infoOleo);
      corpo.append(
        campo('Data', f.data), campo('Veículo', f.veiculo),
        campo('Tipo de serviço', f.servico), campo('Oficina / loja', f.oficina),
        campo('Custo total (R$)', f.custo), cHod,
        grupoOleo,
        campo('Descrição do serviço', f.descricao, { largo: true }),
        campo('Observação', f.obs, { largo: true }),
        caixa);
      for (const k of ['data', 'hodometro', 'custo']) f[k].addEventListener('input', atualizar);
      f.veiculo.addEventListener('change', atualizar);
      atualizar();
    },
    async enviar({ salvarBtn }) {
      const x = ler(), erros = [], avisos = [], d = estado.dados;
      if (!x.data) erros.push('Informe a data.');
      if (x.data > hoje()) erros.push('A data não pode ser no futuro.');
      if (!x.veiculo) erros.push('Escolha o veículo.');
      if (!x.servico) erros.push('Escolha o tipo de serviço.');
      if (x.custo === null || Number.isNaN(x.custo) || x.custo < 0) erros.push('Informe o custo total (pode ser 0).');
      if (x.hodometro !== null && (Number.isNaN(x.hodometro) || !Number.isInteger(x.hodometro) || x.hodometro <= 0)) erros.push('O hodômetro deve ser em km, sem casas decimais.');
      if (erros.length) { mensagens(caixa, erros); return false; }
      if (x.hodometro) {
        const est = kmNaData(x.veiculo, x.data, d.abastecimentos);
        if (est && Math.abs(est - x.hodometro) > 3000) avisos.push(`Pelos abastecimentos, o veículo estava perto de ${fmtKm(est)} nessa data. Confira o hodômetro.`);
      } else if (x.servico === OLEO) {
        avisos.push('Sem o hodômetro, a próxima troca é calculada pelo km estimado dos abastecimentos. Se souber, preencha.');
      }
      if (avisos.length && !confirmouAvisos) {
        mensagens(caixa, [], avisos);
        confirmouAvisos = true;
        salvarBtn.lastChild.textContent = 'Salvar mesmo assim';
        return false;
      }
      try {
        x.servico = await f.servico.confirmar();
        x.oficina = await f.oficina.confirmar();
        if (x.servico === OLEO) {
          Object.assign(x, { oleo: (await f.oleo.confirmar({ intervaloKm: d.config.oleoKmPadrao })) || null,
            filtroOleo: f.filtroOleo.checked, filtroCombustivel: f.filtroComb.checked, filtroAr: f.filtroAr.checked });
        } else {
          for (const k of ['oleo', 'filtroOleo', 'filtroCombustivel', 'filtroAr']) delete x[k];
        }
        await salvar('manutencoes', x);
        if (x.servico === OLEO) {
          const s = statusOleo(x.veiculo, estado.dados, hoje());
          avisar(s.proxKm ? `Troca de óleo salva. Próxima: ${fmtKm(s.proxKm)} ou ${fmtData(s.proxData)}.` : 'Troca de óleo salva.');
        } else avisar(novo ? 'Manutenção salva.' : 'Manutenção atualizada.');
        return true;
      } catch (err) {
        mensagens(caixa, [explicar(err)]);
        return false;
      }
    },
  });
}

// ---------- veículo ----------

const TIPOS = ['Automóvel', 'Leve', 'Pesado', 'Moto', 'Outro'];
const COMBUSTIVEIS = ['Diesel', 'Flex', 'Gasolina', 'Etanol', 'GNV', 'Elétrico'];

export function formVeiculo(item = null, { depoisDeApagar } = {}) {
  const novo = !item;
  const v = item ?? { ativo: true, tipo: 'Leve', combustivel: 'Diesel' };
  const comVazio = (lista, atual) => [['', '—'], ...[...new Set([...(atual ? [atual] : []), ...lista])].map((t) => [t, t])];
  const f = {
    placa: h('input', { type: 'text', value: v.placa ?? '', placeholder: 'ABC1D23', style: { textTransform: 'uppercase' }, maxlength: 10 }),
    fabricante: h('input', { type: 'text', value: v.fabricante ?? '' }),
    modelo: h('input', { type: 'text', value: v.modelo ?? '' }),
    motorista: h('input', { type: 'text', value: v.motorista ?? '' }),
    tipo: selecao(comVazio(TIPOS, v.tipo), v.tipo ?? ''),
    ano: h('input', { type: 'text', inputmode: 'numeric', value: v.ano ?? '', maxlength: 4 }),
    combustivel: selecao(comVazio(COMBUSTIVEIS, v.combustivel), v.combustivel ?? ''),
    ativo: h('input', { type: 'checkbox', checked: v.ativo !== false }),
    obs: h('textarea', { rows: 2, value: v.obs ?? '' }),
  };
  const caixa = h('div', { class: 'mensagens' });
  janela({
    titulo: novo ? 'Novo veículo' : 'Editar veículo',
    extras: novo ? [] : [botaoApagar('veiculos', item, 'este veículo', 'Veículo apagado.', depoisDeApagar)],
    montar(corpo) {
      corpo.append(
        campo('Placa', f.placa), campo('Fabricante', f.fabricante),
        campo('Modelo', f.modelo), campo('Motorista', f.motorista, { ajuda: 'Quem usa o veículo (opcional).' }),
        campo('Tipo', f.tipo), campo('Ano', f.ano),
        campo('Combustível', f.combustivel),
        h('label', { class: 'marcar' }, f.ativo, 'Em uso (desmarque se foi vendido ou parou)'),
        campo('Observação', f.obs, { largo: true }), caixa);
    },
    async enviar() {
      const ano = f.ano.value.trim() ? Number(f.ano.value) : null;
      const x = { ...(item ?? {}), placa: f.placa.value.trim().toUpperCase(), fabricante: f.fabricante.value.trim(), modelo: f.modelo.value.trim(),
        motorista: f.motorista.value.trim(), tipo: f.tipo.value, ano, combustivel: f.combustivel.value, ativo: f.ativo.checked, obs: f.obs.value.trim() };
      const erros = [];
      if (!x.placa) erros.push('Informe a placa.');
      if (!x.modelo) erros.push('Informe o modelo.');
      if (ano !== null && !(Number.isInteger(ano) && ano > 1950 && ano <= new Date().getFullYear() + 1)) erros.push('O ano não parece certo.');
      if (erros.length) { mensagens(caixa, erros); return false; }
      try {
        await salvar('veiculos', x);
        avisar(novo ? 'Veículo cadastrado.' : 'Veículo atualizado.');
        return true;
      } catch (err) {
        mensagens(caixa, [explicar(err)]);
        return false;
      }
    },
  });
}

export const botaoNovoAbastecimento = (opts = {}) => botao('Abastecimento', { ico: 'mais', classe: 'primario', onclick: () => formAbastecimento(null, opts) });
export const botaoNovaManutencao = (opts = {}) => botao('Manutenção', { ico: 'mais', classe: 'primario', onclick: () => formManutencao(null, opts) });
