import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertReadOnlyQuery, makeCli, CliError, collectText } from '../scripts/lib/cli.mjs';
import { PassThrough } from 'node:stream';
import { TEST_DOMAIN, tempDir } from './helpers.mjs';

function queryFile(text = 'query Q { shop { name } }') {
  const f = join(tempDir(), 'q.graphql');
  writeFileSync(f, text);
  return f;
}

function fakeExec(result) {
  const calls = [];
  const exec = async (cmd, args) => {
    calls.push({ cmd, args });
    return typeof result === 'function' ? result(args) : result;
  };
  return { exec, calls };
}

const ok = (data) => ({ code: 0, stdout: JSON.stringify({ data }), stderr: '' });

test('assertReadOnlyQuery rechaza una mutation', () => {
  assert.throws(() => assertReadOnlyQuery('mutation X { a }', 'x'), /mutation/);
});

test('assertReadOnlyQuery ignora "mutation" en comentarios', () => {
  assert.doesNotThrow(() => assertReadOnlyQuery('# mutation\nquery Q { shop { name } }', 'x'));
});

test('assertReadOnlyQuery rechaza mutations de tema', () => {
  assert.throws(() => assertReadOnlyQuery('query { themeFilesUpsert }', 'x'), /tema/);
});

test('execute pasa exactamente los argumentos de lectura y devuelve data', async () => {
  const f = queryFile();
  const { exec, calls } = fakeExec(ok({ shop: { name: 'X' } }));
  const cli = makeCli({ domain: TEST_DOMAIN, apiVersion: null, exec });
  const data = await cli.execute(f);
  assert.deepEqual(data, { shop: { name: 'X' } });
  assert.deepEqual(calls[0].args, ['store', 'execute', '-s', TEST_DOMAIN, '--query-file', f, '--json', '--no-input']);
});

test('execute pasa las variables en un fichero JSON y añade la versión', async () => {
  const f = queryFile();
  let varsSeen = null;
  const { exec, calls } = fakeExec((args) => {
    varsSeen = JSON.parse(readFileSync(args[args.indexOf('--variable-file') + 1], 'utf8'));
    return ok({});
  });
  const cli = makeCli({ domain: TEST_DOMAIN, apiVersion: '2026-10', exec });
  await cli.execute(f, { cursor: 'c1' });
  const args = calls[0].args;
  assert.ok(!args.includes('--variables'));
  assert.deepEqual(varsSeen, { cursor: 'c1' });
  assert.equal(args[args.indexOf('--version') + 1], '2026-10');
});

test('execute toma la línea con data cuando hay eventos antes', async () => {
  const f = queryFile();
  const stdout = '{"event":"x"}\n' + JSON.stringify({ data: { a: 1 } }) + '\n';
  const { exec } = fakeExec({ code: 0, stdout, stderr: '' });
  const cli = makeCli({ domain: TEST_DOMAIN, apiVersion: null, exec });
  assert.deepEqual(await cli.execute(f), { a: 1 });
});

test('bulk usa --watch y --output-file', async () => {
  const f = queryFile();
  const { exec, calls } = fakeExec({ code: 0, stdout: '{}', stderr: '' });
  const cli = makeCli({ domain: TEST_DOMAIN, apiVersion: null, exec });
  await cli.bulk(f, 'salida.jsonl');
  const args = calls[0].args;
  assert.deepEqual(args.slice(0, 5), ['store', 'bulk', 'execute', '-s', TEST_DOMAIN]);
  assert.ok(args.includes('--watch'));
  assert.equal(args[args.indexOf('--output-file') + 1], 'salida.jsonl');
});

test('nunca se pasa --allow-mutations', async () => {
  const f = queryFile();
  const { exec, calls } = fakeExec(ok({}));
  const cli = makeCli({ domain: TEST_DOMAIN, apiVersion: '2026-10', exec });
  await cli.execute(f, { a: 1 });
  await cli.bulk(f, 'o.jsonl');
  for (const c of calls) assert.ok(!c.args.includes('--allow-mutations'));
});

