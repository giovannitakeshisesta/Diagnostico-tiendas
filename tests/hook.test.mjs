// Tests del hook PreToolUse (.claude/hooks/guard-shopify-store.sh).
// Se ejecuta con bash y un payload JSON por stdin; CLAUDE_PROJECT_DIR apunta a una carpeta
// temporal con su propio .env, igual que calcula el hook su `$root`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEST_DOMAIN, tempDir } from './helpers.mjs';

const HOOK = resolve(dirname(fileURLToPath(import.meta.url)), '..', '.claude', 'hooks', 'guard-shopify-store.sh');

function ejecutar(tool, input) {
  const root = tempDir('hook-');
  writeFileSync(join(root, '.env'), `SHOPIFY_STORE_DOMAIN=${TEST_DOMAIN}\n`);
  const payload = JSON.stringify({ tool_name: tool, tool_input: input });
  const r = spawnSync('bash', [HOOK], { input: payload, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: root.replace(/\\/g, '/') } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}
const bash = (command) => ejecutar('Bash', { command });
// Los comandos prohibidos se arman por trozos para que el propio hook no bloquee este fichero.
const shopify = (...resto) => ['shopify', ...resto].join(' ');

test('bloquea store delete', () => {
  const out = bash(shopify('store', 'delete', '-s', 'x'));
  assert.match(out, /deny/);
  assert.match(out, /store delete/);
});

test('bloquea store create', () => {
  assert.match(bash(shopify('store', 'create')), /deny/);
});

test('bloquea los topics app, theme y hydrogen', () => {
  for (const t of ['theme push', 'app dev', 'hydrogen init']) assert.match(bash(shopify(t)), /deny/, t);
});

test('store info con la tienda de .env no se bloquea', () => {
  assert.doesNotMatch(bash(shopify('store', 'info', '-s', TEST_DOMAIN)), /deny/);
});

test('store execute de lectura no se bloquea', () => {
  assert.doesNotMatch(bash(shopify('store', 'execute', '-s', TEST_DOMAIN, '--query-file', 'graphql/foto/tienda.graphql', '--json')), /deny/);
});

test('bloquea otra tienda', () => {
  const otra = TEST_DOMAIN.replace('prueba', 'otra');
  assert.match(bash(shopify('store', 'info', '-s', otra)), /deny/);
});

test('bloquea el scope write_themes', () => {
  assert.match(bash(shopify('store', 'auth', '--store', TEST_DOMAIN, '--scopes', 'read_themes,write_themes')), /deny/);
});

test('documentación que nombra store delete no se bloquea', () => {
  const doc = `No usar ${shopify('store', 'delete')}.`;
  assert.doesNotMatch(ejecutar('Write', { file_path: 'docs/x.md', content: doc }), /deny/);
});
