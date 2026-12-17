// Utilidades comunes de los scripts de auditoría. Sin dependencias: Node 18+.
//
// REGLA DEL PROYECTO: SOLO LECTURA. ejecutarQuery() se niega a enviar cualquier
// operación que no sea una query y nunca pasa --allow-mutations al CLI.

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// ------------------------------------------------------------------ .env --
export function leerEnv() {
  const p = join(ROOT, '.env');
  const env = {};
  if (existsSync(p)) {
    for (const linea of readFileSync(p, 'utf8').split(/\r?\n/)) {
      const m = linea.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '').trim();
    }
  }
  if (!env.SHOPIFY_STORE_DOMAIN) {
    salir('Falta la tienda: abre el fichero .env y escribe\n  SHOPIFY_STORE_DOMAIN=<tienda>.myshopify.com');
  }
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(env.SHOPIFY_STORE_DOMAIN)) {
    salir(`SHOPIFY_STORE_DOMAIN no parece un dominio .myshopify.com: "${env.SHOPIFY_STORE_DOMAIN}"`);
  }
  return { store: env.SHOPIFY_STORE_DOMAIN, version: env.SHOPIFY_API_VERSION || null };
}

// ------------------------------------------------------- solo lectura --
function quitarComentarios(texto) {
  return texto.split(/\r?\n/).filter((l) => !/^\s*#/.test(l)).join('\n');
}

export function comprobarSoloLectura(texto, origen) {
  const limpio = quitarComentarios(texto);
  if (/(^|[^A-Za-z0-9_])mutation([\s]+[A-Za-z_]|\s*[({])/.test(limpio)) {
    salir(`BLOQUEADO: ${origen} contiene una mutation. Este proyecto es de solo lectura.`);
  }
  if (/(^|[^A-Za-z0-9_])subscription([\s]+[A-Za-z_]|\s*[({])/.test(limpio)) {
    salir(`BLOQUEADO: ${origen} contiene una subscription. Solo se admiten queries.`);
  }
}

// ------------------------------------------------- ejecutar con el CLI --
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function extraerJSON(stdout) {
  const i = stdout.indexOf('{');
  const j = stdout.lastIndexOf('}');
  if (i === -1 || j === -1) return null;
  try { return JSON.parse(stdout.slice(i, j + 1)); } catch { return null; }
}

/** Ejecuta una query (fichero .graphql) contra la tienda de .env y devuelve `data`. */
export async function ejecutarQuery(queryFile, variables = {}) {
  const { store, version } = leerEnv();
  const abs = resolve(ROOT, queryFile);
  comprobarSoloLectura(readFileSync(abs, 'utf8'), queryFile);

  const tmp = mkdtempSync(join(tmpdir(), 'seo-audit-'));
  const varFile = join(tmp, 'vars.json');
  writeFileSync(varFile, JSON.stringify(variables));

  const args = ['store', 'execute', '-s', store, '--query-file', relative(ROOT, abs).replace(/\\/g, '/'),
    '--variable-file', varFile, '--json', '--no-input'];
  if (version) args.push('--version', version);
  if (args.some((a) => /allow-mutations/i.test(a))) salir('BLOQUEADO: --allow-mutations no se usa nunca.');

  const win = process.platform === 'win32';
  try {
    for (let intento = 1; intento <= 6; intento++) {
      const opciones = {
        cwd: ROOT, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024,
        env: { ...process.env, SHOPIFY_FLAG_ALLOW_MUTATIONS: '' },
      };
      // En Windows el CLI es un .cmd y hay que pasar por la shell: un solo string con comillas.
      const r = win
        ? spawnSync(['shopify', ...args].map((a) => `"${a}"`).join(' '), { ...opciones, shell: true })
        : spawnSync('shopify', args, opciones);
      const salida = extraerJSON(r.stdout || '') || extraerJSON(r.stderr || '');
      if (salida && salida.data !== undefined && !salida.error) return salida.data;

      const msg = salida?.error?.message || (r.stderr || r.stdout || '').trim().slice(0, 1500) || `código ${r.status}`;
      if (/throttl|rate limit|429/i.test(msg) && intento < 6) { await esperar(2000 * intento); continue; }
      throw new Error(msg);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Busca dentro de `data` la primera conexión paginable ({nodes, pageInfo}). */
export function buscarConexion(obj, ruta = []) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  if (Array.isArray(obj.nodes) && obj.pageInfo) return { ruta, conexion: obj };
  for (const [k, v] of Object.entries(obj)) {
    const r = buscarConexion(v, [...ruta, k]);
    if (r) return r;
  }
  return null;
}

/** Ejecuta la query recorriendo todas las páginas (variable $after) y une los nodes. */
export async function ejecutarPaginado(queryFile, variables = {}, { log = true } = {}) {
  const usaAfter = /\$after\b/.test(readFileSync(resolve(ROOT, queryFile), 'utf8'));
  let data = await ejecutarQuery(queryFile, variables);
  const primera = buscarConexion(data);
  if (!usaAfter || !primera) return data;

  const nodes = [...primera.conexion.nodes];
  let info = primera.conexion.pageInfo;
  let pagina = 1;
  while (info?.hasNextPage) {
    pagina++;
    if (log) process.stderr.write(`  · página ${pagina} (${nodes.length} hasta ahora)\n`);
    const siguiente = await ejecutarQuery(queryFile, { ...variables, after: info.endCursor });
    const c = buscarConexion(siguiente);
    if (!c) break;
    nodes.push(...c.conexion.nodes);
    info = c.conexion.pageInfo;
  }
  primera.conexion.nodes = nodes;
  primera.conexion.pageInfo = { hasNextPage: false, endCursor: null };
  return data;
}

// ------------------------------------------------------------ ficheros --
export function guardarJSON(ruta, obj) {
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, JSON.stringify(obj, null, 2), 'utf8');
}

export function leerJSON(ruta, porDefecto = null) {
  if (!existsSync(ruta)) return porDefecto;
  return JSON.parse(readFileSync(ruta, 'utf8'));
}

export function hoy() {
  return new Date().toISOString().slice(0, 10);
}

/** Carpeta de la auditoría: la indicada, o la más reciente de auditorias/. */
export function carpetaAuditoria(arg) {
  if (arg) return resolve(ROOT, arg);
  const base = join(ROOT, 'auditorias');
  const dirs = existsSync(base) ? readdirSync(base).filter((d) => /^\d{4}-\d{2}-\d{2}/.test(d)).sort() : [];
  if (!dirs.length) salir('No hay ninguna auditoría en auditorias/. Empieza con: node scripts/exportar-todo.mjs');
  return join(base, dirs.at(-1));
}

/** Devuelve los nodes de un export guardado por exportar.mjs, o []. */
export function nodosDe(dir, nombre) {
  const j = leerJSON(join(dir, 'datos', `${nombre}.json`));
  if (!j) return [];
  const c = buscarConexion(j.data);
  return c ? c.conexion.nodes : [];
}

export function salir(msg, codigo = 1) {
  console.error(`\n${msg}\n`);
  process.exit(codigo);
}

// ----------------------------------------------------------- hallazgos --
// Formato común. Ver .claude/skills/auditoria-seo/references/hallazgos.md
export const SEVERIDADES = ['critica', 'alta', 'media', 'baja', 'info'];

export function hallazgo(h) {
  const base = {
    id: '', area: '', fuente: '', titulo: '', detalle: '', recomendacion: '',
    severidad: 'media', impacto: 'medio', esfuerzo: 'medio', arreglo: 'admin',
    estado: 'confirmado', afectados: 0, total: null, recursos: [], evidencia: null,
    audiencia: 'ambos', cliente: null,
  };
  const r = { ...base, ...h };
  if (!SEVERIDADES.includes(r.severidad)) throw new Error(`Severidad no válida: ${r.severidad}`);
  if (r.audiencia !== 'interno' && !r.cliente) r.audiencia = 'interno';
  return r;
}

// ------------------------------------------------------- texto y HTML --
export function textoPlano(html = '') {
  return String(html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
}

export function palabras(texto = '') {
  return texto ? texto.split(/\s+/).filter(Boolean).length : 0;
}

export function normalizar(texto = '') {
  return textoPlano(texto).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
}

export function argumentos(argv = process.argv.slice(2)) {
  const pos = [];
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      opt[k] = opt[k] === undefined ? v : [].concat(opt[k], v);
    } else pos.push(a);
  }
  return { pos, opt };
}
