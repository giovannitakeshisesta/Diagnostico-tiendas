import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, basename } from 'node:path';
import { runFoto } from '../scripts/foto.mjs';
import { CliError } from '../scripts/lib/cli.mjs';
import { TEST_DOMAIN, tempDir } from './helpers.mjs';

// Proyecto falso: .env + graphql/foto con dos consultas.
function project() {
  const root = tempDir();
  writeFileSync(join(root, '.env'), `SHOPIFY_STORE_DOMAIN=${TEST_DOMAIN}\n`);
  mkdirSync(join(root, 'graphql', 'foto'), { recursive: true });
  writeFileSync(join(root, 'graphql', 'foto', 'tienda.graphql'), 'query T { shop { name } }');
  writeFileSync(join(root, 'graphql', 'foto', 'menus.graphql'), 'query M { menus(first: 50) { nodes { id } } }');
  return root;
}

const cli = {
  async execute(file) {
    if (basename(file) === 'tienda.graphql') return { shop: { name: 'X', primaryDomain: { url: 'https://x.com' } } };
    throw new CliError('sin_permiso', 'Access denied for menus field');
  },
  async version() { return '5.2.4'; },
};
const fetch = async (url) => ({ status: 200, url, text: async () => '<html lang="es"><h1>Hola</h1></html>' });
const now = () => new Date('2026-12-15T10:00:00Z');

test('un conjunto sin permiso queda registrado y los demás siguen', async () => {
  const root = project();
  const meta = await runFoto({ rootDir: root, cli, fetch, delayMs: 0, now });
  const byName = Object.fromEntries(meta.conjuntos.map((c) => [c.nombre, c]));
  assert.equal(byName.tienda.status, 'ok');
  assert.equal(byName.menus.status, 'sin_permiso');
  assert.match(byName.menus.mensaje, /Access denied/);
  assert.equal(meta.tienda, TEST_DOMAIN);
  assert.equal(meta.fecha, '2026-12-15T10:00:00.000Z');
  assert.equal(meta.cliVersion, '5.2.4');
  const saved = JSON.parse(readFileSync(join(root, 'foto', 'datos', '_meta.json'), 'utf8'));
  assert.deepEqual(saved.conjuntos.map((c) => c.status).sort(), ['ok', 'sin_permiso']);
});

test('borra los restos de una foto anterior', async () => {
  const root = project();
  mkdirSync(join(root, 'foto', 'datos'), { recursive: true });
  writeFileSync(join(root, 'foto', 'datos', 'viejo.json'), '{}');
  await runFoto({ rootDir: root, cli, fetch, delayMs: 0, now });
  assert.ok(!existsSync(join(root, 'foto', 'datos', 'viejo.json')));
});

test('sin temas.json el tema queda omitido; con tienda.json se descarga el HTML', async () => {
  const root = project();
  const meta = await runFoto({ rootDir: root, cli, fetch, delayMs: 0, now });
  assert.equal(meta.tema.status, 'omitido');
  assert.equal(meta.html.status, 'ok');
  assert.equal(meta.html.paginas, 1);
  assert.ok(existsSync(join(root, 'foto', 'html', 'home-index-default.html')));
});

test('un .env vacío para la foto antes de tocar nada', async () => {
  const root = project();
  writeFileSync(join(root, '.env'), 'SHOPIFY_STORE_DOMAIN=\n');
  await assert.rejects(runFoto({ rootDir: root, cli, fetch, delayMs: 0, now }), /SHOPIFY_STORE_DOMAIN/);
});

test('runFoto pasa la contraseña de la tienda online a la descarga del HTML', async () => {
  const root = project();
  const pwFetch = async (url, opts = {}) => {
    if (opts.method === 'POST') return { status: 302, url, headers: { getSetCookie: () => (String(opts.body).includes('password=secreta') ? ['storefront_digest=ok'] : []) }, text: async () => '' };
    if (!(opts.headers?.Cookie || '').includes('storefront_digest=ok')) return { status: 200, url: 'https://x.com/password', text: async () => '' };
    return { status: 200, url, text: async () => '<html lang="es"></html>' };
  };
  const meta = await runFoto({ rootDir: root, cli, fetch: pwFetch, delayMs: 0, now, storefrontPassword: 'secreta' });
  assert.equal(meta.html.status, 'ok');
  assert.ok(!JSON.stringify(meta).includes('secreta'));
});

