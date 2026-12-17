// Revisión de idiomas, nivel BÁSICO (parte `idiomas`, spec 2026-12-17). Sin red: compara, en la web grabada
// por la foto, cada página de un idioma secundario con su par en el idioma principal.
//
// Uso suelto: node scripts/diagnostico/analizar-idiomas.mjs <carpeta del diagnóstico>
// Entrada: datos/paginas-html.json (índice de foto/html con `par`, `seo` y `palabras`) y datos/shop-locales.json
// Salida: <dir>/analisis/idiomas.hallazgos.json
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { argumentos, guardarJSON, hallazgo, leerJSON } from './lib/comun.mjs';

const UMBRAL_TEXTO = 0.7;     // parecido del texto visible (Jaccard de palabras) a partir del cual la página «sigue igual»
const UMBRAL_ENCABEZADOS = 0.8; // proporción de encabezados idénticos al par
const sinBarra = (u) => String(u || '').replace(/\/+$/, '');

// Parecido entre dos listas de palabras (0-1).
export function parecido(a = [], b = []) {
  const A = new Set(a), B = new Set(b);
  if (!A.size && !B.size) return 0;
  let comunes = 0;
  for (const x of A) if (B.has(x)) comunes++;
  return comunes / (A.size + B.size - comunes);
}

// Proporción de encabezados de `p` que están tal cual en `par` (solo con 3 o más).
function encabezadosIguales(p, par) {
  const textos = (p.headings || []).map((h) => String(h.text ?? h.texto ?? '').trim().toLowerCase()).filter(Boolean);
  if (textos.length < 3) return null;
  const delPar = new Set((par.headings || []).map((h) => String(h.text ?? h.texto ?? '').trim().toLowerCase()));
  return textos.filter((t) => delPar.has(t)).length / textos.length;
}

