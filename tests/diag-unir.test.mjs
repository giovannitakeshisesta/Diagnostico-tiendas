// Tests de scripts/diagnostico/unir-hallazgos.mjs (port literal de unir-hallazgos.mjs de la auditoría).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crearDiagnostico } from './diag-helpers.mjs';
import { guardarJSON, hallazgo } from '../scripts/diagnostico/lib/comun.mjs';
import { unirHallazgos, AREAS } from '../scripts/diagnostico/unir-hallazgos.mjs';

const SHOP = { name: 'Tienda Test', primaryDomain: { url: 'https://tienda.test' } };
const cliente = (t = 'Titulo') => ({ titulo: t, texto: `Texto de ${t}` });

function carpeta(ficheros = {}) {
  const dir = crearDiagnostico({ shop: SHOP });
  for (const [nombre, hs] of Object.entries(ficheros)) {
    guardarJSON(join(dir, 'analisis', `${nombre}.hallazgos.json`), { fuente: nombre, hallazgos: hs.map((h) => hallazgo(h)) });
  }
  return dir;
}
const leer = (dir) => JSON.parse(readFileSync(join(dir, 'hallazgos.json'), 'utf8'));
const area = (out, id) => out.areas.find((a) => a.id === id);

test('nota por área con los pesos 25/12/5/2/0, ponderada por % afectado y a la mitad si pendiente', () => {
  // Una alta con 5 de 10 afectados: 100 - 12 * (0.5 + 0.5 * 0.5) = 91.
  const dir = carpeta({ x: [{ id: 'a', area: 'on-page', severidad: 'alta', afectados: 5, total: 10 }] });
  unirHallazgos(dir);
  assert.equal(area(leer(dir), 'on-page').nota, 91);

  // Sin total el hallazgo cuenta entero: un peso por severidad.
  const pesos = carpeta({ x: [
    { id: 'c', area: 'rastreo', severidad: 'critica' },
    { id: 'm', area: 'arquitectura', severidad: 'media' },
    { id: 'b', area: 'contenido', severidad: 'baja' },
    { id: 'i', area: 'geo', severidad: 'info' },
    { id: 'h', area: 'seguridad', severidad: 'alta' },
  ] });
  unirHallazgos(pesos);
  const o = leer(pesos);
  assert.deepEqual(
    ['rastreo', 'arquitectura', 'contenido', 'geo', 'seguridad'].map((id) => area(o, id).nota),
    [75, 95, 98, 100, 88],
  );

  // Pendiente de verificar pesa la mitad: 100 - 12 * 0.5 = 94.
  const pend = carpeta({ x: [{ id: 'p', area: 'on-page', severidad: 'alta', estado: 'pendiente_verificar' }] });
  unirHallazgos(pend);
  assert.equal(area(leer(pend), 'on-page').nota, 94);
});

test('la nota global es la media de las áreas evaluadas; las vacías no cuentan', () => {
  const dir = carpeta({ x: [
    { id: 'c', area: 'rastreo', severidad: 'critica' }, // 75
    { id: 'm', area: 'arquitectura', severidad: 'media' }, // 95
  ] });
  unirHallazgos(dir);
  const o = leer(dir);
  assert.equal(o.resumen.notaGlobal, 85);
  assert.equal(area(o, 'geo').evaluada, false);
  assert.equal(area(o, 'geo').nota, null);
});

test('un área desconocida cae en on-page y seguridad es un área conocida', () => {
  assert.ok(AREAS.seguridad, 'seguridad debe estar en AREAS (la usa web.login.metodos)');
  const dir = carpeta({ x: [{ id: 'raro', area: 'inventada', severidad: 'media' }] });
  unirHallazgos(dir);
  assert.equal(leer(dir).hallazgos[0].area, 'on-page');
});

test('el manual gana a un id repetido, venga antes o después en el directorio', () => {
  // readdir ordena: aaa < manual < web. Se prueba con un script antes y otro después.
  const dir = carpeta({
    aaa: [{ id: 'dup', area: 'on-page', severidad: 'alta', fuente: 'admin', titulo: 'del script A' }],
    manual: [{ id: 'dup', area: 'on-page', severidad: 'baja', fuente: 'manual', titulo: 'del manual' }],
    web: [{ id: 'dup', area: 'on-page', severidad: 'critica', fuente: 'navegador', titulo: 'del script web' }],
  });
  unirHallazgos(dir);
  const o = leer(dir);
  assert.equal(o.hallazgos.length, 1);
  assert.equal(o.hallazgos[0].titulo, 'del manual');
  assert.equal(o.hallazgos[0].severidad, 'baja');
  assert.deepEqual(o.meta.fuentes, { aaa: 1, manual: 1, web: 1 });
});

