// Utilidades para leer la web PÚBLICA de la tienda (lo que ve Google).
// Solo peticiones GET/HEAD a URLs públicas: nunca formularios, carrito ni login.

export const UA = 'Mozilla/5.0 (compatible; AuditoriaSEO/1.0; +https://developers.google.com/search)';
const esperarReal = (ms) => new Promise((r) => setTimeout(r, ms));

/** GET siguiendo redirecciones a mano para registrar la cadena completa. */
// DIAGNÓSTICO: `fetch`, `headers` y `esperar` inyectables (tests sin red ni esperas reales) y respuestas sin `headers` toleradas.
// R12: `cookie` solo se manda a peticiones (y saltos de redirección) cuyo host es `hostCookie`.
export async function obtener(url, { maxSaltos = 10, cuerpo = true, pausa = 300, fetch = globalThis.fetch, headers = {}, esperar = esperarReal, cookie = '', hostCookie = null } = {}) {
  const cadena = [];
  let actual = url;
  // Las cabeceras del llamante pisan a las de por defecto sin duplicarlas por mayúsculas (user-agent / User-Agent).
  const propias = new Set(Object.keys(headers).map((k) => k.toLowerCase()));
  const base = { 'user-agent': UA, accept: 'text/html,application/xml;q=0.9,*/*;q=0.8' };
  const cabecerasBase = { ...Object.fromEntries(Object.entries(base).filter(([k]) => !propias.has(k))), ...headers };
  const hostDe = (u) => { try { return new URL(u).host; } catch { return null; } };
  for (let i = 0; i <= maxSaltos; i++) {
    let r;
    try {
      const cabecerasPeticion = cookie && hostCookie && hostDe(actual) === hostCookie ? { ...cabecerasBase, Cookie: cookie } : cabecerasBase;
      r = await fetch(actual, { redirect: 'manual', headers: cabecerasPeticion, signal: AbortSignal.timeout(30000) });
    } catch (e) {
      return { url, final: actual, estado: 0, error: e.message, cadena };
    }
    if (r.status === 429) { await esperar(5000); i--; continue; }
    const location = r.headers?.get?.('location');
    if (r.status >= 300 && r.status < 400 && location) {
      const destino = new URL(location, actual).href;
      cadena.push({ desde: actual, estado: r.status, hacia: destino });
      actual = destino;
      continue;
    }
    const html = cuerpo ? await r.text() : '';
    await esperar(pausa);
    return { url, final: actual, estado: r.status, cadena, cabeceras: r.headers ? Object.fromEntries(r.headers) : {}, html };
  }
  return { url, final: actual, estado: 0, error: 'Demasiadas redirecciones (posible bucle)', cadena };
}

const attr = (tag, nombre) => (tag.match(new RegExp(`\\b${nombre}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')) || [])
  .slice(2).find((x) => x !== undefined);
const decode = (s = '') => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').trim();
const metas = (html) => [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
const links = (html) => [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);

/** Extrae del HTML todo lo que importa para SEO. */
export function analizarHTML(html, urlBase) {
  const head = (html.match(/<head[\s\S]*?<\/head>/i) || [''])[0];
  const meta = (n) => { const t = metas(html).find((m) => new RegExp(`(name|property)\\s*=\\s*["']${n}["']`, 'i').test(m)); return t ? decode(attr(t, 'content') || '') : null; };
  const canon = links(head).filter((l) => /rel\s*=\s*["']canonical/i.test(l)).map((l) => new URL(decode(attr(l, 'href') || ''), urlBase).href);
  const hreflang = links(head).filter((l) => /hreflang/i.test(l)).map((l) => ({ lang: attr(l, 'hreflang'), href: decode(attr(l, 'href') || '') }));
  const h1 = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => decode(m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')));
  const titulos = [...head.matchAll(/<title[^>]*>([\s\S]*?)<\/title>/gi)].map((m) => decode(m[1].replace(/\s+/g, ' ')));

  const jsonld = [];
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const j = JSON.parse(m[1].trim());
      const lista = (Array.isArray(j) ? j : [j]).flatMap((x) => (x['@graph'] ? x['@graph'] : [x]));
      for (const x of lista) jsonld.push({ tipo: [].concat(x['@type'] || '?').join(','), datos: x });
    } catch (e) {
      jsonld.push({ tipo: 'ERROR', error: `JSON-LD no válido: ${e.message}` });
    }
  }
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi)].map((m) => m[1]);
  let host = '';
  try { host = new URL(urlBase).host; } catch { /* */ }
  const terceros = [...new Set(scripts.map((s) => { try { return new URL(s, urlBase).host; } catch { return null; } })
    .filter((h) => h && h !== host && !/shopify|shopifycdn|shopifysvc/.test(h)))];

  return {
    title: titulos[0] ?? null, numTitles: titulos.length,
    metaDescription: meta('description'), robots: meta('robots'),
    canonical: canon[0] ?? null, numCanonical: canon.length,
    h1, hreflang, lang: attr((html.match(/<html\b[^>]*>/i) || [''])[0], 'lang') || null,
    og: { title: meta('og:title'), description: meta('og:description'), image: meta('og:image'), type: meta('og:type') },
    jsonld,
    imagenes: imgs.length,
    imagenesSinAlt: imgs.filter((t) => attr(t, 'alt') === undefined || !String(attr(t, 'alt')).trim()).length,
    primeraImagenLazy: imgs[0] ? /loading\s*=\s*["']?lazy/i.test(imgs[0]) : null,
    scripts: scripts.length, scriptsTerceros: terceros,
    contenidoMixto: [...html.matchAll(/\b(?:src|href)\s*=\s*["']http:\/\/[^"']+\.(?:js|css|png|jpe?g|gif|webp|svg)/gi)].length,
    pesoHTML: html.length,
    esPassword: /\/password\b/.test(urlBase) || /template-password|password-page/i.test(html),
  };
}

/** Devuelve todas las <loc> de un sitemap, recorriendo los índices anidados. */
// DIAGNÓSTICO: `obtener` inyectable para leer el sitemap a través del registro.
export async function leerSitemap(url, { max = 50000, visitados = new Set(), obtener: obt = obtener } = {}) {
  if (visitados.has(url)) return { urls: [], sitemaps: [] };
  visitados.add(url);
  const r = await obt(url);
  if (r.estado !== 200) return { urls: [], sitemaps: [{ url, estado: r.estado, error: r.error }] };
  const locs = [...r.html.matchAll(/<loc>\s*([\s\S]*?)\s*<\/loc>/gi)].map((m) => decode(m[1]));
  if (/<sitemapindex/i.test(r.html)) {
    const out = { urls: [], sitemaps: [{ url, estado: 200, hijos: locs.length }] };
    for (const hijo of locs) {
      if (out.urls.length >= max) break;
      const sub = await leerSitemap(hijo, { max: max - out.urls.length, visitados, obtener: obt });
      out.urls.push(...sub.urls);
      out.sitemaps.push(...sub.sitemaps);
    }
    return out;
  }
  return { urls: locs.slice(0, max), sitemaps: [{ url, estado: 200, urls: locs.length }] };
}
