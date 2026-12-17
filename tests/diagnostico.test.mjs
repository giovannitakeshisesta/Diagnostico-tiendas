// Tests del orquestador scripts/diagnostico.mjs (analizar / unir / informes / todo) sobre una foto falsa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tempDir } from './helpers.mjs';
import { runDiagnostico } from '../scripts/diagnostico.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'https://tienda.test';
const FECHA = '2026-12-16';
const SIN_PAGINAS = { hasNextPage: false, endCursor: null };

function w(ruta, contenido) {
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, typeof contenido === 'string' ? contenido : JSON.stringify(contenido, null, 2));
}
const leer = (ruta) => JSON.parse(readFileSync(ruta, 'utf8'));

// Foto falsa en un directorio temporal. Las cabeceras de graphql/foto son las reales del repo.
// `web`: respuestas grabadas { url: { estado, html } }; `login`: foto/web/login.json.
function fotoFalsa({ partes = ['seo'], web = {}, login = null, opciones = { productos: null, muestra: null, urls: [] }, conContraseña = false, estadoWeb = 'ok', locales = null, indiceHtml = null, traducciones = null } = {}) {
  const root = tempDir('diag-root-');
  cpSync(join(REPO, 'graphql', 'foto'), join(root, 'graphql', 'foto'), { recursive: true });
  cpSync(join(REPO, 'plantillas'), join(root, 'plantillas'), { recursive: true });
  const d = join(root, 'foto', 'datos');
  const datos = {
    tienda: { shop: { name: 'Tienda Test', primaryDomain: { url: BASE }, url: BASE }, productsCount: { count: 1 } },
    idiomas: { shopLocales: locales || [{ locale: 'es', primary: true, published: true }] },
    temas: { themes: { nodes: [{ id: 'gid://shopify/OnlineStoreTheme/1', name: 'Dawn', role: 'MAIN' }] } },
    colecciones: { collections: { nodes: [] } },
    paginas: { pages: { nodes: [] } },
    articulos: { articles: { nodes: [] } },
    menus: { menus: { nodes: [] } },
    redirecciones: { urlRedirects: { nodes: [] } },
  };
  for (const [n, v] of Object.entries(datos)) w(join(d, `${n}.json`), v);
  w(join(d, 'productos.jsonl'), JSON.stringify({ id: 'gid://shopify/Product/1', handle: 'camiseta', title: 'Camiseta', status: 'ACTIVE', onlineStoreUrl: `${BASE}/products/camiseta` }) + '\n');
  const nombres = [...Object.keys(datos), 'productos'];
  w(join(d, '_meta.json'), {
    estado: 'completa', fecha: '2026-12-15T00:00:00.000Z', tienda: 'tienda-prueba', partes, opciones,
    conjuntos: nombres.map((nombre) => ({ nombre, status: 'ok', count: 1 })),
    tema: { status: 'omitido' }, html: { status: 'omitido' },
    web: { status: estadoWeb, respuestas: Object.keys(web).length, conContraseña },
    ...(traducciones ? { traducciones: traducciones.meta } : {}),
  });
  if (indiceHtml) w(join(root, 'foto', 'html', '_indice.json'), indiceHtml);
  if (traducciones?.datos) w(join(d, 'traducciones.json'), traducciones.datos);
  const respuestas = Object.entries(web).map(([url, r], i) => {
    const cuerpo = r.html ? `cuerpos/${String(i + 1).padStart(3, '0')}.html` : null;
    if (cuerpo) w(join(root, 'foto', 'web', cuerpo), r.html);
    return { url, final: url, estado: r.estado ?? 200, cadena: [], cabeceras: {}, cuerpo };
  });
  w(join(root, 'foto', 'web', 'respuestas.json'), { conContraseña, respuestas });
  w(join(root, 'foto', 'web', 'opciones.json'), opciones);
  if (login) w(join(root, 'foto', 'web', 'login.json'), login);
  return root;
}

