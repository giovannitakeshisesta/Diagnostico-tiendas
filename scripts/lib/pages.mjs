// Descarga el HTML público de las URLs elegidas: una visita por página, a ritmo prudente.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { crearRegistro } from './registro-web.mjs';
import { extractLang, extractHeadings, extractSections, extractFilters } from './html.mjs';
import { analizarHTML } from './web.mjs';
import { textoPlano } from '../diagnostico/lib/comun.mjs';

const USER_AGENT = 'ficha-tienda/1.0';

// Estados de la visita web en los que la tienda no dejó pasar de la página de contraseña.
export const WEB_BLOQUEADA = ['bloqueada_por_contraseña', 'contraseña_incorrecta'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const safe = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x';

// Huella del texto visible: hasta 400 palabras distintas de 4+ letras, en minúsculas y en orden de aparición.
// Sirve para comparar dos versiones de idioma de la misma página sin guardar el texto.
export function huellaTexto(html) {
  const vistas = new Set();
  for (const p of textoPlano(String(html).replace(/<(header|footer|nav)\b[\s\S]*?<\/\1>/gi, ' ')).toLowerCase().match(/\p{L}{4,}/gu) || []) {
    vistas.add(p);
    if (vistas.size >= 400) break;
  }
  return [...vistas];
}

// Con `redirect: 'manual'` dentro de `obtener`, la página de contraseña se detecta por la URL final.
function isPasswordPage(res) {
  try {
    return res.estado === 401 || new URL(res.final).pathname.replace(/\/+$/, '').endsWith('/password');
  } catch {
    return res.estado === 401;
  }
}

// Entra por el formulario de contraseña de la tienda online y devuelve la cabecera Cookie.
async function login(fetch, anyUrl, password) {
  const origin = new URL(anyUrl).origin;
  const body = new URLSearchParams({ form_type: 'storefront_password', utf8: '✓', password }).toString();
  const res = await fetch(`${origin}/password`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const cookies = res.headers?.getSetCookie ? res.headers.getSetCookie() : [];
  return cookies.map((c) => c.split(';')[0]).join('; ');
}

/**
 * Comprobación previa (la usa `foto.mjs --estimar`): ¿la tienda online tiene contraseña y la dada entra?
 * Devuelve 'abierta' | 'falta' (tiene contraseña y no se ha dado) | 'correcta' | 'incorrecta' | 'error'.
 * No graba nada ni guarda la contraseña.
 */
export async function comprobarContraseña({ fetch = globalThis.fetch, url, password = null }) {
  try {
    const reg = crearRegistro({ fetch, pausa: 0 });
    const get = (u, opts = {}) => reg.obtener(u, { headers: { 'User-Agent': USER_AGENT }, ...opts });
    const res = await get(url);
    if (res.error) return 'error';
    if (!isPasswordPage(res)) return 'abierta';
    if (!password) return 'falta';
    const cookie = await login(fetch, url, password);
    if (!cookie) return 'incorrecta';
    reg.cookie = cookie;
    return isPasswordPage(await get(url, { forzar: true })) ? 'incorrecta' : 'correcta';
  } catch {
    return 'error';
  }
}

// password: contraseña de la tienda online (solo si la tienda está protegida). No se guarda en ningún sitio.
// registro (opcional): registro de la web (registro-web.mjs) por el que pasan las peticiones; si no se pasa, se crea uno
// interno con el `fetch` dado. El login POST va con `fetch` directo y su cookie se fija en `registro.cookie`.
export async function downloadPages(urls, htmlDir, { fetch = globalThis.fetch, delayMs = 1000, password = null, registro = null } = {}) {
  mkdirSync(htmlDir, { recursive: true });
  const pages = [];
  let status = 'ok';
  // pausa 0: el ritmo entre páginas ya lo marca delayMs.
  const reg = registro || crearRegistro({ fetch, pausa: 0 });
  const get = (url, opts = {}) => reg.obtener(url, { headers: { 'User-Agent': USER_AGENT }, ...opts });

  for (let i = 0; i < urls.length; i++) {
    const { url, kind, template, locale, par = null } = urls[i];
    if (i > 0 && delayMs) await sleep(delayMs);
    const entry = { url, finalUrl: null, httpStatus: null, file: null, kind, template, locale, ...(par ? { par } : {}), langFound: null, langMismatch: false };

    try {
      let res = await get(url);
      // El registro queda conContraseña si la primera URL era la página de contraseña (se entre o no después).
      if (i === 0 && isPasswordPage(res)) reg.conContraseña = true;
      if (i === 0 && isPasswordPage(res) && password) {
        const cookie = await login(fetch, url, password);
        if (cookie) {
          reg.cookie = cookie;
          res = await get(url, { forzar: true });
        }
      }
      if (res.error) {
        entry.error = res.error;
        pages.push(entry);
        continue;
      }
      entry.finalUrl = res.final || url;
      entry.httpStatus = res.estado;
      entry.cadena = res.cadena;
      entry.xRobots = res.cabeceras?.['x-robots-tag'] ?? null;
      if (i === 0 && isPasswordPage(res)) {
        // Con contraseña dada y aun así en /password: la contraseña no entra (distinto de no haberla dado).
        status = password ? 'contraseña_incorrecta' : 'bloqueada_por_contraseña';
        pages.push(entry);
        break;
      }
      const html = res.html;
      entry.file = `${safe(kind)}-${safe(template)}-${safe(locale)}.html`;
      writeFileSync(join(htmlDir, entry.file), html);
      entry.langFound = extractLang(html);
      // Se guardan ya extraídos: la auditoría lee el índice, no el HTML en crudo.
      entry.headings = extractHeadings(html);
      entry.sections = extractSections(html);
      entry.filters = extractFilters(html);
      // Para la revisión de idiomas: lo que Google lee de la página y una huella del texto visible.
      const a = analizarHTML(html, entry.finalUrl);
      entry.seo = { title: a.title, metaDescription: a.metaDescription, h1: a.h1, canonical: a.canonical, hreflang: a.hreflang };
      entry.palabras = huellaTexto(html);
      const want = String(locale).toLowerCase();
      entry.langMismatch = !!entry.langFound && !entry.langFound.toLowerCase().startsWith(want.split('-')[0]);
    } catch (e) {
      entry.error = e.message;
    }
    pages.push(entry);
  }

  writeFileSync(join(htmlDir, '_indice.json'), JSON.stringify(pages, null, 2));
  return { status, pages };
}
