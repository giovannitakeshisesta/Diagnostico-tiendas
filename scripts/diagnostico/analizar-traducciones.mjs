// Revisión de traducciones, nivel INTERMEDIO (parte `traducciones`, spec 2026-12-17). Sin red: lee el
// resumen de translatableResources que bajó la foto y calcula, por idioma y tipo de recurso, qué parte del
// texto está traducida, qué traducciones se han quedado antiguas, si el SEO y las URLs (handles) están
// traducidos. No juzga la calidad de la traducción.
//
// Uso suelto: node scripts/diagnostico/analizar-traducciones.mjs <carpeta del diagnóstico>
// Entrada: datos/traducciones.json (y, si están, products/pages/articles para dejar fuera lo no publicado)
// Salida: <dir>/analisis/traducciones.hallazgos.json
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { argumentos, guardarJSON, hallazgo, leerJSON, nodosDe, publicadoEnTienda } from './lib/comun.mjs';

// Nombres para personas (informe interno).
export const NOMBRE_TIPO = {
  PRODUCT: 'Productos', COLLECTION: 'Colecciones', PAGE: 'Páginas', ARTICLE: 'Artículos', BLOG: 'Blogs',
  LINK: 'Menús', SHOP: 'Datos de la tienda', METAOBJECT: 'Metaobjetos',
  ONLINE_STORE_THEME_JSON_TEMPLATE: 'Textos de las plantillas del tema',
  ONLINE_STORE_THEME_SECTION_GROUP: 'Textos de cabecera y pie del tema',
};
// Tipos con URL propia: su handle es la URL del recurso en cada idioma.
export const CON_URL = ['PRODUCT', 'COLLECTION', 'PAGE', 'ARTICLE', 'BLOG'];
const SEO = ['meta_title', 'meta_description'];
const MAX_RECURSOS = 40;
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 100);

// Recursos que no se ven en la tienda (borradores, páginas ocultas): no cuentan.
function noPublicados(dir) {
  const fuera = new Set();
  for (const p of nodosDe(dir, 'products')) if (!publicadoEnTienda(p)) fuera.add(p.id);
  for (const p of nodosDe(dir, 'pages')) if (p.isPublished === false) fuera.add(p.id);
  for (const a of nodosDe(dir, 'articles')) if (a.isPublished === false) fuera.add(a.id);
  return fuera;
}

/**
 * Cuentas por idioma y tipo. `datos` es el contenido de traducciones.json.
 * Devuelve { [locale]: { [tipo]: { campos, traducidos, iguales, desactualizadas, seoFalta, urls, urlsSin, sinTraducir: [] } } }
 */
export function contarTraducciones(datos, { fuera = new Set() } = {}) {
  const res = {};
  for (const locale of datos?.locales || []) {
    res[locale] = {};
    for (const [tipo, recursos] of Object.entries(datos.tipos || {})) {
      const c = { recursos: 0, campos: 0, traducidos: 0, iguales: 0, desactualizadas: 0, seoFalta: 0, urls: 0, urlsSin: 0, sinTraducir: [], urlsSinTraducir: [], seoSinTraducir: [] };
      for (const r of recursos) {
        if (fuera.has(r.id)) continue;
        const trad = new Map((r.porIdioma?.[locale] || []).map((t) => [t.key, t]));
        const nombre = r.campos.find((f) => ['title', 'name'].includes(f.key))?.valor || r.id;
        const conTexto = r.campos.filter((f) => f.texto && f.key !== 'handle');
        if (!conTexto.length && !r.campos.some((f) => f.key === 'handle')) continue;
        c.recursos++;
        let faltan = 0;
        for (const f of conTexto) {
          c.campos++;
          const t = trad.get(f.key);
          if (t && !t.vacia) {
            c.traducidos++;
            if (t.igual) c.iguales++;
            if (t.desactualizada) c.desactualizadas++;
          } else {
            faltan++;
            if (SEO.includes(f.key)) c.seoFalta++;
          }
        }
        if (faltan) c.sinTraducir.push({ titulo: nombre, id: r.id, faltan, de: conTexto.length });
        if (SEO.some((k) => conTexto.some((f) => f.key === k) && !(trad.get(k) && !trad.get(k).vacia))) c.seoSinTraducir.push({ titulo: nombre, id: r.id });
        // URL: el handle traducido debe existir y ser distinto del original.
        const handle = r.campos.find((f) => f.key === 'handle');
        if (CON_URL.includes(tipo) && handle?.texto) {
          c.urls++;
          const t = trad.get('handle');
          if (!t || t.vacia || t.igual) {
            c.urlsSin++;
            c.urlsSinTraducir.push({ titulo: nombre, id: r.id, handle: handle.valor, traducido: t && !t.vacia ? t.valor : null });
          }
        }
      }
      if (c.recursos) res[locale][tipo] = c;
    }
  }
  return res;
}

