import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crearDiagnostico, escribirTema } from './diag-helpers.mjs';
import { analizarTema } from '../scripts/diagnostico/analizar-tema.mjs';

const buscar = (H, id) => H.find((h) => h.id === id);
function esperar(H, id, severidad) {
  const h = buscar(H, id);
  assert.ok(h, `falta ${id}; hay: ${H.map((x) => x.id).join(', ')}`);
  if (severidad) assert.equal(h.severidad, severidad, `severidad de ${id}`);
  return h;
}
function analizar(files, tema) {
  const dir = crearDiagnostico({});
  escribirTema(dir, files, tema);
  return { dir, H: analizarTema(dir) };
}
const leer = (dir, f) => JSON.parse(readFileSync(join(dir, 'analisis', f), 'utf8'));

const ajustes = (n) => JSON.stringify({ current: { blocks: Object.fromEntries(Array.from({ length: n }, (_, i) => [`b${i}`, { type: `shopify://apps/app-${i}/blocks/embed/x`, disabled: i === 0 }])) } });

// Tema con todos los problemas a la vez.
const MALO = {
  'layout/theme.liquid': '<html><head><script src="https://cdn.ext.test/a.js"></script><script src="//tracker.test/t.js"></script><script src="https://cdn.shopify.com/s.js"></script><script src="ok.js" defer></script>{{ content_for_header }}</head><body></body></html>',
  'sections/header.liquid': '<header><h1>Logo</h1></header>',
  'sections/custom.liquid': '<img src="a.png"><img src="b.png" width="10" height="10">',
  'sections/image-banner.liquid': '{{ img | image_tag: loading: "lazy" }} <img loading="lazy" src="h.png" width="1">',
  'sections/filtro.liquid': '<meta name="robots" content="noindex">',
  'templates/robots.txt.liquid': 'User-agent: *\nDisallow: /cart',
  'snippets/seo.liquid': '<script type="application/ld+json">{"@type":"Product"}</script>',
  'sections/main-product.liquid': '{{ product | structured_data }}',
  'snippets/fuentes.liquid': '{{ settings.font | font_face }}',
  'config/settings_data.json': ajustes(9),
};

test('tema.sin-datos: sin theme-files.json devuelve el hallazgo y escribe el fichero', () => {
  const dir = crearDiagnostico({});
  const H = analizarTema(dir);
  assert.equal(H.length, 1);
  const h = esperar(H, 'tema.sin-datos', 'info');
  assert.equal(h.estado, 'pendiente_verificar');
  assert.equal(leer(dir, 'tema.hallazgos.json').hallazgos[0].id, 'tema.sin-datos');
});

test('tema.head-incompleto: faltan etiquetas básicas en el head', () => {
  const { H } = analizar(MALO, 'Dawn');
  const h = esperar(H, 'tema.head-incompleto', 'alta');
  assert.equal(h.estado, 'pendiente_verificar');
  assert.match(h.detalle, /canonical/);
  assert.match(h.detalle, /<title>/);
  assert.match(h.detalle, /lang/);
});

test('tema.head-incompleto: no sale si el head (con sus snippets) está completo', () => {
  const { H } = analizar({
    'layout/theme.liquid': '<html lang="es"><head>{% render \'meta\' %}{{ content_for_header }}</head></html>',
    'snippets/meta.liquid': '<link rel="canonical" href="{{ canonical_url }}"><title>x</title><meta name="description" content="{{ page_description }}"><meta name="viewport" content="width=device-width">',
  });
  assert.equal(buscar(H, 'tema.head-incompleto'), undefined);
});

test('tema.noindex: detecta noindex en secciones, con severidad info', () => {
  const { H } = analizar(MALO);
  const h = esperar(H, 'tema.noindex', 'info');
  assert.equal(h.afectados, 1);
  assert.equal(h.estado, 'pendiente_verificar');
  assert.match(h.titulo, /aplica noindex en algunos casos/);
});

test('tema.noindex: sin noindex sale igualmente, informando de su ausencia', () => {
  const { H } = analizar({ 'layout/theme.liquid': '<head></head>' });
  const h = esperar(H, 'tema.noindex', 'info');
  assert.equal(h.afectados, 0);
  assert.match(h.titulo, /no aplica noindex/);
});

test('tema.robots-personalizado: existe templates/robots.txt.liquid', () => {
  const { H } = analizar(MALO);
  const h = esperar(H, 'tema.robots-personalizado', 'info');
  assert.match(h.evidencia, /Disallow: \/cart/);
  const { H: H2 } = analizar({ 'layout/theme.liquid': '<head></head>' });
  assert.equal(buscar(H2, 'tema.robots-personalizado'), undefined);
});