test('_meta.json existe como "en_curso" mientras se hace la foto y "completa" al final', async () => {
  const root = project();
  let during = null;
  const spy = { ...cli, async execute(file) { during ??= JSON.parse(readFileSync(join(root, 'foto', 'datos', '_meta.json'), 'utf8')); return cli.execute(file); } };
  const meta = await runFoto({ rootDir: root, cli: spy, fetch, delayMs: 0, now });
  assert.equal(during.estado, 'en_curso');
  assert.equal(meta.estado, 'completa');
});

test('al empezar borra el RESUMEN.md y la auditoría de la foto anterior', async () => {
  const root = project();
  mkdirSync(join(root, 'seo'), { recursive: true });
  mkdirSync(join(root, 'foto'), { recursive: true });
  writeFileSync(join(root, 'foto', 'RESUMEN.md'), 'viejo');
  writeFileSync(join(root, 'seo', 'encabezados.md'), 'viejo');
  await runFoto({ rootDir: root, cli, fetch, delayMs: 0, now });
  assert.ok(!existsSync(join(root, 'foto', 'RESUMEN.md')));
  assert.ok(!existsSync(join(root, 'seo', 'encabezados.md')));
});

test('html "parcial" si alguna página devuelve error', async () => {
  const root = project();
  const f404 = async (url) => ({ status: 404, url, text: async () => '<html lang="es"></html>' });
  const meta = await runFoto({ rootDir: root, cli, fetch: f404, delayMs: 0, now });
  assert.equal(meta.html.status, 'parcial');
});

// --- Partes, --solo y meta por conjunto (Task 4) ---

// Proyecto con una consulta de la parte `productos` y otra de la parte `velocidad`.
function projectConPartes() {
  const root = project();
  writeFileSync(join(root, 'graphql', 'foto', 'productos.graphql'), '# Parte: productos\nquery P { products(first: 5) { nodes { id } } }');
  return root;
}
function spyCli(ejecutados) {
  return { ...cli, async execute(file, ...r) { ejecutados.push(basename(file)); return cli.execute(file, ...r); } };
}

test('solo se descargan los conjuntos de las partes marcadas', async () => {
  const root = projectConPartes();
  const ejecutados = [];
  const meta = await runFoto({ rootDir: root, cli: spyCli(ejecutados), fetch, delayMs: 0, now, partes: ['resumen'] });
  assert.ok(!ejecutados.includes('productos.graphql'));
  assert.ok(ejecutados.includes('tienda.graphql'));
  assert.ok(!meta.conjuntos.some((c) => c.nombre === 'productos'));
});

test('conserva los datos de partes no marcadas y su fecha', async () => {
  const root = projectConPartes();
  const cliP = { ...cli, async execute(file) { return basename(file) === 'productos.graphql' ? { products: { nodes: [] } } : cli.execute(file); } };
  await runFoto({ rootDir: root, cli: cliP, fetch, delayMs: 0, now });
  const nuevo = () => new Date('2026-12-16T10:00:00Z');
  const meta = await runFoto({ rootDir: root, cli: cliP, fetch, delayMs: 0, now: nuevo, partes: ['resumen'] });
  assert.ok(existsSync(join(root, 'foto', 'datos', 'productos.json')));
  const por = Object.fromEntries(meta.conjuntos.map((c) => [c.nombre, c]));
  assert.equal(por.productos.fecha, '2026-12-15T10:00:00.000Z');
  assert.equal(por.tienda.fecha, '2026-12-16T10:00:00.000Z');
  assert.equal(meta.fecha, '2026-12-16T10:00:00.000Z');
});

test('borra RESUMEN.md solo si se marca resumen', async () => {
  for (const [partes, borra] of [[['seo'], false], [['resumen'], true]]) {
    const root = projectConPartes();
    mkdirSync(join(root, 'foto'), { recursive: true });
    writeFileSync(join(root, 'foto', 'RESUMEN.md'), 'viejo');
    await runFoto({ rootDir: root, cli, fetch, delayMs: 0, now, partes });
    assert.equal(!existsSync(join(root, 'foto', 'RESUMEN.md')), borra);
  }
});

test('borra encabezados.md solo si se marca encabezados', async () => {
  for (const [partes, borra] of [[['seo'], false], [['encabezados'], true]]) {
    const root = projectConPartes();
    mkdirSync(join(root, 'seo'), { recursive: true });
    writeFileSync(join(root, 'seo', 'encabezados.md'), 'viejo');
    await runFoto({ rootDir: root, cli, fetch, delayMs: 0, now, partes });
    assert.equal(!existsSync(join(root, 'seo', 'encabezados.md')), borra);
  }
});

