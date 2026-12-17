import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { comprobarContraseña, downloadPages } from '../scripts/lib/pages.mjs';
import { tempDir } from './helpers.mjs';

const u = (url, kind = 'producto', template = 'default', locale = 'es') => ({ url, kind, template, locale });

// fetch falso: respuestas por URL; una función lanza para simular error de red.
// `finalUrl` simula una redirección: la URL pedida responde 302 con `location` y la final responde 200.
// (downloadPages pide con redirect:'manual' vía obtener, que sigue las redirecciones a mano y necesita `headers`.)
function fakeFetch(map) {
  const calls = [];
  const fetch = async (url, opts) => {
    calls.push({ url, opts });
    const r = map[url];
    if (r === undefined && Object.values(map).some((x) => x.finalUrl === url)) {
      return { status: 200, headers: new Headers(), text: async () => '<html lang="es">pwd</html>' };
    }
    if (typeof r === 'function') return r();
    if (r.finalUrl) return { status: 302, headers: new Headers({ location: r.finalUrl }), text: async () => '' };
    return { status: r.status ?? 200, headers: new Headers(), text: async () => r.html ?? '<html lang="es"></html>' };
  };
  return { fetch, calls };
}

test('descarga cada URL, escribe el HTML y el índice', async () => {
  const dir = tempDir();
  const { fetch, calls } = fakeFetch({ 'https://x.com': {}, 'https://x.com/products/a': {} });
  const r = await downloadPages([u('https://x.com', 'home', 'index'), u('https://x.com/products/a')], dir, { fetch, delayMs: 0 });
  assert.equal(r.status, 'ok');
  assert.equal(r.pages.length, 2);
  assert.ok(existsSync(join(dir, 'home-index-es.html')));
  assert.ok(existsSync(join(dir, 'producto-default-es.html')));
  assert.equal(JSON.parse(readFileSync(join(dir, '_indice.json'), 'utf8')).length, 2);
  assert.equal(calls[0].opts.headers['User-Agent'], 'ficha-tienda/1.0');
  assert.equal(calls[0].opts.redirect, 'manual');
});

test('tienda con contraseña: para tras la primera petición', async () => {
  const { fetch, calls } = fakeFetch({ 'https://x.com': { finalUrl: 'https://x.com/password' } });
  const r = await downloadPages([u('https://x.com', 'home', 'index'), u('https://x.com/products/a')], tempDir(), { fetch, delayMs: 0 });
  assert.equal(r.status, 'bloqueada_por_contraseña');
  // Ahora la redirección a /password se sigue dentro de obtener (2 peticiones), pero no se pide la segunda página.
  assert.equal(calls.length, 2);
  assert.ok(!calls.some((c) => c.url === 'https://x.com/products/a'));
});

test('401 en la primera petición también cuenta como contraseña', async () => {
  const { fetch } = fakeFetch({ 'https://x.com': { status: 401 } });
  const r = await downloadPages([u('https://x.com', 'home', 'index')], tempDir(), { fetch, delayMs: 0 });
  assert.equal(r.status, 'bloqueada_por_contraseña');
});

test('idioma distinto del pedido → langMismatch', async () => {
  const { fetch } = fakeFetch({ 'https://x.com/en': { html: '<html lang="es"></html>' } });
  const r = await downloadPages([u('https://x.com/en', 'home', 'index', 'en')], tempDir(), { fetch, delayMs: 0 });
  assert.equal(r.pages[0].langFound, 'es');
  assert.equal(r.pages[0].langMismatch, true);
});

test('idioma con región (en-US) no es mismatch si se pidió en', async () => {
  const { fetch } = fakeFetch({ 'https://x.com/en': { html: '<html lang="en-US"></html>' } });
  const r = await downloadPages([u('https://x.com/en', 'home', 'index', 'en')], tempDir(), { fetch, delayMs: 0 });
  assert.equal(r.pages[0].langMismatch, false);
});

test('un error de red se registra y se sigue con la siguiente', async () => {
  const dir = tempDir();
  const { fetch } = fakeFetch({
    'https://x.com': {},
    'https://x.com/products/a': () => { throw new Error('ECONNRESET'); },
    'https://x.com/products/b': {},
  });
  const r = await downloadPages(
    [u('https://x.com', 'home', 'index'), u('https://x.com/products/a', 'producto', 'a'), u('https://x.com/products/b', 'producto', 'b')],
    dir, { fetch, delayMs: 0 });
  assert.equal(r.pages[1].httpStatus, null);
  assert.match(r.pages[1].error, /ECONNRESET/);
  assert.ok(existsSync(join(dir, 'producto-b-es.html')));
});

test('los nombres de fichero se sanitizan', async () => {
  const dir = tempDir();
  const { fetch } = fakeFetch({ 'https://x.com/pages/a': {} });
  await downloadPages([u('https://x.com/pages/a', 'menu', 'pages/a?b=c', 'es')], dir, { fetch, delayMs: 0 });
  assert.ok(existsSync(join(dir, 'menu-pages-a-b-c-es.html')));
});