test('tema.datos-estructurados: dos fuentes de Product dan media; una, info', () => {
  const { H } = analizar(MALO);
  const h = esperar(H, 'tema.datos-estructurados', 'media');
  assert.equal(h.afectados, 2);
  const { H: H2 } = analizar({ 'snippets/seo.liquid': '<script type="application/ld+json">{"@type":"Product"}</script>' });
  esperar(H2, 'tema.datos-estructurados', 'info');
});

test('tema.h1-en-cabecera: <h1> en un fichero de cabecera', () => {
  const { H } = analizar(MALO);
  const h = esperar(H, 'tema.h1-en-cabecera', 'media');
  assert.deepEqual(h.recursos.map((r) => r.titulo), ['sections/header.liquid']);
});

test('tema.img-sin-dimensiones: <img> sin width cuenta etiquetas por fichero', () => {
  const { H } = analizar(MALO);
  const h = esperar(H, 'tema.img-sin-dimensiones', 'baja');
  const custom = h.recursos.find((r) => r.titulo === 'sections/custom.liquid');
  assert.equal(custom.etiquetas, 1);
});

test('tema.lazy-en-hero: loading lazy en sección hero sin condición', () => {
  const { H } = analizar(MALO);
  const h = esperar(H, 'tema.lazy-en-hero', 'media');
  assert.deepEqual(h.recursos.map((r) => r.titulo), ['sections/image-banner.liquid']);
  const { H: H2 } = analizar({ 'sections/image-banner.liquid': '<img loading="lazy" fetchpriority="high">' });
  assert.equal(buscar(H2, 'tema.lazy-en-hero'), undefined);
});

test('tema.scripts-bloqueantes: scripts del head sin defer/async', () => {
  const { H } = analizar(MALO);
  const h = esperar(H, 'tema.scripts-bloqueantes', 'media');
  assert.equal(h.afectados, 3);
  assert.ok(!h.evidencia.includes('ok.js'));
});

test('tema.scripts-terceros: dominios externos no Shopify', () => {
  const { H } = analizar(MALO);
  const h = esperar(H, 'tema.scripts-terceros', 'media');
  assert.equal(h.afectados, 2);
  assert.deepEqual(h.recursos.map((r) => r.titulo).sort(), ['cdn.ext.test', 'tracker.test']);
});

test('tema.apps-embed: 8 o más activas salen media, ambos y con texto de cliente', () => {
  const { H } = analizar(MALO);
  const h = esperar(H, 'tema.apps-embed', 'media');
  assert.equal(h.afectados, 8);
  assert.equal(h.total, 9);
  assert.equal(h.audiencia, 'ambos');
  assert.ok(h.cliente);
  const { H: H2 } = analizar({ 'config/settings_data.json': ajustes(3) });
  const h2 = esperar(H2, 'tema.apps-embed', 'info');
  assert.equal(h2.audiencia, 'interno');
  assert.equal(h2.estado, 'confirmado');
});

test('tema.fuentes-sin-swap: font_face sin font_display', () => {
  const { H } = analizar(MALO);
  const h = esperar(H, 'tema.fuentes-sin-swap', 'baja');
  assert.equal(h.total, 1);
  const { H: H2 } = analizar({ 'snippets/f.liquid': "{{ f | font_face: font_display: 'swap' }}" });
  assert.equal(buscar(H2, 'tema.fuentes-sin-swap'), undefined);
});

test('todos los de tema salen pendiente_verificar (salvo tema.apps-embed, que el fuente deja confirmado)', () => {
  const { H } = analizar(MALO);
  assert.ok(H.length >= 11);
  for (const h of H) {
    if (h.id === 'tema.apps-embed') assert.equal(h.estado, 'confirmado');
    else assert.equal(h.estado, 'pendiente_verificar', h.id);
  }
});

test('tema: escribe tema.hallazgos.json y tema.inventario.json con la forma del original', () => {
  const { dir, H } = analizar(MALO, 'Dawn');
  const salida = leer(dir, 'tema.hallazgos.json');
  assert.equal(salida.fuente, 'tema');
  assert.equal(salida.tema, 'Dawn');
  assert.equal(salida.hallazgos.length, H.length);
  const inv = leer(dir, 'tema.inventario.json');
  assert.equal(inv.tema, 'Dawn');
  assert.equal(inv.ficheros, Object.keys(MALO).length);
  assert.deepEqual(inv.scriptsExternos.sort(), ['cdn.ext.test', 'tracker.test']);
  assert.equal(inv.apps.length, 9);
  for (const k of ['h1', 'jsonld', 'structuredData']) assert.ok(Array.isArray(inv[k]), k);
});
