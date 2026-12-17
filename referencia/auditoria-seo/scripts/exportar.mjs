// Exporta el resultado de UNA query (.graphql) a un JSON, paginando solo.
//
// Uso:
//   node scripts/exportar.mjs <query.graphql> <salida.json> [--vars '<json>']
//
// Solo lectura: se niega a ejecutar mutations (ver scripts/lib.mjs).

import { argumentos, ejecutarPaginado, guardarJSON, salir, ROOT } from './lib.mjs';
import { resolve } from 'node:path';

const { pos, opt } = argumentos();
const [query, salida] = pos;
if (!query || !salida) salir('Uso: node scripts/exportar.mjs <query.graphql> <salida.json> [--vars \'{"first":10}\']');

let vars = {};
if (opt.vars) {
  try { vars = JSON.parse(opt.vars); } catch { salir('--vars no es JSON válido'); }
}

try {
  const data = await ejecutarPaginado(query, vars);
  guardarJSON(resolve(ROOT, salida), { query, variables: vars, exportadoEn: new Date().toISOString(), data });
  console.log(`OK → ${salida}`);
} catch (e) {
  salir(`Error al ejecutar ${query}:\n${e.message}`);
}