test('execute no lanza nada si el fichero contiene una mutation', async () => {
  const f = queryFile('mutation M { a }');
  const { exec, calls } = fakeExec(ok({}));
  const cli = makeCli({ domain: TEST_DOMAIN, apiVersion: null, exec });
  await assert.rejects(cli.execute(f), /mutation/);
  assert.equal(calls.length, 0);
});

test('código de salida distinto de 0 con "Access denied" → sin_permiso', async () => {
  const f = queryFile();
  const { exec } = fakeExec({ code: 1, stdout: '', stderr: 'Access denied for products' });
  const cli = makeCli({ domain: TEST_DOMAIN, apiVersion: null, exec });
  await assert.rejects(cli.execute(f), (e) => e instanceof CliError && e.kind === 'sin_permiso');
});

test('respuesta {error} del CLI → CliError error', async () => {
  const f = queryFile();
  const stdout = JSON.stringify({ error: { type: 'abort', message: 'Algo falló' } });
  const { exec } = fakeExec({ code: 1, stdout, stderr: '' });
  const cli = makeCli({ domain: TEST_DOMAIN, apiVersion: null, exec });
  await assert.rejects(cli.execute(f), (e) => e instanceof CliError && e.kind === 'error' && /Algo falló/.test(e.message));
});

test('todas las consultas de graphql/foto y graphql/foto-tema son de solo lectura', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const files = [];
  for (const dir of ['graphql/foto', 'graphql/foto-tema']) {
    const abs = join(root, dir);
    if (!existsSync(abs)) continue;
    for (const f of readdirSync(abs)) if (f.endsWith('.graphql')) files.push(join(abs, f));
  }
  assert.ok(files.length >= 12, `se esperaban al menos 12 consultas y hay ${files.length}`);
  for (const f of files) assert.doesNotThrow(() => assertReadOnlyQuery(readFileSync(f, 'utf8'), f), f);
});

test('collectText junta trozos con una letra acentuada partida (UTF-8)', async () => {
  const s = new PassThrough();
  const p = collectText(s);
  const bytes = Buffer.from('Envío', 'utf8');
  s.write(bytes.subarray(0, 4));
  s.write(bytes.subarray(4));
  s.end();
  assert.equal(await p, 'Envío');
});

test('execute y bulk pasan --no-input (nunca abren el navegador ni esperan respuesta)', async () => {
  const f = queryFile();
  const { exec, calls } = fakeExec(ok({}));
  const cli = makeCli({ domain: TEST_DOMAIN, apiVersion: null, exec });
  await cli.execute(f);
  await cli.bulk(f, 'o.jsonl');
  for (const c of calls) assert.ok(c.args.includes('--no-input'), c.args.join(' '));
});

test('bulk devuelve el resultado del CLI (status y operación)', async () => {
  const f = queryFile();
  const result = { storeDomain: TEST_DOMAIN, apiVersion: '2026-07', status: 'partial', operation: { errorCode: 'TIMEOUT', objectCount: '7' } };
  const { exec } = fakeExec({ code: 0, stdout: JSON.stringify(result) + '\n', stderr: '' });
  const cli = makeCli({ domain: TEST_DOMAIN, apiVersion: null, exec });
  assert.deepEqual(await cli.bulk(f, 'o.jsonl'), result);
});

test('error con el ACCESS_DENIED solo en details → sin_permiso y el detalle en el mensaje', async () => {
  const f = queryFile();
  const stdout = JSON.stringify({ error: { type: 'abort', message: 'GraphQL request failed', details: { errors: [{ message: 'Access denied for markets field. Required access: `read_markets` access scope.' }] } } });
  const { exec } = fakeExec({ code: 1, stdout, stderr: '' });
  const cli = makeCli({ domain: TEST_DOMAIN, apiVersion: null, exec });
  await assert.rejects(cli.execute(f), (e) => e instanceof CliError && e.kind === 'sin_permiso' && /read_markets/.test(e.message));
});
