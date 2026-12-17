// Orquestador del diagnóstico: convierte la foto ya descargada en hallazgos e informes.
// No toca la tienda ni la red: lee foto/ (y la web grabada en foto/web/) y escribe en
// diagnosticos/<fecha>/.
//
// Uso: node scripts/diagnostico.mjs <analizar|unir|informes|ficha|todo> [--fecha AAAA-MM-DD]
//   analizar → materializa foto/ en datos/ y lanza los análisis de las partes de la foto
//   unir     → analisis/*.hallazgos.json → hallazgos.json
//   informes → hallazgos.json → informes/cliente.html + informes/interno.html
//   ficha    → foto/ → informes/ficha.html (la tienda de un vistazo; solo si la foto tiene la parte resumen)
//   todo     → los cuatro, en orden (la ficha la última: analizar borra informes/)
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PARTES } from './lib/partes.mjs';
import { cargarRegistro } from './lib/registro-web.mjs';
import { materializar } from './diagnostico/lib/materializar.mjs';
import { guardarJSON, hallazgo, leerJSON } from './diagnostico/lib/comun.mjs';
import { WEB_BLOQUEADA } from './lib/pages.mjs';
import { analizarAdmin } from './diagnostico/analizar-admin.mjs';
import { analizarTema } from './diagnostico/analizar-tema.mjs';
import { analizarRendimiento } from './diagnostico/analizar-rendimiento.mjs';
import { analizarLogin } from './diagnostico/analizar-login.mjs';
import { analizarIdiomas } from './diagnostico/analizar-idiomas.mjs';
import { analizarTraducciones } from './diagnostico/analizar-traducciones.mjs';
import { revisarSitemap } from './diagnostico/revisar-sitemap.mjs';
import { revisarUrls } from './diagnostico/revisar-urls.mjs';
import { unirHallazgos } from './diagnostico/unir-hallazgos.mjs';
import { generarInformes } from './diagnostico/generar-informes.mjs';
import { generarFicha } from './diagnostico/ficha.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PASOS = ['analizar', 'unir', 'informes', 'ficha', 'todo'];
const hoy = () => new Date().toISOString().slice(0, 10);

// Análisis síncronos (solo leen datos/) y análisis web (reproducen lo grabado).
const SINCRONOS = { admin: analizarAdmin, tema: analizarTema, rendimiento: analizarRendimiento, login: analizarLogin, idiomas: analizarIdiomas, traducciones: analizarTraducciones };
const WEB = ['sitemap', 'urls'];

// Borra lo de una ejecución anterior; el manual (revisión en Chrome del agente) se conserva.
function limpiar(dir) {
  rmSync(join(dir, 'datos'), { recursive: true, force: true });
  const dirA = join(dir, 'analisis');
  if (!existsSync(dirA)) return;
  for (const f of readdirSync(dirA)) {
    // Se borra también lo que no es *.hallazgos.json (rendimiento.resumen.json, urls.detalle.json): si la parte ya no se analiza no debe colarse en los informes.
    if (f !== 'manual.hallazgos.json') rmSync(join(dirA, f), { recursive: true, force: true });
  }
}

// Hallazgos cuando la visita web se quedó en la página de contraseña.
export function hallazgosWebBloqueada(estado) {
  const incorrecta = estado === 'contraseña_incorrecta';
  return [
    hallazgo({
      id: 'web.tienda-con-password', area: 'rastreo', fuente: 'navegador', arreglo: 'configuracion',
      titulo: 'La tienda está protegida con contraseña', severidad: 'critica', impacto: 'alto', esfuerzo: 'bajo',
      detalle: 'La tienda online redirige a /password: Google no puede ver nada.', recomendacion: 'Quitar la contraseña en Tienda online → Preferencias cuando se lance.',
      afectados: 1, total: 1, cliente: { titulo: 'La tienda no es visible para Google', texto: 'La web está cerrada con contraseña.' },
    }),
    hallazgo({
      id: 'web.sin-auditar', area: 'rastreo', fuente: 'navegador', arreglo: 'externo', audiencia: 'interno', severidad: 'info', impacto: 'alto', esfuerzo: 'bajo',
      estado: 'pendiente_verificar', titulo: 'Web pública sin auditar',
      detalle: incorrecta ? 'La contraseña de la tienda online que se dio no entra: no se revisaron robots, sitemap ni páginas.' : 'La tienda tiene contraseña y no se dio: no se revisaron robots, sitemap ni páginas.',
      recomendacion: 'Repetir la web con la contraseña correcta: SHOPIFY_STOREFRONT_PASSWORD=… node scripts/foto.mjs --solo web, y volver a analizar.',
      afectados: 1, total: 1,
    }),
  ];
}

