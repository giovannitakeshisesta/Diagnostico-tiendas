import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tempDir } from './helpers.mjs';
import { nodosDe } from '../referencia/auditoria-seo/scripts/lib.mjs';
import { materializar } from '../scripts/diagnostico/lib/materializar.mjs';

const CABECERAS = {
  'tienda': ['base', 'read_products'], 'idiomas': ['base', 'read_locales'], 'temas': ['base', 'read_themes'],
  'colecciones': ['base', 'read_products'], 'paginas': ['base', 'read_content'], 'articulos': ['base', 'read_content'],
  'menus': ['base', 'read_online_store_navigation'], 'redirecciones': ['seo', 'read_online_store_navigation'],
  'productos.bulk': ['productos', 'read_products'], 'cuentas-cliente': ['login', '-'],
  'rendimiento.shopifyql': ['velocidad', 'read_reports'],
};
const MAIN = { id: 'gid://shopify/OnlineStoreTheme/1', name: 'Mi tema', role: 'MAIN' };
const gid = (t, n) => `gid://shopify/${t}/${n}`;

function w(ruta, contenido) {
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, (typeof contenido === 'string' || Buffer.isBuffer(contenido)) ? contenido : JSON.stringify(contenido));
}
const leer = (ruta) => JSON.parse(readFileSync(ruta, 'utf8'));

// Foto mínima con los conjuntos que se piden; devuelve { root, dest }.
function fotoDe({ conjuntos = {}, jsonl, estado = {}, tema = true } = {}) {
  const root = tempDir('mat-root-');
  const dest = tempDir('mat-dest-');
  for (const [n, [parte, scopes]] of Object.entries(CABECERAS)) {
    w(join(root, 'graphql', 'foto', `${n}.graphql`), `# Parte: ${parte}\r\n# Scopes: ${scopes}\r\nquery X { shop { id } }`);
  }
  w(join(root, 'graphql', 'foto', 'shopifyql', '01-resumen-30d.shopifyql'), 'x');
  const d = join(root, 'foto', 'datos');
  const base = {
    tienda: { shop: { name: 'T', url: 'https://x.test' }, productsCount: { count: 1 } },
    idiomas: { shopLocales: [{ locale: 'es', primary: true }] },
    temas: { themes: { nodes: [{ id: 'gid://shopify/OnlineStoreTheme/9', name: 'Otro', role: 'UNPUBLISHED' }, MAIN] } },
    colecciones: { collections: { nodes: [{ handle: 'c' }] } },
    paginas: { pages: { nodes: [{ handle: 'p' }] } },
    articulos: { articles: { nodes: [{ handle: 'a' }] } },
    menus: { menus: { nodes: [{ handle: 'm' }] } },
    redirecciones: { urlRedirects: { nodes: [{ path: '/a', target: '/b' }] } },
    ...conjuntos,
  };
  const nombres = [];
  for (const [n, v] of Object.entries(base)) { w(join(d, `${n}.json`), v); nombres.push(n); }
  if (jsonl) { w(join(d, 'productos.jsonl'), jsonl.map((l) => JSON.stringify(l)).join('\n') + '\n'); nombres.push('productos'); }
  w(join(d, '_meta.json'), {
    fecha: '2026-12-15T00:00:00Z',
    conjuntos: nombres.map((nombre) => ({ nombre, status: 'ok', count: 1, ...(estado[nombre] || {}) })),
    tema: { status: 'ok' },
  });
  if (tema) {
    w(join(root, 'foto', 'tema', 'layout', 'theme.liquid'), '<html>{{ content_for_header }}</html>');
    w(join(root, 'foto', 'tema', 'assets', 'logo.png.url'), 'https://cdn/logo');
    w(join(root, 'foto', 'tema', 'assets', 'bin.png'), Buffer.from([137, 80, 0, 71]));
    w(join(root, 'foto', 'tema', '_ficheros.json'), []);
  }
  return { root, dest };
}

const LINEAS = [
  { id: gid('ProductVariant', 11), title: 'V1', barcode: '8412345678905', __parentId: gid('Product', 1) },
  { id: gid('ProductVariant', 12), title: 'V2', barcode: null, __parentId: gid('Product', 1) },
  { id: gid('MediaImage', 21), mediaContentType: 'IMAGE', alt: 'a', __parentId: gid('Product', 1) },
  { id: gid('Collection', 31), handle: 'todos', __parentId: gid('Product', 1) },
  { id: gid('Metafield', 41), namespace: 'custom', key: 'k', type: 'single_line_text_field', __parentId: gid('Product', 1) },
  { id: gid('Product', 1), handle: 'uno', title: 'Uno' },
  { id: gid('Product', 2), handle: 'dos', title: 'Dos' },
];

test('reconstruye productos del JSONL aunque los hijos lleguen antes que el padre', () => {
  const { root, dest } = fotoDe({ jsonl: LINEAS });
  materializar(root, dest, ['productos']);
  const nodes = leer(join(dest, 'datos', 'products.json')).data.products.nodes;
  assert.deepEqual(nodes.map((p) => p.handle), ['uno', 'dos']);
  const [uno, dos] = nodes;
  assert.equal(uno.variants.nodes.length, 2);
  assert.equal(uno.media.nodes[0].mediaContentType, 'IMAGE');
  assert.equal(uno.collections.nodes[0].handle, 'todos');
  assert.equal(uno.metafields.nodes[0].key, 'k');
  assert.equal(uno.variants.nodes[0].__parentId, undefined);
  assert.deepEqual(dos.variants.nodes, []);
});