test('--solo menus ejecuta solo menus y no toca tema ni web', async () => {
  const root = projectConPartes();
  mkdirSync(join(root, 'foto', 'tema'), { recursive: true });
  writeFileSync(join(root, 'foto', 'tema', 'x.json'), '{}');
  mkdirSync(join(root, 'foto', 'html'), { recursive: true });
  writeFileSync(join(root, 'foto', 'html', 'x.html'), 'viejo');
  const ejecutados = [];
  const meta = await runFoto({ rootDir: root, cli: spyCli(ejecutados), fetch, delayMs: 0, now, solo: ['menus'] });
  assert.deepEqual(ejecutados, ['menus.graphql']);
  assert.deepEqual(meta.conjuntos.map((c) => c.nombre), ['menus']);
  assert.ok(existsSync(join(root, 'foto', 'tema', 'x.json')));
  assert.ok(existsSync(join(root, 'foto', 'html', 'x.html')));
});

test('--solo con un nombre desconocido falla antes de tocar nada', async () => {
  const root = projectConPartes();
  mkdirSync(join(root, 'foto', 'datos'), { recursive: true });
  writeFileSync(join(root, 'foto', 'datos', 'viejo.json'), '{}');
  await assert.rejects(runFoto({ rootDir: root, cli, fetch, delayMs: 0, now, solo: ['nada'] }), /nada/);
  assert.ok(existsSync(join(root, 'foto', 'datos', 'viejo.json')));
});

test('meta.partes refleja la elección resuelta (incluidas las añadidas)', async () => {
  const root = projectConPartes();
  const meta = await runFoto({ rootDir: root, cli, fetch, delayMs: 0, now, partes: ['login'] });
  assert.deepEqual(meta.partes, ['login', 'tema']);
  const todas = await runFoto({ rootDir: projectConPartes(), cli, fetch, delayMs: 0, now });
  assert.equal(todas.partes.length, 10);
});

test('sin web en las partes no se descarga HTML', async () => {
  const root = projectConPartes();
  const meta = await runFoto({ rootDir: root, cli, fetch, delayMs: 0, now, partes: ['productos'] });
  assert.equal(meta.web.status, 'omitido');
  assert.equal(meta.html.status, 'omitido');
  assert.ok(!existsSync(join(root, 'foto', 'html')));
});

// --- Ronda 1: --solo / --estimar conservan meta.partes y meta.opciones (R10) ---

test('--solo conserva meta.partes de la foto anterior', async () => {
  const root = projectConPartes();
  await runFoto({ rootDir: root, cli, fetch, delayMs: 0, now });
  const meta = await runFoto({ rootDir: root, cli, fetch, delayMs: 0, now, solo: ['menus'] });
  assert.equal(meta.partes.length, 10);
  const saved = JSON.parse(readFileSync(join(root, 'foto', 'datos', '_meta.json'), 'utf8'));
  assert.equal(saved.partes.length, 10);
});

test('--estimar (solo tienda) conserva meta.partes', async () => {
  const root = projectConPartes();
  await runFoto({ rootDir: root, cli, fetch, delayMs: 0, now, partes: ['seo'] });
  const meta = await runFoto({ rootDir: root, cli, fetch, delayMs: 0, now, solo: ['tienda'] });
  assert.deepEqual(meta.partes, ['seo']);
});

test('sin web relanzada se conserva meta.opciones', async () => {
  const root = projectConPartes();
  await runFoto({ rootDir: root, cli, fetch, delayMs: 0, now, opciones: { productos: 5, muestra: null, urls: [] } });
  const meta = await runFoto({ rootDir: root, cli, fetch, delayMs: 0, now, solo: ['menus'] });
  assert.equal(meta.opciones.productos, 5);
});

test('--partes nuevo sustituye meta.partes', async () => {
  const root = projectConPartes();
  await runFoto({ rootDir: root, cli, fetch, delayMs: 0, now });
  const meta = await runFoto({ rootDir: root, cli, fetch, delayMs: 0, now, partes: ['productos'] });
  assert.deepEqual(meta.partes, ['productos']);
});

// --- Visita web completa dentro de la foto (Task 11) ---

