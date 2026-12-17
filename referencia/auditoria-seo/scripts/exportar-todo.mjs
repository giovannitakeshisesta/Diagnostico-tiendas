// PASO 1 de la auditoría: descarga TODO lo necesario de la tienda (solo lectura)
// a auditorias/<fecha>/datos/.
//
// Uso:
//   node scripts/exportar-todo.mjs                 # carpeta con la fecha de hoy
//   node scripts/exportar-todo.mjs --fecha 2026-11-27
//   node scripts/exportar-todo.mjs --solo products,collections
//
// Si un bloque falla (normalmente por falta de un permiso/scope), se apunta en
// datos/_export.json y se sigue con el resto: la auditoría dirá qué no se pudo leer.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, argumentos, ejecutarPaginado, ejecutarQuery, guardarJSON, hoy, leerEnv, comprobarSoloLectura } from './lib.mjs';

const { opt } = argumentos();
const fecha = opt.fecha || hoy();
const dir = join(ROOT, 'auditorias', fecha);
const datos = join(dir, 'datos');
const solo = opt.solo ? String(opt.solo).split(',') : null;

const { store } = leerEnv();
console.log(`\nTienda: ${store}  (solo lectura)\nCarpeta: auditorias/${fecha}/datos/\n`);

const G = 'graphql/auditoria';
const BLOQUES = [
  { nombre: 'shop', query: `${G}/shop.graphql`, scope: '—' },
  { nombre: 'shop-locales', query: `${G}/shop-locales.graphql`, scope: 'read_locales' },
  { nombre: 'products', query: `${G}/products.graphql`, scope: 'read_products' },
  { nombre: 'collections', query: `${G}/collections.graphql`, scope: 'read_products' },
  { nombre: 'pages', query: `${G}/pages.graphql`, scope: 'read_content' },
  { nombre: 'articles', query: `${G}/articles.graphql`, scope: 'read_content' },
  { nombre: 'url-redirects', query: `${G}/url-redirects.graphql`, scope: 'read_online_store_navigation' },
  { nombre: 'menus', query: `${G}/menus.graphql`, scope: 'read_online_store_navigation' },
  { nombre: 'theme-main', query: `${G}/theme-main.graphql`, scope: 'read_themes' },
];

// Ficheros del tema que se leen (máx. 50 patrones). Los assets (CSS/JS) no se
// bajan: pesan mucho y el rendimiento sale de las estadísticas de Shopify.
const PATRONES_TEMA = [
  'layout/*', 'templates/*', 'templates/customers/*', 'sections/*', 'snippets/*',
  'config/settings_data.json', 'config/settings_schema.json', 'blocks/*',
];

const registro = { tienda: store, fecha, inicio: new Date().toISOString(), bloques: {} };
const toca = (n) => !solo || solo.includes(n);

async function bloque(nombre, scope, fn) {
  if (!toca(nombre)) return;
  process.stdout.write(`→ ${nombre.padEnd(28)}`);
  try {
    const r = await fn();
    registro.bloques[nombre] = { ok: true, ...r };
    console.log(`OK${r?.n !== undefined ? `  (${r.n})` : ''}`);
  } catch (e) {
    const falta = /access denied|scope|not approved|unauthorized|403/i.test(e.message);
    registro.bloques[nombre] = { ok: false, scope, error: e.message.slice(0, 800), faltaPermiso: falta };
    console.log(falta ? `SIN PERMISO (necesita ${scope})` : `ERROR: ${e.message.split('\n')[0].slice(0, 120)}`);
  }
}

const contar = (data) => {
  const busca = (o) => (o && typeof o === 'object' ? (Array.isArray(o.nodes) ? o.nodes.length : Object.values(o).map(busca).find((x) => x !== undefined)) : undefined);
  return busca(data);
};

for (const b of BLOQUES) {
  await bloque(b.nombre, b.scope, async () => {
    const data = await ejecutarPaginado(b.query, {}, { log: true });
    guardarJSON(join(datos, `${b.nombre}.json`), { query: b.query, exportadoEn: new Date().toISOString(), data });
    return { n: contar(data) };
  });
}

// Código del tema publicado (solo lectura)
await bloque('theme-files', 'read_themes', async () => {
  const main = registro.bloques['theme-main'];
  if (!main?.ok) throw new Error('No se pudo leer el tema publicado (theme-main)');
  const { readFileSync: rf } = await import('node:fs');
  const tm = JSON.parse(rf(join(datos, 'theme-main.json'), 'utf8'));
  const tema = tm.data?.themes?.nodes?.[0];
  if (!tema) throw new Error('La tienda no tiene tema publicado (rol MAIN)');
  const data = await ejecutarPaginado(`${G}/theme-files.graphql`, { id: tema.id, filenames: PATRONES_TEMA });
  guardarJSON(join(datos, 'theme-files.json'), { query: `${G}/theme-files.graphql`, tema: tema.name, exportadoEn: new Date().toISOString(), data });
  return { n: data?.theme?.files?.nodes?.length ?? 0, tema: tema.name };
});

// Rendimiento real: estadísticas de Shopify (ShopifyQL, dataset web_performance)
const dirQL = join(ROOT, G, 'shopifyql');
for (const f of readdirSync(dirQL).filter((x) => x.endsWith('.shopifyql')).sort()) {
  const nombre = `rendimiento-${f.replace(/^\d+-/, '').replace('.shopifyql', '')}`;
  await bloque(nombre, 'read_reports', async () => {
    const texto = readFileSync(join(dirQL, f), 'utf8');
    comprobarSoloLectura(texto, f);
    const q = texto.split(/\r?\n/).filter((l) => !/^\s*#/.test(l)).join('\n').trim();
    const data = await ejecutarQuery(`${G}/shopifyql.graphql`, { q });
    const r = data?.shopifyqlQuery;
    if (r?.parseErrors?.length) throw new Error(`ShopifyQL: ${r.parseErrors.join(' | ')}`);
    guardarJSON(join(datos, `${nombre}.json`), { fuente: f, consulta: q, exportadoEn: new Date().toISOString(), data });
    return { n: Array.isArray(r?.tableData?.rows) ? r.tableData.rows.length : 0 };
  });
}

registro.fin = new Date().toISOString();
guardarJSON(join(datos, '_export.json'), registro);

const fallos = Object.entries(registro.bloques).filter(([, v]) => !v.ok);
if (fallos.length) {
  const scopes = [...new Set(fallos.filter(([, v]) => v.faltaPermiso).map(([, v]) => v.scope))];
  console.log(`\n${fallos.length} bloque(s) sin datos: ${fallos.map(([k]) => k).join(', ')}`);
  if (scopes.length) console.log(`Faltan permisos: ${scopes.join(', ')} → repetir "shopify store auth" con la lista completa (skill acceso-tienda).`);
}
console.log(`\nSiguiente paso: node scripts/analizar-admin.mjs auditorias/${fecha}\n`);
