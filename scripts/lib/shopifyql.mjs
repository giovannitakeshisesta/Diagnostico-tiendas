// Velocidad real con ShopifyQL (dataset web_performance), solo lectura.
// Lanza cada graphql/foto/shopifyql/*.shopifyql con la consulta rendimiento.shopifyql.graphql.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { CliError, assertReadOnlyQuery } from './cli.mjs';

// runShopifyql(cli, file, qlDir, outDir) → { name, status, count, mensaje? }
// Escribe outDir/rendimiento/rendimiento-<nombre>.json por consulta correcta.
// Un fallo de una consulta (parseErrors, error del CLI) no para las demás.
export async function runShopifyql(cli, file, qlDir, outDir) {
  const dest = join(outDir, 'rendimiento');
  mkdirSync(dest, { recursive: true });
  const ficheros = readdirSync(qlDir).filter((f) => f.endsWith('.shopifyql')).sort();

  let ok = 0;
  let count = 0;
  const problemas = [];
  const sinPermiso = [];

  for (const f of ficheros) {
    const texto = readFileSync(join(qlDir, f), 'utf8');
    assertReadOnlyQuery(texto, f); // lanza: una mutation no es un fallo recuperable
    const q = texto.split(/\r?\n/).filter((l) => !/^\s*#/.test(l)).join('\n').trim();
    const nombre = `rendimiento-${f.replace(/^\d+-/, '').replace(/\.shopifyql$/, '')}`;
    try {
      const data = await cli.execute(file, { q });
      const r = data?.shopifyqlQuery;
      if (r?.parseErrors?.length) {
        problemas.push(`${f}: ShopifyQL: ${r.parseErrors.join(' | ')}`);
        continue;
      }
      writeFileSync(join(dest, `${nombre}.json`), JSON.stringify({ fuente: f, consulta: q, exportadoEn: new Date().toISOString(), data }, null, 2));
      count += Array.isArray(r?.tableData?.rows) ? r.tableData.rows.length : 0;
      ok++;
    } catch (e) {
      if (!(e instanceof CliError)) throw e;
      problemas.push(`${f}: ${e.message}`);
      if (e.kind === 'sin_permiso') sinPermiso.push(f);
    }
  }

  const mensaje = problemas.length ? problemas.join('\n') : undefined;
  if (!problemas.length) return { name: 'rendimiento', status: 'ok', count };
  if (ok === 0) {
    const status = sinPermiso.length === ficheros.length ? 'sin_permiso' : 'error';
    return { name: 'rendimiento', status, count, mensaje };
  }
  return { name: 'rendimiento', status: 'parcial', count, mensaje };
}
