// Tests de los arreglos de la v2 del diagnóstico (spec 2026-12-17-diagnostico-v2-design.md):
// falsos positivos de la primera prueba real y comprobaciones nuevas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crearDiagnostico } from './diag-helpers.mjs';
import { guardarJSON, hallazgo, publicadoEnTienda } from '../scripts/diagnostico/lib/comun.mjs';
import { revisarSitemap } from '../scripts/diagnostico/revisar-sitemap.mjs';
import { revisarUrls } from '../scripts/diagnostico/revisar-urls.mjs';
import { analizarAdmin, destinosDeMenu } from '../scripts/diagnostico/analizar-admin.mjs';
import { unirHallazgos } from '../scripts/diagnostico/unir-hallazgos.mjs';

const BASE = 'https://tienda.test';
const HOST = 'tienda.test';
const ids = (H) => H.map((h) => h.id);
const buscar = (H, id) => H.find((h) => h.id === id);

// --- producto publicado -------------------------------------------------------------
test('publicadoEnTienda: onlineStoreUrl o publishedAt, y siempre ACTIVE', () => {
  assert.equal(publicadoEnTienda({ status: 'ACTIVE', onlineStoreUrl: `${BASE}/products/a` }), true);
  assert.equal(publicadoEnTienda({ status: 'ACTIVE', onlineStoreUrl: null, publishedAt: '2026-01-01T00:00:00Z' }), true);
  assert.equal(publicadoEnTienda({ status: 'ACTIVE', onlineStoreUrl: null, publishedAt: null }), false);
  assert.equal(publicadoEnTienda({ status: 'DRAFT', publishedAt: '2026-01-01T00:00:00Z' }), false);
});

test('admin: con la tienda cerrada (sin onlineStoreUrl) los productos publicados se revisan igual', () => {
  const p = (h) => ({ id: h, handle: h, title: h, status: 'ACTIVE', onlineStoreUrl: null, publishedAt: '2026-01-01T00:00:00Z', seo: { title: null, description: null }, description: '' });
  const dir = crearDiagnostico({ shop: { primaryDomain: { url: BASE, sslEnabled: true }, description: 'x'.repeat(100) }, products: [p('a'), p('b')] });
  const H = analizarAdmin(dir);
  assert.ok(buscar(H, 'admin.producto.title-sin-personalizar'), ids(H).join(', '));
  assert.ok(buscar(H, 'admin.producto.meta-vacia'));
  assert.ok(buscar(H, 'admin.producto.sin-descripcion'));
  assert.match(buscar(H, 'admin.productos.inventario').detalle, /2 activos y publicados/);
});

// --- sitemap y robots -----------------------------------------------------------------
const SHOP = { primaryDomain: { url: BASE }, myshopifyDomain: HOST }; // sin dominio propio
function web(cambios = {}) {
  const ok = (url, html = '') => ({ url, final: url, estado: 200, cadena: [], cabeceras: {}, html });
  const mapa = {
    [`${BASE}/`]: ok(`${BASE}/`, '<html></html>'),
    [`http://${HOST}/`]: { url: `http://${HOST}/`, final: `${BASE}/`, estado: 200, cadena: [{ estado: 301, hacia: `${BASE}/` }], cabeceras: {}, html: '' },
    [`${BASE}/robots.txt`]: ok(`${BASE}/robots.txt`, `User-agent: *\nDisallow: /cdn/wpm/*.js\nDisallow: /cart.js\nDisallow: /*/cart.js\nDisallow: /cart\nSitemap: ${BASE}/sitemap.xml\n`),
    [`${BASE}/llms.txt`]: ok(`${BASE}/llms.txt`, 'x'),
    [`${BASE}/sitemap.xml`]: ok(`${BASE}/sitemap.xml`, `<urlset><url><loc>${BASE}/products/a</loc></url></urlset>`),
    [`${BASE}/products/a`]: ok(`${BASE}/products/a`),
    ...cambios,
  };
  const llamadas = [];
  const obtener = async (url) => { llamadas.push(url); return mapa[url] ?? { url, final: url, estado: 0, error: 'certificado no válido', cadena: [] }; };
  obtener.llamadas = llamadas;
  return obtener;
}

test('robots.txt: los Disallow por defecto de Shopify no son bloqueos peligrosos', async () => {
  const dir = crearDiagnostico({ shop: SHOP, products: [{ id: 'a', handle: 'a', status: 'ACTIVE', publishedAt: '2026-01-01' }] });
  const H = await revisarSitemap(dir, { obtener: web() });
  assert.equal(buscar(H, 'web.robots-bloqueos'), undefined, ids(H).join(', '));
});