test('máximo 8 prioridades para cliente, sin info ni internos, ordenadas por prioridad', () => {
  const hs = Array.from({ length: 12 }, (_, i) => ({ id: `m${i}`, area: 'on-page', severidad: 'media', cliente: cliente(`M${i}`) }));
  hs.push({ id: 'alta', area: 'on-page', severidad: 'alta', cliente: cliente('Alta') });
  hs.push({ id: 'info', area: 'on-page', severidad: 'info', cliente: cliente('Info') });
  hs.push({ id: 'interno', area: 'on-page', severidad: 'critica', audiencia: 'interno', cliente: cliente('Interno') });
  const dir = carpeta({ x: hs });
  unirHallazgos(dir);
  const p = leer(dir).cliente.prioridades;
  assert.equal(p.length, 8);
  assert.equal(p[0].id, 'alta');
  assert.ok(!p.some((x) => x.id === 'info' || x.id === 'interno'));
  assert.deepEqual(Object.keys(p[0]).sort(), ['area', 'id', 'severidad', 'texto', 'titulo']);
});

test('sinDatos lista los bloques ok:false de _export', () => {
  const dir = carpeta({});
  guardarJSON(join(dir, 'datos', '_export.json'), { bloques: {
    shop: { ok: true, scope: '—' },
    products: { ok: false, scope: 'read_products', error: 'Parte no marcada en este diagnóstico' },
    'theme-files': { ok: false, scope: 'read_themes', error: 'x'.repeat(300) },
  } });
  unirHallazgos(dir);
  const sd = leer(dir).meta.sinDatos;
  assert.deepEqual(sd.map((b) => b.bloque), ['products', 'theme-files']);
  assert.equal(sd[0].scope, 'read_products');
  assert.equal(sd[1].error.length, 200);
});

test('meta: tienda, dominio, fecha de la carpeta y tema de theme-main.json', () => {
  const dir = carpeta({});
  guardarJSON(join(dir, 'datos', 'theme-main.json'), { data: { themes: { nodes: [{ name: 'Dawn' }], pageInfo: {} } } });
  const r = unirHallazgos(dir);
  const o = leer(dir);
  assert.equal(o.meta.tienda, 'Tienda Test');
  assert.equal(o.meta.dominio, 'https://tienda.test');
  assert.equal(o.meta.tema, 'Dawn');
  assert.equal(o.meta.fecha, dir.split(/[\\/]/).at(-1));
  assert.equal(r.resumen.total, 0);
});

test('sin analisis/ no rompe: 0 hallazgos y nota global nula', () => {
  const dir = carpeta({});
  const r = unirHallazgos(dir);
  assert.equal(r.resumen.total, 0);
  assert.equal(r.resumen.notaGlobal, null);
});

test('R19: web.login.metodos (info) se añade a las prioridades de cliente fuera del tope de 8, el último', () => {
  const hs = Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, area: 'on-page', severidad: 'media', cliente: cliente(`M${i}`) }));
  hs.push({ id: 'web.login.metodos', area: 'seguridad', fuente: 'navegador', severidad: 'info', cliente: { titulo: 'Formas de iniciar sesión', texto: 'Los clientes pueden entrar con correo y Shop.' } });
  const dir = carpeta({ x: hs });
  unirHallazgos(dir);
  const p = leer(dir).cliente.prioridades;
  assert.equal(p.length, 9);
  assert.deepEqual(p.at(-1), { id: 'web.login.metodos', area: 'seguridad', severidad: 'info', titulo: 'Formas de iniciar sesión', texto: 'Los clientes pueden entrar con correo y Shop.' });
  assert.equal(p.slice(0, 8).filter((x) => x.id === 'web.login.metodos').length, 0);
});

test('R19: un info que no está en la lista (web.llms-txt) sigue fuera, y uno interno de la lista tampoco entra', () => {
  const dir = carpeta({ x: [
    { id: 'web.llms-txt', area: 'geo', severidad: 'info', cliente: cliente('Llms') },
    { id: 'web.login.metodos', area: 'seguridad', severidad: 'info', audiencia: 'interno', cliente: cliente('Login') },
  ] });
  unirHallazgos(dir);
  assert.deepEqual(leer(dir).cliente.prioridades, []);
});
