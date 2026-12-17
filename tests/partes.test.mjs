import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempDir } from './helpers.mjs';
import { leerCabecera, resolverPartes, conjuntosDe, scopesDe } from '../scripts/lib/partes.mjs';

test('leerCabecera lee Parte y Scopes con CRLF', () => {
  const r = leerCabecera('# Parte: productos\r\n# Scopes: read_products\r\nquery X { shop { id } }');
  assert.deepEqual(r, { parte: 'productos', scopes: ['read_products'] });
});

test('sin línea Parte la parte es base', () => {
  assert.equal(leerCabecera('query X { shop { id } }').parte, 'base');
});

test('resolverPartes(login) añade tema y activa web', () => {
  const r = resolverPartes(['login']);
  assert.ok(r.partes.includes('tema'));
  assert.deepEqual(r.añadidas, ['tema']);
  assert.equal(r.web, true);
});

test('resolverPartes(null) devuelve las 10 partes', () => {
  assert.equal(resolverPartes(null).partes.length, 10);
});

test('resolverPartes con parte desconocida lanza', () => {
  assert.throws(() => resolverPartes(['foo']), /Parte desconocida: foo/);
});

test('resolverPartes(productos) no necesita web', () => {
  assert.equal(resolverPartes(['productos']).web, false);
});

test('resolverPartes(seo) activa web y sitemap', () => {
  const r = resolverPartes(['seo']);
  assert.equal(r.web, true);
  assert.equal(r.sitemap, true);
});

function montar() {
  const raiz = tempDir('partes-');
  mkdirSync(join(raiz, 'graphql', 'foto'), { recursive: true });
  mkdirSync(join(raiz, 'graphql', 'foto-tema'), { recursive: true });
  writeFileSync(join(raiz, 'graphql', 'foto', 'a.graphql'), 'query A { shop { id } }');
  writeFileSync(join(raiz, 'graphql', 'foto', 'b.graphql'),
    '# Parte: productos\r\n# Scopes: read_products\r\nquery B { shop { id } }');
  writeFileSync(join(raiz, 'graphql', 'foto-tema', 'c.graphql'),
    '# Parte: tema\n# Scopes: read_themes\nquery C { shop { id } }');
  return raiz;
}

test('conjuntosDe(resumen) devuelve solo los de parte base', () => {
  const raiz = montar();
  const r = conjuntosDe(join(raiz, 'graphql', 'foto'), ['resumen']);
  assert.deepEqual(r, [join(raiz, 'graphql', 'foto', 'a.graphql')]);
});

test('scopesDe une scopes y añade read_themes solo con tema', () => {
  const raiz = montar();
  assert.deepEqual(scopesDe(raiz, ['productos']), ['read_products']);
  assert.deepEqual(scopesDe(raiz, ['productos', 'tema']), ['read_products', 'read_themes']);
});

test('leerCabecera trata `# Scopes: -` como lista vacía (CRLF incluido)', () => {
  assert.deepEqual(leerCabecera('# Parte: login\r\n# Scopes: -\r\nquery X { shop { id } }').scopes, []);
  assert.deepEqual(leerCabecera('# Scopes: -\nquery X { shop { id } }').scopes, []);
});

test('mercados.graphql conserva parte base y scopes de lectura y pide moneda y direcciones', async () => {
  const { readFileSync } = await import('node:fs');
  const texto = readFileSync(new URL('../graphql/foto/mercados.graphql', import.meta.url), 'utf8');
  assert.deepEqual(leerCabecera(texto), { parte: 'base', scopes: ['read_markets', 'read_locales', 'read_markets_home'] });
  assert.match(texto, /currencySettings\s*\{\s*baseCurrency\s*\{\s*currencyCode\s+currencyName\s*\}\s*localCurrencies\s*\}/);
  assert.match(texto, /webPresences\(first:\s*\d+\)\s*\{\s*nodes\s*\{\s*rootUrls\s*\{\s*locale\s+url\s*\}/);
});