export function analizarTraducciones(dir) {
  const H = [];
  const salida = join(dir, 'analisis', 'traducciones.hallazgos.json');
  const datos = leerJSON(join(dir, 'datos', 'traducciones.json'));
  const fin = () => { guardarJSON(salida, { fuente: 'admin', generado: new Date().toISOString(), hallazgos: H }); return H; };
  if (!datos?.locales?.length) return fin();

  const cuentas = contarTraducciones(datos, { fuera: noPublicados(dir) });
  const filas = [];
  for (const [locale, porTipo] of Object.entries(cuentas)) {
    const tot = Object.values(porTipo).reduce((a, c) => ({
      campos: a.campos + c.campos, traducidos: a.traducidos + c.traducidos, iguales: a.iguales + c.iguales,
      desactualizadas: a.desactualizadas + c.desactualizadas, seoFalta: a.seoFalta + c.seoFalta, urls: a.urls + c.urls, urlsSin: a.urlsSin + c.urlsSin,
    }), { campos: 0, traducidos: 0, iguales: 0, desactualizadas: 0, seoFalta: 0, urls: 0, urlsSin: 0 });
    const cobertura = pct(tot.traducidos, tot.campos);
    const porTipoTxt = Object.entries(porTipo).map(([t, c]) => `${NOMBRE_TIPO[t] || t}: ${pct(c.traducidos, c.campos)} %`).join(' · ');
    filas.push(`${locale}: ${cobertura} %`);
    const recursos = (lista) => Object.entries(porTipo).flatMap(([t, c]) => c[lista].map((r) => ({ tipo: NOMBRE_TIPO[t] || t, idioma: locale, ...r }))).slice(0, MAX_RECURSOS);

    if (tot.campos && cobertura < 100) {
      H.push(hallazgo({
        id: `idiomas.traducciones.cobertura.${locale}`, area: 'idiomas', fuente: 'admin', arreglo: 'admin',
        titulo: `Traducción a «${locale}» incompleta: ${cobertura} % de los textos`,
        detalle: `${tot.traducidos} de ${tot.campos} textos traducidos (${porTipoTxt}).` + (tot.iguales ? ` ${tot.iguales} traducciones son idénticas al original (pueden ser marcas o nombres propios).` : ''),
        recomendacion: 'Completar la traducción en Admin → Configuración → Idiomas (Translate & Adapt) empezando por productos, colecciones y menús. Lista de recursos en el detalle.',
        severidad: cobertura < 50 ? 'alta' : cobertura < 90 ? 'media' : 'baja', impacto: cobertura < 50 ? 'alto' : 'medio', esfuerzo: 'alto',
        afectados: tot.campos - tot.traducidos, total: tot.campos, recursos: recursos('sinTraducir'),
        cliente: { titulo: `La versión en «${locale}» está traducida al ${cobertura} %`, texto: 'Parte de los textos de la tienda (fichas, colecciones, menús…) no tiene traducción, así que en ese idioma se ven en el idioma principal o vacíos.' },
      }));
    }
    if (tot.desactualizadas) H.push(hallazgo({
      id: `idiomas.traducciones.desactualizadas.${locale}`, area: 'idiomas', fuente: 'admin', arreglo: 'admin', audiencia: 'interno',
      titulo: `${tot.desactualizadas} traducciones a «${locale}» desactualizadas`,
      detalle: 'El texto original cambió después de traducirlo: la traducción describe una versión anterior.',
      recomendacion: 'Revisarlas en Translate & Adapt (salen marcadas como desactualizadas).',
      severidad: 'baja', impacto: 'bajo', esfuerzo: 'medio', afectados: tot.desactualizadas, total: tot.traducidos,
    }));
    if (tot.seoFalta) H.push(hallazgo({
      id: `idiomas.traducciones.seo.${locale}`, area: 'idiomas', fuente: 'admin', arreglo: 'admin', audiencia: 'interno',
      titulo: `Títulos y descripciones SEO sin traducir a «${locale}»`,
      detalle: `${tot.seoFalta} títulos o metadescripciones SEO tienen texto en el idioma principal y no en «${locale}»: Google enseña el del idioma principal en los resultados de ese idioma.`,
      recomendacion: 'Traducir los campos SEO de cada recurso (en Translate & Adapt, apartado «SEO»).',
      severidad: 'media', impacto: 'medio', esfuerzo: 'medio', afectados: tot.seoFalta, recursos: recursos('seoSinTraducir'),
    }));
    if (tot.urlsSin) H.push(hallazgo({
      id: `idiomas.traducciones.urls.${locale}`, area: 'idiomas', fuente: 'admin', arreglo: 'admin',
      titulo: `URLs sin traducir en «${locale}»: ${tot.urlsSin} de ${tot.urls}`,
      detalle: `El handle (la parte final de la URL) de ${tot.urlsSin} de ${tot.urls} productos, colecciones, páginas, artículos o blogs es el mismo que en el idioma principal.`,
      recomendacion: 'Traducir el handle en Translate & Adapt (campo «URL y handle»). Shopify crea la redirección desde el antiguo; revisar que los enlaces internos no apunten a la versión vieja.',
      severidad: pct(tot.urlsSin, tot.urls) > 50 ? 'media' : 'baja', impacto: 'medio', esfuerzo: 'medio',
      afectados: tot.urlsSin, total: tot.urls, recursos: recursos('urlsSinTraducir'),
      cliente: { titulo: `Las direcciones web en «${locale}» siguen en el idioma principal`, texto: 'Las páginas en ese idioma usan direcciones con palabras del idioma principal. Traducirlas ayuda a aparecer en búsquedas hechas en ese idioma.' },
    }));
  }
  H.unshift(hallazgo({
    id: 'idiomas.traducciones.resumen', area: 'idiomas', fuente: 'admin', arreglo: 'admin', audiencia: 'interno', severidad: 'info', impacto: 'bajo', esfuerzo: 'bajo',
    titulo: `Traducciones del Admin: ${filas.join(' · ')}`,
    detalle: 'Cobertura de los textos con contenido (sin contar los borradores ni las páginas ocultas). Las URLs se cuentan aparte. No se revisa la calidad de la traducción ni los textos fijos del tema.',
    recomendacion: '', afectados: 0,
  }));
  return fin();
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { pos } = argumentos();
  if (!pos[0]) throw new Error('Uso: node scripts/diagnostico/analizar-traducciones.mjs <carpeta del diagnóstico>');
  const H = analizarTraducciones(resolve(pos[0]));
  console.log(`${H.length} hallazgos de traducciones`);
}
