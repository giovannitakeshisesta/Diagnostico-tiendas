// PASO 5: genera los dos informes HTML a partir de hallazgos.json.
//
//   informes/cliente.html  → panorámica sin tecnicismos (para enviar al cliente)
//   informes/interno.html  → todo el detalle técnico (para el equipo)
//
// El de cliente se construye con un subconjunto filtrado de los datos: lo
// interno (URLs afectadas, ficheros del tema, recomendaciones técnicas) NO va
// dentro del HTML, ni siquiera oculto.
//
// Uso: node scripts/generar-informes.mjs [auditorias/<fecha>] [--ejemplo]
// Después se publican como artifacts (skill seo-informe).

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, argumentos, carpetaAuditoria, leerJSON, salir } from './lib.mjs';

const { pos, opt } = argumentos();
const dir = carpetaAuditoria(pos[0]);
const H = leerJSON(join(dir, 'hallazgos.json'));
if (!H) salir('Falta hallazgos.json: ejecuta antes node scripts/unir-hallazgos.mjs');
const plantilla = readFileSync(join(ROOT, 'plantillas', 'informe.html'), 'utf8');
const ejemplo = !!opt.ejemplo;

// Escapa "<" para que ningún texto de la tienda pueda cerrar el <script> de los datos.
const incrustar = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');
const tienda = H.meta.tienda || 'la tienda';

// ---- cliente: solo lo publicable ---------------------------------------------
const cliente = {
  modo: 'cliente', ejemplo,
  meta: { tienda: H.meta.tienda, dominio: H.meta.dominio, fecha: H.meta.fecha, generado: H.meta.generado,
    fueraDeAlcance: H.meta.fueraDeAlcance, sinDatos: (H.meta.sinDatos || []).map(() => ({})) },
  resumen: {
    notaGlobal: H.resumen.notaGlobal,
    porSeveridad: Object.fromEntries(Object.entries(H.resumen.porSeveridad).map(([s]) => [s, H.hallazgos.filter((h) => h.severidad === s && h.audiencia !== 'interno').length])),
  },
  areas: H.areas.map(({ id, cliente: c, interno, evaluada, nota, hallazgos }) => ({ id, cliente: c, interno, evaluada, nota, hallazgos })),
  rendimiento: H.rendimiento ? { periodo: H.rendimiento.periodo, cargas: H.rendimiento.cargas,
    metricas: Object.fromEntries(Object.entries(H.rendimiento.metricas || {}).map(([k, m]) => [k, { p75: m.p75, nota: m.nota, bueno: m.bueno, mejorable: m.mejorable, malo: m.malo }])) } : null,
  prioridades: H.cliente.prioridades.map(({ area, severidad, titulo, texto }) => ({ area, severidad, titulo, texto })),
};

// ---- interno: todo ------------------------------------------------------------
const interno = { modo: 'interno', ejemplo, meta: H.meta, resumen: H.resumen, areas: H.areas, rendimiento: H.rendimiento, hallazgos: H.hallazgos };

const out = join(dir, 'informes');
mkdirSync(out, { recursive: true });
const escribir = (nombre, titulo, datos) => {
  const html = plantilla.replace('__TITULO__', titulo.replace(/[<>&]/g, '')).replace('__DATOS__', () => incrustar(datos));
  writeFileSync(join(out, nombre), html, 'utf8');
  console.log(`→ ${join(out, nombre)}  (${Math.round(html.length / 1024)} KB)`);
};
escribir('cliente.html', `Auditoría SEO ${tienda}`, cliente);
escribir('interno.html', `Auditoría SEO interna ${tienda}`, interno);
console.log('\nSiguiente paso: publicar cada HTML como artifact (skill seo-informe). El de cliente es el único que se comparte fuera.');
