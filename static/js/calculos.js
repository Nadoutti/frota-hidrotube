// Contas da frota: km rodados, consumo, troca de óleo e o que precisa ser conferido.
// Só lógica, sem tela: tudo aqui é testado em tests/js/calculos.test.js.
import { data as fmtData, dias, km as fmtKm, numero, somarMeses } from './formato.js';

export const OLEO = 'Troca de óleo';

const porData = (a, b) => a.data.localeCompare(b.data) || (a.hodometro ?? 0) - (b.hodometro ?? 0) || a.id.localeCompare(b.id);
const mediana = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Abastecimentos de um veículo em ordem de data (e de hodômetro no mesmo dia). */
export function doVeiculo(lista, veiculo) {
  return lista.filter((x) => x.veiculo === veiculo).sort(porData);
}

/**
 * Para cada abastecimento de um veículo: km desde o anterior e, quando fecha um trecho
 * de tanque cheio a tanque cheio, o consumo do trecho.
 * Devolve Map id → { km, trecho: { km, litros, kmL } | null }.
 *
 * Consumo certo: do último tanque cheio até o próximo tanque cheio, soma dos km dividida
 * pela soma dos litros colocados depois do primeiro (incluindo o último).
 */
export function trechos(abastecimentosDoVeiculo) {
  const out = new Map();
  let anterior = null, cheio = null, litros = 0;
  for (const a of abastecimentosDoVeiculo) {
    const kmRodados = anterior ? a.hodometro - anterior.hodometro : null;
    let trecho = null;
    if (cheio && kmRodados !== null && kmRodados >= 0) {
      litros += a.litros;
      if (a.tanqueCheio) {
        const kmTrecho = a.hodometro - cheio.hodometro;
        if (kmTrecho > 0 && litros > 0) trecho = { km: kmTrecho, litros, kmL: kmTrecho / litros };
        cheio = a; litros = 0;
      }
    } else {
      // primeiro abastecimento, ou hodômetro voltou: recomeça a contagem
      cheio = a.tanqueCheio ? a : null; litros = 0;
    }
    out.set(a.id, { km: kmRodados, trecho });
    anterior = a;
  }
  return out;
}

/** Trechos de todos os veículos de uma vez: Map id → { km, trecho }. */
export function todosTrechos(abastecimentos) {
  const out = new Map();
  for (const v of new Set(abastecimentos.map((a) => a.veiculo))) {
    for (const [id, t] of trechos(doVeiculo(abastecimentos, v))) out.set(id, t);
  }
  return out;
}

/** Maior hodômetro conhecido do veículo (abastecimentos e manutenções). */
export function kmAtual(veiculo, abastecimentos, manutencoes = []) {
  let max = null;
  for (const x of [...abastecimentos, ...manutencoes]) {
    if (x.veiculo === veiculo && x.hodometro && (max === null || x.hodometro > max)) max = x.hodometro;
  }
  return max;
}

/** Hodômetro estimado numa data, pelos abastecimentos em volta. null se não der para estimar. */
export function kmNaData(veiculo, dia, abastecimentos) {
  const lista = doVeiculo(abastecimentos, veiculo);
  if (!lista.length) return null;
  const antes = lista.filter((a) => a.data <= dia).at(-1), depois = lista.find((a) => a.data > dia);
  if (antes && depois) {
    const total = dias(antes.data, depois.data);
    const frac = total > 0 ? dias(antes.data, dia) / total : 0;
    return Math.round(antes.hodometro + (depois.hodometro - antes.hodometro) * frac);
  }
  if (antes && dias(antes.data, dia) <= 7) return antes.hodometro;
  if (depois && dias(dia, depois.data) <= 7) return depois.hodometro;
  return null;
}

/**
 * Situação da troca de óleo de um veículo.
 * status: 'sem-registro' | 'em-dia' | 'proximo' | 'vencido'
 */
