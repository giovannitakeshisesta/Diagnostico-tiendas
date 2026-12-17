import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crearDiagnostico } from './diag-helpers.mjs';
import { revisarSitemap } from '../scripts/diagnostico/revisar-sitemap.mjs';

const BASE = 'https://tienda.test';
const buscar = (H, id) => H.find((h) => h.id === id);
function esperar(H, id, severidad) {
  const h = buscar(H, id);
  assert.ok(h, `falta ${id}; hay: ${H.map((x) => x.id).join(', ')}`);
  if (severidad) assert.equal(h.severidad, severidad, `severidad de ${id}`);
  return h;
}

// Respuestas de la web falsa. Lo que no está en el mapa responde como una URL no grabada en la foto.
const ok = (url, html = '') => ({ url, final: url, estado: 200, cadena: [], cabeceras: {}, html });
const redirige = (url, final = `${BASE}/`) => ({ url, final, estado: 200, cadena: [{ desde: url, estado: 301, hacia: final }], cabeceras: {}, html: '' });
const xml = (urls) => `<urlset>${urls.map((u) => `<url><loc>${u}</loc></url>`).join('')}</urlset>`;
const prod = (h) => `${BASE}/products/${h}`;

function mundo(cambios = {}) {
  const mapa = {
    [`${BASE}/`]: ok(`${BASE}/`, '<html></html>'),
    'http://tienda.test/': redirige('http://tienda.test/'),
    'https://www.tienda.test/': redirige('https://www.tienda.test/'),
    'http://www.tienda.test/': redirige('http://www.tienda.test/'),
    [`${BASE}/robots.txt`]: ok(`${BASE}/robots.txt`, `User-agent: *\nDisallow: /cart\nSitemap: ${BASE}/sitemap.xml\n`),
    [`${BASE}/llms.txt`]: ok(`${BASE}/llms.txt`, 'hola'),
    [`${BASE}/sitemap.xml`]: ok(`${BASE}/sitemap.xml`, xml([prod('a'), prod('b')])),
    [prod('a')]: ok(prod('a')),
    [prod('b')]: ok(prod('b')),
    ...cambios,
  };
  const llamadas = [];
  const obtener = async (url) => {
    llamadas.push(url);
    return mapa[url] ?? { url, final: url, estado: 0, error: 'no descargada en la foto', cadena: [] };
  };
  obtener.llamadas = llamadas;
  return obtener;
}
const producto = (handle, extra = {}) => ({ id: handle, handle, title: handle, status: 'ACTIVE', onlineStoreUrl: prod(handle), ...extra });
function correr({ productos = [producto('a'), producto('b')], cambios, ...opciones } = {}) {
  const dir = crearDiagnostico({ shop: { primaryDomain: { url: `${BASE}/` } }, products: productos });
  const obtener = mundo(cambios);
  return revisarSitemap(dir, { obtener, ...opciones }).then((H) => ({ H, dir, obtener }));
}
const leer = (dir, ruta) => JSON.parse(readFileSync(join(dir, ...ruta), 'utf8'));

test('web de referencia sana: solo los hallazgos informativos (bots-ia, llms-txt)', async () => {
  const { H, dir } = await correr();
  assert.deepEqual(H.map((h) => h.id).sort(), ['web.bots-ia', 'web.llms-txt']);
  const sal = leer(dir, ['analisis', 'sitemap.hallazgos.json']);
  assert.equal(sal.hallazgos.length, 2);
  const urls = leer(dir, ['datos', 'sitemap-urls.json']);
  assert.equal(urls.base, BASE);
  assert.deepEqual(urls.urls, [prod('a'), prod('b')]);
});

test('web.tienda-con-password: la home redirige a /password', async () => {
  const { H } = await correr({ cambios: { [`${BASE}/`]: { url: `${BASE}/`, final: `${BASE}/password`, estado: 200, cadena: [{ desde: `${BASE}/`, estado: 302, hacia: `${BASE}/password` }], cabeceras: {}, html: '' } } });
  const h = esperar(H, 'web.tienda-con-password', 'critica');
  assert.equal(h.afectados, 1);
});

