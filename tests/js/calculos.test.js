import test from 'node:test';
import assert from 'node:assert/strict';
import {
  completarLitros, conferirAbastecimento, consumo, gastoPorMes, gastoPorServico, kmAtual, kmNaData,
  paraConferir, resumoPorVeiculo, statusOleo, trechos,
} from '../../static/js/calculos.js';

const eq = assert.deepEqual;
const ab = (id, data, hodometro, litros, extra = {}) => ({ id, data, veiculo: 'v', hodometro, litros, valor: litros * 5, tanqueCheio: true, ...extra });
const config = { alertaKm: 1000, alertaDias: 15, oleoMeses: 6, oleoKmPadrao: 10000 };
const listas = [{ lista: 'oleo', nome: '15W40', intervaloKm: 10000 }];

test('km rodados e consumo de tanque cheio a tanque cheio', () => {
  const t = trechos([ab('a', '2026-01-01', 1000, 40), ab('b', '2026-01-05', 1400, 40), ab('c', '2026-01-09', 1800, 50)]);
  eq(t.get('a'), { km: null, trecho: null });
  eq(t.get('b'), { km: 400, trecho: { km: 400, litros: 40, kmL: 10 } });
  eq(t.get('c').trecho.kmL, 8);
});

test('abastecimento sem completar o tanque entra no trecho seguinte', () => {
  const t = trechos([ab('a', '2026-01-01', 1000, 40), ab('b', '2026-01-03', 1200, 10, { tanqueCheio: false }), ab('c', '2026-01-05', 1500, 40)]);
  eq(t.get('b').trecho, null);
  eq(t.get('c').trecho, { km: 500, litros: 50, kmL: 10 });
});

test('hodômetro que volta não gera consumo e recomeça a contagem', () => {
  const t = trechos([ab('a', '2026-01-01', 1000, 40), ab('b', '2026-01-02', 900, 40), ab('c', '2026-01-03', 1300, 40)]);
  eq(t.get('b'), { km: -100, trecho: null });
  eq(t.get('c').trecho, { km: 400, litros: 40, kmL: 10 });
});

test('ordem é pela data, não pela ordem em que foi lançado', () => {
  const lista = [ab('c', '2026-01-09', 1800, 40), ab('a', '2026-01-01', 1000, 40), ab('b', '2026-01-05', 1400, 40)];
  assert.equal(consumo(lista, 'v'), 10);
});

test('consumo do período usa só trechos que terminam nele', () => {
  const lista = [ab('a', '2026-01-01', 1000, 40), ab('b', '2026-01-31', 1400, 40), ab('c', '2026-02-05', 1600, 40)];
  assert.equal(consumo(lista, 'v', { de: '2026-02-01' }), 5);
  assert.equal(consumo(lista, 'v', { ate: '2026-01-31' }), 10);
});

test('km atual e km estimado numa data', () => {
  const lista = [ab('a', '2026-01-01', 1000, 40), ab('b', '2026-01-11', 2000, 40)];
  assert.equal(kmAtual('v', lista, [{ veiculo: 'v', hodometro: 2500 }]), 2500);
  assert.equal(kmNaData('v', '2026-01-06', lista), 1500);
  assert.equal(kmNaData('v', '2026-01-14', lista), 2000);
  assert.equal(kmNaData('v', '2026-03-01', lista), null);
});

test('troca de óleo: em dia, próxima, vencida e sem registro', () => {
  const abs = [ab('a', '2026-01-01', 10000, 40), ab('b', '2026-02-01', 15000, 40)];
  const troca = (hodometro, data = '2026-01-01') => [{ id: 'm', veiculo: 'v', servico: 'Troca de óleo', data, hodometro, oleo: '15W40' }];
  const s = (manutencoes, hoje = '2026-02-02') => statusOleo('v', { abastecimentos: abs, manutencoes, listas, config }, hoje);
  eq(s([]).status, 'sem-registro');
  const ok = s(troca(10000));
  eq([ok.status, ok.proxKm, ok.kmRestantes, ok.proxData], ['em-dia', 20000, 5000, '2026-07-01']);
  eq(s(troca(6000)).status, 'proximo');   // faltam 1.000 km
  eq(s(troca(4000)).status, 'vencido');   // passou 1.000 km
  eq(s(troca(10000), '2026-06-20').status, 'proximo'); // faltam 11 dias
  eq(s(troca(10000), '2026-07-01').status, 'vencido');
});