// fetch que lanza si se llama: el análisis solo debe reproducir lo grabado.
async function sinRed(fn) {
  const original = globalThis.fetch;
  let llamadas = 0;
  globalThis.fetch = () => { llamadas++; throw new Error('fetch no debe llamarse'); };
  try { return { r: await fn(), llamadas }; } finally { globalThis.fetch = original; }
}

const HOME = `<html lang="es"><head><meta name="description" content="d"><link rel="canonical" href="${BASE}"></head><body><h1>Hola</h1></body></html>`;

test('analizar sin la parte seo no genera admin.hallazgos.json', async () => {
  const root = fotoFalsa({ partes: ['productos'] });
  const { dir } = await runDiagnostico({ rootDir: root, paso: 'analizar', fecha: FECHA });
  assert.equal(dir, join(root, 'diagnosticos', FECHA));
  for (const n of ['admin', 'tema', 'rendimiento', 'sitemap', 'urls']) assert.ok(!existsSync(join(dir, 'analisis', `${n}.hallazgos.json`)), `no debe existir ${n}.hallazgos.json`);
  assert.deepEqual(leer(join(dir, 'partes.json')), ['productos']);
  assert.equal(leer(join(dir, 'foto-meta.json')).tienda, 'tienda-prueba');
  assert.ok(existsSync(join(dir, 'datos', 'shop.json')), 'materializar corre siempre');
});

test('analizar con seo genera los cinco análisis', async () => {
  const root = fotoFalsa({ partes: ['seo'], web: { [`${BASE}/`]: { html: HOME } } });
  const { dir } = await runDiagnostico({ rootDir: root, paso: 'analizar', fecha: FECHA });
  for (const n of ['admin', 'tema', 'rendimiento', 'sitemap', 'urls']) assert.ok(existsSync(join(dir, 'analisis', `${n}.hallazgos.json`)), `falta ${n}.hallazgos.json`);
});

test('analizar con login genera login.hallazgos.json desde foto/web/login.json', async () => {
  const root = fotoFalsa({ partes: ['login', 'tema'], login: { version: 'nuevas', proveedores: [{ nombre: 'Shop' }], seguro: true, url: `${BASE}/account/login` } });
  const { dir, hallazgos } = await runDiagnostico({ rootDir: root, paso: 'analizar', fecha: FECHA });
  const H = leer(join(dir, 'analisis', 'login.hallazgos.json')).hallazgos;
  assert.deepEqual(H.map((h) => h.id), ['web.login.metodos']);
  assert.equal(hallazgos, 1);
});

test('analizar conserva manual.hallazgos.json y borra el resto de lo anterior', async () => {
  const root = fotoFalsa({ partes: ['seo'], web: { [`${BASE}/`]: { html: HOME } } });
  const dir = join(root, 'diagnosticos', FECHA);
  w(join(dir, 'analisis', 'manual.hallazgos.json'), { fuente: 'manual', hallazgos: [{ id: 'manual.uno' }] });
  w(join(dir, 'analisis', 'viejo.hallazgos.json'), { hallazgos: [{ id: 'viejo' }] });
  w(join(dir, 'analisis', 'rendimiento.resumen.json'), { viejo: true });
  w(join(dir, 'datos', 'fichero-viejo.json'), {});
  await runDiagnostico({ rootDir: root, paso: 'analizar', fecha: FECHA });
  assert.deepEqual(leer(join(dir, 'analisis', 'manual.hallazgos.json')).hallazgos, [{ id: 'manual.uno' }]);
  assert.ok(!existsSync(join(dir, 'analisis', 'viejo.hallazgos.json')));
  assert.ok(!existsSync(join(dir, 'datos', 'fichero-viejo.json')));
  assert.notDeepEqual(existsSync(join(dir, 'analisis', 'rendimiento.resumen.json')) && leer(join(dir, 'analisis', 'rendimiento.resumen.json')), { viejo: true });
});