test('web.tienda-con-password: conContraseña con la home en 200 (sin redirección)', async () => {
  const sin = await correr();
  assert.equal(buscar(sin.H, 'web.tienda-con-password'), undefined);
  const { H } = await correr({ conContraseña: true });
  const h = esperar(H, 'web.tienda-con-password', 'critica');
  assert.equal(h.afectados, 1);
});

test('web.versiones-dominio: una variante que no redirige con 301 al dominio principal', async () => {
  const { H } = await correr({ cambios: { 'http://tienda.test/': ok('http://tienda.test/', 'sin redirigir') } });
  const h = esperar(H, 'web.versiones-dominio', 'alta');
  assert.equal(h.afectados, 1);
  assert.equal(h.total, 3);
  assert.equal(h.recursos[0].titulo, 'http://tienda.test/');
});

test('web.versiones-dominio: una redirección 302 también es mala; ENOTFOUND no cuenta', async () => {
  const dos = await correr({ cambios: { 'http://tienda.test/': { ...redirige('http://tienda.test/'), cadena: [{ desde: 'x', estado: 302, hacia: `${BASE}/` }] } } });
  assert.equal(esperar(dos.H, 'web.versiones-dominio').afectados, 1);
  const enotfound = await correr({ cambios: { 'https://www.tienda.test/': { url: 'x', final: 'x', estado: 0, error: 'getaddrinfo ENOTFOUND', cadena: [] } } });
  assert.equal(buscar(enotfound.H, 'web.versiones-dominio'), undefined);
});

test('web.robots-no-responde: robots.txt no da 200', async () => {
  const { H } = await correr({ cambios: { [`${BASE}/robots.txt`]: { ...ok(`${BASE}/robots.txt`), estado: 500 } } });
  const h = esperar(H, 'web.robots-no-responde', 'alta');
  assert.equal(h.afectados, 1);
  assert.equal(buscar(H, 'web.robots-sin-sitemap'), undefined);
});

test('web.robots-bloqueos: Disallow / para todos los bots', async () => {
  const { H } = await correr({ cambios: { [`${BASE}/robots.txt`]: ok(`${BASE}/robots.txt`, `User-agent: *\nDisallow: /\nDisallow: /products\nDisallow: /cart\nSitemap: ${BASE}/sitemap.xml\n`) } });
  const h = esperar(H, 'web.robots-bloqueos', 'critica');
  assert.equal(h.afectados, 2);
  assert.equal(h.total, 3);
});

test('web.robots-sin-sitemap: robots.txt sin línea Sitemap', async () => {
  const { H } = await correr({ cambios: { [`${BASE}/robots.txt`]: ok(`${BASE}/robots.txt`, 'User-agent: *\nDisallow: /cart\n') } });
  const h = esperar(H, 'web.robots-sin-sitemap', 'baja');
  assert.equal(h.afectados, 1);
});

test('web.bots-ia: cuenta los bots bloqueados por regla específica o general', async () => {
  const { H } = await correr({ cambios: { [`${BASE}/robots.txt`]: ok(`${BASE}/robots.txt`, `User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow: /cart\nSitemap: ${BASE}/sitemap.xml\n`) } });
  const h = esperar(H, 'web.bots-ia', 'info');
  assert.equal(h.afectados, 1);
  assert.equal(h.total, 10);
  assert.equal(h.recursos.find((b) => b.titulo === 'GPTBot').bloqueado, true);
  assert.equal(h.recursos.find((b) => b.titulo === 'ClaudeBot').bloqueado, false);
});

test('web.llms-txt: afectados 0 si existe y 1 si no', async () => {
  const con = await correr();
  assert.equal(esperar(con.H, 'web.llms-txt', 'info').afectados, 0);
  const sin = await correr({ cambios: { [`${BASE}/llms.txt`]: { ...ok(`${BASE}/llms.txt`), estado: 404 } } });
  const h = esperar(sin.H, 'web.llms-txt', 'info');
  assert.equal(h.afectados, 1);
  assert.match(h.titulo, /no tiene/);
});

