import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runQueryFile, findConnection } from '../scripts/lib/graphql-runner.mjs';
import { tempDir } from './helpers.mjs';

function setup(name, text) {
  const dir = tempDir();
  const file = join(dir, name);
  writeFileSync(file, text);
  return { file, outDir: tempDir() };
}

const PAGED = 'query Colecciones($cursor: String) { collections(first: 250, after: $cursor) { nodes { id } pageInfo { hasNextPage endCursor } } }';

test('pagina y acumula los nodes de todas las páginas', async () => {
  const { file, outDir } = setup('colecciones.graphql', PAGED);
  const calls = [];
  const pages = [
    { collections: { nodes: [{ id: 1 }, { id: 2 }], pageInfo: { hasNextPage: true, endCursor: 'c1' } } },
    { collections: { nodes: [{ id: 3 }, { id: 4 }], pageInfo: { hasNextPage: false, endCursor: 'c2' } } },
  ];
  const cli = { execute: async (f, vars) => { calls.push(vars); return pages[calls.length - 1]; } };

  const r = await runQueryFile(cli, file, outDir);

  assert.equal(r.name, 'colecciones');
  assert.equal(r.status, 'ok');
  assert.equal(r.count, 4);
  assert.deepEqual(calls[1], { cursor: 'c1' });
  const saved = JSON.parse(readFileSync(join(outDir, 'colecciones.json'), 'utf8'));
  assert.deepEqual(saved.collections.nodes.map((n) => n.id), [1, 2, 3, 4]);
});

test('sin $cursor y con hasNextPage → truncado', async () => {
  const { file, outDir } = setup('menus.graphql', 'query Menus { menus(first: 50) { nodes { id } pageInfo { hasNextPage } } }');
  const cli = { execute: async () => ({ menus: { nodes: [{ id: 1 }], pageInfo: { hasNextPage: true } } }) };
  const r = await runQueryFile(cli, file, outDir);
  assert.equal(r.status, 'truncado');
});

test('sin $cursor y sin conexiones → ok, count null', async () => {
  const { file, outDir } = setup('tienda.graphql', 'query Tienda { shop { name } }');
  const cli = { execute: async () => ({ shop: { name: 'X' } }) };
  const r = await runQueryFile(cli, file, outDir);
  assert.equal(r.status, 'ok');
  assert.equal(r.count, null);
  assert.deepEqual(JSON.parse(readFileSync(join(outDir, 'tienda.json'), 'utf8')), { shop: { name: 'X' } });
});

test('bulk: llama a cli.bulk con <name>.jsonl y cuenta las líneas', async () => {
  const { file, outDir } = setup('productos.bulk.graphql', 'query { products { edges { node { id } } } }');
  let seen = null;
  const cli = {
    bulk: async (f, out) => { seen = out; writeFileSync(out, '{"id":1}\n{"id":2}\n{"id":3}\n'); },
  };
  const r = await runQueryFile(cli, file, outDir);
  assert.equal(seen, join(outDir, 'productos.jsonl'));
  assert.equal(r.name, 'productos');
  assert.equal(r.count, 3);
});

test('con $cursor y dos conexiones paginables → lanza', async () => {
  const { file, outDir } = setup('doble.graphql', 'query D($cursor: String) { a { pageInfo { hasNextPage } } }');
  const cli = { execute: async () => ({ a: { nodes: [], pageInfo: { hasNextPage: false } }, b: { nodes: [], pageInfo: { hasNextPage: false } } }) };
  await assert.rejects(runQueryFile(cli, file, outDir), /conexi/);
});

test('findConnection devuelve la ruta hasta la conexión', () => {
  const { path } = findConnection({ theme: { files: { nodes: [], pageInfo: {} } } });
  assert.deepEqual(path, ['theme', 'files']);
});

test('bulk parcial o con errorCode → status parcial con mensaje', async () => {
  const { file, outDir } = setup('productos.bulk.graphql', 'query { products { edges { node { id } } } }');
  const cli = { bulk: async (f, out) => { writeFileSync(out, '{"id":1}\n'); return { status: 'partial', operation: { errorCode: 'TIMEOUT', objectCount: '3' } }; } };
  const r = await runQueryFile(cli, file, outDir);
  assert.equal(r.status, 'parcial');
  assert.match(r.mensaje, /partial.*TIMEOUT/);
});

test('bulk "success" con objetos pero sin fichero → lanza (no es una tienda vacía)', async () => {
  const { file, outDir } = setup('productos.bulk.graphql', 'query { products { edges { node { id } } } }');
  const cli = { bulk: async () => ({ status: 'success', operation: { errorCode: null, objectCount: '12' } }) };
  await assert.rejects(runQueryFile(cli, file, outDir), /fichero/);
});