export function statusOleo(veiculo, { abastecimentos, manutencoes, listas, config }, hoje) {
  const trocas = manutencoes.filter((m) => m.veiculo === veiculo && m.servico === OLEO).sort(porData);
  const atual = kmAtual(veiculo, abastecimentos, manutencoes);
  if (!trocas.length) return { status: 'sem-registro', kmAtual: atual };
  const ultima = trocas.at(-1);
  const mesmoDia = trocas.filter((t) => t.data === ultima.data);
  const oleo = mesmoDia.map((t) => t.oleo).find(Boolean) ?? null;
  const intervalo = listas.find((l) => l.lista === 'oleo' && l.nome === oleo)?.intervaloKm ?? config.oleoKmPadrao;
  let base = Math.max(...mesmoDia.map((t) => t.hodometro ?? 0)) || null, estimado = false;
  if (!base) { base = kmNaData(veiculo, ultima.data, abastecimentos); estimado = base !== null; }
  const proxData = somarMeses(ultima.data, config.oleoMeses);
  const diasRestantes = dias(hoje, proxData);
  const proxKm = base !== null ? base + intervalo : null;
  const kmRestantes = proxKm !== null && atual !== null ? proxKm - atual : null;
  let status = 'em-dia';
  if ((kmRestantes !== null && kmRestantes <= 0) || diasRestantes <= 0) status = 'vencido';
  else if ((kmRestantes !== null && kmRestantes <= config.alertaKm) || diasRestantes <= config.alertaDias) status = 'proximo';
  return { status, ultima, oleo, intervalo, base, estimado, proxKm, proxData, kmAtual: atual, kmRestantes, diasRestantes };
}

/** Consumo médio do veículo (km/L): soma dos trechos de tanque cheio, opcionalmente só os que terminam no período. */
export function consumo(abastecimentos, veiculo, { de, ate } = {}, cache = null) {
  const lista = doVeiculo(abastecimentos, veiculo), t = cache ?? trechos(lista);
  let kmT = 0, litros = 0;
  for (const a of lista) {
    const tr = t.get(a.id)?.trecho;
    if (!tr || (de && a.data < de) || (ate && a.data > ate)) continue;
    kmT += tr.km; litros += tr.litros;
  }
  return litros > 0 ? kmT / litros : null;
}

/** Consumo típico do veículo (mediana dos trechos), para achar valores fora do normal. */
export function consumoTipico(abastecimentosDoVeiculo, t) {
  return mediana(abastecimentosDoVeiculo.map((a) => t.get(a.id)?.trecho?.kmL).filter((x) => x));
}

const FAIXA = [0.6, 1.6]; // fora disto, o consumo do trecho é suspeito

/**
 * Confere um abastecimento antes de salvar.
 * novo: o registro (com id se for edição). Devolve { erros, avisos }: erros impedem salvar.
 */
export function conferirAbastecimento(novo, abastecimentos) {
  const erros = [], avisos = [];
  const outros = doVeiculo(abastecimentos.filter((a) => a.id !== novo.id), novo.veiculo);
  const anterior = outros.filter((a) => a.data < novo.data || (a.data === novo.data && a.hodometro <= novo.hodometro)).at(-1);
  const seguinte = outros.find((a) => a.data > novo.data || (a.data === novo.data && a.hodometro > novo.hodometro));
  if (anterior && novo.hodometro <= anterior.hodometro) {
    erros.push(`O hodômetro (${fmtKm(novo.hodometro)}) precisa ser maior que o do abastecimento de ${fmtData(anterior.data)} (${fmtKm(anterior.hodometro)}).`);
  }
  if (seguinte && novo.hodometro >= seguinte.hodometro) {
    erros.push(`O hodômetro (${fmtKm(novo.hodometro)}) precisa ser menor que o do abastecimento seguinte, de ${fmtData(seguinte.data)} (${fmtKm(seguinte.hodometro)}).`);
  }
  if (!erros.length) {
    const lista = [...outros, novo].sort(porData), t = trechos(lista), tipico = consumoTipico(outros, trechos(outros));
    const meu = t.get(novo.id);
    if (anterior && meu.km > 3000) avisos.push(`Foram ${fmtKm(meu.km)} desde o último abastecimento. Confira o hodômetro.`);
    const kmL = meu.trecho?.kmL;
    if (kmL && tipico && (kmL < tipico * FAIXA[0] || kmL > tipico * FAIXA[1])) {
      avisos.push(`O consumo deste trecho deu ${numero(kmL, 1)} km/L; o normal deste veículo é ${numero(tipico, 1)} km/L. Confira o hodômetro, os litros e se o tanque foi completado.`);
    }
  }
  return { erros, avisos };
}

