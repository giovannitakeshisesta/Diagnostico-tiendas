// Tests de la revisión de idiomas (básica, parte `idiomas`) y de traducciones (intermedia, parte `traducciones`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tempDir } from './helpers.mjs';
import { crearDiagnostico } from './diag-helpers.mjs';
import { descargarTraducciones, TIPOS } from '../scripts/lib/traducciones.mjs';
import { selectUrls } from '../scripts/lib/urls.mjs';
import { estimar } from '../scripts/lib/estimacion.mjs';
import { scopesDe, resolverPartes } from '../scripts/lib/partes.mjs';
import { analizarIdiomas, parecido } from '../scripts/diagnostico/analizar-idiomas.mjs';
import { analizarTraducciones, contarTraducciones } from '../scripts/diagnostico/analizar-traducciones.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'https://tienda.test';
const LOCALES = [{ locale: 'es', primary: true, published: true }, { locale: 'en', primary: false, published: true }];
const leer = (ruta) => JSON.parse(readFileSync(ruta, 'utf8'));
const ids = (H) => H.map((h) => h.id);

// ---------------------------------------------------------------- partes y scopes --
test('traducciones requiere idiomas y pide read_translations; idiomas sola no', () => {
  assert.ok(resolverPartes(['traducciones']).partes.includes('idiomas'));
  assert.ok(scopesDe(REPO, ['traducciones', 'idiomas']).includes('read_translations'));
  assert.ok(!scopesDe(REPO, ['idiomas']).includes('read_translations'));
});

test('estimación: idiomas y traducciones crecen con los idiomas y el catálogo', () => {
  const tienda = { productsCount: { count: 1000 }, collectionsCount: { count: 50 }, pagesCount: { count: 10 }, blogsCount: { count: 1 } };
  const uno = estimar({ tienda, partes: ['idiomas', 'traducciones'], idiomas: 1 });
  const dos = estimar({ tienda, partes: ['idiomas', 'traducciones'], idiomas: 2 });
  assert.ok(dos.detalle.traducciones > uno.detalle.traducciones);
  assert.ok(dos.detalle.idiomas > uno.detalle.idiomas);
  // 1000 productos = 10 llamadas por idioma, más colecciones, páginas, blogs y los tipos sin recuento.
  assert.ok(uno.detalle.traducciones > 40);
});

// ------------------------------------------------------------------ URLs por idioma --
test('con la parte idiomas cada página de otro idioma lleva su par en el idioma principal', () => {
  const d = tempDir('urls-idiomas-');
  const w = (n, v) => writeFileSync(join(d, n), typeof v === 'string' ? v : JSON.stringify(v));
  w('tienda.json', { shop: { primaryDomain: { url: `${BASE}/` } } });
  w('idiomas.json', { shopLocales: LOCALES });
  w('mercados.json', { webPresences: { nodes: [] } });
  w('productos.jsonl', ['uno', 'dos'].map((h, i) => JSON.stringify({ id: `gid://shopify/Product/${i}`, handle: h, status: 'ACTIVE', publishedAt: '2026-01-01' })).join('\n') + '\n');
  w('colecciones.json', { collections: { nodes: [{ handle: 'ropa', productsCount: { count: 2 } }] } });
  w('paginas.json', { pages: { nodes: [{ handle: 'contacto', isPublished: true }] } });
  w('articulos.json', { articles: { nodes: [{ handle: 'hola', isPublished: true, blog: { handle: 'news' } }] } });
  const sin = selectUrls(d).filter((u) => u.locale === 'en');
  assert.equal(sin.length, 2, 'sin la parte: home y un producto');
  const con = selectUrls(d, { idiomas: true }).filter((u) => u.locale === 'en');
  assert.deepEqual(con.map((u) => u.kind).sort(), ['articulo', 'coleccion', 'home', 'pagina', 'producto', 'producto']);
  for (const u of con) assert.equal(u.url, u.par.replace(BASE, `${BASE}/en`));
});

// ----------------------------------------------------------------- análisis básico --
const pagina = (url, locale, extra = {}) => ({
  url, finalUrl: url, httpStatus: 200, kind: 'home', template: 'index', locale, langFound: locale, langMismatch: false,
  headings: [], seo: { title: 't', metaDescription: 'm', hreflang: [{ lang: 'es', href: BASE }, { lang: 'en', href: `${BASE}/en` }, { lang: 'x-default', href: BASE }] },
  palabras: [], ...extra,
});
const PAL_ES = ['camiseta', 'algodón', 'envío', 'gratis', 'tienda', 'barcelona', 'colección', 'verano'];
const PAL_EN = ['cotton', 'shirt', 'free', 'shipping', 'store', 'barcelona', 'summer', 'collection'];

function diagIdiomas(indice, locales = LOCALES) {
  const dir = crearDiagnostico({ 'shop-locales': locales });
  writeFileSync(join(dir, 'datos', 'paginas-html.json'), JSON.stringify(indice));
  return dir;
}

