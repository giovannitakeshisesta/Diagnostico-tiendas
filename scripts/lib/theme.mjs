// Tema publicado (SOLO LECTURA): listado de ficheros y descarga de plantillas y config.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_QUERY_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'graphql', 'foto-tema');
const BATCH = 50;

// DIAGNÓSTICO: además de templates y config se bajan layout, sections, snippets y blocks (el análisis los necesita).
const DIRS = ['templates/', 'layout/', 'sections/', 'snippets/', 'blocks/'];
function wanted(filename) {
  return DIRS.some((d) => filename.startsWith(d)) || filename === 'config/settings_schema.json' || filename === 'config/settings_data.json';
}

function writeTo(temaDir, filename, data) {
  const target = join(temaDir, ...filename.split('/'));
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, data);
}

export async function downloadTheme(cli, datosDir, temaDir, queryDir = DEFAULT_QUERY_DIR) {
  const temasFile = join(datosDir, 'temas.json');
  const themes = existsSync(temasFile) ? JSON.parse(readFileSync(temasFile, 'utf8')).themes?.nodes || [] : [];
  const main = themes.find((t) => t.role === 'MAIN');
  if (!main) return { status: 'sin_tema_publicado', themeId: null, files: 0, downloaded: 0 };

  mkdirSync(temaDir, { recursive: true });
  const listQuery = join(queryDir, 'tema-ficheros.graphql');
  const contentQuery = join(queryDir, 'tema-contenido.graphql');

  // 1. Listado completo, paginado.
  const files = [];
  let vars = { id: main.id };
  for (;;) {
    const conn = (await cli.execute(listQuery, vars)).theme.files;
    files.push(...conn.nodes);
    if (!conn.pageInfo?.hasNextPage) break;
    vars = { id: main.id, cursor: conn.pageInfo.endCursor };
  }
  writeFileSync(join(temaDir, '_ficheros.json'), JSON.stringify(files, null, 2));

  // 2. Contenido de plantillas y config, en lotes.
  const names = files.map((f) => f.filename).filter(wanted);
  const errores = [];
  let downloaded = 0;
  for (let i = 0; i < names.length; i += BATCH) {
    const res = (await cli.execute(contentQuery, { id: main.id, filenames: names.slice(i, i + BATCH) })).theme.files;
    errores.push(...(res.userErrors || []));
    for (const node of res.nodes) {
      const body = node.body || {};
      if (typeof body.content === 'string') writeTo(temaDir, node.filename, body.content);
      else if (typeof body.contentBase64 === 'string') writeTo(temaDir, node.filename, Buffer.from(body.contentBase64, 'base64'));
      else if (typeof body.url === 'string') writeTo(temaDir, `${node.filename}.url`, body.url);
      else continue;
      downloaded++;
    }
  }

  return { status: errores.length ? 'parcial' : 'ok', themeId: main.id, files: files.length, downloaded, errores };
}
