import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import { downloadTheme } from '../scripts/lib/theme.mjs';
import { tempDir } from './helpers.mjs';

const MAIN = 'gid://shopify/OnlineStoreTheme/1';

function datosWithThemes(nodes) {
  const dir = tempDir();
  writeFileSync(join(dir, 'temas.json'), JSON.stringify({ themes: { nodes } }));
  return dir;
}

// 120 ficheros: 60 plantillas, 2 de config, 58 assets. Listado en 2 páginas (100 + 20).
function themeFiles() {
  const files = [];
  for (let i = 0; i < 60; i++) files.push({ filename: `templates/t${i}.json`, size: 10 });
  files.push({ filename: 'config/settings_schema.json', size: 10 }, { filename: 'config/settings_data.json', size: 10 });
  for (let i = 0; i < 58; i++) files.push({ filename: `assets/a${i}.css`, size: 10 });
  return files;
}

function fakeCli(files) {
  const calls = { list: [], content: [] };
  return {
    calls,
    async execute(file, vars) {
      if (basename(file) === 'tema-ficheros.graphql') {
        calls.list.push(vars);
        const start = vars.cursor ? 100 : 0;
        const nodes = files.slice(start, start + 100);
        return { theme: { id: vars.id, files: { nodes, pageInfo: { hasNextPage: start === 0, endCursor: 'p1' } } } };
      }
      calls.content.push(vars);
      const nodes = vars.filenames.map((filename) =>
        filename === 'config/settings_data.json'
          ? { filename, body: { contentBase64: Buffer.from('{"b64":true}').toString('base64') } }
          : { filename, body: { content: `contenido de ${filename}` } });
      return { theme: { files: { nodes, userErrors: [] } } };
    },
  };
}

test('lista todos los ficheros del tema MAIN y los guarda en _ficheros.json', async () => {
  const datos = datosWithThemes([{ id: 'x', role: 'UNPUBLISHED' }, { id: MAIN, role: 'MAIN' }]);
  const tema = tempDir();
  const cli = fakeCli(themeFiles());
  const r = await downloadTheme(cli, datos, tema);
  assert.equal(r.status, 'ok');
  assert.equal(r.themeId, MAIN);
  assert.equal(r.files, 120);
  assert.equal(cli.calls.list[0].id, MAIN);
  assert.deepEqual(cli.calls.list[1], { id: MAIN, cursor: 'p1' });
  assert.equal(JSON.parse(readFileSync(join(tema, '_ficheros.json'), 'utf8')).length, 120);
});

test('descarga plantillas y config en lotes de 50 y escribe cada fichero', async () => {
  const datos = datosWithThemes([{ id: MAIN, role: 'MAIN' }]);
  const tema = tempDir();
  const cli = fakeCli(themeFiles());
  const r = await downloadTheme(cli, datos, tema);
  assert.equal(r.downloaded, 62);
  assert.deepEqual(cli.calls.content.map((c) => c.filenames.length), [50, 12]);
  assert.equal(readFileSync(join(tema, 'templates', 't0.json'), 'utf8'), 'contenido de templates/t0.json');
  assert.equal(readFileSync(join(tema, 'config', 'settings_data.json'), 'utf8'), '{"b64":true}');
  assert.ok(!existsSync(join(tema, 'assets')));
});

test('sin tema MAIN → sin_tema_publicado, sin lanzar', async () => {
  const datos = datosWithThemes([{ id: 'x', role: 'UNPUBLISHED' }]);
  const r = await downloadTheme(fakeCli([]), datos, tempDir());
  assert.equal(r.status, 'sin_tema_publicado');
});

test('descarga layout, sections, snippets y blocks además de templates y config', async () => {
  const datos = datosWithThemes([{ id: MAIN, role: 'MAIN' }]);
  const tema = tempDir();
  const files = [
    { filename: 'layout/theme.liquid' }, { filename: 'sections/header.liquid' },
    { filename: 'snippets/x.liquid' }, { filename: 'blocks/b.liquid' },
    { filename: 'templates/index.json' }, { filename: 'assets/a.css' },
  ];
  const cli = {
    async execute(file, vars) {
      if (basename(file) === 'tema-ficheros.graphql') return { theme: { files: { nodes: files, pageInfo: { hasNextPage: false } } } };
      return { theme: { files: { nodes: vars.filenames.map((filename) => ({ filename, body: { content: filename } })), userErrors: [] } } };
    },
  };
  const r = await downloadTheme(cli, datos, tema);
  assert.equal(r.downloaded, 5);
  for (const f of ['layout/theme.liquid', 'sections/header.liquid', 'snippets/x.liquid', 'blocks/b.liquid']) assert.ok(existsSync(join(tema, ...f.split('/'))));
  assert.ok(!existsSync(join(tema, 'assets')));
});
