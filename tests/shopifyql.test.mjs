import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { runShopifyql } from '../scripts/lib/shopifyql.mjs';
import { CliError } from '../scripts/lib/cli.mjs';
import { conjuntosDe } from '../scripts/lib/partes.mjs';
import { tempDir } from './helpers.mjs';

const raiz = join(import.meta.dirname, '..');

function montar(ficheros) {
  const dir = tempDir('shopifyql-');
  const qlDir = join(dir, 'shopifyql');
  mkdirSync(qlDir);
  for (const [n, t] of Object.entries(ficheros)) writeFileSync(join(qlDir, n), t);
  const file = join(dir, 'rendimiento.shopifyql.graphql');
  writeFileSync(file, 'query R($q: String!) { shopifyqlQuery(query: $q) { parseErrors } }');
  return { dir, qlDir, file, outDir: join(dir, 'datos') };
}

const respuesta = (rows) => ({ shopifyqlQuery: { tableData: { columns: [], rows }, parseErrors: [] } });

test('ejecuta cada .shopifyql sin comentarios en $q', async () => {
  const m = montar({ '01-resumen-30d.shopifyql': '# comentario\nFROM web_performance\n  SHOW page_loads\n', '02-otra.shopifyql': 'FROM x SHOW y' });
  const vistas = [];
  const cli = { execute: async (f, vars) => { vistas.push([f, vars]); return respuesta([[1]]); } };
  const r = await runShopifyql(cli, m.file, m.qlDir, m.outDir);
  assert.equal(vistas.length, 2);
  assert.equal(vistas[0][0], m.file);
  assert.equal(vistas[0][1].q, 'FROM web_performance\n  SHOW page_loads');
  assert.equal(r.name, 'rendimiento');
  assert.equal(r.status, 'ok');
  const dest = join(m.outDir, 'rendimiento', 'rendimiento-resumen-30d.json');
  const json = JSON.parse(readFileSync(dest, 'utf8'));
  assert.equal(json.fuente, '01-resumen-30d.shopifyql');
  assert.equal(json.consulta, vistas[0][1].q);
  assert.ok(json.exportadoEn);
  assert.deepEqual(json.data.shopifyqlQuery.tableData.rows, [[1]]);
  assert.ok(existsSync(join(m.outDir, 'rendimiento', 'rendimiento-otra.json')));
});

test('parseErrors en una consulta: parcial con mensaje, y sigue con las demás', async () => {
  const m = montar({ '01-a.shopifyql': 'FROM a', '02-b.shopifyql': 'FROM b', '03-c.shopifyql': 'FROM c' });
  const cli = {
    execute: async (f, vars) => vars.q === 'FROM b'
      ? { shopifyqlQuery: { tableData: null, parseErrors: ['dataset no válido'] } }
      : respuesta([[1], [2]]),
  };
  const r = await runShopifyql(cli, m.file, m.qlDir, m.outDir);
  assert.equal(r.status, 'parcial');
  assert.match(r.mensaje, /02-b\.shopifyql/);
  assert.match(r.mensaje, /dataset no válido/);
  assert.equal(r.count, 4);
  assert.deepEqual(readdirSync(join(m.outDir, 'rendimiento')).sort(), ['rendimiento-a.json', 'rendimiento-c.json']);
});

test('CliError sin_permiso en todas: status sin_permiso', async () => {
  const m = montar({ '01-a.shopifyql': 'FROM a', '02-b.shopifyql': 'FROM b' });
  const cli = { execute: async () => { throw new CliError('sin_permiso', 'Access denied: read_reports'); } };
  const r = await runShopifyql(cli, m.file, m.qlDir, m.outDir);
  assert.equal(r.status, 'sin_permiso');
  assert.equal(r.count, 0);
  assert.match(r.mensaje, /read_reports/);
});

test('un error normal en una consulta es parcial y no para las demás', async () => {
  const m = montar({ '01-a.shopifyql': 'FROM a', '02-b.shopifyql': 'FROM b' });
  const cli = { execute: async (f, vars) => { if (vars.q === 'FROM a') throw new CliError('error', 'boom'); return respuesta([[1]]); } };
  const r = await runShopifyql(cli, m.file, m.qlDir, m.outDir);
  assert.equal(r.status, 'parcial');
  assert.match(r.mensaje, /boom/);
  assert.equal(r.count, 1);
});

test('count = filas totales de todas las consultas', async () => {
  const m = montar({ '01-a.shopifyql': 'FROM a', '02-b.shopifyql': 'FROM b' });
  let n = 0;
  const cli = { execute: async () => respuesta(Array.from({ length: ++n * 3 }, (_, i) => [i])) };
  const r = await runShopifyql(cli, m.file, m.qlDir, m.outDir);
  assert.equal(r.count, 9);
});

test('un .shopifyql con la palabra mutation fuera de comentarios lanza', async () => {
  const m = montar({ '01-a.shopifyql': '# mutation en comentario: vale\nFROM a', '02-mala.shopifyql': 'mutation { x }' });
  const cli = { execute: async () => respuesta([]) };
  await assert.rejects(() => runShopifyql(cli, m.file, m.qlDir, m.outDir), /02-mala\.shopifyql.*mutation/);
});

test('conjuntosDe incluye rendimiento.shopifyql.graphql solo con la parte velocidad', () => {
  const dir = join(raiz, 'graphql', 'foto');
  const con = conjuntosDe(dir, ['velocidad']).map((r) => r.replace(/\\/g, '/'));
  const sin = conjuntosDe(dir, ['seo']).map((r) => r.replace(/\\/g, '/'));
  assert.ok(con.some((r) => r.endsWith('/rendimiento.shopifyql.graphql')));
  assert.ok(!sin.some((r) => r.endsWith('/rendimiento.shopifyql.graphql')));
});

test('las 9 consultas copiadas existen', () => {
  const f = readdirSync(join(raiz, 'graphql', 'foto', 'shopifyql')).filter((x) => x.endsWith('.shopifyql'));
  assert.equal(f.length, 9);
});
