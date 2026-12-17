import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { selectUrls } from '../scripts/lib/urls.mjs';
import { tempDir } from './helpers.mjs';

const BASE = 'https://x.com';

// Datos mínimos con la forma de las respuestas de graphql/foto/ (spec 7.2, plan Task 3).
function datos(overrides = {}) {
  const files = {
    'tienda.json': { shop: { primaryDomain: { url: `${BASE}/` } } },
    'idiomas.json': { shopLocales: [{ locale: 'es', primary: true, published: true }] },
    'mercados.json': { webPresences: { nodes: [] } },
    'productos.jsonl': [
      { id: 'gid://shopify/Product/1', handle: 'camisa', status: 'ACTIVE', templateSuffix: null },
      { id: 'gid://shopify/ProductVariant/9', __parentId: 'gid://shopify/Product/1' },
      { id: 'gid://shopify/Product/2', handle: 'pantalon', status: 'ACTIVE', templateSuffix: null },
      { id: 'gid://shopify/Product/3', handle: 'pack-verano', status: 'ACTIVE', templateSuffix: 'pack' },
      { id: 'gid://shopify/Product/4', handle: 'borrador', status: 'DRAFT', templateSuffix: 'otra' },
    ],
    'colecciones.json': { collections: { nodes: [
      { handle: 'vacia', templateSuffix: null, productsCount: { count: 0 } },
      { handle: 'camisas', templateSuffix: null, productsCount: { count: 5 } },
    ] } },
    'paginas.json': { pages: { nodes: [
      { handle: 'oculta', templateSuffix: null, isPublished: false },
      { handle: 'contacto', templateSuffix: 'contact', isPublished: true },
    ] } },
    'blogs.json': { blogs: { nodes: [{ handle: 'noticias', templateSuffix: null }] } },
    'articulos.json': { articles: { nodes: [{ handle: 'hola', blog: { handle: 'noticias' }, templateSuffix: null, isPublished: true }] } },
    'menus.json': { menus: { nodes: [
      { handle: 'main-menu', items: [
        { url: '/', items: [] },
        { url: '/collections/camisas', items: [] },
        { url: '/pages/sobre-nosotros', items: [{ url: 'https://instagram.com/x', items: [] }] },
      ] },
      { handle: 'footer', items: [{ url: '/pages/envios', items: [] }] },
      { handle: 'otro-menu', items: [{ url: '/pages/no-sale', items: [] }] },
    ] } },
    ...overrides,
  };
  const dir = tempDir();
  for (const [name, value] of Object.entries(files)) {
    if (value === undefined) continue;
    const text = name.endsWith('.jsonl') ? value.map((l) => JSON.stringify(l)).join('\n') + '\n' : JSON.stringify(value);
    writeFileSync(join(dir, name), text);
  }
  return dir;
}

const of = (urls, kind) => urls.filter((u) => u.kind === kind);

test('un producto ACTIVE por plantilla (null → default)', () => {
  const p = of(selectUrls(datos()), 'producto');
  assert.deepEqual(p.map((u) => [u.template, u.url]), [
    ['default', `${BASE}/products/camisa`],
    ['pack', `${BASE}/products/pack-verano`],
  ]);
});

test('la colección vacía no sale', () => {
  const c = of(selectUrls(datos()), 'coleccion');
  assert.deepEqual(c.map((u) => u.url), [`${BASE}/collections/camisas`]);
});

test('home, página publicada, blog y artículo del idioma principal', () => {
  const urls = selectUrls(datos());
  assert.deepEqual(of(urls, 'home').map((u) => [u.url, u.locale]), [[BASE, 'es']]);
  assert.deepEqual(of(urls, 'pagina').map((u) => [u.template, u.url]), [['contact', `${BASE}/pages/contacto`]]);
  assert.deepEqual(of(urls, 'blog').map((u) => u.url), [`${BASE}/blogs/noticias`]);
  assert.deepEqual(of(urls, 'articulo').map((u) => u.url), [`${BASE}/blogs/noticias/hola`]);
});

test('menús principal y pie: solo enlaces internos, sin repetir URLs ya elegidas', () => {
  const m = of(selectUrls(datos()), 'menu');
  assert.deepEqual(m.map((u) => u.url), [`${BASE}/pages/sobre-nosotros`, `${BASE}/pages/envios`]);
});

