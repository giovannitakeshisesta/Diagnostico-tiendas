// PASO 4 (diagnóstico): une todos los analisis/*.hallazgos.json (los de los scripts y el
// manual.hallazgos.json que escribe el agente tras revisar en Chrome) en un
// único hallazgos.json: la fuente de los dos informes (cliente e interno).
// Port literal de referencia/auditoria-seo/scripts/unir-hallazgos.mjs.
//
// Uso suelto: node scripts/diagnostico/unir-hallazgos.mjs <carpeta del diagnóstico>
// Salida: <carpeta>/hallazgos.json

import { readdirSync, existsSync } from 'node:fs';
import { join, basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { argumentos, guardarJSON, leerJSON, SEVERIDADES } from './lib/comun.mjs';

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
  // DIAGNÓSTICO: área nueva; solo aparece si hay hallazgos (tienda con más de un idioma y revisión de idiomas marcada).
  'idiomas': { n: 13, interno: 'Idiomas y traducciones', cliente: 'Idiomas', opcional: true },
};

// DIAGNÓSTICO: el área de rendimiento solo tiene nota con una medición real (estadísticas de Shopify o captura manual);
// los indicios del tema o del HTML sin medir no bastan para puntuar la velocidad.
// Manual solo cuenta si es una métrica de la captura (id rendimiento.*): confirmar a mano un script del tema no es medir.
const conMedicion = (hs) => hs.some((h) => h.id !== 'rendimiento.sin-datos' && (h.fuente === 'estadisticas' || (h.fuente === 'manual' && h.id.startsWith('rendimiento.'))));
// DIAGNÓSTICO: R19 lista ampliable de hallazgos informativos (severidad info) que responden a una pregunta expresa del cliente: el filtro literal `severidad !== 'info'` los dejaba fuera de las prioridades y el informe de cliente no los contaba. Entran al final, fuera del tope de 8.
export const RESPUESTAS_CLIENTE = ['web.login.metodos'];
const PESO = { critica: 25, alta: 12, media: 5, baja: 2, info: 0 };

const ORDEN_IMP = { alto: 0, medio: 1, bajo: 2 };
const ORDEN_ESF = { bajo: 0, medio: 1, alto: 2 };
const prioridad = (h) => SEVERIDADES.indexOf(h.severidad) * 10 + ORDEN_IMP[h.impacto] * 3 + ORDEN_ESF[h.esfuerzo];

// DIAGNÓSTICO: función exportada con `dir` por parámetro (el original era un script de nivel superior con carpetaAuditoria); devuelve lo que escribe.
export function unirHallazgos(dir) {
  const dirA = join(dir, 'analisis');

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
  const areas = Object.entries(AREAS).filter(([id, a]) => !a.opcional || lista.some((h) => h.area === id)).map(([id, { opcional, ...a }]) => {
    const hs = lista.filter((h) => h.area === id);
    // Un área con solo avisos «no se pudo mirar» (info pendiente de verificar) no está evaluada: no merece un 100.
    const soloPendientes = hs.every((h) => h.severidad === 'info' && h.estado === 'pendiente_verificar');
    const evaluada = hs.length > 0 && !soloPendientes && (id !== 'rendimiento' || conMedicion(hs));
    return { id, ...a, evaluada, nota: evaluada ? notaArea(hs) : null, hallazgos: hs.length,
      porSeveridad: Object.fromEntries(SEVERIDADES.map((s) => [s, hs.filter((h) => h.severidad === s).length])) };
  });
  const evaluadas = areas.filter((a) => a.evaluada);
  const notaGlobal = evaluadas.length ? Math.round(evaluadas.reduce((s, a) => s + a.nota, 0) / evaluadas.length) : null;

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
      prioridades: [
        ...lista.filter((h) => h.audiencia !== 'interno' && h.cliente && h.severidad !== 'info').sort((a, b) => prioridad(a) - prioridad(b)).slice(0, 8),
        // DIAGNÓSTICO: R19 las respuestas expresas van detrás de las prioridades y fuera del tope de 8.
        ...lista.filter((h) => RESPUESTAS_CLIENTE.includes(h.id) && h.audiencia !== 'interno' && h.cliente),
      ].map((h) => ({ id: h.id, area: h.area, severidad: h.severidad, ...h.cliente })),
      positivos: [],
    },
    hallazgos: lista.map((h) => ({ ...h, prioridad: prioridad(h) })),
  };
  guardarJSON(join(dir, 'hallazgos.json'), out);
  return out;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { pos } = argumentos();
  // DIAGNÓSTICO: sin carpetaAuditoria (no hay auditorias/<fecha>): la carpeta es obligatoria.
  if (!pos[0]) throw new Error('Uso: node scripts/diagnostico/unir-hallazgos.mjs <carpeta del diagnóstico>');
  const dir = resolve(pos[0]);
  const out = unirHallazgos(dir);
  console.log(`hallazgos.json: ${out.resumen.total} hallazgos · nota global ${out.resumen.notaGlobal ?? '—'} · ${out.cliente.prioridades.length} prioridades para cliente`);
}