/**
 * O que parece errado nos dados e ainda não foi marcado como conferido.
 * Devolve [{ colecao, id, veiculo, data, motivo }].
 */
export function paraConferir({ abastecimentos, manutencoes }) {
  const out = [];
  for (const v of new Set(abastecimentos.map((a) => a.veiculo))) {
    const lista = doVeiculo(abastecimentos, v), t = trechos(lista), tipico = consumoTipico(lista, t);
    lista.forEach((a, i) => {
      if (a.conferido) return;
      const { km: kmR, trecho } = t.get(a.id);
      if (kmR !== null && kmR < 0) {
        out.push({ colecao: 'abastecimentos', id: a.id, veiculo: v, data: a.data, tipo: 'hodometro',
          motivo: `O hodômetro voltou: ${fmtKm(a.hodometro)}, menor que os ${fmtKm(lista[i - 1].hodometro)} do abastecimento de ${fmtData(lista[i - 1].data)}. Confira a data e o hodômetro.` });
      } else if (trecho && tipico && (trecho.kmL < tipico * FAIXA[0] || trecho.kmL > tipico * FAIXA[1])) {
        out.push({ colecao: 'abastecimentos', id: a.id, veiculo: v, data: a.data, tipo: trecho.kmL > tipico ? 'consumo-alto' : 'consumo-baixo',
          motivo: `Consumo de ${numero(trecho.kmL, 1)} km/L (${fmtKm(trecho.km)} com ${numero(trecho.litros, 1)} L); o normal deste veículo é ${numero(tipico, 1)} km/L. Pode ser erro no hodômetro ou um abastecimento sem completar o tanque.` });
      }
    });
  }
  for (const m of manutencoes) {
    if (m.conferido) continue;
    if (m.servico === OLEO && !m.oleo) {
      out.push({ colecao: 'manutencoes', id: m.id, veiculo: m.veiculo, data: m.data, tipo: 'oleo-sem-tipo', motivo: 'Troca de óleo sem o tipo de óleo: o app usa o intervalo padrão.' });
    }
    if (m.hodometro) {
      const est = kmNaData(m.veiculo, m.data, abastecimentos);
      if (est !== null && Math.abs(est - m.hodometro) > 3000) {
        out.push({ colecao: 'manutencoes', id: m.id, veiculo: m.veiculo, data: m.data, tipo: 'hodometro-manutencao',
          motivo: `Hodômetro de ${fmtKm(m.hodometro)}, mas pelos abastecimentos o veículo estava perto de ${fmtKm(est)} nessa data.` });
      }
    }
  }
  return out.sort((a, b) => b.data.localeCompare(a.data));
}

/** Completa o que falta entre valor, preço por litro e litros. Devolve os três (ou null onde não dá). */
export function completarLitros({ valor, precoLitro, litros }) {
  const ok = (x) => typeof x === 'number' && x > 0;
  if (ok(valor) && ok(precoLitro)) return { valor, precoLitro, litros: Math.round((valor / precoLitro) * 1000) / 1000 };
  if (ok(valor) && ok(litros)) return { valor, precoLitro: Math.round((valor / litros) * 1000) / 1000, litros };
  if (ok(precoLitro) && ok(litros)) return { valor: Math.round(precoLitro * litros * 100) / 100, precoLitro, litros };
  return { valor: valor ?? null, precoLitro: precoLitro ?? null, litros: litros ?? null };
}