test('robots.txt: bloquear una sección o los assets del tema sí es peligroso', async () => {
  const dir = crearDiagnostico({ shop: SHOP });
  const robots = { url: `${BASE}/robots.txt`, final: `${BASE}/robots.txt`, estado: 200, cadena: [], cabeceras: {}, html: 'User-agent: *\nDisallow: /cdn/wpm/*.js\nDisallow: /collections\nDisallow: /cdn/shop/t/1/assets/app.js\n' };
  const H = await revisarSitemap(dir, { obtener: web({ [`${BASE}/robots.txt`]: robots }) });
  const h = buscar(H, 'web.robots-bloqueos');
  assert.ok(h);
  assert.equal(h.afectados, 2);
  assert.match(h.detalle, /\/collections/);
  assert.doesNotMatch(h.detalle, /wpm/);
});

test('versiones del dominio: sin dominio propio no se prueba www. (un error de certificado no es un fallo)', async () => {
  const dir = crearDiagnostico({ shop: SHOP });
  const obtener = web();
  const H = await revisarSitemap(dir, { obtener });
  assert.equal(buscar(H, 'web.versiones-dominio'), undefined);
  assert.ok(!obtener.llamadas.some((u) => u.includes('www.')));
});

test('versiones del dominio: con dominio propio sí se prueba www.', async () => {
  const dir = crearDiagnostico({ shop: { primaryDomain: { url: BASE }, myshopifyDomain: 'otra.test' } });
  const obtener = web();
  const H = await revisarSitemap(dir, { obtener });
  assert.ok(obtener.llamadas.includes(`https://www.${HOST}/`));
  assert.equal(buscar(H, 'web.versiones-dominio').total, 3);
});

test('sitemap: un producto con publishedAt y sin onlineStoreUrl no «sobra»', async () => {
  const dir = crearDiagnostico({ shop: SHOP, products: [{ id: 'a', handle: 'a', status: 'ACTIVE', onlineStoreUrl: null, publishedAt: '2026-01-01' }] });
  const H = await revisarSitemap(dir, { obtener: web() });
  assert.equal(buscar(H, 'web.sitemap-sobran-productos'), undefined);
  assert.equal(buscar(H, 'web.sitemap-faltan-productos'), undefined);
});

// --- texto de relleno -------------------------------------------------------------------
test('web.texto-relleno: Lorem ipsum visible o dentro del JSON-LD; no cuenta el de un <script>', async () => {
  const dir = crearDiagnostico({ shop: { primaryDomain: { url: BASE } } });
  const pag = (url, cuerpo = '', ld = '') => ({ url, final: url, estado: 200, cadena: [], cabeceras: {}, html: `<html><head><title>T</title>${ld}</head><body><h1>T</h1>${cuerpo}</body></html>` });
  const faq = '<script type="application/ld+json">{"@type":"FAQPage","mainEntity":[{"@type":"Question","name":"¿Lorem ipsum dolor sit amet?"}]}</script>';
  const mapa = {
    [`${BASE}/`]: pag(`${BASE}/`, '<p>Lorem ipsum dolor sit amet, consectetur.</p>'),
    [`${BASE}/manual`]: pag(`${BASE}/manual`, '<p>Texto real</p>', faq),
    [`${BASE}/sana`]: pag(`${BASE}/sana`, '<p>Aceite de oliva</p><script>var x="lorem ipsum";</script>'),
  };
  const H = await revisarUrls(dir, { obtener: async (u) => mapa[u], urls: Object.keys(mapa) });
  const h = buscar(H, 'web.texto-relleno');
  assert.ok(h, ids(H).join(', '));
  assert.equal(h.severidad, 'alta');
  assert.equal(h.afectados, 2);
  assert.ok(h.cliente);
  assert.equal(h.recursos.find((r) => r.titulo.endsWith('/manual')).enDatosEstructurados, true);
});

// --- menús ------------------------------------------------------------------------------
test('destinosDeMenu: página inexistente, blog vacío, colección vacía, prefijo de idioma y enlaces externos', () => {
  const items = [
    { menu: 'legal', title: 'Cookies', url: '/pages/politica-de-cookies' },
    { menu: 'main', title: 'Contacto', url: '/en/pages/contact' },
    { menu: 'main', title: 'Blog', url: '/en/blogs/news' },
    { menu: 'main', title: 'Artículos', url: '/blogs/blog' },
    { menu: 'main', title: 'Vacía', url: '/collections/vacia' },
    { menu: 'main', title: 'Todo', url: '/collections/all' },
    { menu: 'main', title: 'Fuera', url: 'https://otra.test/pages/nada' },
    { menu: 'main', title: 'Absoluto', url: `${BASE}/pages/nada` },
    { menu: 'main', title: 'Producto', url: '/products/no-existe' },
  ];
  const { rotos, vacios } = destinosDeMenu(items, {
    locales: ['es', 'en'], host: HOST,
    paginas: [{ handle: 'contact', isPublished: true }],
    colecciones: [{ handle: 'vacia', productsCount: { count: 0 } }],
    blogs: [{ handle: 'news' }, { handle: 'blog' }],
    articulos: [{ handle: 'x', blog: { handle: 'blog' }, isPublished: true }],
    productos: null,
  });
  assert.deepEqual(rotos.map((r) => r.ruta), ['/pages/politica-de-cookies', '/pages/nada']);
  assert.deepEqual(vacios.map((r) => [r.ruta, r.motivo]), [['/blogs/news', 'blog sin artículos publicados'], ['/collections/vacia', 'colección sin productos']]);
});

