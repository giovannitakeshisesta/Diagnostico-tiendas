import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimar } from '../scripts/lib/estimacion.mjs';

const tienda = (n) => ({ productsCount: { count: n, precision: 'EXACT' } });

test('más de 10 000 productos → grande', () => {
  assert.equal(estimar({ tienda: tienda(10001), partes: ['productos'] }).grande, true);
  assert.equal(estimar({ tienda: tienda(500), partes: ['productos'] }).grande, false);
});

test('estimación > 900 s → grande', () => {
  const previo = { conjuntos: [{ nombre: 'productos', duracionMs: 901000 }] };
  const r = estimar({ tienda: tienda(10), partes: ['productos'], metaPrevio: previo });
  assert.equal(r.segundos, 901);
  assert.equal(r.grande, true);
});

test('sin productos en las partes, el recuento de productos no suma', () => {
  const r = estimar({ tienda: tienda(50000), partes: ['resumen'] });
  assert.equal(r.grande, false);
  assert.deepEqual(Object.keys(r.detalle), ['resumen']);
});