test('analizar reproduce la web grabada sin llamar a fetch', async () => {
  const sinTitle = `<html lang="es"><head></head><body><h1>Hola</h1></body></html>`;
  const root = fotoFalsa({ partes: ['seo'], web: { [`${BASE}/`]: { html: sinTitle } } });
  const { r, llamadas } = await sinRed(() => runDiagnostico({ rootDir: root, paso: 'analizar', fecha: FECHA }));
  assert.equal(llamadas, 0);
  const H = leer(join(r.dir, 'analisis', 'urls.hallazgos.json')).hallazgos;
  const h = H.find((x) => x.id === 'web.sin-title');
  assert.ok(h, `la home grabada debe analizarse; hay: ${H.map((x) => x.id).join(', ')}`);
});

test('una URL no grabada no rompe el análisis', async () => {
  // Solo la home está grabada: sitemap, robots, colecciones, 404... devuelven estado 0.
  const root = fotoFalsa({ partes: ['seo'], web: { [`${BASE}/`]: { html: HOME } } });
  const { r } = await sinRed(() => runDiagnostico({ rootDir: root, paso: 'analizar', fecha: FECHA }));
  assert.ok(existsSync(join(r.dir, 'analisis', 'sitemap.hallazgos.json')));
  assert.ok(existsSync(join(r.dir, 'analisis', 'urls.hallazgos.json')));
});

test('las opciones de la foto (urls) y conContraseña llegan a los análisis web', async () => {
  const extra = `${BASE}/pages/extra`;
  const root = fotoFalsa({ partes: ['seo'], conContraseña: true, opciones: { productos: null, muestra: null, urls: [extra] },
    web: { [`${BASE}/`]: { html: HOME }, [extra]: { html: '<html><head></head><body></body></html>' } } });
  const { r } = await sinRed(() => runDiagnostico({ rootDir: root, paso: 'analizar', fecha: FECHA }));
  const sitemap = leer(join(r.dir, 'analisis', 'sitemap.hallazgos.json')).hallazgos;
  assert.ok(sitemap.some((h) => h.id === 'web.tienda-con-password'), 'conContraseña de meta.web llega a revisarSitemap');
  const detalle = leer(join(r.dir, 'analisis', 'urls.detalle.json'));
  assert.ok(JSON.stringify(detalle).includes(extra), 'urls de opciones.json llegan a revisarUrls');
});

test('todo: analiza, une y genera los informes; devuelve la carpeta y el número de hallazgos', async () => {
  const root = fotoFalsa({ partes: ['seo', 'login', 'tema'], web: { [`${BASE}/`]: { html: HOME } },
    login: { version: 'nuevas', proveedores: [], seguro: true, url: `${BASE}/account/login` } });
  const { r } = await sinRed(() => runDiagnostico({ rootDir: root, paso: 'todo', fecha: FECHA }));
  const h = leer(join(r.dir, 'hallazgos.json'));
  assert.equal(r.hallazgos, h.hallazgos.length);
  assert.ok(r.hallazgos > 0);
  assert.ok(h.hallazgos.some((x) => x.id === 'web.login.metodos'));
  assert.ok(existsSync(join(r.dir, 'informes', 'cliente.html')));
  assert.ok(existsSync(join(r.dir, 'informes', 'interno.html')));
});

test('paso unir e informes parten de lo ya analizado', async () => {
  const root = fotoFalsa({ partes: ['seo'], web: { [`${BASE}/`]: { html: HOME } } });
  const { r } = await sinRed(() => runDiagnostico({ rootDir: root, paso: 'analizar', fecha: FECHA }));
  assert.ok(!existsSync(join(r.dir, 'hallazgos.json')));
  const u = await runDiagnostico({ rootDir: root, paso: 'unir', fecha: FECHA });
  assert.ok(existsSync(join(u.dir, 'hallazgos.json')));
  assert.ok(!existsSync(join(u.dir, 'informes')));
  await runDiagnostico({ rootDir: root, paso: 'informes', fecha: FECHA });
  assert.ok(existsSync(join(u.dir, 'informes', 'cliente.html')));
});