export function analizarIdiomas(dir) {
  const H = [];
  const salida = join(dir, 'analisis', 'idiomas.hallazgos.json');
  const locales = (leerJSON(join(dir, 'datos', 'shop-locales.json'))?.data?.shopLocales || []).filter((l) => l.published);
  const indice = leerJSON(join(dir, 'datos', 'paginas-html.json')) || [];
  if (locales.length <= 1) {
    guardarJSON(salida, { fuente: 'navegador', generado: new Date().toISOString(), hallazgos: H });
    return H;
  }
  const principal = locales.find((l) => l.primary)?.locale;
  const secundarios = locales.filter((l) => !l.primary).map((l) => l.locale);
  const porUrl = new Map(indice.filter((p) => !p.par).map((p) => [sinBarra(p.url), p]));
  const pares = indice.filter((p) => p.par);

  const sinTraducir = [], noResponde = [], langMal = [], hreflang = [];
  const recurso = (p, extra = {}) => ({ tipo: p.kind, idioma: p.locale, titulo: p.url, par: p.par, ...extra });
  for (const p of pares) {
    const par = porUrl.get(sinBarra(p.par));
    if (p.error || !p.httpStatus || p.httpStatus >= 400) { noResponde.push(recurso(p, { motivo: p.error || `responde ${p.httpStatus}` })); continue; }
    if (par?.finalUrl && sinBarra(p.finalUrl) === sinBarra(par.finalUrl)) { noResponde.push(recurso(p, { motivo: 'redirige a la versión del idioma principal' })); continue; }
    if (p.langMismatch) langMal.push(recurso(p, { lang: p.langFound }));
    if (par && !par.error) {
      const texto = parecido(p.palabras, par.palabras);
      const enc = encabezadosIguales(p, par);
      if (texto >= UMBRAL_TEXTO || (enc !== null && enc >= UMBRAL_ENCABEZADOS)) {
        sinTraducir.push(recurso(p, {
          parecido: Math.round(texto * 100) + ' %', encabezadosIguales: enc === null ? null : Math.round(enc * 100) + ' %',
          titleIgual: !!p.seo?.title && p.seo.title === par.seo?.title,
          metaIgual: !!p.seo?.metaDescription && p.seo.metaDescription === par.seo?.metaDescription,
        }));
      }
    }
    // hreflang: la página secundaria debe anunciar la principal, y la principal, cada idioma secundario.
    const langs = (x) => (x?.seo?.hreflang || []).map((h) => String(h.lang || '').toLowerCase());
    const tiene = (lista, loc) => lista.some((l) => l === loc.toLowerCase() || l.startsWith(loc.toLowerCase() + '-'));
    const faltan = [];
    if (!tiene(langs(p), principal)) faltan.push(`${p.locale} no enlaza a ${principal}`);
    if (par && !tiene(langs(par), p.locale)) faltan.push(`${principal} no enlaza a ${p.locale}`);
    if (!langs(p).includes('x-default')) faltan.push('sin x-default');
    if (faltan.length) hreflang.push(recurso(p, { faltan }));
  }

  const total = pares.length;
  const nombres = secundarios.join(', ');
  H.push(hallazgo({
    id: 'idiomas.web.resumen', area: 'idiomas', fuente: 'navegador', arreglo: 'admin', audiencia: 'interno', severidad: 'info', impacto: 'bajo', esfuerzo: 'bajo',
    titulo: `Idiomas: ${locales.length} publicados, ${total} páginas comparadas`,
    detalle: `Principal: ${principal}. Secundarios: ${nombres}. En cada idioma se compara home, una colección, dos productos, una página y un artículo con su versión en el idioma principal.`,
    recomendacion: 'Para saber qué campos concretos faltan por traducir, marcar la revisión intermedia (permiso read_translations).',
    afectados: 0, total,
  }));
  if (sinTraducir.length) H.push(hallazgo({
    id: 'idiomas.web.sin-traducir', area: 'idiomas', fuente: 'navegador', arreglo: 'admin',
    titulo: 'Páginas de otro idioma con el contenido del idioma principal',
    detalle: `${sinTraducir.length} de ${total} páginas en ${nombres} tienen casi el mismo texto o los mismos encabezados que su versión en ${principal}: están sin traducir.`,
    recomendacion: 'Traducir el contenido (Admin → Configuración → Idiomas, o la app Translate & Adapt) o despublicar el idioma hasta tenerlo.',
    severidad: sinTraducir.length / total > 0.5 ? 'alta' : 'media', impacto: 'alto', esfuerzo: 'alto',
    afectados: sinTraducir.length, total, recursos: sinTraducir,
    cliente: { titulo: 'Hay versiones de idioma sin traducir', texto: 'La tienda anuncia otros idiomas, pero algunas de sus páginas siguen en el idioma principal. Google puede tratarlas como copias y el visitante extranjero no las entiende.' },
  }));
  if (noResponde.length) H.push(hallazgo({
    id: 'idiomas.web.no-responde', area: 'idiomas', fuente: 'navegador', arreglo: 'configuracion',
    titulo: 'Versiones de idioma que no responden o vuelven al idioma principal',
    detalle: `${noResponde.length} de ${total} páginas en ${nombres} dan error o redirigen a la versión en ${principal}.`,
    recomendacion: 'Revisar en Configuración → Mercados / Dominios que cada idioma tiene su URL raíz y está publicado.',
    severidad: 'alta', impacto: 'alto', esfuerzo: 'bajo', afectados: noResponde.length, total, recursos: noResponde,
    cliente: { titulo: 'Algunas versiones de idioma no funcionan', texto: 'Al pedir ciertas páginas en otro idioma, la tienda da error o devuelve la versión del idioma principal.' },
  }));
  if (langMal.length) H.push(hallazgo({
    id: 'idiomas.web.lang', area: 'idiomas', fuente: 'navegador', arreglo: 'tema', audiencia: 'interno',
    titulo: 'El atributo lang no corresponde al idioma de la URL', detalle: `${langMal.length} de ${total} páginas.`,
    recomendacion: 'El layout debe usar <html lang="{{ request.locale.iso_code }}">.', severidad: 'media', impacto: 'medio', esfuerzo: 'bajo',
    afectados: langMal.length, total, recursos: langMal,
  }));
  if (hreflang.length) H.push(hallazgo({
    id: 'idiomas.web.hreflang', area: 'idiomas', fuente: 'navegador', arreglo: 'tema', audiencia: 'interno',
    titulo: 'hreflang incompleto entre versiones de idioma',
    detalle: `${hreflang.length} de ${total} pares sin enlace hreflang recíproco o sin x-default. Google lo usa para enseñar a cada usuario su idioma.`,
    recomendacion: 'Shopify lo genera solo en el <head> si el tema imprime {{ content_for_header }} y los idiomas están publicados: revisar el layout o la app de idiomas.',
    severidad: 'media', impacto: 'medio', esfuerzo: 'bajo', afectados: hreflang.length, total, recursos: hreflang,
  }));

  guardarJSON(salida, { fuente: 'navegador', generado: new Date().toISOString(), hallazgos: H });
  return H;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { pos } = argumentos();
  if (!pos[0]) throw new Error('Uso: node scripts/diagnostico/analizar-idiomas.mjs <carpeta del diagnóstico>');
  const H = analizarIdiomas(resolve(pos[0]));
  console.log(`${H.length} hallazgos de idiomas`);
}