/**
 * Resumo do período por veículo: gasto com combustível e manutenção, km rodados, litros, consumo e R$/km.
 * filtro: { de, ate } em 'aaaa-mm-dd' (inclusive); vazio = tudo.
 */
export function resumoPorVeiculo({ veiculos, abastecimentos, manutencoes }, { de, ate } = {}) {
  const dentro = (x) => (!de || x.data >= de) && (!ate || x.data <= ate);
  const t = todosTrechos(abastecimentos);
  return veiculos.map((v) => {
    const abs = abastecimentos.filter((a) => a.veiculo === v.id && dentro(a));
    const mans = manutencoes.filter((m) => m.veiculo === v.id && dentro(m));
    const combustivel = abs.reduce((s, a) => s + (a.valor || 0), 0);
    const manutencao = mans.reduce((s, m) => s + (m.custo || 0), 0);
    const kmRodados = abs.reduce((s, a) => s + Math.max(0, t.get(a.id)?.km ?? 0), 0);
    const litros = abs.reduce((s, a) => s + (a.litros || 0), 0);
    let kmT = 0, lT = 0;
    for (const a of abs) { const tr = t.get(a.id)?.trecho; if (tr) { kmT += tr.km; lT += tr.litros; } }
    return {
      veiculo: v, combustivel, manutencao, total: combustivel + manutencao, kmRodados, litros,
      abastecimentos: abs.length, manutencoes: mans.length,
      kmL: lT > 0 ? kmT / lT : null,
      precoMedio: litros > 0 ? combustivel / litros : null,
      custoKm: kmRodados > 0 ? (combustivel + manutencao) / kmRodados : null,
    };
  });
}

/** Gasto por mês ('aaaa-mm'): [{ mes, combustivel, manutencao }], em ordem. */
export function gastoPorMes({ abastecimentos, manutencoes }, { de, ate, veiculo } = {}) {
  const meses = new Map();
  const dentro = (x) => (!de || x.data >= de) && (!ate || x.data <= ate) && (!veiculo || x.veiculo === veiculo);
  const linha = (m) => { if (!meses.has(m)) meses.set(m, { mes: m, combustivel: 0, manutencao: 0 }); return meses.get(m); };
  for (const a of abastecimentos) if (dentro(a)) linha(a.data.slice(0, 7)).combustivel += a.valor || 0;
  for (const m of manutencoes) if (dentro(m)) linha(m.data.slice(0, 7)).manutencao += m.custo || 0;
  // meses sem gasto também aparecem (com zero), do início ao fim do período
  const chaves = [...meses.keys()].sort();
  if (!chaves.length) return [];
  let m = de ? de.slice(0, 7) : chaves[0];
  const fim = ate ? ate.slice(0, 7) : chaves.at(-1);
  for (let i = 0; m <= fim && i < 600; i++) {
    linha(m);
    const [a, mm] = m.split('-').map(Number);
    m = mm === 12 ? `${a + 1}-01` : `${a}-${String(mm + 1).padStart(2, '0')}`;
  }
  return [...meses.values()].sort((a, b) => a.mes.localeCompare(b.mes));
}

/** Gasto de manutenção por tipo de serviço: [{ servico, total, vezes }], do maior para o menor. */
export function gastoPorServico({ manutencoes }, { de, ate, veiculo } = {}) {
  const out = new Map();
  for (const m of manutencoes) {
    if ((de && m.data < de) || (ate && m.data > ate) || (veiculo && m.veiculo !== veiculo)) continue;
    const s = m.servico || 'Sem tipo';
    const x = out.get(s) ?? { servico: s, total: 0, vezes: 0 };
    x.total += m.custo || 0; x.vezes += 1;
    out.set(s, x);
  }
  return [...out.values()].sort((a, b) => b.total - a.total);
}
