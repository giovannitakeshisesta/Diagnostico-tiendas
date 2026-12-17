// Registro de la web pública: graba cada respuesta una sola vez (foto/web/) y la reproduce después.
// Así el diagnóstico no vuelve a pedir nada a la tienda: lee lo grabado.
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { obtener } from './web.mjs';

// R1: la raíz con y sin barra final es la misma URL. Solo se toca la barra cuando la ruta es exactamente `/`.
export function claveUrl(url) {
  const m = String(url).match(/^(https?:\/\/[^/?#]+)\/$/i);
  return m ? m[1] : String(url);
}

// R2: nunca se guardan cookies (ni las que manda la tienda ni la del registro).
const PROHIBIDAS = new Set(['set-cookie', 'cookie']);
const limpiarCabeceras = (c = {}) => Object.fromEntries(Object.entries(c).filter(([k]) => !PROHIBIDAS.has(k.toLowerCase())));

/**
 * Registro que graba. La cookie de sesión (tienda con contraseña) vive en la propiedad `registro.cookie`:
 * se puede pasar al crearlo o fijar después (`registro.cookie = 'a=b'`) y se manda como cabecera Cookie.
 * `registro.conContraseña` se pone a true cuando la primera URL era la página de contraseña.
 * R12: la cookie solo viaja a peticiones y saltos de redirección del host de la tienda: el que se pasa en `host`
 * o, si no, el de la primera URL que recibe el registro (`registro.host`). Nunca sale hacia otros dominios (p. ej. shopify.com).
 * `registro.pausa` se puede cambiar sobre la marcha (ms de espera tras cada petición).
 */
export function crearRegistro({ fetch = globalThis.fetch, cookie = '', pausa = 300, esperar, host = null } = {}) {
  const entradas = new Map(); // clave → { respuesta }
  const registro = {
    cookie,
    host,
    pausa,
    conContraseña: false,
    entradas,
    // opts: { maxSaltos, headers, forzar }. `forzar` ignora lo ya grabado (p. ej. tras el login).
    // Una sola petición por URL: el registro pide y guarda SIEMPRE el cuerpo, aunque el llamante pida `cuerpo: false`
    // (se ignora): así una petición «ligera» no obliga a repetirla cuando otro paso necesita el HTML.
    async obtener(url, { cuerpo: _ignorado, forzar = false, headers = {}, ...resto } = {}) {
      const clave = claveUrl(url);
      const previa = entradas.get(clave);
      if (previa && !forzar) return previa.respuesta;
      if (!registro.host) { try { registro.host = new URL(url).host; } catch { /* URL no válida: obtener devolverá el error */ } }
      const r = await obtener(url, { ...resto, cuerpo: true, pausa: registro.pausa, fetch, headers, cookie: registro.cookie, hostCookie: registro.host, ...(esperar ? { esperar } : {}) });
      const respuesta = { ...r, ...(r.cabeceras ? { cabeceras: limpiarCabeceras(r.cabeceras) } : {}) };
      entradas.set(clave, { respuesta });
      return respuesta;
    },
    guardar(webDir) {
      mkdirSync(join(webDir, 'cuerpos'), { recursive: true });
      let n = 0;
      const respuestas = [];
      for (const { respuesta: r } of entradas.values()) {
        let cuerpo = null;
        if (r.html) {
          cuerpo = `cuerpos/${String(++n).padStart(3, '0')}.html`;
          writeFileSync(join(webDir, cuerpo), r.html);
        }
        respuestas.push({ url: r.url, final: r.final, estado: r.estado, cadena: r.cadena, cabeceras: limpiarCabeceras(r.cabeceras), error: r.error, cuerpo });
      }
      writeFileSync(join(webDir, 'respuestas.json'), JSON.stringify({ conContraseña: registro.conContraseña, respuestas }, null, 2));
    },
  };
  return registro;
}

/** Reproduce lo grabado por `guardar`: no hace red. */
export function cargarRegistro(webDir) {
  const { conContraseña = false, respuestas = [] } = JSON.parse(readFileSync(join(webDir, 'respuestas.json'), 'utf8'));
  const mapa = new Map(respuestas.map((r) => [claveUrl(r.url), r]));
  return {
    conContraseña,
    async obtener(url) {
      const r = mapa.get(claveUrl(url));
      if (!r) return { url, final: url, estado: 0, error: 'no descargada en la foto', cadena: [] };
      const { cuerpo, ...resto } = r;
      return { ...resto, html: cuerpo ? readFileSync(join(webDir, cuerpo), 'utf8') : '' };
    },
  };
}
