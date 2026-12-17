// Control de ids de la auditoría: cada id que el diagnóstico debe seguir produciendo está
// ejercitado por algún test de comportamiento (R3: tests/diag-*.test.mjs y tests/login.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TESTS = dirname(fileURLToPath(import.meta.url));
const PROPIO = 'diag-ids.test.mjs';

const con = (prefijo, nombres) => nombres.split(' ').map((n) => prefijo + n);
const IDS = [
  ...con('admin.producto.', 'title-sin-personalizar title-largo title-corto title-duplicado meta-vacia meta-larga meta-corta meta-duplicada'),
  'admin.articulo.imagen', 'admin.blog.inactivo', 'admin.coleccion.sin-texto', 'admin.coleccion.vacia',
  'admin.menu.colecciones-fuera', 'admin.menu.enlaces', 'admin.pagina.fina',
  ...con('admin.producto.', 'agotados descripcion-duplicada descripcion-fina imagen-sin-alt sin-categoria sin-coleccion sin-descripcion sin-gtin sin-imagen sin-marca url-mejorable'),
  'admin.productos.inventario',
  ...con('admin.redireccion.', 'a-home bucle cadena sin-efecto'),
  ...con('admin.tienda.', 'meta-home multi-idioma sin-ssl'),
  ...['lcp', 'cls', 'inp'].flatMap((m) => [`rendimiento.${m}`, `rendimiento.${m}.urls`, `rendimiento.${m}.elementos`]),
  'rendimiento.sin-datos', 'rendimiento.ttfb',
  ...con('tema.', 'apps-embed datos-estructurados fuentes-sin-swap h1-en-cabecera head-incompleto img-sin-dimensiones lazy-en-hero noindex robots-personalizado scripts-bloqueantes scripts-terceros sin-datos'),
  ...con('web.', 'bots-ia llms-txt robots-bloqueos robots-no-responde robots-sin-sitemap sitemap-faltan-productos sitemap-roto sitemap-sobran-productos sitemap-urls-malas tienda-con-password versiones-dominio'),
  ...con('web.', '404-falso busqueda-indexable cadena-redirecciones canonical canonical-producto-coleccion contenido-mixto h1 home-sin-organization imagenes-sin-alt jsonld-invalido lazy-primera-imagen noindex-importante producto-schema-duplicado producto-sin-schema schema-incoherente scripts-terceros sin-breadcrumb sin-canonical sin-meta sin-title title-pisado'),
  'web.login.metodos',
];

// Los tests escriben algunos ids con plantillas (`rendimiento.${m}`, `admin.${tipo}`): se expanden
// con m = lcp|cls|inp y tipo = producto antes de buscar.
function textoDeTests() {
  const ficheros = readdirSync(TESTS).filter((f) => (/^diag-.*\.test\.mjs$/.test(f) && f !== PROPIO) || f === 'login.test.mjs');
  const src = ficheros.map((f) => readFileSync(join(TESTS, f), 'utf8')).join('\n');
  return [src, ...['lcp', 'cls', 'inp'].map((m) => src.replaceAll('${m}', m)), src.replaceAll('${tipo}', 'producto')].join('\n');
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// El id entero: no cuenta como aparición `web.canonical` dentro de `web.canonical-producto-coleccion`.
const aparece = (texto, id) => new RegExp(`(?<![\\w.-])${esc(id)}(?![\\w.-])`).test(texto);

test('la lista de ids de la auditoría no tiene repetidos', () => {
  assert.equal(new Set(IDS).size, IDS.length);
  assert.equal(IDS.length, 90);
});

test('cada id de la auditoría aparece como texto en algún test de diagnóstico o de login', () => {
  const texto = textoDeTests();
  const sin = IDS.filter((id) => !aparece(texto, id));
  assert.deepEqual(sin, [], `ids sin test: ${sin.join(', ')}`);
});

test('el buscador distingue un id de otro que lo contiene como prefijo', () => {
  assert.equal(aparece("esperar(H, 'web.canonical-producto-coleccion')", 'web.canonical'), false);
  assert.equal(aparece("esperar(H, 'web.canonical')", 'web.canonical'), true);
  assert.equal(aparece('`rendimiento.lcp.urls`', 'rendimiento.lcp'), false);
});
