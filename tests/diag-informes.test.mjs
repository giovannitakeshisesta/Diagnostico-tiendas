// Tests de scripts/diagnostico/generar-informes.mjs (port literal de generar-informes.mjs de la auditoría).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { crearDiagnostico } from './diag-helpers.mjs';
import { guardarJSON, hallazgo } from '../scripts/diagnostico/lib/comun.mjs';
import { unirHallazgos } from '../scripts/diagnostico/unir-hallazgos.mjs';
import { generarInformes } from '../scripts/diagnostico/generar-informes.mjs';

const SHOP = { name: 'Tienda Test', primaryDomain: { url: 'https://tienda.test' } };
const SECRETOS = {
  idPublico: 'web.id-con-cliente', idInterno: 'tema.id-solo-interno', idLogin: 'web.login.metodos',
  url: 'https://tienda.test/products/ruta-secreta', detalle: 'DETALLE-TECNICO-SECRETO', recomendacion: 'RECOMENDACION-TECNICA-SECRETA',
  evidencia: 'EVIDENCIA-SECRETA', tituloInterno: 'Titulo de un hallazgo solo interno', fichero: 'sections/header-secreta.liquid',
};

function carpetaConInformes() {
  const dir = crearDiagnostico({ shop: SHOP });
  const base = { detalle: SECRETOS.detalle, recomendacion: SECRETOS.recomendacion, evidencia: { dato: SECRETOS.evidencia }, recursos: [{ tipo: 'producto', titulo: SECRETOS.url, handle: 'ruta-secreta' }] };
  const hs = [
    hallazgo({ ...base, id: SECRETOS.idPublico, area: 'on-page', fuente: 'admin', severidad: 'alta', titulo: 'Titulo interno publico', afectados: 3, total: 10,
      cliente: { titulo: 'Mejorar los titulos', texto: 'Hay titulos que conviene mejorar.' } }),
    hallazgo({ ...base, id: SECRETOS.idInterno, area: 'rendimiento', fuente: 'tema', severidad: 'media', audiencia: 'interno', titulo: SECRETOS.tituloInterno,
      recursos: [{ tipo: 'fichero', titulo: SECRETOS.fichero }] }),
    hallazgo({ ...base, id: SECRETOS.idLogin, area: 'seguridad', fuente: 'navegador', severidad: 'info', titulo: 'Formas de iniciar sesion', audiencia: 'ambos',
      cliente: { titulo: 'Formas de iniciar sesion', texto: 'Los clientes pueden entrar con correo.' } }),
  ];
  guardarJSON(join(dir, 'analisis', 'mezcla.hallazgos.json'), { fuente: 'mezcla', hallazgos: hs });
  guardarJSON(join(dir, 'analisis', 'rendimiento.resumen.json'), { periodo: '30d', cargas: 1000, metricas: { lcp: { p75: 3000, nota: 'mejorable', bueno: 1, mejorable: 2, malo: 3, detalleInterno: 'METRICA-INTERNA-SECRETA' } } });
  unirHallazgos(dir);
  generarInformes(dir);
  return dir;
}
// El JSON que el informe incrusta en <script id="datos">.
const incrustado = (html) => JSON.parse(html.match(/<script id="datos" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const claves = (v, acc = new Set()) => {
  if (Array.isArray(v)) v.forEach((x) => claves(x, acc));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { acc.add(k); claves(x, acc); }
  return acc;
};

test('cliente.html no contiene ids, urls, detalle, recomendacion, evidencia ni hallazgos internos', () => {
  const dir = carpetaConInformes();
  const html = readFileSync(join(dir, 'informes', 'cliente.html'), 'utf8');
  for (const [que, texto] of Object.entries(SECRETOS)) assert.ok(!html.includes(texto), `cliente.html no debe contener ${que}: ${texto}`);
  assert.ok(!html.includes('METRICA-INTERNA-SECRETA'));
  const datos = incrustado(html);
  assert.equal(datos.modo, 'cliente');
  assert.equal(datos.hallazgos, undefined);
  const k = claves(datos);
  // (`id` sí aparece: es el de las áreas; los ids de hallazgo se comprueban arriba en el HTML.)
  for (const prohibida of ['detalle', 'recomendacion', 'evidencia', 'recursos', 'fuente', 'arreglo', 'fuentes', 'prioridad']) {
    assert.ok(!k.has(prohibida), `el JSON del cliente no debe tener la clave ${prohibida}`);
  }
  // Lo que sí lleva: las prioridades con título y texto para el cliente.
  assert.deepEqual(datos.prioridades.map((p) => p.titulo), ['Mejorar los titulos', 'Formas de iniciar sesion']); // R19: el login va detrás
  // sinDatos va vaciado: solo cuenta cuántos hay, sin nombres de bloque.
  assert.deepEqual(datos.meta.sinDatos, []);
});

test('el hallazgo de login (área seguridad) sale en el informe interno y su área en el de cliente', () => {
  const dir = carpetaConInformes();
  const interno = incrustado(readFileSync(join(dir, 'informes', 'interno.html'), 'utf8'));
  assert.ok(interno.hallazgos.some((h) => h.id === SECRETOS.idLogin && h.area === 'seguridad'));
  const cliente = incrustado(readFileSync(join(dir, 'informes', 'cliente.html'), 'utf8'));
  const seg = cliente.areas.find((a) => a.id === 'seguridad');
  assert.equal(seg.evaluada, true);
  assert.equal(seg.cliente, 'Seguridad');
  assert.equal(seg.hallazgos, 1);
  // R19: el área sola no responde al cliente; la respuesta tiene que estar en sus prioridades.
  const p = cliente.prioridades.find((x) => x.titulo === 'Formas de iniciar sesion');
  assert.ok(p, 'el login debe estar en cliente.prioridades');
  assert.equal(p.texto, 'Los clientes pueden entrar con correo.');
});

test('interno.html contiene todos los hallazgos', () => {
  const dir = carpetaConInformes();
  const html = readFileSync(join(dir, 'informes', 'interno.html'), 'utf8');
  const datos = incrustado(html);
  assert.equal(datos.modo, 'interno');
  const ids = datos.hallazgos.map((h) => h.id).sort();
  assert.deepEqual(ids, [SECRETOS.idInterno, SECRETOS.idLogin, SECRETOS.idPublico].sort());
  assert.ok(html.includes(SECRETOS.detalle));
  assert.ok(html.includes(SECRETOS.recomendacion));
  assert.ok(html.includes(SECRETOS.tituloInterno));
  assert.ok(html.includes(SECRETOS.fichero));
  assert.equal(datos.hallazgos.length, JSON.parse(readFileSync(join(dir, 'hallazgos.json'), 'utf8')).hallazgos.length);
});

test('un "<" en un texto de la tienda no cierra el <script> de los datos', () => {
  const dir = crearDiagnostico({ shop: { ...SHOP, name: 'Tienda </script><b>x' } });
  unirHallazgos(dir);
  generarInformes(dir);
  for (const f of ['cliente.html', 'interno.html']) {
    const html = readFileSync(join(dir, 'informes', f), 'utf8');
    assert.ok(!html.includes('</script><b>'));
    assert.equal(incrustado(html).meta.tienda, 'Tienda </script><b>x');
  }
});

test('sin hallazgos.json falla con un error claro y no escribe informes', () => {
  const dir = crearDiagnostico({ shop: SHOP });
  assert.throws(() => generarInformes(dir), /hallazgos\.json/);
  assert.ok(!existsSync(join(dir, 'informes')));
});

// El script de la plantilla no lo ejecuta ningún otro test: un error ahí deja el informe en blanco.
import { ejecutarInforme } from './plantilla-dom.mjs';

test('el script de informe.html se ejecuta sin errores en los dos modos y pinta los hallazgos', () => {
  const dir = carpetaConInformes();
  const cliente = ejecutarInforme(readFileSync(join(dir, 'informes', 'cliente.html'), 'utf8'));
  assert.equal(cliente.documentElement.dataset.modo, 'cliente');
  assert.match(cliente.app.innerHTML, /Mejorar los titulos/);
  const interno = ejecutarInforme(readFileSync(join(dir, 'informes', 'interno.html'), 'utf8'));
  assert.match(interno.app.innerHTML, /Titulo de un hallazgo solo interno|f-texto/);
  assert.equal(interno.elemento('contador').textContent, '3 de 3');
  assert.match(interno.elemento('lista').innerHTML, /Titulo de un hallazgo solo interno/);
  // los filtros responden
  interno.elemento('f-sev').value = 'alta';
  interno.elemento('f-sev').escuchas.input();
  assert.equal(interno.elemento('contador').textContent, '1 de 3');
});

test('los informes son documentos HTML completos (DOCTYPE, viewport y claude:search tras el título)', () => {
  const dir = carpetaConInformes();
  for (const f of ['cliente.html', 'interno.html']) {
    const html = readFileSync(join(dir, 'informes', f), 'utf8');
    assert.match(html, /^<!DOCTYPE html>/);
    assert.match(html, /<meta name="viewport" content="width=device-width/);
    assert.match(html, /<\/title>\r?\n<meta name="claude:search"/);
    assert.match(html, /<\/html>\s*$/);
  }
});
