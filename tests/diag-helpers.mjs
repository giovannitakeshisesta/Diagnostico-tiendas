// Utilidades de los tests del diagnóstico.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempDir } from './helpers.mjs';

// Misma forma que materializar.mjs: envoltorio { data }, toda conexión con nodes + pageInfo.
const SIN_PAGINAS = { hasNextPage: false, endCursor: null };
const conexion = (nodes) => ({ nodes, pageInfo: SIN_PAGINAS });

// clave de datos/ → raíz GraphQL que contiene
const RAICES = {
  products: 'products', collections: 'collections', pages: 'pages', articles: 'articles',
  'url-redirects': 'urlRedirects', menus: 'menus', blogs: 'blogs',
};

/**
 * Fabrica una carpeta de diagnóstico con datos/<clave>.json.
 * `shop` es un objeto; `shop-locales` una lista; el resto, listas de nodos (se envuelven en conexión).
 */
export function crearDiagnostico(datos = {}) {
  const dir = tempDir('diag-');
  const carpeta = join(dir, 'datos');
  mkdirSync(carpeta, { recursive: true });
  for (const [clave, valor] of Object.entries(datos)) {
    let data;
    if (clave === 'shop') data = { shop: valor };
    else if (clave === 'shop-locales') data = { shopLocales: valor };
    else data = { [RAICES[clave] || clave]: conexion(valor) };
    writeFileSync(join(carpeta, `${clave}.json`), JSON.stringify({ data }, null, 2));
  }
  return dir;
}

/** Escribe datos/theme-files.json con la forma de materializar.mjs. `files`: { filename: contenido }. */
export function escribirTema(dir, files, tema = 'Dawn') {
  const carpeta = join(dir, 'datos');
  mkdirSync(carpeta, { recursive: true });
  const nodes = Object.entries(files).map(([filename, content]) => ({ filename, body: { content } }));
  writeFileSync(join(carpeta, 'theme-files.json'), JSON.stringify({ tema, data: { theme: { name: tema, files: { nodes, pageInfo: SIN_PAGINAS } } } }, null, 2));
}

/** Escribe datos/rendimiento-<nombre>.json como lo deja scripts/lib/shopifyql.mjs. */
export function escribirRendimiento(dir, nombre, columns, rows) {
  const carpeta = join(dir, 'datos');
  mkdirSync(carpeta, { recursive: true });
  const data = { shopifyqlQuery: { tableData: { columns: columns.map((name) => ({ name })), rows } } };
  writeFileSync(join(carpeta, `rendimiento-${nombre}.json`), JSON.stringify({ data }, null, 2));
}