// Tienda con contraseña: GET sin cookie → /password; POST /password con la buena → cookie.
function passwordStore(goodPassword) {
  const calls = [];
  const fetch = async (url, opts = {}) => {
    calls.push({ url, opts });
    if (opts.method === 'POST') {
      const ok = String(opts.body).includes(`password=${goodPassword}`) && String(opts.body).includes('form_type=storefront_password');
      return { status: 302, url, headers: { getSetCookie: () => (ok ? ['storefront_digest=abc; path=/; HttpOnly'] : []) }, text: async () => '' };
    }
    const cookie = opts.headers?.Cookie || '';
    if (url === 'https://x.com/password') return { status: 200, headers: new Headers(), text: async () => '<html lang="es">pwd</html>' };
    if (!cookie.includes('storefront_digest=abc')) return { status: 302, headers: new Headers({ location: 'https://x.com/password' }), text: async () => '' };
    return { status: 200, headers: new Headers(), text: async () => '<html lang="es"><h1>Dentro</h1></html>' };
  };
  return { fetch, calls };
}

test('con contraseña: entra por /password y descarga con la cookie', async () => {
  const dir = tempDir();
  const { fetch, calls } = passwordStore('clave-de-prueba');
  const r = await downloadPages([u('https://x.com', 'home', 'index'), u('https://x.com/products/a')], dir, { fetch, delayMs: 0, password: 'clave-de-prueba' });
  assert.equal(r.status, 'ok');
  const post = calls.find((c) => c.opts.method === 'POST');
  assert.equal(post.url, 'https://x.com/password');
  assert.equal(post.opts.redirect, 'manual');
  assert.match(readFileSync(join(dir, 'producto-default-es.html'), 'utf8'), /Dentro/);
  assert.match(calls.at(-1).opts.headers.Cookie, /storefront_digest=abc/);
});

test('con contraseña incorrecta: contraseña_incorrecta, sin seguir', async () => {
  const { fetch, calls } = passwordStore('clave-de-prueba');
  const r = await downloadPages([u('https://x.com', 'home', 'index'), u('https://x.com/products/a')], tempDir(), { fetch, delayMs: 0, password: 'mala' });
  assert.equal(r.status, 'contraseña_incorrecta');
  assert.ok(!calls.some((c) => c.url === 'https://x.com/products/a'));
});

test('la contraseña no se guarda en el índice', async () => {
  const dir = tempDir();
  const { fetch } = passwordStore('clave-de-prueba');
  await downloadPages([u('https://x.com', 'home', 'index')], dir, { fetch, delayMs: 0, password: 'clave-de-prueba' });
  assert.ok(!readFileSync(join(dir, '_indice.json'), 'utf8').includes('clave-de-prueba'));
});

test('el índice guarda encabezados, secciones y filtros de cada página', async () => {
  const dir = tempDir();
  const html = '<html lang="es"><div id="shopify-section-main"><h1>Aceites</h1><input name="filter.v.price.gte"></div></html>';
  const { fetch } = fakeFetch({ 'https://x.com/collections/a': { html } });
  await downloadPages([u('https://x.com/collections/a', 'coleccion')], dir, { fetch, delayMs: 0 });
  const [p] = JSON.parse(readFileSync(join(dir, '_indice.json'), 'utf8'));
  assert.deepEqual(p.headings, [{ level: 1, text: 'Aceites' }]);
  assert.deepEqual(p.sections, ['main']);
  assert.deepEqual(p.filters, ['filter.v.price.gte']);
});

test('el índice guarda la cadena de redirecciones y x-robots-tag', async () => {
  const dir = tempDir();
  const fetch = async (url) => (url === 'https://x.com/a'
    ? { status: 301, headers: new Headers({ location: 'https://x.com/b' }), text: async () => '' }
    : { status: 200, headers: new Headers({ 'x-robots-tag': 'noindex' }), text: async () => '<html lang="es"></html>' });
  const r = await downloadPages([u('https://x.com/a')], dir, { fetch, delayMs: 0 });
  assert.equal(r.pages[0].finalUrl, 'https://x.com/b');
  assert.equal(r.pages[0].cadena[0].estado, 301);
  assert.equal(r.pages[0].xRobots, 'noindex');
});

test('con registro: graba las respuestas, marca conContraseña, fija la cookie y no guarda la contraseña', async () => {
  const { crearRegistro } = await import('../scripts/lib/registro-web.mjs');
  const dir = tempDir();
  const { fetch } = passwordStore('clave-de-prueba');
  const registro = crearRegistro({ fetch, pausa: 0 });
  await downloadPages([u('https://x.com', 'home', 'index')], dir, { fetch, delayMs: 0, password: 'clave-de-prueba', registro });
  assert.equal(registro.conContraseña, true);
  assert.match(registro.cookie, /storefront_digest=abc/);
  const web = join(dir, 'web');
  registro.guardar(web);
  assert.ok(!readFileSync(join(web, 'respuestas.json'), 'utf8').includes('abc'));
});

test('comprobarContraseña: abierta, falta, correcta, incorrecta y error', async () => {
  const abierta = async () => ({ status: 200, headers: new Headers(), text: async () => '<html></html>' });
  assert.equal(await comprobarContraseña({ fetch: abierta, url: 'https://x.com' }), 'abierta');
  assert.equal(await comprobarContraseña({ fetch: passwordStore('clave-de-prueba').fetch, url: 'https://x.com' }), 'falta');
  assert.equal(await comprobarContraseña({ fetch: passwordStore('clave-de-prueba').fetch, url: 'https://x.com', password: 'clave-de-prueba' }), 'correcta');
  assert.equal(await comprobarContraseña({ fetch: passwordStore('clave-de-prueba').fetch, url: 'https://x.com', password: 'mala' }), 'incorrecta');
  const rota = async () => { throw new Error('sin red'); };
  assert.equal(await comprobarContraseña({ fetch: rota, url: 'https://x.com' }), 'error');
});
