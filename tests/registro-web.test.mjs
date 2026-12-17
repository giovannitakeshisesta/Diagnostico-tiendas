import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { crearRegistro, cargarRegistro } from '../scripts/lib/registro-web.mjs';
import { tempDir } from './helpers.mjs';

function falso(extra = {}) {
  const calls = [];
  const fetch = async (url, opts) => {
    calls.push({ url, opts });
    return {
      status: 200,
      headers: new Headers({ 'content-type': 'text/html', 'x-robots-tag': 'noindex', ...extra }),
      text: async () => `<html>${url}</html>`,
    };
  };
  return { fetch, calls };
}

test('el registro no repite una URL ya pedida', async () => {
  const { fetch, calls } = falso();
  const reg = crearRegistro({ fetch, pausa: 0, esperar: async () => {} });
  await reg.obtener('https://x.com/a');
  const r = await reg.obtener('https://x.com/a');
  assert.equal(calls.length, 1);
  assert.equal(r.estado, 200);
});

test('R1: https://x.com y https://x.com/ son la misma URL; query y otras rutas no se tocan', async () => {
  const { fetch, calls } = falso();
  const reg = crearRegistro({ fetch, pausa: 0, esperar: async () => {} });
  await reg.obtener('https://x.com');
  await reg.obtener('https://x.com/');
  assert.equal(calls.length, 1);
  await reg.obtener('https://x.com/a');
  await reg.obtener('https://x.com/a/');
  await reg.obtener('https://x.com/?a=1');
  assert.equal(calls.length, 4);
});

test('cuerpo:false y luego cuerpo:true NO se repite: el registro guarda siempre el cuerpo', async () => {
  const { fetch, calls } = falso();
  const reg = crearRegistro({ fetch, pausa: 0, esperar: async () => {} });
  const sin = await reg.obtener('https://x.com/a', { cuerpo: false });
  assert.match(sin.html, /x\.com\/a/);
  const con = await reg.obtener('https://x.com/a', { cuerpo: true });
  assert.equal(calls.length, 1);
  assert.match(con.html, /x\.com\/a/);
  await reg.obtener('https://x.com/a', { cuerpo: false });
  assert.equal(calls.length, 1);
});

test('forzar vuelve a pedir y sustituye la entrada', async () => {
  const { fetch, calls } = falso();
  const reg = crearRegistro({ fetch, pausa: 0, esperar: async () => {} });
  await reg.obtener('https://x.com/a');
  await reg.obtener('https://x.com/a', { forzar: true });
  assert.equal(calls.length, 2);
  assert.equal(reg.entradas.size, 1);
});

test('la cookie del registro se manda como cabecera Cookie (también si se fija después)', async () => {
  const { fetch, calls } = falso();
  const reg = crearRegistro({ fetch, pausa: 0, esperar: async () => {} });
  await reg.obtener('https://x.com/a');
  reg.cookie = 'k=v';
  await reg.obtener('https://x.com/b');
  assert.equal(calls[0].opts.headers.Cookie, undefined);
  assert.equal(calls[1].opts.headers.Cookie, 'k=v');
});

test('guardar y cargar devuelve la misma respuesta', async () => {
  const { fetch } = falso();
  const reg = crearRegistro({ fetch, pausa: 0, esperar: async () => {} });
  reg.conContraseña = true;
  const orig = await reg.obtener('https://x.com/a');
  await reg.obtener('https://x.com/b', { cuerpo: false });
  const dir = tempDir();
  const webDir = join(dir, 'web');
  reg.guardar(webDir);
  assert.ok(existsSync(join(webDir, 'cuerpos', '001.html')));
  assert.equal(readdirSync(join(webDir, 'cuerpos')).length, 2); // también la de cuerpo:false
  const disco = JSON.parse(readFileSync(join(webDir, 'respuestas.json'), 'utf8'));
  assert.equal(disco.conContraseña, true);
  assert.equal(disco.respuestas[0].cuerpo, 'cuerpos/001.html');
  assert.equal(disco.respuestas[1].cuerpo, 'cuerpos/002.html');

  const cargado = cargarRegistro(webDir);
  assert.equal(cargado.conContraseña, true);
  const r = await cargado.obtener('https://x.com/a');
  assert.deepEqual(r, orig);
  const sin = await cargado.obtener('https://x.com/b');
  assert.equal(sin.estado, 200);
});

test('cargar una URL no grabada → estado 0 y error', async () => {
  const dir = tempDir();
  crearRegistro({ fetch: falso().fetch, pausa: 0 }).guardar(dir);
  const r = await cargarRegistro(dir).obtener('https://x.com/nada');
  assert.deepEqual(r, { url: 'https://x.com/nada', final: 'https://x.com/nada', estado: 0, error: 'no descargada en la foto', cadena: [] });
});

test('R2: respuestas.json no contiene la cookie ni set-cookie', async () => {
  const { fetch } = falso({ 'set-cookie': 'storefront_digest=abc; path=/' });
  const reg = crearRegistro({ fetch, cookie: 'storefront_digest=abc', pausa: 0, esperar: async () => {} });
  await reg.obtener('https://x.com/a');
  const dir = tempDir();
  reg.guardar(dir);
  for (const f of [join(dir, 'respuestas.json'), join(dir, 'cuerpos', '001.html')]) {
    assert.ok(!readFileSync(f, 'utf8').includes('abc'), f);
  }
  const disco = JSON.parse(readFileSync(join(dir, 'respuestas.json'), 'utf8'));
  assert.equal(disco.respuestas[0].cabeceras['x-robots-tag'], 'noindex');
  assert.equal(disco.respuestas[0].cabeceras['set-cookie'], undefined);
});

test('R12: la cookie no sale del host de la tienda ni en redirecciones', async () => {
  const calls = [];
  const fetch = async (url, opts) => {
    calls.push({ url, cookie: opts.headers.Cookie });
    if (url === 'https://x.com/login') return { status: 302, headers: new Headers({ location: 'https://otro.com/account' }), text: async () => '' };
    if (url === 'https://otro.com/account') return { status: 302, headers: new Headers({ location: 'https://x.com/vuelta' }), text: async () => '' };
    return { status: 200, headers: new Headers(), text: async () => '<html></html>' };
  };
  const reg = crearRegistro({ fetch, cookie: 'k=v', pausa: 0, esperar: async () => {} });
  await reg.obtener('https://x.com/a');
  await reg.obtener('https://x.com/login');
  const por = Object.fromEntries(calls.map((c) => [c.url, c.cookie]));
  assert.equal(por['https://x.com/a'], 'k=v');
  assert.equal(por['https://x.com/login'], 'k=v');
  assert.equal(por['https://otro.com/account'], undefined);
  assert.equal(por['https://x.com/vuelta'], 'k=v'); // vuelve a la tienda: de nuevo con cookie
  await reg.obtener('https://otro.com/directa');
  assert.equal(calls.at(-1).cookie, undefined);
});

test('R12: el host de la tienda se puede pasar explícito', async () => {
  const { fetch, calls } = falso();
  const reg = crearRegistro({ fetch, cookie: 'k=v', host: 'tienda.com', pausa: 0, esperar: async () => {} });
  await reg.obtener('https://otro.com/a');
  await reg.obtener('https://tienda.com/b');
  assert.equal(calls[0].opts.headers.Cookie, undefined);
  assert.equal(calls[1].opts.headers.Cookie, 'k=v');
});
