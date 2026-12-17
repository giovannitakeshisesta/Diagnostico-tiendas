// PASO 5 (diagnóstico): genera los dos informes HTML a partir de hallazgos.json.
// Port literal de referencia/auditoria-seo/scripts/generar-informes.mjs.
//
//   informes/cliente.html  → panorámica sin tecnicismos (para enviar al cliente)
//   informes/interno.html  → todo el detalle técnico (para el equipo)
//
// El de cliente se construye con un subconjunto filtrado de los datos: lo
// interno (URLs afectadas, ficheros del tema, recomendaciones técnicas) NO va
// dentro del HTML, ni siquiera oculto.
//
// Uso suelto: node scripts/diagnostico/generar-informes.mjs <carpeta del diagnóstico> [--ejemplo]

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { argumentos, leerJSON } from './lib/comun.mjs';

// DIAGNÓSTICO: ROOT pasa a ser el rootDir recibido (por defecto, la raíz de este proyecto) para localizar plantillas/informe.html.
const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

// Escapa "<" para que ningún texto de la tienda pueda cerrar el <script> de los datos.
const incrustar = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');

// DIAGNÓSTICO: función exportada con `dir` y opciones por parámetro (el original era un script de nivel superior).
export function generarInformes(dir, { rootDir = RAIZ, ejemplo = false } = {}) {
  const H = leerJSON(join(dir, 'hallazgos.json'));
  // DIAGNÓSTICO: salir() pasa a throw.
  if (!H) throw new Error('Falta hallazgos.json: ejecuta antes el paso unir del diagnóstico');
  const plantilla = readFileSync(join(rootDir, 'plantillas', 'informe.html'), 'utf8');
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
  const rutas = [];
  const escribir = (nombre, titulo, datos) => {
    const html = plantilla.replace('__TITULO__', titulo.replace(/[<>&]/g, '')).replace('__DATOS__', () => incrustar(datos));
    writeFileSync(join(out, nombre), html, 'utf8');
    rutas.push(join(out, nombre));
  };
  escribir('cliente.html', `Auditoría SEO ${tienda}`, cliente);
  escribir('interno.html', `Auditoría SEO interna ${tienda}`, interno);
  return rutas;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { pos, opt } = argumentos();
  // DIAGNÓSTICO: sin carpetaAuditoria (no hay auditorias/<fecha>): la carpeta es obligatoria.
  if (!pos[0]) throw new Error('Uso: node scripts/diagnostico/generar-informes.mjs <carpeta del diagnóstico> [--ejemplo]');
  for (const r of generarInformes(resolve(pos[0]), { ejemplo: !!opt.ejemplo })) console.log(`→ ${r}`);
  console.log('\nEl de cliente es el único que se comparte fuera.');
}
