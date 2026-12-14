import test from 'node:test';
import assert from 'node:assert/strict';
import { data, dias, lerNumero, mes, moeda, numero, somarMeses } from '../../static/js/formato.js';

test('lê números do jeito que se digita', () => {
  for (const [texto, v] of [['5,69', 5.69], ['1.234,56', 1234.56], ['R$ 530,54', 530.54], ['116.867', 116867],
    ['116867', 116867], ['5.69', 5.69], ['', null], ['  ', null], ['abc', NaN], ['82.000 km', 82000]]) {
    assert.deepEqual(lerNumero(texto), v, texto);
  }
});

test('mostra números, dinheiro e datas', () => {
  assert.equal(numero(1234.5, 1), '1.234,5');
  assert.equal(moeda(530.54).replace(/\s/g, ' '), 'R$ 530,54');
  assert.equal(data('2026-03-02'), '02/03/2026');
  assert.equal(mes('2026-03'), 'mar/26');
});

test('soma meses sem passar do fim do mês', () => {
  assert.equal(somarMeses('2026-01-31', 1), '2026-02-28');
  assert.equal(somarMeses('2026-08-15', 6), '2027-02-15');
  assert.equal(dias('2026-01-01', '2026-03-01'), 59);
});