const BASE = 'https://x.com';
// Proyecto con la consulta de cuentas de cliente (parte login) además de tienda y menús.
function projectWeb() {
  const root = project();
  writeFileSync(join(root, 'graphql', 'foto', 'cuentas-cliente.graphql'), '# Parte: login\nquery C { shop { customerAccountsV2 { url } } }');
  return root;
}
const cliWeb = {
  ...cli,
  async execute(file) {
    if (basename(file) === 'cuentas-cliente.graphql') return { shop: { customerAccountsV2: { customerAccountsVersion: 'NEW_CUSTOMER_ACCOUNTS', loginLinksVisibleOnStorefrontAndCheckout: true, loginRequiredAtCheckout: false, url: 'https://shopify.com/1/account' } } };
    return cli.execute(file);
  },
};
// fetch falso con web mínima: cuenta las llamadas por URL y anota la cookie recibida por URL.
function webFalsa() {
  const llamadas = new Map();
  const cookies = new Map();
  const resp = (status, cuerpo = '<html lang="es"><head><title>T</title></head><h1>Hola</h1></html>', extra = {}) => ({ status, headers: new Headers(extra), text: async () => cuerpo });
  const fetch = async (url, opts = {}) => {
    llamadas.set(url, (llamadas.get(url) || 0) + 1);
    cookies.set(url, opts.headers?.Cookie);
    if (opts.method === 'POST') return { status: 302, headers: { getSetCookie: () => (String(opts.body).includes('password=clave-falsa-123') ? ['storefront_digest=digest-secreto; path=/'] : []) }, text: async () => '' };
    if (url === `${BASE}/robots.txt`) return resp(200, `User-agent: *\nDisallow: /cart\nSitemap: ${BASE}/sitemap.xml`);
    if (url === `${BASE}/sitemap.xml`) return resp(200, `<urlset><loc>${BASE}/pages/contacto</loc></urlset>`);
    if (url === `${BASE}/account/login`) return resp(302, '', { location: 'https://shopify.com/1/account/login' });
    if (url === 'https://shopify.com/1/account/login') return resp(200, '<html><form action="/account/login"><input type="email" name="email"></form></html>');
    if (url.includes('pagina-que-no-existe')) return resp(404);
    return resp(200);
  };
  return { fetch, llamadas, cookies };
}
function ficherosDe(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const ruta = join(dir, e.name);
    if (e.isDirectory()) out.push(...ficherosDe(ruta)); else out.push(ruta);
  }
  return out;
}

test('con seo, la foto graba robots.txt, sitemap y la muestra de urls una sola vez cada URL', async () => {
  const root = projectWeb();
  const w = webFalsa();
  const meta = await runFoto({ rootDir: root, cli: cliWeb, fetch: w.fetch, delayMs: 0, now, partes: ['seo'] });
  for (const u of [`${BASE}/robots.txt`, `${BASE}/sitemap.xml`, `${BASE}/collections/all`, `${BASE}/search?q=a`]) assert.equal(w.llamadas.get(u), 1, u);
  assert.ok([...w.llamadas.values()].every((n) => n === 1), JSON.stringify([...w.llamadas]));
  const web = join(root, 'foto', 'web');
  const resp = JSON.parse(readFileSync(join(web, 'respuestas.json'), 'utf8')).respuestas;
  assert.ok(resp.some((r) => r.url === `${BASE}/robots.txt`));
  assert.ok(existsSync(join(web, 'cuerpos')));
  assert.equal(meta.web.status, 'ok');
  assert.equal(meta.web.respuestas, resp.length);
  assert.equal(meta.web.conContraseña, false);
  assert.ok(!existsSync(join(web, 'login.json')));
});

test('sin seo no se pide robots.txt', async () => {
  const root = projectWeb();
  const w = webFalsa();
  await runFoto({ rootDir: root, cli: cliWeb, fetch: w.fetch, delayMs: 0, now, partes: ['resumen'] });
  assert.equal(w.llamadas.get(`${BASE}/robots.txt`), undefined);
  assert.equal(w.llamadas.get(`${BASE}/sitemap.xml`), undefined);
  assert.ok(existsSync(join(root, 'foto', 'web', 'respuestas.json')));
});

test('con login se graba la página de login y foto/web/login.json (R13), sin mandar la cookie a otro host', async () => {
  const root = projectWeb();
  const w = webFalsa();
  const meta = await runFoto({ rootDir: root, cli: cliWeb, fetch: w.fetch, delayMs: 0, now, partes: ['login'] });
  assert.equal(w.llamadas.get(`${BASE}/account/login`), 1);
  const login = JSON.parse(readFileSync(join(root, 'foto', 'web', 'login.json'), 'utf8'));
  assert.deepEqual(Object.keys(login), ['version', 'enlacesVisibles', 'obligatorioEnCheckout', 'url', 'proveedores', 'seguro']);
  assert.equal(login.version, 'NEW_CUSTOMER_ACCOUNTS');
  assert.equal(login.seguro, true); // se siguió la redirección a shopify.com
  const resp = JSON.parse(readFileSync(join(root, 'foto', 'web', 'respuestas.json'), 'utf8')).respuestas;
  assert.ok(resp.some((r) => r.url === `${BASE}/account/login` && r.final === 'https://shopify.com/1/account/login'));
  assert.equal(meta.web.status, 'ok');
});

