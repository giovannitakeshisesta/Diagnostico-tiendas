// Lee y valida el .env del proyecto. El dominio de la tienda sale SOLO de aquí.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DOMAIN_RE = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;

function clean(value) {
  return value.replace(/["'\s\r]/g, '');
}

export function readEnv(rootDir) {
  const file = join(rootDir, '.env');
  if (!existsSync(file)) throw new Error(`No existe ${file}: crea el .env con SHOPIFY_STORE_DOMAIN.`);

  const vars = {};
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=(.*)$/);
    if (m) vars[m[1]] = clean(m[2]);
  }

  const domain = (vars.SHOPIFY_STORE_DOMAIN || '').toLowerCase();
  if (!domain) throw new Error('SHOPIFY_STORE_DOMAIN está vacío en .env: escribe el dominio <tienda>.myshopify.com.');
  if (!DOMAIN_RE.test(domain)) throw new Error(`SHOPIFY_STORE_DOMAIN no es un dominio <tienda>.myshopify.com: "${domain}".`);

  return { domain, apiVersion: vars.SHOPIFY_API_VERSION || null };
}