test('parecido: mismas palabras → 1, distintas → bajo', () => {
  assert.equal(parecido(PAL_ES, PAL_ES), 1);
  assert.ok(parecido(PAL_ES, PAL_EN) < 0.2);
});

test('idioma sin traducir: la versión /en tiene el mismo texto que la principal', () => {
  const dir = diagIdiomas([
    pagina(BASE, 'es', { palabras: PAL_ES }),
    pagina(`${BASE}/en`, 'en', { par: BASE, palabras: PAL_ES }),
  ]);
  const H = analizarIdiomas(dir);
  const h = H.find((x) => x.id === 'idiomas.web.sin-traducir');
  assert.ok(h, ids(H).join());
  assert.equal(h.afectados, 1);
  assert.ok(h.cliente);
  assert.ok(leer(join(dir, 'analisis', 'idiomas.hallazgos.json')).hallazgos.length);
});

test('idioma traducido: no hay hallazgo de sin traducir; hreflang completo no avisa', () => {
  const H = analizarIdiomas(diagIdiomas([
    pagina(BASE, 'es', { palabras: PAL_ES }),
    pagina(`${BASE}/en`, 'en', { par: BASE, palabras: PAL_EN }),
  ]));
  assert.ok(!ids(H).includes('idiomas.web.sin-traducir'));
  assert.ok(!ids(H).includes('idiomas.web.hreflang'));
  assert.ok(ids(H).includes('idiomas.web.resumen'));
});

test('encabezados idénticos cuentan como sin traducir aunque el texto varíe', () => {
  const hs = [{ level: 1, text: 'Camisetas' }, { level: 2, text: 'Novedades' }, { level: 2, text: 'Envíos' }];
  const H = analizarIdiomas(diagIdiomas([
    pagina(BASE, 'es', { palabras: PAL_ES, headings: hs }),
    pagina(`${BASE}/en`, 'en', { par: BASE, palabras: PAL_EN, headings: hs }),
  ]));
  assert.ok(ids(H).includes('idiomas.web.sin-traducir'));
});

test('versión que redirige al idioma principal o da error → no-responde; hreflang y lang mal → avisos', () => {
  const H = analizarIdiomas(diagIdiomas([
    pagina(BASE, 'es', { palabras: PAL_ES, seo: { hreflang: [] } }),
    pagina(`${BASE}/en`, 'en', { par: BASE, finalUrl: BASE }),
    pagina(`${BASE}/en/products/x`, 'en', { par: `${BASE}/products/x`, httpStatus: 404 }),
    pagina(`${BASE}/en/pages/y`, 'en', { par: `${BASE}/pages/y`, langFound: 'es', langMismatch: true, seo: { hreflang: [] } }),
  ]));
  const nr = H.find((x) => x.id === 'idiomas.web.no-responde');
  assert.equal(nr.afectados, 2);
  assert.ok(ids(H).includes('idiomas.web.lang'));
  assert.ok(ids(H).includes('idiomas.web.hreflang'));
});

test('un solo idioma publicado: ningún hallazgo', () => {
  const H = analizarIdiomas(diagIdiomas([pagina(BASE, 'es')], [LOCALES[0], { ...LOCALES[1], published: false }]));
  assert.deepEqual(H, []);
});

// --------------------------------------------------------- descarga de traducciones --
function cliFalso(respuestas, { error = null } = {}) {
  const llamadas = [];
  return {
    llamadas,
    async execute(_q, vars) {
      llamadas.push(vars);
      if (error) throw error;
      return respuestas(vars);
    },
  };
}

test('descargarTraducciones pagina por tipo e idioma y guarda un resumen sin los textos largos', async () => {
  const d = tempDir('trad-');
  const largo = 'x'.repeat(500);
  const cli = cliFalso(({ resourceType, locale, cursor }) => {
    if (resourceType !== 'PRODUCT') return { translatableResources: { nodes: [], pageInfo: { hasNextPage: false } } };
    const nodo = (n) => ({
      resourceId: `gid://shopify/Product/${n}`,
      translatableContent: [{ key: 'title', value: `Camiseta ${n}`, type: 'SINGLE_LINE_TEXT_FIELD' }, { key: 'body_html', value: largo, type: 'HTML' }, { key: 'handle', value: `camiseta-${n}`, type: 'URI' }],
      translations: n === 1 ? [{ key: 'title', value: `T-shirt ${n}`, outdated: false }, { key: 'handle', value: `t-shirt-${n}`, outdated: false }] : [],
    });
    return cursor
      ? { translatableResources: { nodes: [nodo(2)], pageInfo: { hasNextPage: false } } }
      : { translatableResources: { nodes: [nodo(1)], pageInfo: { hasNextPage: true, endCursor: 'c1' } } };
  });
  const r = await descargarTraducciones(cli, 'q.graphql', d, { locales: ['en'] });
  assert.equal(r.status, 'ok');
  assert.equal(r.recursos, 2);
  assert.equal(cli.llamadas.length, TIPOS.length + 1, 'una llamada por tipo y una más por la segunda página');
  const j = leer(join(d, 'traducciones.json'));
  const texto = JSON.stringify(j);
  assert.ok(!texto.includes(largo), 'no guarda los textos enteros');
  const [p1] = j.tipos.PRODUCT;
  assert.deepEqual(p1.porIdioma.en.find((t) => t.key === 'handle'), { key: 'handle', vacia: false, igual: false, desactualizada: false, valor: 't-shirt-1' });
});