test('opciones.json guarda --productos, --muestra y --url', async () => {
  const root = projectWeb();
  const opciones = { productos: 3, muestra: 7, urls: [`${BASE}/pages/a`, `${BASE}/pages/b`] };
  const w = webFalsa();
  await runFoto({ rootDir: root, cli: cliWeb, fetch: w.fetch, delayMs: 0, now, partes: ['seo'], opciones });
  assert.deepEqual(JSON.parse(readFileSync(join(root, 'foto', 'web', 'opciones.json'), 'utf8')), opciones);
  assert.equal(w.llamadas.get(`${BASE}/pages/a`), 1); // la muestra manual sustituye a la automática
  assert.equal(w.llamadas.get(`${BASE}/collections/all`), undefined);
});

test('la contraseña no aparece en ningún fichero de foto/ y la cookie solo va al host de la tienda', async () => {
  const root = projectWeb();
  const w = webFalsa();
  const base = w.fetch;
  const fetchPw = async (url, opts = {}) => {
    const sin = !(opts.headers?.Cookie || '').includes('storefront_digest');
    if (opts.method !== 'POST' && url.startsWith(BASE) && sin && url !== `${BASE}/password`) return base(`${BASE}/password`, opts).then((r) => ({ ...r, status: 302, headers: new Headers({ location: `${BASE}/password` }) }));
    return base(url, opts);
  };
  const meta = await runFoto({ rootDir: root, cli: cliWeb, fetch: fetchPw, delayMs: 0, now, storefrontPassword: 'clave-falsa-123' });
  const ficheros = ficherosDe(join(root, 'foto'));
  assert.ok(ficheros.length > 3);
  for (const f of ficheros) {
    const t = readFileSync(f, 'utf8');
    assert.ok(!t.includes('clave-falsa-123'), f);
    assert.ok(!t.includes('digest-secreto'), f);
  }
  assert.ok(!JSON.stringify(meta).includes('clave-falsa-123'));
  assert.equal(meta.web.conContraseña, true);
  assert.equal(meta.html.status, 'ok'); // con la cookie se entra en la tienda
  assert.equal(w.llamadas.get('https://shopify.com/1/account/login'), 1); // la visita siguió el login hasta shopify.com
  assert.equal(w.cookies.get('https://shopify.com/1/account/login'), undefined);
});

test('--solo web conserva las partes y vuelve a grabar la web', async () => {
  const root = projectWeb();
  const w = webFalsa();
  await runFoto({ rootDir: root, cli: cliWeb, fetch: w.fetch, delayMs: 0, now, partes: ['seo'] });
  const w2 = webFalsa();
  const meta = await runFoto({ rootDir: root, cli: cliWeb, fetch: w2.fetch, delayMs: 0, now, solo: ['web'] });
  assert.deepEqual(meta.partes, ['seo']);
  assert.equal(w2.llamadas.get(`${BASE}/robots.txt`), 1);
  assert.equal(meta.web.status, 'ok');
});

test('una URL que está a la vez en la muestra del sitemap y en la de revisarUrls se pide una sola vez', async () => {
  const root = projectWeb();
  const w = webFalsa();
  const base = w.fetch;
  // El sitemap lista la búsqueda y la colección «todos», que revisarUrls también visita.
  const fetchSm = async (url, opts = {}) => {
    if (url === `${BASE}/sitemap.xml`) return { status: 200, headers: new Headers(), text: async () => `<urlset><loc>${BASE}/collections/all</loc><loc>${BASE}/search?q=a</loc><loc>${BASE}</loc></urlset>` };
    return base(url, opts);
  };
  const llamadas = new Map();
  const contar = async (url, opts) => { llamadas.set(url, (llamadas.get(url) || 0) + 1); return fetchSm(url, opts); };
  await runFoto({ rootDir: root, cli: cliWeb, fetch: contar, delayMs: 0, now, partes: ['seo'] });
  for (const [u, n] of llamadas) assert.equal(n, 1, u);
  assert.equal(llamadas.get(`${BASE}/collections/all`), 1);
  assert.equal(llamadas.get(`${BASE}/search?q=a`), 1);
});