test('web.sitemap-roto: un sitemap hijo que no responde 200', async () => {
  const indice = `<sitemapindex><sitemap><loc>${BASE}/sm1.xml</loc></sitemap><sitemap><loc>${BASE}/sm2.xml</loc></sitemap></sitemapindex>`;
  const { H } = await correr({ cambios: {
    [`${BASE}/sitemap.xml`]: ok(`${BASE}/sitemap.xml`, indice),
    [`${BASE}/sm1.xml`]: ok(`${BASE}/sm1.xml`, xml([prod('a'), prod('b')])),
    [`${BASE}/sm2.xml`]: { ...ok(`${BASE}/sm2.xml`), estado: 500 },
  } });
  const h = esperar(H, 'web.sitemap-roto', 'alta');
  assert.equal(h.afectados, 1);
  assert.equal(h.total, 3);
});

test('web.sitemap-faltan-productos: producto publicado que no está en el sitemap', async () => {
  const { H } = await correr({ productos: [producto('a'), producto('b'), producto('c')] });
  const h = esperar(H, 'web.sitemap-faltan-productos', 'media');
  assert.equal(h.afectados, 1);
  assert.equal(h.total, 3);
  assert.equal(h.estado, 'pendiente_verificar');
  assert.equal(h.recursos[0].handle, 'c');
  assert.equal(buscar(H, 'web.sitemap-sobran-productos'), undefined);
});

test('web.sitemap-sobran-productos: handle en el sitemap que no está activo en el Admin', async () => {
  const { H } = await correr({ productos: [producto('a'), producto('b', { status: 'DRAFT' })] });
  const h = esperar(H, 'web.sitemap-sobran-productos', 'baja');
  assert.equal(h.afectados, 1);
  assert.equal(h.total, 2);
  assert.equal(h.recursos[0].titulo, 'b');
});

test('web.sitemap-urls-malas: más del 10 % de la muestra mala es alta y lleva texto de cliente', async () => {
  const { H } = await correr({ cambios: { [prod('b')]: { ...ok(prod('b')), estado: 404 } } });
  const h = esperar(H, 'web.sitemap-urls-malas', 'alta');
  assert.equal(h.afectados, 1);
  assert.equal(h.total, 2);
  assert.ok(h.cliente);
});

test('web.sitemap-urls-malas: una URL que redirige cuenta; con ≤10 % la severidad es media', async () => {
  const urls = Array.from({ length: 20 }, (_, i) => prod(`p${i}`));
  const cambios = { [`${BASE}/sitemap.xml`]: ok(`${BASE}/sitemap.xml`, xml(urls)), [prod('p3')]: redirige(prod('p3'), prod('otro')) };
  for (const u of urls) if (u !== prod('p3')) cambios[u] = ok(u);
  const { H } = await correr({ productos: urls.map((u, i) => producto(`p${i}`)), cambios });
  const h = esperar(H, 'web.sitemap-urls-malas', 'media');
  assert.equal(h.afectados, 1);
  assert.equal(h.total, 20);
  assert.equal(h.cliente, null);
  assert.equal(h.audiencia, 'interno');
});

test('una URL no grabada en la foto no rompe la revisión', async () => {
  const dir = crearDiagnostico({ shop: { primaryDomain: { url: BASE } }, products: [] });
  const vacio = async (url) => ({ url, final: url, estado: 0, error: 'no descargada en la foto', cadena: [] });
  const H = await revisarSitemap(dir, { obtener: vacio });
  esperar(H, 'web.robots-no-responde', 'alta');
  esperar(H, 'web.sitemap-roto', 'alta');
});

test('el parámetro muestra limita las URLs del sitemap que se visitan', async () => {
  const urls = Array.from({ length: 10 }, (_, i) => prod(`p${i}`));
  const cambios = { [`${BASE}/sitemap.xml`]: ok(`${BASE}/sitemap.xml`, xml(urls)) };
  for (const u of urls) cambios[u] = ok(u);
  const { obtener } = await correr({ productos: [], cambios, muestra: 3 });
  assert.equal(obtener.llamadas.filter((u) => u.includes('/products/')).length, 3);
});