test('errores claros: paso desconocido y foto inexistente', async () => {
  const root = fotoFalsa();
  await assert.rejects(() => runDiagnostico({ rootDir: root, paso: 'nada', fecha: FECHA }), /paso/i);
  await assert.rejects(() => runDiagnostico({ rootDir: tempDir('diag-vacio-'), paso: 'analizar', fecha: FECHA }), /foto/i);
});

// R20: la casilla Velocidad produce su análisis por sí sola.
test('analizar con solo velocidad genera rendimiento.hallazgos.json y no admin', async () => {
  const root = fotoFalsa({ partes: ['velocidad'] });
  const { dir } = await runDiagnostico({ rootDir: root, paso: 'analizar', fecha: FECHA });
  assert.ok(existsSync(join(dir, 'analisis', 'rendimiento.hallazgos.json')), 'falta rendimiento.hallazgos.json');
  for (const n of ['admin', 'tema', 'sitemap', 'urls']) assert.ok(!existsSync(join(dir, 'analisis', `${n}.hallazgos.json`)), `no debe existir ${n}.hallazgos.json`);
});

test('analizar con seo y velocidad ejecuta rendimiento una sola vez (sin ids duplicados tras unir)', async () => {
  const root = fotoFalsa({ partes: ['seo', 'velocidad'], web: { [`${BASE}/`]: { html: HOME } } });
  const { dir } = await runDiagnostico({ rootDir: root, paso: 'todo', fecha: FECHA });
  const ids = leer(join(dir, 'analisis', 'rendimiento.hallazgos.json')).hallazgos.map((h) => h.id);
  assert.ok(ids.length > 0);
  assert.equal(new Set(ids).size, ids.length, 'ids duplicados en rendimiento');
  const unidos = leer(join(dir, 'hallazgos.json')).hallazgos.map((h) => h.id);
  assert.equal(new Set(unidos).size, unidos.length);
});

test('web bloqueada por contraseña: no se revisan sitemap ni URLs; sale la contraseña y el bloque web sin datos', async () => {
  for (const estadoWeb of ['bloqueada_por_contraseña', 'contraseña_incorrecta']) {
    const root = fotoFalsa({ partes: ['seo'], estadoWeb, conContraseña: true });
    const { r } = await sinRed(() => runDiagnostico({ rootDir: root, paso: 'todo', fecha: FECHA }));
    const dirA = join(r.dir, 'analisis');
    assert.ok(!existsSync(join(dirA, 'sitemap.hallazgos.json')), estadoWeb);
    assert.ok(!existsSync(join(dirA, 'urls.hallazgos.json')), estadoWeb);
    assert.ok(r.avisos.some((a) => /contraseña/.test(a)));
    const H = leer(join(r.dir, 'hallazgos.json'));
    assert.ok(H.hallazgos.some((h) => h.id === 'web.tienda-con-password' && h.severidad === 'critica'));
    const sin = H.hallazgos.find((h) => h.id === 'web.sin-auditar');
    assert.match(sin.detalle, estadoWeb === 'contraseña_incorrecta' ? /no entra/ : /no se dio/);
    assert.ok(H.meta.sinDatos.some((b) => b.bloque === 'web'));
  }
});