test('destinosDeMenu: sin el conjunto descargado (null) no se juzga ese tipo de enlace', () => {
  const { rotos, vacios } = destinosDeMenu([{ title: 'A', url: '/pages/a' }, { title: 'B', url: '/blogs/b' }], { paginas: null, blogs: null });
  assert.equal(rotos.length + vacios.length, 0);
});

test('admin.menu.enlace-roto y enlace-vacio salen del análisis del Admin', () => {
  const dir = crearDiagnostico({
    shop: { primaryDomain: { url: BASE, sslEnabled: true }, description: 'x'.repeat(100) },
    'shop-locales': [{ locale: 'es', primary: true, published: true }],
    pages: [], blogs: [{ handle: 'news' }], articles: [],
    menus: [{ handle: 'main', items: [{ title: 'Cookies', url: '/pages/cookies', items: [] }, { title: 'Blog', url: '/blogs/news', items: [] }] }],
  });
  const H = analizarAdmin(dir);
  assert.equal(buscar(H, 'admin.menu.enlace-roto').afectados, 1);
  assert.equal(buscar(H, 'admin.menu.enlace-vacio').afectados, 1);
});

// --- notas por área -------------------------------------------------------------------------
function carpeta(hs) {
  const dir = crearDiagnostico({ shop: { name: 'T', primaryDomain: { url: BASE } } });
  guardarJSON(join(dir, 'analisis', 'x.hallazgos.json'), { hallazgos: hs.map((h) => hallazgo(h)) });
  unirHallazgos(dir);
  return JSON.parse(readFileSync(join(dir, 'hallazgos.json'), 'utf8'));
}
const area = (o, id) => o.areas.find((a) => a.id === id);

test('rendimiento sin medición real: hallazgos del tema, pero el área no tiene nota', () => {
  const o = carpeta([
    { id: 'tema.scripts-terceros', area: 'rendimiento', fuente: 'tema', severidad: 'media' },
    { id: 'rendimiento.sin-datos', area: 'rendimiento', fuente: 'estadisticas', severidad: 'info' },
  ]);
  assert.equal(area(o, 'rendimiento').evaluada, false);
  assert.equal(area(o, 'rendimiento').nota, null);
  assert.equal(area(o, 'rendimiento').hallazgos, 2);
});

test('un área con solo avisos pendientes de tipo info no tiene nota', () => {
  const o = carpeta([{ id: 'manual.movil', area: 'movil-ux', fuente: 'manual', severidad: 'info', estado: 'pendiente_verificar' }]);
  assert.equal(area(o, 'movil-ux').evaluada, false);
  const p = carpeta([{ id: 'manual.movil', area: 'movil-ux', fuente: 'manual', severidad: 'baja', estado: 'confirmado' }]);
  assert.equal(area(p, 'movil-ux').evaluada, true);
});

test('rendimiento: confirmar a mano un hallazgo del tema no es una medición', () => {
  const o = carpeta([{ id: 'tema.scripts-terceros', area: 'rendimiento', fuente: 'manual', severidad: 'baja' }]);
  assert.equal(area(o, 'rendimiento').evaluada, false);
});

test('rendimiento con estadísticas o con captura manual: el área tiene nota', () => {
  for (const fuente of ['estadisticas', 'manual']) {
    const o = carpeta([{ id: 'rendimiento.lcp', area: 'rendimiento', fuente, severidad: 'media' }]);
    assert.equal(area(o, 'rendimiento').evaluada, true, fuente);
    assert.equal(area(o, 'rendimiento').nota, 95);
  }
});

test('área idiomas: solo aparece si hay hallazgos de idiomas', () => {
  assert.equal(area(carpeta([{ id: 'a', area: 'on-page', severidad: 'baja' }]), 'idiomas'), undefined);
  const o = carpeta([{ id: 'idiomas.web.sin-traducir', area: 'idiomas', severidad: 'alta' }]);
  assert.equal(area(o, 'idiomas').evaluada, true);
  assert.equal(area(o, 'idiomas').cliente, 'Idiomas');
});

test('robots sin Sitemap con la tienda cerrada: pendiente de verificar, no confirmado', async () => {
  const dir = crearDiagnostico({ shop: SHOP });
  const robots = { url: `${BASE}/robots.txt`, final: `${BASE}/robots.txt`, estado: 200, cadena: [], cabeceras: {}, html: 'User-agent: *\nDisallow: /admin\n' };
  for (const conContraseña of [true, false]) {
    const H = await revisarSitemap(dir, { obtener: web({ [`${BASE}/robots.txt`]: robots }), conContraseña });
    const h = buscar(H, 'web.robots-sin-sitemap');
    assert.ok(h, ids(H).join(', '));
    assert.equal(h.estado, conContraseña ? 'pendiente_verificar' : 'confirmado');
  }
});