test('descargarTraducciones sin permiso → sin_permiso', async () => {
  const e = Object.assign(new Error('Access denied'), { kind: 'sin_permiso' });
  const r = await descargarTraducciones(cliFalso(() => null, { error: e }), 'q', tempDir('trad-'), { locales: ['en'], tipos: ['PRODUCT'] });
  assert.equal(r.status, 'sin_permiso');
});

// ----------------------------------------------------------- análisis intermedio --
const campo = (key, valor, type = 'SINGLE_LINE_TEXT_FIELD') => ({ key, type, texto: true, ...(['title', 'handle'].includes(key) ? { valor } : {}) });
const trad = (key, o = {}) => ({ key, vacia: false, igual: false, desactualizada: false, ...o });
function datosTrad() {
  return {
    locales: ['en'],
    tipos: {
      PRODUCT: [
        { id: 'gid://shopify/Product/1', campos: [campo('title', 'Camiseta'), campo('body_html', null, 'HTML'), campo('meta_title'), campo('handle', 'camiseta', 'URI')],
          porIdioma: { en: [trad('title'), trad('body_html', { desactualizada: true }), trad('handle', { valor: 't-shirt' })] } },
        { id: 'gid://shopify/Product/2', campos: [campo('title', 'Pantalón'), campo('body_html', null, 'HTML'), campo('handle', 'pantalon', 'URI')],
          porIdioma: { en: [] } },
        { id: 'gid://shopify/Product/3', campos: [campo('title', 'Borrador'), campo('handle', 'borrador', 'URI')], porIdioma: { en: [] } },
      ],
      LINK: [{ id: 'gid://shopify/Link/1', campos: [campo('title', 'Inicio')], porIdioma: { en: [trad('title', { igual: true })] } }],
    },
  };
}

test('contarTraducciones: cobertura, desactualizadas, SEO y URLs; deja fuera lo excluido', () => {
  const c = contarTraducciones(datosTrad(), { fuera: new Set(['gid://shopify/Product/3']) }).en;
  assert.equal(c.PRODUCT.campos, 5); // title, body, meta_title de 1 + title, body de 2 (el handle va aparte)
  assert.equal(c.PRODUCT.traducidos, 2);
  assert.equal(c.PRODUCT.desactualizadas, 1);
  assert.equal(c.PRODUCT.seoFalta, 1);
  assert.equal(c.PRODUCT.urls, 2);
  assert.equal(c.PRODUCT.urlsSin, 1);
  assert.equal(c.PRODUCT.urlsSinTraducir[0].handle, 'pantalon');
  assert.equal(c.LINK.iguales, 1);
});

test('analizarTraducciones: hallazgos por idioma, borradores fuera, URL con texto de cliente', () => {
  const dir = crearDiagnostico({
    products: [
      { id: 'gid://shopify/Product/1', status: 'ACTIVE', publishedAt: '2026-01-01' },
      { id: 'gid://shopify/Product/2', status: 'ACTIVE', publishedAt: '2026-01-01' },
      { id: 'gid://shopify/Product/3', status: 'DRAFT' },
    ],
  });
  writeFileSync(join(dir, 'datos', 'traducciones.json'), JSON.stringify(datosTrad()));
  const H = analizarTraducciones(dir);
  const cob = H.find((h) => h.id === 'idiomas.traducciones.cobertura.en');
  assert.equal(cob.total, 6); // 5 de productos publicados + 1 del menú
  assert.equal(cob.afectados, 3);
  assert.equal(cob.severidad, 'media'); // 3 de 6 = 50 %: «alta» solo por debajo del 50 %
  assert.ok(cob.cliente);
  const url = H.find((h) => h.id === 'idiomas.traducciones.urls.en');
  assert.equal(url.afectados, 1);
  assert.equal(url.total, 2);
  assert.ok(url.cliente);
  assert.ok(!JSON.stringify(H).includes('Borrador'), 'el borrador no cuenta');
  assert.ok(ids(H).includes('idiomas.traducciones.desactualizadas.en'));
  assert.ok(ids(H).includes('idiomas.traducciones.seo.en'));
  assert.equal(H[0].id, 'idiomas.traducciones.resumen');
  assert.ok(H.every((h) => h.area === 'idiomas'));
});

test('analizarTraducciones sin datos (un solo idioma) no genera nada', () => {
  assert.deepEqual(analizarTraducciones(crearDiagnostico({})), []);
});
