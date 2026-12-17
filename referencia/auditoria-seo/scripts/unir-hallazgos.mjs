// PASO 4: une todos los analisis/*.hallazgos.json (los de los scripts y el
// manual.hallazgos.json que escribe el agente tras revisar en Chrome) en un
// único hallazgos.json: la fuente de los dos informes (cliente e interno).
//
// Uso: node scripts/unir-hallazgos.mjs [auditorias/<fecha>]
// Salida: auditorias/<fecha>/hallazgos.json

import { readdirSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import { argumentos, carpetaAuditoria, guardarJSON, leerJSON, SEVERIDADES } from './lib.mjs';

const { pos } = argumentos();
const dir = carpetaAuditoria(pos[0]);
const dirA = join(dir, 'analisis');

// Áreas = bloques del Checklist de auditoría SEO para ecommerce.md
export const AREAS = {
  'rastreo': { n: 1, interno: 'Rastreo e indexación', cliente: 'Visibilidad en Google' },
  'arquitectura': { n: 2, interno: 'Arquitectura y URLs', cliente: 'Estructura de la tienda' },
  'on-page': { n: 3, interno: 'SEO on-page', cliente: 'Títulos y textos para Google' },
  'datos-estructurados': { n: 4, interno: 'Datos estructurados', cliente: 'Cómo aparecen los productos en Google' },
  'rendimiento': { n: 5, interno: 'Rendimiento y Core Web Vitals', cliente: 'Velocidad de la web' },
  'movil-ux': { n: 6, interno: 'Móvil y UX', cliente: 'Experiencia en móvil' },
  'fichas-producto': { n: 7, interno: 'Fichas de producto', cliente: 'Fichas de producto' },
  'contenido': { n: 9, interno: 'Contenido y estrategia', cliente: 'Contenido' },
  'seguridad': { n: 10, interno: 'Seguridad y técnica general', cliente: 'Seguridad' },
  'geo': { n: 12, interno: 'SEO para IA (GEO)', cliente: 'Presencia en buscadores con IA' },
};
const PESO = { critica: 25, alta: 12, media: 5, baja: 2, info: 0 };

const ficheros = existsSync(dirA) ? readdirSync(dirA).filter((f) => f.endsWith('.hallazgos.json')) : [];
const hallazgos = [];
const fuentes = {};
for (const f of ficheros) {
  const j = leerJSON(join(dirA, f));
  fuentes[basename(f, '.hallazgos.json')] = (j?.hallazgos || []).length;
  for (const h of j?.hallazgos || []) {
    if (!AREAS[h.area]) h.area = 'on-page';
    hallazgos.push(h);
  }
}
// ids únicos (si el manual repite un id de script, gana el manual)
const porId = new Map();
for (const h of hallazgos) porId.set(h.id, porId.has(h.id) && h.fuente !== 'manual' ? porId.get(h.id) : h);
const lista = [...porId.values()].sort((a, b) => SEVERIDADES.indexOf(a.severidad) - SEVERIDADES.indexOf(b.severidad));

// Nota 0-100 por área: resta según severidad, ponderada por el % afectado.
const notaArea = (hs) => {
  let resta = 0;
  for (const h of hs) {
    const prop = h.total ? Math.min(1, h.afectados / h.total) : 1;
    resta += PESO[h.severidad] * (0.5 + 0.5 * prop) * (h.estado === 'pendiente_verificar' ? 0.5 : 1);
  }
  return Math.max(0, Math.round(100 - resta));
};
const areas = Object.entries(AREAS).map(([id, a]) => {
  const hs = lista.filter((h) => h.area === id);
  const evaluada = hs.length > 0;
  return { id, ...a, evaluada, nota: evaluada ? notaArea(hs) : null, hallazgos: hs.length,
    porSeveridad: Object.fromEntries(SEVERIDADES.map((s) => [s, hs.filter((h) => h.severidad === s).length])) };
});
const evaluadas = areas.filter((a) => a.evaluada);
const notaGlobal = evaluadas.length ? Math.round(evaluadas.reduce((s, a) => s + a.nota, 0) / evaluadas.length) : null;

const ORDEN_IMP = { alto: 0, medio: 1, bajo: 2 };
const ORDEN_ESF = { bajo: 0, medio: 1, alto: 2 };
const prioridad = (h) => SEVERIDADES.indexOf(h.severidad) * 10 + ORDEN_IMP[h.impacto] * 3 + ORDEN_ESF[h.esfuerzo];

const shop = leerJSON(join(dir, 'datos', 'shop.json'))?.data?.shop || {};
const exp = leerJSON(join(dir, 'datos', '_export.json')) || {};
const out = {
  meta: {
    tienda: shop.name || null, dominio: shop.primaryDomain?.url || null, fecha: basename(dir), generado: new Date().toISOString(),
    tema: leerJSON(join(dir, 'datos', 'theme-main.json'))?.data?.themes?.nodes?.[0]?.name || null,
    sinDatos: Object.entries(exp.bloques || {}).filter(([, v]) => !v.ok).map(([k, v]) => ({ bloque: k, scope: v.scope, error: v.error?.slice(0, 200) })),
    fuentes, fueraDeAlcance: ['Search Console', 'Backlinks / SEO off-page', 'GA4 y analítica'],
  },
  resumen: {
    notaGlobal, total: lista.length,
    porSeveridad: Object.fromEntries(SEVERIDADES.map((s) => [s, lista.filter((h) => h.severidad === s).length])),
    pendientesVerificar: lista.filter((h) => h.estado === 'pendiente_verificar').length,
  },
  areas,
  rendimiento: leerJSON(join(dirA, 'rendimiento.resumen.json')),
  cliente: {
    prioridades: lista.filter((h) => h.audiencia !== 'interno' && h.cliente && h.severidad !== 'info').sort((a, b) => prioridad(a) - prioridad(b)).slice(0, 8)
      .map((h) => ({ id: h.id, area: h.area, severidad: h.severidad, ...h.cliente })),
    positivos: [],
  },
  hallazgos: lista.map((h) => ({ ...h, prioridad: prioridad(h) })),
};
guardarJSON(join(dir, 'hallazgos.json'), out);
console.log(`hallazgos.json: ${lista.length} hallazgos · nota global ${notaGlobal ?? '—'} · ${out.cliente.prioridades.length} prioridades para cliente`);
console.log('Siguiente paso: generar los informes (skill seo-informe).');
