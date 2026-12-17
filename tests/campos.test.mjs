import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PARTES, leerCabecera } from '../scripts/lib/partes.mjs';

const AUD = join('referencia', 'auditoria-seo', 'graphql', 'auditoria');
const FOTO = join('graphql', 'foto');
const IGNORAR = new Set(['query', 'edges', 'node', 'nodes', 'pageInfo', 'hasNextPage', 'endCursor',
  'first', 'after', 'cursor', 'sortKey', 'on']);

// Identificadores y alias de una consulta, sin comentarios, argumentos ni nombres de operación.
function campos(texto) {
  let t = texto.replace(/#[^\n]*/g, '').replace(/"[^"]*"/g, '""');
  // quita listas de argumentos (con paréntesis anidados)
  let out = '';
  let prof = 0;
  for (const c of t) {
    if (c === '(') prof++;
    else if (c === ')') prof--;
    else if (prof === 0) out += c;
  }
  out = out.replace(/\bquery\s+\w+/g, ' ').replace(/\bon\s+\w+/g, ' ');
  return new Set((out.match(/[A-Za-z_]\w*/g) ?? []).filter((x) => !IGNORAR.has(x)));
}

// R8: la conexión `barcodes` es INVALID en la Admin API validada; la foto pide el escalar `barcode`
// y el adaptador lo convierte a barcodes.nodes. Solo estos tokens de la auditoría se dan por cubiertos por `barcode`
// (type/value son los campos internos de barcodes).
const EQUIVALENCIAS = { products: { barcodes: 'barcode', type: 'barcode', value: 'barcode' } };

const leer = (dir, nombre) => campos(readFileSync(join(dir, `${nombre}.graphql`), 'utf8'));

const PARES = [
  ['shop', ['tienda']],
  ['products', ['productos.bulk']],
  ['collections', ['colecciones']],
  ['pages', ['paginas']],
  ['articles', ['articulos']],
  ['url-redirects', ['redirecciones']],
  ['menus', ['menus']],
  ['shop-locales', ['idiomas']],
  ['theme-main', ['temas']],
];

test('cada campo de la auditoría está en la foto', () => {
  const faltan = [];
  for (const [aud, fotos] of PARES) {
    const foto = new Set(fotos.flatMap((f) => [...leer(FOTO, f)]));
    const eq = EQUIVALENCIAS[aud] ?? {};
    const falta = [...leer(AUD, aud)].filter((c) => !foto.has(c) && !(eq[c] && foto.has(eq[c])));
    if (falta.length) faltan.push(`${aud} -> ${fotos.join('+')}: ${falta.join(', ')}`);
  }
  assert.deepEqual(faltan, [], `Faltan campos:\n${faltan.join('\n')}`);
});

test('los .graphql reales declaran parte válida y scopes', () => {
  const validas = new Set([...Object.keys(PARTES), 'base']);
  for (const f of readdirSync(FOTO).filter((x) => x.endsWith('.graphql'))) {
    const { parte, scopes } = leerCabecera(readFileSync(join(FOTO, f), 'utf8'));
    assert.ok(validas.has(parte), `${f}: parte inválida ${parte}`);
    const sinScope = /^#\s*Scopes:\s*-\s*$/m.test(readFileSync(join(FOTO, f), 'utf8')); // R9: `-` explícito
    assert.ok(scopes.length > 0 || sinScope, `${f}: sin # Scopes:`);
  }
});

test('las consultas bulk no paginan ni usan first', () => {
  for (const f of readdirSync(FOTO).filter((x) => x.endsWith('.bulk.graphql'))) {
    const t = readFileSync(join(FOTO, f), 'utf8').replace(/#[^\n]*/g, '');
    assert.doesNotMatch(t, /\bfirst\s*:|pageInfo|\$cursor/, f);
  }
});
