// Descarga de la revisión de traducciones (nivel intermedio, parte `traducciones`). SOLO LECTURA.
// Recorre translatableResources por tipo de recurso y por idioma secundario publicado y guarda en
// foto/datos/traducciones.json un resumen compacto: por cada campo, si el original tiene texto y si la
// traducción existe, está vacía, es igual al original o está desactualizada. Los textos se recortan:
// el análisis no necesita el contenido entero y así el fichero no crece con el catálogo.
// Doc: https://shopify.dev/docs/api/admin-graphql/latest/queries/translatableResources
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Tipos revisados (TranslatableResourceType). Fuera: METAFIELD (obsoleto en la API), los textos fijos del
// tema (ONLINE_STORE_THEME_LOCALE_CONTENT), correos, pasarelas y planes de venta (spec 2026-12-17).
export const TIPOS = [
  'PRODUCT', 'COLLECTION', 'PAGE', 'ARTICLE', 'BLOG', 'LINK', 'SHOP', 'METAOBJECT',
  'ONLINE_STORE_THEME_JSON_TEMPLATE', 'ONLINE_STORE_THEME_SECTION_GROUP',
];
// Tipos de contenido que no son texto para traducir (enlaces, ficheros).
const NO_TEXTO = /URL|URI|FILE_REFERENCE/;
const RECORTE = 80;
const recorta = (v) => (v == null ? null : String(v).length > RECORTE ? String(v).slice(0, RECORTE) + '…' : String(v));

// Un recurso de la respuesta → { id, campos: [{ key, type, texto, valor }], porIdioma }.
function nuevoRecurso(nodo) {
  return {
    id: nodo.resourceId,
    // `valor` (recortado) solo de los campos que el análisis enseña: nombre del recurso y handle.
    campos: (nodo.translatableContent || []).map((c) => ({
      key: c.key, type: c.type,
      texto: !NO_TEXTO.test(c.type || '') && !!String(c.value ?? '').trim(),
      ...(['title', 'handle', 'name'].includes(c.key) ? { valor: recorta(c.value) } : {}),
    })),
    porIdioma: {},
  };
}

// Traducciones de un recurso a un idioma, comparadas con el original.
function resumenIdioma(nodo) {
  const original = new Map((nodo.translatableContent || []).map((c) => [c.key, c.value]));
  return (nodo.translations || []).map((t) => ({
    key: t.key,
    vacia: !String(t.value ?? '').trim(),
    igual: String(t.value ?? '').trim() === String(original.get(t.key) ?? '').trim(),
    desactualizada: !!t.outdated,
    ...(t.key === 'handle' ? { valor: recorta(t.value) } : {}),
  }));
}

/**
 * cli: el de cli.mjs (execute con variables). locales: idiomas secundarios publicados.
 * Devuelve la entrada de meta: { status, recursos, locales, mensaje? } y escribe datos/traducciones.json.
 */
export async function descargarTraducciones(cli, queryFile, datosDir, { locales, tipos = TIPOS }) {
  const salida = { locales, tipos: {} };
  const errores = [];
  let sinPermiso = false;
  for (const tipo of tipos) {
    const recursos = new Map();
    try {
      for (const locale of locales) {
        let cursor = null;
        do {
          const vars = { resourceType: tipo, locale, ...(cursor ? { cursor } : {}) };
          const conn = (await cli.execute(queryFile, vars))?.translatableResources;
          for (const nodo of conn?.nodes || []) {
            if (!recursos.has(nodo.resourceId)) recursos.set(nodo.resourceId, nuevoRecurso(nodo));
            recursos.get(nodo.resourceId).porIdioma[locale] = resumenIdioma(nodo);
          }
          cursor = conn?.pageInfo?.hasNextPage ? conn.pageInfo.endCursor : null;
        } while (cursor);
      }
      salida.tipos[tipo] = [...recursos.values()];
    } catch (e) {
      if (e.kind === 'sin_permiso') sinPermiso = true;
      errores.push(`${tipo}: ${e.message}`);
    }
  }
  writeFileSync(join(datosDir, 'traducciones.json'), JSON.stringify(salida, null, 2));
  const recursos = Object.values(salida.tipos).reduce((n, l) => n + l.length, 0);
  const status = sinPermiso && !recursos ? 'sin_permiso' : errores.length ? 'parcial' : 'ok';
  return { status, recursos, locales, ...(errores.length ? { mensaje: errores.join(' · ').slice(0, 500) } : {}) };
}