test('troca sem hodômetro usa o km estimado pelos abastecimentos', () => {
  const abs = [ab('a', '2026-01-01', 10000, 40), ab('b', '2026-01-11', 11000, 40)];
  const r = statusOleo('v', { abastecimentos: abs, manutencoes: [{ id: 'm', veiculo: 'v', servico: 'Troca de óleo', data: '2026-01-06', hodometro: null, oleo: null }], listas, config }, '2026-01-12');
  eq([r.base, r.estimado, r.proxKm, r.intervalo], [10500, true, 20500, 10000]);
});

test('duas trocas no mesmo dia: vale o óleo da que tem', () => {
  const m = [{ id: 'm1', veiculo: 'v', servico: 'Troca de óleo', data: '2026-01-01', hodometro: 1000, oleo: '15W40' },
    { id: 'm2', veiculo: 'v', servico: 'Troca de óleo', data: '2026-01-01', hodometro: 1000, oleo: null }];
  eq(statusOleo('v', { abastecimentos: [], manutencoes: m, listas: [{ lista: 'oleo', nome: '15W40', intervaloKm: 5000 }], config }, '2026-01-02').proxKm, 6000);
});

test('não deixa salvar hodômetro menor que o anterior nem maior que o seguinte', () => {
  const lista = [ab('a', '2026-01-01', 1000, 40), ab('b', '2026-01-10', 2000, 40)];
  assert.match(conferirAbastecimento(ab('n', '2026-01-05', 900, 40), lista).erros[0], /maior que o do abastecimento de 01\/01\/2026/);
  assert.match(conferirAbastecimento(ab('n', '2026-01-05', 2100, 40), lista).erros[0], /menor que o do abastecimento seguinte/);
  eq(conferirAbastecimento(ab('n', '2026-01-05', 1500, 40), lista).erros, []);
  eq(conferirAbastecimento(ab('b', '2026-01-10', 2100, 40), lista).erros, []); // editar o próprio registro
});

test('avisa consumo fora do normal e salto grande de km', () => {
  const lista = [];
  for (let i = 0; i < 6; i++) lista.push(ab(`a${i}`, `2026-01-0${i + 1}`, 1000 + i * 400, 40));
  const { erros, avisos } = conferirAbastecimento(ab('n', '2026-01-09', 1000 + 5 * 400 + 900, 40), lista);
  eq(erros, []);
  assert.match(avisos[0], /22,5 km\/L; o normal deste veículo é 10,0 km\/L/);
  assert.match(conferirAbastecimento(ab('n', '2026-01-09', 9000, 400), lista).avisos[0], /Foram 6\.000 km/);
});

test('lista do que conferir: hodômetro que volta, consumo estranho, óleo sem tipo', () => {
  const abs = [];
  for (let i = 0; i < 6; i++) abs.push(ab(`a${i}`, `2026-01-0${i + 1}`, 1000 + i * 400, 40));
  abs.push(ab('volta', '2026-01-08', 2900, 40), ab('estranho', '2026-01-09', 3200, 5));
  const mans = [{ id: 'o', veiculo: 'v', data: '2026-01-02', servico: 'Troca de óleo', oleo: null }];
  const r = paraConferir({ abastecimentos: abs, manutencoes: mans });
  eq(r.map((x) => x.id), ['estranho', 'volta', 'o']);
  eq(paraConferir({ abastecimentos: abs.map((a) => ({ ...a, conferido: true })), manutencoes: [] }), []);
});

test('completa valor, preço e litros', () => {
  eq(completarLitros({ valor: 100, precoLitro: 5, litros: null }), { valor: 100, precoLitro: 5, litros: 20 });
  eq(completarLitros({ valor: 100, precoLitro: null, litros: 20 }), { valor: 100, precoLitro: 5, litros: 20 });
  eq(completarLitros({ valor: null, precoLitro: 5.69, litros: 10 }), { valor: 56.9, precoLitro: 5.69, litros: 10 });
});

test('resumos por veículo, mês e serviço', () => {
  const dados = {
    veiculos: [{ id: 'v' }],
    abastecimentos: [ab('a', '2026-01-01', 1000, 40), ab('b', '2026-02-01', 1400, 40)],
    manutencoes: [{ id: 'm', veiculo: 'v', data: '2026-02-10', custo: 300, servico: 'Pneus' }, { id: 'n', veiculo: 'v', data: '2026-02-11', custo: 100, servico: 'Pneus' }],
  };
  const [r] = resumoPorVeiculo(dados);
  eq([r.combustivel, r.manutencao, r.kmRodados, r.kmL, r.custoKm], [400, 400, 400, 10, 2]);
  eq(gastoPorMes(dados), [{ mes: '2026-01', combustivel: 200, manutencao: 0 }, { mes: '2026-02', combustivel: 200, manutencao: 400 }]);
  eq(gastoPorServico(dados), [{ servico: 'Pneus', total: 400, vezes: 2 }]);
});
