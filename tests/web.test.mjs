import { test } from 'node:test';
import assert from 'node:assert/strict';
import { obtener, analizarHTML, leerSitemap, UA } from '../scripts/lib/web.mjs';

const resp = (status, { headers = {}, html = '' } = {}) => ({
  status,
  headers: new Headers(headers),
  text: async () => html,
});

test('obtener registra la cadena de redirecciones', async () => {
  const fetch = async (url) => (url === 'https://x.com/a'
    ? resp(301, { headers: { location: '/b' } })
    : resp(200, { html: 'ok' }));
  const r = await obtener('https://x.com/a', { fetch, pausa: 0 });
  assert.equal(r.cadena[0].estado, 301);
  assert.equal(r.cadena[0].hacia, 'https://x.com/b');
  assert.equal(r.final, 'https://x.com/b');
  assert.equal(r.estado, 200);
  assert.equal(r.html, 'ok');
});

test('obtener reintenta tras 429 (espera inyectable)', async () => {
  let n = 0;
  const esperas = [];
  const fetch = async () => (n++ === 0 ? resp(429) : resp(200, { html: 'ok' }));
  const r = await obtener('https://x.com/', { fetch, pausa: 0, esperar: async (ms) => { esperas.push(ms); } });
  assert.equal(r.estado, 200);
  assert.equal(n, 2);
  assert.ok(esperas.includes(5000));
});

test('obtener: las cabeceras del llamante pisan al user-agent por defecto; tolera respuestas sin headers', async () => {
  const vistos = [];
  const fetch = async (url, opts) => { vistos.push(opts); return { status: 200, text: async () => 'x' }; };
  const r = await obtener('https://x.com/', { fetch, pausa: 0, headers: { 'User-Agent': 'otro/1' } });
  assert.equal(r.estado, 200);
  assert.deepEqual(r.cabeceras, {});
  const claves = Object.keys(vistos[0].headers).filter((k) => k.toLowerCase() === 'user-agent');
  assert.deepEqual(claves, ['User-Agent']);
  assert.equal(vistos[0].redirect, 'manual');
  const r2 = await obtener('https://x.com/', { fetch: async (u, o) => { vistos.push(o); return resp(200); }, pausa: 0 });
  assert.equal(vistos[1].headers['user-agent'], UA);
  assert.equal(r2.estado, 200);
});

test('obtener: error de red y bucle de redirecciones', async () => {
  const r = await obtener('https://x.com/', { fetch: async () => { throw new Error('ECONNRESET'); }, pausa: 0 });
  assert.equal(r.estado, 0);
  assert.match(r.error, /ECONNRESET/);
  const bucle = await obtener('https://x.com/', { fetch: async () => resp(302, { headers: { location: '/' } }), pausa: 0, maxSaltos: 3 });
  assert.equal(bucle.estado, 0);
  assert.match(bucle.error, /Demasiadas redirecciones/);
});

test('analizarHTML extrae title, canonical, h1 y jsonld inválido', () => {
  const html = `<html lang="es"><head><title> Hola &amp; adiós </title>
<link rel="canonical" href="/p/a"><script type="application/ld+json">{no json</script></head>
<body><h1>Uno</h1><h1>Dos</h1><img src="a.png"></body></html>`;
  const a = analizarHTML(html, 'https://x.com/p/a?v=1');
  assert.equal(a.title, 'Hola & adiós');
  assert.equal(a.canonical, 'https://x.com/p/a');
  assert.deepEqual(a.h1, ['Uno', 'Dos']);
  assert.equal(a.jsonld[0].tipo, 'ERROR');
  assert.match(a.jsonld[0].error, /JSON-LD no válido/);
  assert.equal(a.imagenesSinAlt, 1);
  assert.equal(a.lang, 'es');
});

test('leerSitemap usa el obtener recibido y recorre índices', async () => {
  const mapa = {
    'https://x.com/sitemap.xml': '<sitemapindex><sitemap><loc>https://x.com/s1.xml</loc></sitemap></sitemapindex>',
    'https://x.com/s1.xml': '<urlset><url><loc>https://x.com/a</loc></url><url><loc>https://x.com/b</loc></url></urlset>',
  };
  const pedidas = [];
  const obt = async (url) => { pedidas.push(url); return { url, estado: 200, html: mapa[url] }; };
  const r = await leerSitemap('https://x.com/sitemap.xml', { obtener: obt });
  assert.deepEqual(r.urls, ['https://x.com/a', 'https://x.com/b']);
  assert.equal(pedidas.length, 2);
});