test('sin URLs repetidas', () => {
  const urls = selectUrls(datos()).map((u) => u.url);
  assert.equal(new Set(urls).size, urls.length);
});

test('idioma adicional: home y primer producto con la URL raíz de webPresences', () => {
  const d = datos({
    'idiomas.json': { shopLocales: [
      { locale: 'es', primary: true, published: true },
      { locale: 'en', primary: false, published: true },
      { locale: 'fr', primary: false, published: false },
    ] },
    'mercados.json': { webPresences: { nodes: [{ rootUrls: [{ locale: 'es', url: `${BASE}/` }, { locale: 'en', url: `${BASE}/en` }] }] } },
  });
  const en = selectUrls(d).filter((u) => u.locale === 'en');
  assert.deepEqual(en.map((u) => [u.kind, u.url]), [['home', `${BASE}/en`], ['producto', `${BASE}/en/products/camisa`]]);
  assert.equal(selectUrls(d).filter((u) => u.locale === 'fr').length, 0);
});

test('idioma adicional sin rootUrl: <dominio>/<idioma>', () => {
  const d = datos({ 'idiomas.json': { shopLocales: [
    { locale: 'es', primary: true, published: true },
    { locale: 'ca', primary: false, published: true },
  ] } });
  assert.deepEqual(selectUrls(d).filter((u) => u.locale === 'ca').map((u) => u.url), [`${BASE}/ca`, `${BASE}/ca/products/camisa`]);
});

test('tienda sin blog ni productos: no lanza y omite lo que no existe', () => {
  const d = datos({ 'blogs.json': undefined, 'articulos.json': undefined, 'productos.jsonl': [] });
  const urls = selectUrls(d);
  assert.equal(of(urls, 'blog').length + of(urls, 'articulo').length + of(urls, 'producto').length, 0);
  assert.equal(of(urls, 'home').length, 1);
});

test('enlaces de menú con prefijo de otro idioma (/en/...) se leen en el idioma principal', () => {
  const d = datos({
    'idiomas.json': { shopLocales: [
      { locale: 'es', primary: true, published: true },
      { locale: 'en', primary: false, published: true },
    ] },
    'mercados.json': { webPresences: { nodes: [{ rootUrls: [{ locale: 'es', url: `${BASE}/` }, { locale: 'en', url: `${BASE}/en` }] }] } },
    'menus.json': { menus: { nodes: [{ handle: 'main-menu', items: [
      { url: '/en/products/camisa', items: [] },
      { url: '/en/pages/sobre-nosotros', items: [] },
      { url: '/enlaces', items: [] },
    ] }] } },
  });
  const urls = selectUrls(d);
  assert.deepEqual(of(urls, 'menu').map((u) => u.url), [`${BASE}/pages/sobre-nosotros`, `${BASE}/enlaces`]);
  assert.ok(!urls.some((u) => u.locale === 'es' && u.url.includes('/en/')));
  assert.deepEqual(urls.filter((u) => u.locale === 'en').map((u) => [u.kind, u.url]),
    [['home', `${BASE}/en`], ['producto', `${BASE}/en/products/camisa`]]);
});

test('productos ACTIVE pero no publicados en la tienda online (onlineStoreUrl null) no se eligen', () => {
  const d = datos({ 'productos.jsonl': [
    { id: 'gid://shopify/Product/1', handle: 'oculto', status: 'ACTIVE', templateSuffix: null, onlineStoreUrl: null },
    { id: 'gid://shopify/Product/2', handle: 'visible', status: 'ACTIVE', templateSuffix: null, onlineStoreUrl: `${BASE}/products/visible` },
  ] });
  assert.deepEqual(of(selectUrls(d), 'producto').map((u) => u.url), [`${BASE}/products/visible`]);
});

test('si ningún producto trae onlineStoreUrl (tienda con contraseña), se usan los ACTIVE', () => {
  const d = datos({ 'productos.jsonl': [
    { id: 'gid://shopify/Product/1', handle: 'daily', status: 'ACTIVE', templateSuffix: '', onlineStoreUrl: null },
    { id: 'gid://shopify/Product/2', handle: 'pack', status: 'ACTIVE', templateSuffix: 'pack', onlineStoreUrl: null },
  ] });
  assert.deepEqual(of(selectUrls(d), 'producto').map((u) => [u.template, u.url]),
    [['default', `${BASE}/products/daily`], ['pack', `${BASE}/products/pack`]]);
});
