// Utilidades compartidas por los tests.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Dominio de prueba construido por trozos: nunca un dominio de tienda literal en el repo.
export const TEST_DOMAIN = ['tienda-prueba', 'myshopify', 'com'].join('.');

export function tempDir(prefix = 'ficha-') {
  return mkdtempSync(join(tmpdir(), prefix));
}
