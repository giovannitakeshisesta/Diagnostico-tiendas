import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readEnv } from '../scripts/lib/env.mjs';
import { TEST_DOMAIN, tempDir } from './helpers.mjs';

function withEnv(content) {
  const dir = tempDir();
  writeFileSync(join(dir, '.env'), content);
  return dir;
}

test('readEnv devuelve el dominio en minúsculas y sin \\r', () => {
  const mixed = TEST_DOMAIN.replace('tienda', 'TiEnDa');
  const dir = withEnv(`# comentario\r\nSHOPIFY_STORE_DOMAIN=${mixed}\r\n`);
  assert.equal(readEnv(dir).domain, TEST_DOMAIN);
});

test('readEnv quita comillas y espacios', () => {
  const dir = withEnv(`SHOPIFY_STORE_DOMAIN= "${TEST_DOMAIN}" \n`);
  assert.equal(readEnv(dir).domain, TEST_DOMAIN);
});

test('readEnv lanza si el dominio está vacío', () => {
  const dir = withEnv('SHOPIFY_STORE_DOMAIN=\n');
  assert.throws(() => readEnv(dir), /SHOPIFY_STORE_DOMAIN/);
});

test('readEnv lanza si no es un dominio myshopify', () => {
  const dir = withEnv('SHOPIFY_STORE_DOMAIN=otra.com\n');
  assert.throws(() => readEnv(dir), /myshopify/);
});

test('readEnv ignora la versión comentada', () => {
  const dir = withEnv(`SHOPIFY_STORE_DOMAIN=${TEST_DOMAIN}\n# SHOPIFY_API_VERSION=2026-10\n`);
  assert.equal(readEnv(dir).apiVersion, null);
});

test('readEnv lee la versión si está definida', () => {
  const dir = withEnv(`SHOPIFY_STORE_DOMAIN=${TEST_DOMAIN}\nSHOPIFY_API_VERSION=2026-10\n`);
  assert.equal(readEnv(dir).apiVersion, '2026-10');
});

test('readEnv lanza si no existe .env', () => {
  assert.throws(() => readEnv(tempDir()), /\.env/);
});