test('idiomas y traducciones de punta a punta: materializa el índice y las traducciones y saca el área Idiomas', async () => {
  const locales = [{ locale: 'es', primary: true, published: true }, { locale: 'en', primary: false, published: true }];
  const pal = ['camiseta', 'algodón', 'envío', 'gratis'];
  const indiceHtml = [
    { url: BASE, finalUrl: BASE, httpStatus: 200, kind: 'home', template: 'index', locale: 'es', headings: [], seo: { hreflang: [] }, palabras: pal },
    { url: `${BASE}/en`, finalUrl: `${BASE}/en`, httpStatus: 200, kind: 'home', template: 'index', locale: 'en', par: BASE, headings: [], seo: { hreflang: [] }, palabras: pal },
  ];
  const traducciones = {
    meta: { status: 'ok', recursos: 1, locales: ['en'] },
    datos: { locales: ['en'], tipos: { PRODUCT: [{ id: 'gid://shopify/Product/1', campos: [{ key: 'title', type: 'SINGLE_LINE_TEXT_FIELD', texto: true, valor: 'Camiseta' }, { key: 'handle', type: 'URI', texto: true, valor: 'camiseta' }], porIdioma: { en: [] } }] } },
  };
  const root = fotoFalsa({ partes: ['idiomas', 'traducciones'], locales, indiceHtml, traducciones });
  const { r } = await sinRed(() => runDiagnostico({ rootDir: root, paso: 'todo', fecha: FECHA }));
  const dirA = join(r.dir, 'analisis');
  assert.ok(leer(join(dirA, 'idiomas.hallazgos.json')).hallazgos.some((h) => h.id === 'idiomas.web.sin-traducir'));
  const t = leer(join(dirA, 'traducciones.hallazgos.json')).hallazgos.map((h) => h.id);
  assert.ok(t.includes('idiomas.traducciones.cobertura.en'));
  assert.ok(t.includes('idiomas.traducciones.urls.en'));
  const H = leer(join(r.dir, 'hallazgos.json'));
  assert.ok(H.areas.some((a) => a.id === 'idiomas' && a.evaluada));
});

test('idiomas con la web cerrada por contraseña: se omite con aviso', async () => {
  const root = fotoFalsa({ partes: ['idiomas'], estadoWeb: 'bloqueada_por_contraseña', indiceHtml: [] });
  const { r } = await sinRed(() => runDiagnostico({ rootDir: root, paso: 'analizar', fecha: FECHA }));
  assert.ok(!existsSync(join(r.dir, 'analisis', 'idiomas.hallazgos.json')));
  assert.ok(r.avisos.some((a) => /idiomas/.test(a)));
});

test('todo genera la ficha la última si se marcó Resumen', async () => {
  const root = fotoFalsa({ partes: ['seo', 'resumen'], web: { [`${BASE}/`]: { html: HOME } } });
  const { r } = await sinRed(() => runDiagnostico({ rootDir: root, paso: 'todo', fecha: FECHA }));
  assert.ok(existsSync(join(r.dir, 'informes', 'cliente.html')));
  assert.equal(r.ficha, join(r.dir, 'informes', 'ficha.html'));
  assert.ok(existsSync(r.ficha));
});

test('todo sin Resumen no genera la ficha y lo avisa', async () => {
  const root = fotoFalsa({ partes: ['seo'], web: { [`${BASE}/`]: { html: HOME } } });
  const { r } = await sinRed(() => runDiagnostico({ rootDir: root, paso: 'todo', fecha: FECHA }));
  assert.equal(r.ficha, null);
  assert.ok(!existsSync(join(r.dir, 'informes', 'ficha.html')));
  assert.ok(r.avisos.some((a) => /resumen/i.test(a)));
});

test('paso ficha funciona sin haber pasado por analizar', async () => {
  const root = fotoFalsa({ partes: ['resumen'] });
  const r = await runDiagnostico({ rootDir: root, paso: 'ficha', fecha: FECHA });
  assert.ok(existsSync(join(r.dir, 'informes', 'ficha.html')));
  assert.ok(!existsSync(join(r.dir, 'hallazgos.json')));
});

test('paso ficha sin foto: error claro y no crea la carpeta del diagnóstico', async () => {
  const root = tempDir('diag-sin-foto-');
  await assert.rejects(() => runDiagnostico({ rootDir: root, paso: 'ficha', fecha: FECHA }), /No hay foto/);
  assert.ok(!existsSync(join(root, 'diagnosticos')));
});
