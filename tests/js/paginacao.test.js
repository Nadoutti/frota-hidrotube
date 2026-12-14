import test from 'node:test';
import assert from 'node:assert/strict';
import { numerosPagina, paginar } from '../../static/js/paginacao.js';

const lista = Array.from({ length: 60 }, (_, i) => i + 1);
const p = (pagina) => new URLSearchParams(pagina ? { pagina } : {});

test('corta a lista na página pedida', () => {
  const r = paginar(lista, p('2'), 25);
  assert.deepEqual([r.itens[0], r.itens.at(-1), r.pagina, r.paginas, r.de, r.ate], [26, 50, 2, 3, 26, 50]);
  assert.deepEqual(paginar(lista, p('3'), 25).itens, [51, 52, 53, 54, 55, 56, 57, 58, 59, 60]);
});

test('página fora do intervalo vai para a mais próxima', () => {
  assert.equal(paginar(lista, p('99'), 25).pagina, 3);
  assert.equal(paginar(lista, p('abc'), 25).pagina, 1);
  assert.equal(paginar(lista, p('-2'), 25).pagina, 1);
  assert.deepEqual(paginar([], p('2'), 25), { itens: [], pagina: 1, paginas: 1, total: 0, de: 0, ate: 0 });
});

test('números das páginas com reticências', () => {
  assert.deepEqual(numerosPagina(1, 3), [1, 2, 3]);
  assert.deepEqual(numerosPagina(1, 14), [1, 2, null, 14]);
  assert.deepEqual(numerosPagina(7, 14), [1, null, 6, 7, 8, null, 14]);
  assert.deepEqual(numerosPagina(3, 14), [1, 2, 3, 4, null, 14]); // não põe "…" no lugar de um número só
  assert.deepEqual(numerosPagina(14, 14), [1, null, 13, 14]);
});
