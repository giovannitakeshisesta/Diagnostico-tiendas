// PASO 2c (diagnóstico): revisa el CÓDIGO del tema publicado (leído por API, sin tocarlo).
// Son indicios: lo que está en el código puede no renderizarse (condiciones,
// apps, JS). Por eso casi todo sale como "pendiente_verificar" y se confirma
// con el HTML real.
// Port literal de referencia/auditoria-seo/scripts/analizar-tema.mjs.
//
// Uso suelto: node scripts/diagnostico/analizar-tema.mjs <carpeta del diagnóstico>
// Salida: <dir>/analisis/tema.hallazgos.json  +  <dir>/analisis/tema.inventario.json

import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { argumentos, guardarJSON, hallazgo, leerJSON } from './lib/comun.mjs';

export function analizarTema(dir) {
  const j = leerJSON(join(dir, 'datos', 'theme-files.json'));
  const H = [];
  const salida = join(dir, 'analisis', 'tema.hallazgos.json');

  if (!j?.data?.theme?.files?.nodes?.length) {
    H.push(hallazgo({
      id: 'tema.sin-datos', area: 'rastreo', fuente: 'tema', arreglo: 'externo', audiencia: 'interno', estado: 'pendiente_verificar',
      titulo: 'No se pudo leer el código del tema', severidad: 'info', impacto: 'bajo', esfuerzo: 'bajo',
      detalle: 'Falta el permiso read_themes o el export falló (ver datos/_export.json). La revisión técnica se basará solo en el HTML real.',
    }));
    guardarJSON(salida, { fuente: 'tema', generado: new Date().toISOString(), hallazgos: H });
    // DIAGNÓSTICO: el original hace process.exit(0) aquí; en una función se devuelve H (el fichero ya está escrito).
    return H;
  }

  const tema = j.tema || j.data.theme.name;
  const files = Object.fromEntries(j.data.theme.files.nodes.filter((f) => f.body?.content != null).map((f) => [f.filename, f.body.content]));
  const nombres = Object.keys(files);
  const buscar = (re, filtro = () => true) => nombres.filter((n) => filtro(n) && re.test(files[n]));
  const layout = files['layout/theme.liquid'] || '';
  const rec = (n, extra = {}) => ({ tipo: 'fichero', titulo: n, ...extra });

  // --- <head> del layout ------------------------------------------------------
  const head = (layout.match(/<head[\s\S]*?<\/head>/i) || [layout])[0];
  const snippetsHead = [...head.matchAll(/{%-?\s*(?:render|include)\s+['"]([^'"]+)['"]/g)].map((m) => `snippets/${m[1]}.liquid`);
  const headCompleto = head + snippetsHead.map((s) => files[s] || '').join('\n');
  const faltan = [];
  if (!/canonical_url/.test(headCompleto)) faltan.push('canonical (canonical_url)');
  if (!/<title/i.test(headCompleto)) faltan.push('<title>');
  if (!/page_description/.test(headCompleto)) faltan.push('meta description (page_description)');
  if (!/name=["']viewport/i.test(headCompleto)) faltan.push('meta viewport');
  if (!/content_for_header/.test(head)) faltan.push('content_for_header');
  if (!/<html[^>]+lang=/i.test(layout)) faltan.push('atributo lang en <html>');
  if (faltan.length) H.push(hallazgo({
    id: 'tema.head-incompleto', area: 'on-page', fuente: 'tema', arreglo: 'tema', audiencia: 'interno', estado: 'pendiente_verificar',
    titulo: 'Etiquetas básicas no encontradas en el <head> del tema', detalle: `No aparecen en layout/theme.liquid ni en sus snippets del head: ${faltan.join(', ')}.`,
    recomendacion: 'Confirmar en el HTML real; si faltan, añadirlas en el proyecto del tema.', severidad: 'alta', impacto: 'alto', esfuerzo: 'bajo',
    afectados: faltan.length, total: 6, recursos: [rec('layout/theme.liquid')],
  }));

  // --- robots: noindex por plantilla ------------------------------------------
  const noindex = buscar(/noindex/i, (n) => /^(layout|snippets|sections)\//.test(n));
  H.push(hallazgo({
    id: 'tema.noindex', area: 'rastreo', fuente: 'tema', arreglo: 'tema', audiencia: 'interno', estado: 'pendiente_verificar',
    titulo: noindex.length ? 'El tema aplica noindex en algunos casos' : 'El tema no aplica noindex en ninguna plantilla',
    detalle: noindex.length ? `Aparece "noindex" en: ${noindex.join(', ')}.` : 'Shopify ya bloquea /search y otros en robots.txt, pero no añade noindex a tags ni a paginaciones de filtros.',
    recomendacion: noindex.length ? 'Comprobar en el HTML real que solo afecta a lo que debe (búsqueda, tags, filtros) y nunca a productos/colecciones.' : 'Valorar noindex para páginas de tags (/collections/x/tag) si están generando URLs indexadas.',
    severidad: 'info', impacto: 'medio', esfuerzo: 'bajo', afectados: noindex.length, total: null, recursos: noindex.map((n) => rec(n)),
  }));

  // --- robots.txt personalizado ------------------------------------------------
  if (files['templates/robots.txt.liquid']) H.push(hallazgo({
    id: 'tema.robots-personalizado', area: 'rastreo', fuente: 'tema', arreglo: 'tema', audiencia: 'interno', estado: 'pendiente_verificar',
    titulo: 'robots.txt personalizado en el tema', detalle: 'Existe templates/robots.txt.liquid: las reglas por defecto de Shopify pueden estar modificadas.',
    recomendacion: 'Revisar el /robots.txt real (scripts/revisar-sitemap.mjs) y que no bloquee productos, colecciones ni recursos CSS/JS.',
    severidad: 'info', impacto: 'alto', esfuerzo: 'bajo', afectados: 1, total: 1, recursos: [rec('templates/robots.txt.liquid')],
    evidencia: files['templates/robots.txt.liquid'].slice(0, 1500),
  }));

  // --- datos estructurados -----------------------------------------------------
  const ldjson = buscar(/application\/ld\+json/i);
  const structured = buscar(/\|\s*structured_data/);
  const productoLD = ldjson.filter((n) => /"@type"\s*:\s*"Product"|'@type'\s*:\s*'Product'|ProductGroup/.test(files[n]));
  const fuentesProducto = [...new Set([...productoLD, ...structured.filter((n) => /product/.test(files[n]))])];
  H.push(hallazgo({
    id: 'tema.datos-estructurados', area: 'datos-estructurados', fuente: 'tema', arreglo: 'tema', audiencia: 'interno', estado: 'pendiente_verificar',
    titulo: 'Fuentes de datos estructurados en el tema',
    detalle: `JSON-LD escrito a mano en: ${ldjson.join(', ') || 'ninguno'}. Filtro structured_data de Shopify en: ${structured.join(', ') || 'ninguno'}. Fuentes de Product: ${fuentesProducto.length}.`,
    recomendacion: fuentesProducto.length > 1 ? 'Hay más de una fuente de Product en el tema: riesgo de schema duplicado. Confirmar en el HTML real y dejar una.' : 'Comparar con el HTML real: las apps de reseñas/SEO suelen añadir otro Product por su cuenta.',
    severidad: fuentesProducto.length > 1 ? 'media' : 'info', impacto: 'medio', esfuerzo: 'bajo',
    afectados: fuentesProducto.length, total: null, recursos: [...ldjson, ...structured].map((n) => rec(n)),
  }));

  // --- H1 ---------------------------------------------------------------------
  const conH1 = nombres.filter((n) => /^(sections|snippets|templates|blocks)\//.test(n)).map((n) => ({ n, c: (files[n].match(/<h1[\s>]/gi) || []).length })).filter((x) => x.c);
  const h1Logo = nombres.filter((n) => /header/.test(n) && /<h1[\s>]/i.test(files[n]));
  if (h1Logo.length) H.push(hallazgo({
    id: 'tema.h1-en-cabecera', area: 'on-page', fuente: 'tema', arreglo: 'tema', audiencia: 'interno', estado: 'pendiente_verificar',
    titulo: 'La cabecera usa <h1> (normalmente el logo)', detalle: `En ${h1Logo.join(', ')}. Si se pinta en todas las páginas, productos y colecciones acaban con dos H1.`,
    recomendacion: 'Limitar el H1 del logo a la home (condición template == "index") o cambiarlo por otra etiqueta.', severidad: 'media', impacto: 'medio', esfuerzo: 'bajo',
    afectados: h1Logo.length, total: null, recursos: h1Logo.map((n) => rec(n)),
  }));

  // --- imágenes ----------------------------------------------------------------
  const imgSinDim = nombres.filter((n) => /^(sections|snippets|blocks)\//.test(n)).map((n) => ({ n, c: [...files[n].matchAll(/<img\b(?![^>]*\bwidth=)[^>]*>/gi)].length })).filter((x) => x.c);
  if (imgSinDim.length) H.push(hallazgo({
    id: 'tema.img-sin-dimensiones', area: 'rendimiento', fuente: 'tema', arreglo: 'tema', audiencia: 'interno', estado: 'pendiente_verificar',
    titulo: '<img> escritas a mano sin width/height', detalle: `${imgSinDim.reduce((a, x) => a + x.c, 0)} etiquetas en ${imgSinDim.length} ficheros. Sin dimensiones el navegador no reserva hueco → CLS.`,
    recomendacion: 'Usar image_url + image_tag (pone width/height y srcset) o añadir width/height.', severidad: 'baja', impacto: 'medio', esfuerzo: 'bajo',
    afectados: imgSinDim.length, total: null, recursos: imgSinDim.map((x) => rec(x.n, { etiquetas: x.c })),
  }));
  const lazyHero = nombres.filter((n) => /^sections\/(image-banner|slideshow|hero|main-product|featured-product|banner)/.test(n) && /loading[:=]\s*['"]?lazy/i.test(files[n]) && !/section\.index|forloop\.first|lazy_load|fetchpriority/i.test(files[n]));
  if (lazyHero.length) H.push(hallazgo({
    id: 'tema.lazy-en-hero', area: 'rendimiento', fuente: 'tema', arreglo: 'tema', audiencia: 'interno', estado: 'pendiente_verificar',
    titulo: 'Posible lazy-loading en la imagen principal', detalle: `Secciones de cabecera/hero/producto con loading="lazy" sin condición de primera sección: ${lazyHero.join(', ')}.`,
    recomendacion: 'La imagen LCP nunca debe ser lazy: usar loading="eager" + fetchpriority="high" en la primera sección.', severidad: 'media', impacto: 'alto', esfuerzo: 'bajo',
    afectados: lazyHero.length, total: null, recursos: lazyHero.map((n) => rec(n)),
  }));

  // --- scripts -----------------------------------------------------------------
  const scriptsBloqueantes = [...head.matchAll(/<script\b[^>]*\bsrc=[^>]*>/gi)].map((m) => m[0]).filter((s) => !/\b(defer|async)\b|type=["']module/i.test(s));
  if (scriptsBloqueantes.length) H.push(hallazgo({
    id: 'tema.scripts-bloqueantes', area: 'rendimiento', fuente: 'tema', arreglo: 'tema', audiencia: 'interno', estado: 'pendiente_verificar',
    titulo: 'Scripts en el <head> sin defer/async', detalle: `${scriptsBloqueantes.length} scripts bloquean el pintado de la página.`,
    recomendacion: 'Añadir defer (o mover al final) salvo que sean imprescindibles antes del render.', severidad: 'media', impacto: 'alto', esfuerzo: 'bajo',
    afectados: scriptsBloqueantes.length, total: null, recursos: [rec('layout/theme.liquid')], evidencia: scriptsBloqueantes.slice(0, 10).join('\n'),
  }));
  const externos = new Map();
  for (const n of nombres.filter((x) => /^(layout|snippets|sections)\//.test(x))) {
    for (const m of files[n].matchAll(/<script\b[^>]*\bsrc=["'](https?:)?\/\/([^/"']+)/gi)) {
      if (/shopify|cdn\.shopify/.test(m[2])) continue;
      if (!externos.has(m[2])) externos.set(m[2], new Set());
      externos.get(m[2]).add(n);
    }
  }
  if (externos.size) H.push(hallazgo({
    id: 'tema.scripts-terceros', area: 'rendimiento', fuente: 'tema', arreglo: 'tema', audiencia: 'interno', estado: 'pendiente_verificar',
    titulo: 'Scripts de terceros escritos en el tema', detalle: `${externos.size} dominios externos cargados a mano (no por app embed): ${[...externos.keys()].join(', ')}.`,
    recomendacion: 'Comprobar si siguen en uso (restos de apps desinstaladas son muy habituales) y cargarlos con defer o solo en las plantillas necesarias.',
    severidad: 'media', impacto: 'medio', esfuerzo: 'bajo', afectados: externos.size, total: null,
    recursos: [...externos].map(([d, f]) => ({ tipo: 'dominio', titulo: d, ficheros: [...f] })),
  }));

  // --- apps activas (app embeds) ----------------------------------------------
  let apps = [];
  try {
    const sd = JSON.parse((files['config/settings_data.json'] || '{}').replace(/^\s*\/\*[\s\S]*?\*\//, ''));
    const bloques = sd?.current?.blocks || {};
    apps = Object.values(bloques).filter((b) => /shopify:\/\/apps\//.test(b.type || '')).map((b) => ({ app: (b.type.match(/apps\/([^/]+)/) || [])[1], activo: !b.disabled, tipo: b.type }));
  } catch { /* settings_data con formato inesperado */ }
  const activas = apps.filter((a) => a.activo);
  if (apps.length) H.push(hallazgo({
    id: 'tema.apps-embed', area: 'rendimiento', fuente: 'tema', arreglo: 'app', audiencia: activas.length >= 8 ? 'ambos' : 'interno',
    titulo: `${activas.length} apps inyectan código en todas las páginas (app embeds activos)`,
    detalle: `Activas: ${[...new Set(activas.map((a) => a.app))].join(', ') || 'ninguna'}. Desactivadas: ${[...new Set(apps.filter((a) => !a.activo).map((a) => a.app))].join(', ') || 'ninguna'}.`,
    recomendacion: 'Revisar con el cliente qué apps se usan de verdad; cada embed añade JS/CSS a cada visita. Desactivar las que no aporten.',
    severidad: activas.length >= 8 ? 'media' : 'info', impacto: 'medio', esfuerzo: 'bajo', afectados: activas.length, total: apps.length,
    recursos: apps.map((a) => ({ tipo: 'app', titulo: a.app, activo: a.activo })),
    cliente: activas.length >= 8 ? { titulo: 'Demasiadas aplicaciones cargando en la web', texto: `Hay ${activas.length} apps añadiendo código a cada página. Cada una resta velocidad; conviene quedarse solo con las imprescindibles.` } : null,
  }));

  // --- fuentes -----------------------------------------------------------------
  const fontFace = buscar(/font_face/);
  const sinSwap = fontFace.filter((n) => !/font_display:\s*['"](swap|optional|fallback)/.test(files[n]));
  if (sinSwap.length) H.push(hallazgo({
    id: 'tema.fuentes-sin-swap', area: 'rendimiento', fuente: 'tema', arreglo: 'tema', audiencia: 'interno', estado: 'pendiente_verificar',
    titulo: 'Tipografías sin font-display', detalle: `font_face sin font_display en: ${sinSwap.join(', ')}. El texto puede quedar invisible hasta que carga la fuente.`,
    recomendacion: "Usar font_face: font_display: 'swap' y precargar la fuente principal.", severidad: 'baja', impacto: 'medio', esfuerzo: 'bajo',
    afectados: sinSwap.length, total: fontFace.length, recursos: sinSwap.map((n) => rec(n)),
  }));

  guardarJSON(join(dir, 'analisis', 'tema.inventario.json'), {
    tema, ficheros: nombres.length, h1: conH1, jsonld: ldjson, structuredData: structured, apps, scriptsExternos: [...externos.keys()],
  });
  guardarJSON(salida, { fuente: 'tema', tema, generado: new Date().toISOString(), hallazgos: H });
  return H;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { pos } = argumentos();
  // DIAGNÓSTICO: sin carpetaAuditoria (no hay auditorias/<fecha>): la carpeta es obligatoria.
  if (!pos[0]) throw new Error('Uso: node scripts/diagnostico/analizar-tema.mjs <carpeta del diagnóstico>');
  const dir = resolve(pos[0]);
  const H = analizarTema(dir);
  console.log(`${H.length} hallazgos → ${join(dir, 'analisis', 'tema.hallazgos.json')}`);
}
