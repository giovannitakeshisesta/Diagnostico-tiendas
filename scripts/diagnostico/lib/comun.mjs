// Utilidades comunes del diagnóstico: copia literal de las funciones puras de
// referencia/auditoria-seo/scripts/lib.mjs (sin ejecutarQuery ni salir con process.exit).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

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

export function guardarJSON(ruta, obj) {
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, JSON.stringify(obj, null, 2), 'utf8');
}

export function leerJSON(ruta, porDefecto = null) {
  if (!existsSync(ruta)) return porDefecto;
  return JSON.parse(readFileSync(ruta, 'utf8'));
}

/** Devuelve los nodes de un export guardado en datos/, o []. */
export function nodosDe(dir, nombre) {
  const j = leerJSON(join(dir, 'datos', `${nombre}.json`));
  if (!j) return [];
  const c = buscarConexion(j.data);
  return c ? c.conexion.nodes : [];
}

/**
 * Producto publicado en la tienda online. Con la tienda cerrada con contraseña la API devuelve
 * `onlineStoreUrl` vacío aunque el producto esté publicado (comprobado en una tienda real):
 * entonces vale `publishedAt` (fecha de publicación en la tienda online).
 */
export function publicadoEnTienda(p) {
  return p?.status === 'ACTIVE' && !!(p.onlineStoreUrl || p.publishedAt);
}

// ----------------------------------------------------------- hallazgos --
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