test('une códigos de barras de variantes.jsonl por id de variante', () => {
  const { root, dest } = fotoDe({ jsonl: LINEAS });
  materializar(root, dest, ['productos']);
  const [v1, v2] = leer(join(dest, 'datos', 'products.json')).data.products.nodes[0].variants.nodes;
  assert.deepEqual(v1.barcodes, { nodes: [{ type: null, value: '8412345678905' }] });
  assert.deepEqual(v2.barcodes, { nodes: [] });
});

test('parte productos no marcada: products.json sin nodos aunque exista un productos.jsonl viejo, y _export lo marca como no marcado', () => {
  const { root, dest } = fotoDe({ jsonl: LINEAS });
  const { bloques } = materializar(root, dest, ['seo']);
  assert.deepEqual(leer(join(dest, 'datos', 'products.json')).data.products.nodes, []);
  assert.deepEqual(bloques.products, { ok: false, scope: 'read_products', error: 'Parte no marcada en este diagnóstico' });
  assert.deepEqual(leer(join(dest, 'datos', '_export.json')).bloques.products, bloques.products);
  assert.equal(bloques.pages.ok, true);
  assert.equal(bloques['url-redirects'].ok, true);
});

test('theme-files incluye layout/theme.liquid con su contenido (y omite binarios y .url)', () => {
  const { root, dest } = fotoDe();
  materializar(root, dest, ['tema']);
  const j = leer(join(dest, 'datos', 'theme-files.json'));
  assert.equal(j.tema, 'Mi tema');
  const nodes = j.data.theme.files.nodes;
  assert.equal(nodes.find((f) => f.filename === 'layout/theme.liquid').body.content, '<html>{{ content_for_header }}</html>');
  assert.deepEqual(nodes.map((f) => f.filename), ['layout/theme.liquid']);
  assert.equal(leer(join(dest, 'datos', 'theme-main.json')).data.themes.nodes[0].name, 'Mi tema');
});

test('conjunto sin_permiso en _meta → _export ok:false con su mensaje', () => {
  const { root, dest } = fotoDe({ estado: { paginas: { status: 'sin_permiso', mensaje: 'falta read_content' } } });
  const { bloques } = materializar(root, dest, ['seo']);
  assert.deepEqual(bloques.pages, { ok: false, scope: 'read_content', error: 'falta read_content' });
});

test('shop une cuentas-cliente solo con la parte login; shop-locales y copias web/rendimiento', () => {
  const { root, dest } = fotoDe({ conjuntos: { 'cuentas-cliente': { shop: { customerAccountsV2: { customerAccountsVersion: 'NEW' } } } } });
  w(join(root, 'foto', 'web', 'login.json'), { a: 1 });
  w(join(root, 'foto', 'datos', 'rendimiento', 'rendimiento-resumen-30d.json'), { data: { shopifyqlQuery: {} } });
  materializar(root, dest, ['login']);
  const shop = leer(join(dest, 'datos', 'shop.json')).data.shop;
  assert.equal(shop.name, 'T');
  assert.equal(shop.customerAccountsV2.customerAccountsVersion, 'NEW');
  assert.equal(leer(join(dest, 'datos', 'shop-locales.json')).data.shopLocales[0].locale, 'es');
  assert.deepEqual(leer(join(dest, 'datos', 'login.json')), { a: 1 });
  assert.equal(existsSync(join(dest, 'datos', 'web-opciones.json')), false);
  assert.equal(existsSync(join(dest, 'datos', 'rendimiento-resumen-30d.json')), false); // velocidad no marcada
  const dest2 = tempDir('mat-dest-');
  const r2 = materializar(root, dest2, ['seo']);
  assert.equal(leer(join(dest2, 'datos', 'shop.json')).data.shop.customerAccountsV2, undefined);
  assert.equal(r2.bloques['rendimiento-resumen-30d'].ok, false);
});

test('velocidad marcada copia rendimiento-<n>.json', () => {
  const { root, dest } = fotoDe();
  w(join(root, 'foto', 'datos', 'rendimiento', 'rendimiento-resumen-30d.json'), { data: { shopifyqlQuery: { x: 1 } } });
  const { bloques } = materializar(root, dest, ['velocidad']);
  assert.equal(leer(join(dest, 'datos', 'rendimiento-resumen-30d.json')).data.shopifyqlQuery.x, 1);
  assert.equal(bloques['rendimiento-resumen-30d'].ok, true);
});

// Revisión ronda 1: nodosDe de la auditoría solo reconoce conexiones con pageInfo.
test('nodosDe de la auditoría lee cada fichero de conexión producido', () => {
  const { root, dest } = fotoDe({ jsonl: LINEAS });
  materializar(root, dest, ['seo', 'productos']);
  const n = (x) => nodosDe(dest, x);
  assert.deepEqual(n('products').map((p) => p.handle), ['uno', 'dos']);
  assert.equal(n('collections')[0].handle, 'c');
  assert.equal(n('pages')[0].handle, 'p');
  assert.equal(n('articles')[0].handle, 'a');
  assert.equal(n('url-redirects')[0].path, '/a');
  assert.equal(n('menus')[0].handle, 'm');
  const d2 = tempDir('mat-dest-');
  materializar(root, d2, ['seo']); // productos no marcada: vacío pero legible
  assert.deepEqual(nodosDe(d2, 'products'), []);
});
