import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crearDiagnostico } from './diag-helpers.mjs';
import { muestraUrls, revisarUrls } from '../scripts/diagnostico/revisar-urls.mjs';

const BASE = 'https://tienda.test';
const buscar = (H, id) => H.find((h) => h.id === id);
function esperar(H, id, severidad) {
  const h = buscar(H, id);
  assert.ok(h, `falta ${id}; hay: ${H.map((x) => x.id).join(', ')}`);
  if (severidad) assert.equal(h.severidad, severidad, `severidad de ${id}`);
  return h;
}

// --- web falsa -------------------------------------------------------------------
const LD = (o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
const PRODUCTO_LD = { '@type': 'Product', name: 'Camiseta', brand: 'Marca', image: 'https://tienda.test/i.png', offers: { '@type': 'Offer', price: '10.00', availability: 'https://schema.org/InStock' } };
const MIGAS = LD({ '@type': 'BreadcrumbList' });
const canonDe = (url) => url.split('?')[0].replace(/\/collections\/[^/]+\/products\//, '/products/');

// Página sana por defecto; `o` cambia lo que cada test necesita (null quita el elemento).
function pagina(url, o = {}) {
  const { title = 'Camiseta azul | Tienda', meta = 'descripcion', h1 = ['Titulo'], canon = canonDe(url), robots, ld = '', cuerpo = '<img src="a.png" alt="a">' } = o;
  const html = `<html lang="es"><head>${title === null ? '' : `<title>${title}</title>`}${meta === null ? '' : `<meta name="description" content="${meta}">`}${canon === null ? '' : `<link rel="canonical" href="${canon}">`}${robots ? `<meta name="robots" content="${robots}">` : ''}${ld}</head><body>${h1.map((t) => `<h1>${t}</h1>`).join('')}${cuerpo}</body></html>`;
  return { url, final: o.final ?? url, estado: o.estado ?? 200, cadena: o.cadena ?? [], cabeceras: o.cabeceras ?? {}, html };
}
// La versión sana según el tipo de URL.
function sana(url) {
  const ruta = url.replace(BASE, '');
  if (ruta.includes('pagina-que-no-existe')) return pagina(url, { estado: 404, ld: '' });
  if (ruta.startsWith('/search')) return pagina(url, { robots: 'noindex' });
  if (ruta === '/') return pagina(url, { ld: LD({ '@type': 'Organization' }) });
  if (ruta.includes('/products/')) return pagina(url, { ld: LD(PRODUCTO_LD) + MIGAS });
  if (ruta.startsWith('/collections/') && ruta !== '/collections/all') return pagina(url, { ld: MIGAS });
  return pagina(url);
}

const URL_HOME = `${BASE}/`;
const URL_PROD = `${BASE}/products/camiseta`;
const URL_PROD_COL = `${BASE}/collections/ropa/products/camiseta`;
const URL_COL = `${BASE}/collections/ropa`;
const URL_BUSQ = `${BASE}/search?q=a`;
const URL_404 = `${BASE}/pagina-que-no-existe-auditoria-seo`;

const PRODUCTO = {
  id: 'gid://p/1', handle: 'camiseta', title: 'Camiseta', status: 'ACTIVE', onlineStoreUrl: `${BASE}/products/camiseta`,
  seo: { title: 'Camiseta azul' },
  collections: { nodes: [{ handle: 'ropa' }] },
  variants: { nodes: [{ price: '10.00', availableForSale: true, barcodes: { nodes: [] } }] },
};
const COLECCION = { id: 'gid://c/1', handle: 'ropa', title: 'Ropa', productsCount: { count: 5 } };

function falso(cambios = {}) {
  const llamadas = [];
  const obtener = async (url) => {
    llamadas.push(url);
    if (url in cambios) return typeof cambios[url] === 'function' ? cambios[url](url) : cambios[url];
    return sana(url);
  };
  obtener.llamadas = llamadas;
  return obtener;
}
function datos(extra = {}) {
  return { shop: { primaryDomain: { url: `${BASE}/` } }, products: [PRODUCTO], collections: [COLECCION], ...extra };
}
async function correr({ cambios, producto, ...opciones } = {}) {
  const dir = crearDiagnostico(datos(producto ? { products: [producto] } : {}));
  const obtener = falso(cambios);
  const H = await revisarUrls(dir, { obtener, ...opciones });
  return { H, dir, obtener };
}
const leer = (dir, ruta) => JSON.parse(readFileSync(join(dir, ...ruta), 'utf8'));
const recursos = (h) => h.recursos.map((r) => r.titulo);

// --- muestraUrls -------------------------------------------------------------------
test('muestraUrls automática: home, colección, producto, producto en colección, paginada, todos, búsqueda y 404', () => {
  const dir = crearDiagnostico(datos());
  const m = muestraUrls(dir);
  assert.deepEqual(m.map((x) => x.tipo), ['home', 'coleccion', 'producto', 'producto-en-coleccion', 'coleccion-paginada', 'todos-los-productos', 'busqueda', '404']);
  assert.equal(m[0].url, URL_HOME);
  assert.equal(m[3].url, URL_PROD_COL);
  assert.equal(m[4].url, `${URL_COL}?page=2`);
});

test('muestraUrls con urls manuales devuelve solo esas', () => {
  const dir = crearDiagnostico(datos());
  const m = muestraUrls(dir, { urls: [`${BASE}/a`, `${BASE}/b`] });
  assert.deepEqual(m, [{ tipo: 'manual', url: `${BASE}/a` }, { tipo: 'manual', url: `${BASE}/b` }]);
});

test('muestraUrls con conContraseña incluye productos sin onlineStoreUrl', () => {
  const dir = crearDiagnostico(datos({ products: [{ ...PRODUCTO, onlineStoreUrl: null }] }));
  assert.equal(muestraUrls(dir).some((x) => x.tipo === 'producto'), false, 'sin contraseña no entra');
  const m = muestraUrls(dir, { conContraseña: true });
  const p = m.filter((x) => x.tipo === 'producto');
  assert.equal(p.length, 1);
  assert.equal(p[0].url, URL_PROD);
  assert.ok(m.some((x) => x.tipo === 'producto-en-coleccion'));
});

test('muestraUrls: productos fija cuántos productos entran y los DRAFT no entran', () => {
  const lista = Array.from({ length: 12 }, (_, i) => ({ ...PRODUCTO, id: `p${i}`, handle: `p${i}`, onlineStoreUrl: `${BASE}/products/p${i}`, status: i === 0 ? 'DRAFT' : 'ACTIVE' }));
  const dir = crearDiagnostico(datos({ products: lista }));
  assert.equal(muestraUrls(dir, { productos: 3 }).filter((x) => x.tipo === 'producto').length, 3);
  assert.equal(muestraUrls(dir).filter((x) => x.tipo === 'producto').length, 5);
  assert.equal(muestraUrls(dir, { productos: 50 }).some((x) => x.url.endsWith('/products/p0')), false);
});

test('muestraUrls sin shop.json lanza un error claro (salir pasa a throw)', () => {
  assert.throws(() => muestraUrls(crearDiagnostico({})), /shop\.json/);
});

// --- hallazgos ------------------------------------------------------------------------
test('web sana de referencia: ningún hallazgo; escribe urls.detalle.json y urls.hallazgos.json', async () => {
  const { H, dir } = await correr();
  assert.deepEqual(H.map((h) => h.id), []);
  const det = leer(dir, ['analisis', 'urls.detalle.json']);
  assert.equal(det.base, BASE);
  assert.equal(det.urls.length, 8);
  assert.equal(det.urls[2].ref.handle, 'camiseta');
  assert.deepEqual(leer(dir, ['analisis', 'urls.hallazgos.json']).hallazgos, []);
});

test('web.sin-title: crítica, y no cuenta búsqueda ni 404', async () => {
  const { H } = await correr({ cambios: { [URL_HOME]: pagina(URL_HOME, { title: null, ld: LD({ '@type': 'Organization' }) }), [URL_BUSQ]: pagina(URL_BUSQ, { title: null, robots: 'noindex' }) } });
  const h = esperar(H, 'web.sin-title', 'critica');
  assert.deepEqual(recursos(h), [URL_HOME]);
  assert.equal(h.afectados, 1);
  assert.equal(h.total, 8);
});

test('web.sin-meta: media', async () => {
  const { H } = await correr({ cambios: { [URL_COL]: pagina(URL_COL, { meta: null, ld: MIGAS }) } });
  const h = esperar(H, 'web.sin-meta', 'media');
  assert.deepEqual(recursos(h), [URL_COL]);
});

test('web.h1: dos H1 o ninguno, media', async () => {
  const { H } = await correr({ cambios: { [URL_HOME]: pagina(URL_HOME, { h1: ['a', 'b'], ld: LD({ '@type': 'Organization' }) }), [URL_COL]: pagina(URL_COL, { h1: [], ld: MIGAS }) } });
  const h = esperar(H, 'web.h1', 'media');
  assert.equal(h.afectados, 2);
  assert.deepEqual(h.recursos.find((r) => r.titulo === URL_HOME).h1, ['a', 'b']);
});

test('web.noindex-importante: noindex en meta o en X-Robots-Tag, crítica', async () => {
  const { H } = await correr({ cambios: {
    [URL_COL]: pagina(URL_COL, { robots: 'noindex, follow', ld: MIGAS }),
    [URL_HOME]: pagina(URL_HOME, { cabeceras: { 'x-robots-tag': 'noindex' }, ld: LD({ '@type': 'Organization' }) }),
  } });
  const h = esperar(H, 'web.noindex-importante', 'critica');
  assert.deepEqual(recursos(h).sort(), [URL_COL, URL_HOME].sort());
});

test('web.busqueda-indexable: la búsqueda sin noindex, baja', async () => {
  const { H } = await correr({ cambios: { [URL_BUSQ]: pagina(URL_BUSQ) } });
  const h = esperar(H, 'web.busqueda-indexable', 'baja');
  assert.deepEqual(recursos(h), [URL_BUSQ]);
});

test('web.canonical: canonical a otra URL, alta', async () => {
  const { H } = await correr({ cambios: { [URL_COL]: pagina(URL_COL, { canon: `${BASE}/collections/otra`, ld: MIGAS }) } });
  const h = esperar(H, 'web.canonical', 'alta');
  assert.deepEqual(recursos(h), [URL_COL]);
  assert.equal(h.recursos[0].canonical, `${BASE}/collections/otra`);
});

test('web.sin-canonical: media', async () => {
  const { H } = await correr({ cambios: { [URL_COL]: pagina(URL_COL, { canon: null, ld: MIGAS }) } });
  const h = esperar(H, 'web.sin-canonical', 'media');
  assert.deepEqual(recursos(h), [URL_COL]);
});

test('web.canonical-producto-coleccion: el canonical sigue dentro de /collections/, alta', async () => {
  const { H } = await correr({ cambios: { [URL_PROD_COL]: pagina(URL_PROD_COL, { canon: URL_PROD_COL, ld: LD(PRODUCTO_LD) + MIGAS }) } });
  const h = esperar(H, 'web.canonical-producto-coleccion', 'alta');
  assert.deepEqual(recursos(h), [URL_PROD_COL]);
  assert.equal(buscar(H, 'web.canonical'), undefined, 'el producto en colección no cuenta como canonical a otra URL');
});

test('web.canonical-producto-coleccion: también sin canonical, y con canonical /products/ no salta', async () => {
  const sin = await correr({ cambios: { [URL_PROD_COL]: pagina(URL_PROD_COL, { canon: null, ld: LD(PRODUCTO_LD) + MIGAS }) } });
  esperar(sin.H, 'web.canonical-producto-coleccion', 'alta');
  assert.equal(buscar((await correr()).H, 'web.canonical-producto-coleccion'), undefined);
});

test('web.404-falso: una URL inexistente que responde 200, alta', async () => {
  const { H } = await correr({ cambios: { [URL_404]: pagina(URL_404) } });
  const h = esperar(H, 'web.404-falso', 'alta');
  assert.deepEqual(recursos(h), [URL_404]);
});

test('web.cadena-redirecciones: más de un salto, media', async () => {
  const cadena = [{ desde: 'a', estado: 301, hacia: 'b' }, { desde: 'b', estado: 302, hacia: URL_COL }];
  const { H } = await correr({ cambios: { [URL_COL]: pagina(URL_COL, { cadena, ld: MIGAS }) } });
  const h = esperar(H, 'web.cadena-redirecciones', 'media');
  assert.deepEqual(h.recursos[0].cadena, ['301 b', '302 ' + URL_COL]);
});

test('web.cadena-redirecciones: un solo salto no cuenta', async () => {
  const cadena = [{ desde: 'a', estado: 301, hacia: URL_COL }];
  const { H } = await correr({ cambios: { [URL_COL]: pagina(URL_COL, { cadena, ld: MIGAS }) } });
  assert.equal(buscar(H, 'web.cadena-redirecciones'), undefined);
});

test('web.contenido-mixto: recursos por http://, media', async () => {
  const { H } = await correr({ cambios: { [URL_COL]: pagina(URL_COL, { cuerpo: '<img src="http://cdn.test/a.png" alt="a">', ld: MIGAS }) } });
  const h = esperar(H, 'web.contenido-mixto', 'media');
  assert.equal(h.recursos[0].recursos, 1);
});

test('web.lazy-primera-imagen: solo home, producto y colección; pendiente de verificar', async () => {
  const { H } = await correr({ cambios: { [URL_HOME]: pagina(URL_HOME, { cuerpo: '<img src="a.png" alt="a" loading="lazy">', ld: LD({ '@type': 'Organization' }) }) } });
  const h = esperar(H, 'web.lazy-primera-imagen', 'media');
  assert.equal(h.estado, 'pendiente_verificar');
  assert.deepEqual(recursos(h), [URL_HOME]);
  const otra = await correr({ cambios: { [`${BASE}/collections/all`]: pagina(`${BASE}/collections/all`, { cuerpo: '<img src="a.png" alt="a" loading="lazy">' }) } });
  assert.equal(buscar(otra.H, 'web.lazy-primera-imagen'), undefined);
});

test('web.imagenes-sin-alt: más del 30 % sin alt, baja', async () => {
  const { H } = await correr({ cambios: { [URL_COL]: pagina(URL_COL, { cuerpo: '<img src="a.png"><img src="b.png" alt="b"><img src="c.png" alt="">', ld: MIGAS }) } });
  const h = esperar(H, 'web.imagenes-sin-alt', 'baja');
  assert.deepEqual(h.recursos[0].sinAlt, 2);
  assert.equal(h.recursos[0].total, 3);
});

test('web.jsonld-invalido: JSON-LD con errores de sintaxis, alta', async () => {
  const roto = '<script type="application/ld+json">{"@type": "Organization",}</script>';
  const { H } = await correr({ cambios: { [URL_HOME]: pagina(URL_HOME, { ld: roto + LD({ '@type': 'Organization' }) }) } });
  const h = esperar(H, 'web.jsonld-invalido', 'alta');
  assert.deepEqual(recursos(h), [URL_HOME]);
  assert.equal(h.recursos[0].errores.length, 1);
});

test('web.producto-sin-schema: la ficha sin Product, alta y pendiente de verificar', async () => {
  const { H } = await correr({ cambios: { [URL_PROD]: pagina(URL_PROD, { ld: MIGAS }) } });
  const h = esperar(H, 'web.producto-sin-schema', 'alta');
  assert.equal(h.estado, 'pendiente_verificar');
  assert.deepEqual(recursos(h), [URL_PROD]);
  assert.ok(h.cliente);
});

test('web.producto-schema-duplicado: dos bloques Product, media', async () => {
  const { H } = await correr({ cambios: { [URL_PROD]: pagina(URL_PROD, { ld: LD(PRODUCTO_LD) + LD(PRODUCTO_LD) + MIGAS }) } });
  const h = esperar(H, 'web.producto-schema-duplicado', 'media');
  assert.equal(h.recursos[0].bloques, 2);
});

test('web.sin-breadcrumb: producto o colección sin BreadcrumbList, baja', async () => {
  const { H } = await correr({ cambios: { [URL_COL]: pagina(URL_COL) } });
  const h = esperar(H, 'web.sin-breadcrumb', 'baja');
  assert.deepEqual(recursos(h), [URL_COL]);
});

test('web.home-sin-organization: baja; OnlineStore también vale', async () => {
  const { H } = await correr({ cambios: { [URL_HOME]: pagina(URL_HOME) } });
  const h = esperar(H, 'web.home-sin-organization', 'baja');
  assert.deepEqual(recursos(h), [URL_HOME]);
  const tienda = await correr({ cambios: { [URL_HOME]: pagina(URL_HOME, { ld: LD({ '@type': 'OnlineStore' }) }) } });
  assert.equal(buscar(tienda.H, 'web.home-sin-organization'), undefined);
});

test('web.schema-incoherente: el precio del schema no coincide con el Admin, alta', async () => {
  const caro = { ...PRODUCTO_LD, offers: { ...PRODUCTO_LD.offers, price: '99.00' } };
  const { H } = await correr({ cambios: { [URL_PROD]: pagina(URL_PROD, { ld: LD(caro) + MIGAS }) } });
  const h = esperar(H, 'web.schema-incoherente', 'alta');
  assert.equal(h.afectados, 1);
  assert.match(h.recursos[0].problemas[0], /precio/);
});

test('web.schema-incoherente: disponibilidad distinta es alta; solo sin brand es baja', async () => {
  const agotado = { ...PRODUCTO_LD, offers: { ...PRODUCTO_LD.offers, availability: 'https://schema.org/OutOfStock' } };
  const a = await correr({ cambios: { [URL_PROD]: pagina(URL_PROD, { ld: LD(agotado) + MIGAS }) } });
  assert.match(esperar(a.H, 'web.schema-incoherente', 'alta').recursos[0].problemas[0], /disponibilidad/);
  const { brand, ...sinBrand } = PRODUCTO_LD;
  const b = await correr({ cambios: { [URL_PROD]: pagina(URL_PROD, { ld: LD(sinBrand) + MIGAS }) } });
  const h = esperar(b.H, 'web.schema-incoherente', 'baja');
  assert.deepEqual(h.recursos[0].problemas, ['sin brand']);
});

test('web.schema-incoherente: el Admin tiene código de barras y el schema no publica gtin', async () => {
  const conCodigo = { ...PRODUCTO, variants: { nodes: [{ price: '10.00', availableForSale: true, barcodes: { nodes: [{ value: '123' }] } }] } };
  const { H } = await correr({ producto: conCodigo });
  const h = esperar(H, 'web.schema-incoherente', 'baja');
  assert.match(h.recursos[0].problemas[0], /gtin/);
});

test('web.schema-incoherente: con ProductGroup el gtin de cada variante cuenta (no es incoherente)', async () => {
  const conCodigo = { ...PRODUCTO, variants: { nodes: [{ price: '10.00', availableForSale: true, barcodes: { nodes: [{ value: '123' }] } }] } };
  const { offers, ...base } = PRODUCTO_LD;
  const grupo = { ...base, '@type': 'ProductGroup', hasVariant: [{ '@type': 'Product', gtin: '123', offers }] };
  const { H } = await correr({ producto: conCodigo, cambios: { [URL_PROD]: pagina(URL_PROD, { ld: LD(grupo) + MIGAS }) } });
  assert.equal(buscar(H, 'web.schema-incoherente'), undefined);
});

test('web.title-pisado: el title real no es el del Admin, media', async () => {
  const { H } = await correr({ cambios: { [URL_PROD]: pagina(URL_PROD, { title: 'Otra cosa distinta | Tienda', ld: LD(PRODUCTO_LD) + MIGAS }) } });
  const h = esperar(H, 'web.title-pisado', 'media');
  assert.equal(h.recursos[0].admin, 'Camiseta azul');
  assert.equal(h.recursos[0].real, 'Otra cosa distinta | Tienda');
});

test('web.scripts-terceros: más de 10 dominios es media; pocos, info', async () => {
  const scripts = (n) => Array.from({ length: n }, (_, i) => `<script src="https://cdn${i}.ext.test/a.js"></script>`).join('');
  const muchos = await correr({ cambios: { [URL_COL]: pagina(URL_COL, { cuerpo: scripts(11), ld: MIGAS }) } });
  const h = esperar(muchos.H, 'web.scripts-terceros', 'media');
  assert.equal(h.afectados, 11);
  assert.equal(h.estado, 'pendiente_verificar');
  const pocos = await correr({ cambios: { [URL_COL]: pagina(URL_COL, { cuerpo: scripts(1), ld: MIGAS }) } });
  assert.equal(esperar(pocos.H, 'web.scripts-terceros', 'info').afectados, 1);
});

test('una URL no grabada en la foto (estado 0) no rompe la revisión ni genera hallazgos de contenido', async () => {
  const noGrabada = (url) => ({ url, final: url, estado: 0, error: 'no descargada en la foto', cadena: [] });
  const { H, dir } = await correr({ cambios: { [URL_HOME]: noGrabada, [URL_PROD]: noGrabada } });
  assert.equal(H.some((h) => h.recursos.some((r) => r.titulo === URL_HOME)), false);
  const det = leer(dir, ['analisis', 'urls.detalle.json']);
  assert.equal(det.urls[0].estado, 0);
  assert.equal(det.urls[0].seo, null);
});

test('revisarUrls con urls manuales solo visita esas', async () => {
  const { obtener } = await correr({ urls: [`${BASE}/pages/x`] });
  assert.deepEqual(obtener.llamadas, [`${BASE}/pages/x`]);
});