async function analizar(rootDir, dir) {
  const metaFoto = leerJSON(join(rootDir, 'foto', 'datos', '_meta.json'));
  if (!metaFoto) throw new Error('No hay foto: falta foto/datos/_meta.json. Haz primero la foto de la tienda (node scripts/foto.mjs).');
  const partes = metaFoto.partes || [];
  limpiar(dir);
  writeFileSync(join(dir, 'partes.json'), JSON.stringify(partes, null, 2));
  writeFileSync(join(dir, 'foto-meta.json'), JSON.stringify(metaFoto, null, 2));
  materializar(rootDir, dir, partes);

  const quiere = (nombre) => partes.some((p) => PARTES[p]?.analisis.includes(nombre));
  const avisos = [];
  const webCerrada = WEB_BLOQUEADA.includes(metaFoto.web?.status);
  for (const [nombre, fn] of Object.entries(SINCRONOS)) {
    if (!quiere(nombre)) continue;
    // Las versiones de idioma se comparan en la web: si quedó en la página de contraseña no hay nada que comparar.
    if (nombre === 'idiomas' && webCerrada) { avisos.push('La web quedó en la página de contraseña: se omite la revisión básica de idiomas.'); continue; }
    fn(dir);
  }

  if (WEB.some(quiere)) {
    const webDir = join(rootDir, 'foto', 'web');
    if (webCerrada) {
      // Sin pasar de la página de contraseña, sitemap y URLs darían resultados falsos: solo se dice que la web está cerrada.
      avisos.push('La web quedó en la página de contraseña: se omiten sitemap y urls (repetir con SHOPIFY_STOREFRONT_PASSWORD).');
      guardarJSON(join(dir, 'analisis', 'web.hallazgos.json'), { fuente: 'navegador', generado: new Date().toISOString(), hallazgos: hallazgosWebBloqueada(metaFoto.web.status) });
    } else if (!existsSync(join(webDir, 'respuestas.json'))) {
      avisos.push('La foto no tiene la web grabada (foto/web/respuestas.json): se omiten sitemap y urls.');
    } else {
      // La web se reproduce de lo grabado: ninguna petición sale a la red.
      const { obtener } = cargarRegistro(webDir);
      const op = leerJSON(join(webDir, 'opciones.json')) || {};
      const conContraseña = !!metaFoto.web?.conContraseña;
      if (quiere('sitemap')) await revisarSitemap(dir, { obtener, muestra: op.muestra ?? undefined, conContraseña });
      if (quiere('urls')) await revisarUrls(dir, { obtener, productos: op.productos ?? undefined, urls: op.urls ?? [], conContraseña });
    }
  }
  return avisos;
}

// Nº de hallazgos: los de hallazgos.json si existe; si no, los de analisis/*.hallazgos.json.
function contar(dir) {
  const h = leerJSON(join(dir, 'hallazgos.json'));
  if (h) return h.hallazgos.length;
  const dirA = join(dir, 'analisis');
  if (!existsSync(dirA)) return 0;
  return readdirSync(dirA).filter((f) => f.endsWith('.hallazgos.json'))
    .reduce((n, f) => n + (leerJSON(join(dirA, f))?.hallazgos?.length || 0), 0);
}

export async function runDiagnostico({ rootDir = RAIZ, paso = 'todo', fecha = hoy() } = {}) {
  if (!PASOS.includes(paso)) throw new Error(`Paso desconocido: ${paso}. Pasos: ${PASOS.join(', ')}`);
  if (paso === 'ficha' && !existsSync(join(rootDir, 'foto', 'datos', '_meta.json'))) {
    throw new Error('No hay foto: ejecuta antes node scripts/foto.mjs');
  }
  const dir = join(rootDir, 'diagnosticos', fecha);
  mkdirSync(dir, { recursive: true });
  let avisos = [];
  if (paso === 'analizar' || paso === 'todo') {
    // `analizar` borra `hallazgos.json` viejo: ya no corresponde a los análisis nuevos.
    avisos = await analizar(rootDir, dir);
    rmSync(join(dir, 'hallazgos.json'), { force: true });
    rmSync(join(dir, 'informes'), { recursive: true, force: true });
  }
  if (paso === 'unir' || paso === 'todo') unirHallazgos(dir);
  if (paso === 'informes' || paso === 'todo') generarInformes(dir, { rootDir });
  // La ficha va la última: `analizar` borra informes/.
  let ficha = null;
  if (paso === 'ficha' || paso === 'todo') {
    ficha = generarFicha(dir, { rootDir });
    if (!ficha) avisos.push('La foto no tiene la parte resumen: no se genera la ficha.');
  }
  return { dir, hallazgos: contar(dir), avisos, ficha };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const args = process.argv.slice(2);
  const paso = args.find((a) => !a.startsWith('--')) || 'todo';
  const i = args.indexOf('--fecha');
  const fecha = i >= 0 ? args[i + 1] : hoy();
  if (i >= 0 && !/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) throw new Error('--fecha debe ser AAAA-MM-DD');
  const { dir, hallazgos, avisos, ficha } = await runDiagnostico({ rootDir: RAIZ, paso, fecha });
  for (const a of avisos) console.log(`Aviso: ${a}`);
  if (paso !== 'ficha') console.log(`${paso}: ${hallazgos} hallazgos → ${dir}`);
  if (ficha) console.log(`Ficha de la tienda → ${ficha}`);
}
