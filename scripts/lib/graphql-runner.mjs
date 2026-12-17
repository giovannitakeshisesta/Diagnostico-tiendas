// Ejecuta un .graphql de la foto: paginación por $cursor, aviso de truncado y bulk.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { basename, join } from 'node:path';

// Todos los objetos con pageInfo, con su ruta.
function connections(obj, path = [], out = []) {
  if (!obj || typeof obj !== 'object') return out;
  if (Array.isArray(obj)) {
    obj.forEach((v) => connections(v, path, out));
    return out;
  }
  if ('pageInfo' in obj) out.push({ path, conn: obj });
  for (const [k, v] of Object.entries(obj)) if (k !== 'pageInfo') connections(v, [...path, k], out);
  return out;
}

export function findConnection(data) {
  const found = connections(data);
  if (found.length !== 1) throw new Error(`Se esperaba una sola conexión paginable y hay ${found.length}.`);
  return found[0];
}

function nameOf(file) {
  return basename(file).replace(/\.graphql$/, '').replace(/\.bulk$/, '');
}

export async function runQueryFile(cli, file, outDir) {
  const name = nameOf(file);
  const text = readFileSync(file, 'utf8');

  if (/\.bulk\.graphql$/.test(file)) {
    const output = join(outDir, `${name}.jsonl`);
    const result = (await cli.bulk(file, output)) || {};
    const objectCount = Number(result.operation?.objectCount || 0);
    if (!existsSync(output) && objectCount > 0) {
      throw new Error(`El bulk dice ${objectCount} objetos pero no ha escrito el fichero ${output}.`);
    }
    const lines = existsSync(output) ? readFileSync(output, 'utf8').split('\n').filter((l) => l.trim()) : [];
    // Recuento de objetos raíz: las líneas hijas del JSONL de Shopify llevan __parentId.
    const count = lines.filter((l) => !l.includes('"__parentId"')).length;
    // Un bulk incompleto no puede parecer completo (spec, anti-objetivos).
    const errorCode = result.operation?.errorCode;
    if ((result.status && result.status !== 'success') || errorCode || result.reason) {
      const mensaje = [result.status, errorCode, result.reason].filter(Boolean).join(' · ');
      return { name, status: 'parcial', count, output, mensaje };
    }
    return { name, status: 'ok', count, output, apiVersion: result.apiVersion || null };
  }

  const output = join(outDir, `${name}.json`);
  const paged = /\$cursor\b/.test(text);
  let data = await cli.execute(file);
  let status = 'ok';
  let count = null;

  if (paged) {
    const first = findConnection(data);
    const nodes = [...(first.conn.nodes || [])];
    let info = first.conn.pageInfo;
    while (info && info.hasNextPage) {
      const next = findConnection(await cli.execute(file, { cursor: info.endCursor }));
      nodes.push(...(next.conn.nodes || []));
      info = next.conn.pageInfo;
    }
    first.conn.nodes = nodes;
    first.conn.pageInfo = { hasNextPage: false };
    count = nodes.length;
  } else if (connections(data).some((c) => c.conn.pageInfo && c.conn.pageInfo.hasNextPage)) {
    status = 'truncado';
  }

  writeFileSync(output, JSON.stringify(data, null, 2));
  return { name, status, count, output };
}
