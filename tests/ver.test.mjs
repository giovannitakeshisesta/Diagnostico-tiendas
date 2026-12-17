import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempDir } from './helpers.mjs';
import { carpetaInformes, crearServidor } from '../scripts/ver.mjs';

function raizConInformes(fechas = ['2026-12-01', '2026-12-17']) {
  const raiz = tempDir('ver-');
  for (const f of fechas) {
    mkdirSync(join(raiz, 'diagnosticos', f, 'informes'), { recursive: true });
    writeFileSync(join(raiz, 'diagnosticos', f, 'informes', 'ficha.html'), `<!DOCTYPE html><p>ficha ${f}</p>`);
    writeFileSync(join(raiz, 'diagnosticos', f, 'informes', 'cliente.html'), '<!DOCTYPE html><p>cliente</p>');
  }
  writeFileSync(join(raiz, 'diagnosticos', '2026-12-17', 'informes', 'notas.txt'), 'no se sirve');
  return raiz;
}

async function conServidor(dir, fn) {
  const servidor = crearServidor(dir);
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  try { return await fn(base); } finally { servidor.close(); }
}

test('carpetaInformes: la fecha más reciente por defecto, o la pedida; error claro si no hay', () => {
  const raiz = raizConInformes();
  assert.equal(carpetaInformes(raiz), join(raiz, 'diagnosticos', '2026-12-17', 'informes'));
  assert.equal(carpetaInformes(raiz, '2026-12-01'), join(raiz, 'diagnosticos', '2026-12-01', 'informes'));
  assert.throws(() => carpetaInformes(raiz, '2020-01-01'), /No hay informes/);
  assert.throws(() => carpetaInformes(tempDir('ver-vacio-')), /No hay informes/);
});

test('el servidor lista los informes, los sirve y ofrece la vista móvil de 390 px', async () => {
  const dir = carpetaInformes(raizConInformes());
  await conServidor(dir, async (base) => {
    const indice = await (await fetch(base + '/')).text();
    assert.match(indice, /href="\/cliente\.html"/);
    assert.match(indice, /href="\/movil\/ficha\.html"/);
    assert.doesNotMatch(indice, /notas\.txt/);
    const ficha = await fetch(base + '/ficha.html');
    assert.equal(ficha.status, 200);
    assert.match(ficha.headers.get('content-type'), /text\/html/);
    assert.match(await ficha.text(), /ficha 2026-12-17/);
    const movil = await (await fetch(base + '/movil/ficha.html')).text();
    assert.match(movil, /<iframe[^>]*src="\/ficha\.html"[^>]*width="390"/);
  });
});

test('el servidor no sirve nada fuera de los .html de la carpeta', async () => {
  const dir = carpetaInformes(raizConInformes());
  await conServidor(dir, async (base) => {
    for (const ruta of ['/notas.txt', '/no-existe.html', '/..%2F..%2F2026-12-01%2Finformes%2Fficha.html', '/movil/..%2Fficha.html', '/movil/notas.txt']) {
      assert.equal((await fetch(base + ruta)).status, 404, ruta);
    }
  });
});
