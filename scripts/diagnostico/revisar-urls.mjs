// PASO 3b (diagnóstico): lo que Google ve de verdad. Descarga el HTML real de una muestra de
// URLs por tipo de página y lo cruza con el Admin (precio, stock, title...).
// Port literal de referencia/auditoria-seo/scripts/revisar-urls.mjs.
//
// Uso suelto:
//   node scripts/diagnostico/revisar-urls.mjs <carpeta del diagnóstico>
//   node scripts/diagnostico/revisar-urls.mjs <carpeta> --url https://... --url https://...
//   node scripts/diagnostico/revisar-urls.mjs <carpeta> --productos 5
// Salida: <dir>/analisis/urls.hallazgos.json  +  <dir>/analisis/urls.detalle.json
//
// Es el HTML SIN ejecutar JavaScript (lo primero que lee Google). Lo que solo
// pinta JS (reseñas, widgets) se comprueba en Chrome.

import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { argumentos, guardarJSON, hallazgo, leerJSON, nodosDe, publicadoEnTienda, textoPlano } from './lib/comun.mjs';
import { analizarHTML, obtener as obtenerReal } from '../lib/web.mjs';

// Frases típicas del texto de relleno «Lorem ipsum».
export const RELLENO = /\blorem ipsum\b|\bdolor sit amet\b|\bconsectetur adipiscing\b|\bsed do eiusmod\b|\but enim ad minim\b|\bduis aute irure\b/i;

// DIAGNÓSTICO: la selección de la muestra (líneas 22-48 del original) pasa a función exportada para poder probarla.
export function muestraUrls(dir, { productos: nProductos = 5, urls = [], conContraseña = false } = {}) {
  const shop = leerJSON(join(dir, 'datos', 'shop.json'))?.data?.shop;
  // DIAGNÓSTICO: salir() pasa a throw.
  if (!shop?.primaryDomain?.url) throw new Error('Falta datos/shop.json: el diagnóstico aún no ha descargado los datos de la tienda');
  const base = shop.primaryDomain.url.replace(/\/$/, '');

  // DIAGNÓSTICO: con contraseña la tienda no publica onlineStoreUrl; con `conContraseña` entran también los productos ACTIVE sin ella.
  const productos = nodosDe(dir, 'products').filter((p) => p.status === 'ACTIVE' && (publicadoEnTienda(p) || conContraseña));
  const colecciones = nodosDe(dir, 'collections').filter((c) => (c.productsCount?.count ?? 0) > 0);
  const paginas = nodosDe(dir, 'pages').filter((p) => p.isPublished);
  const articulos = nodosDe(dir, 'articles').filter((a) => a.isPublished);
  const nProd = Number(nProductos);
  const repartir = (lista, n) => (lista.length <= n ? lista : Array.from({ length: n }, (_, i) => lista[Math.floor((i * lista.length) / n)]));

  let muestra = [];
  if (urls.length) { // DIAGNÓSTICO: `urls` por parámetro (el original leía --url).
    muestra = [].concat(urls).map((u) => ({ tipo: 'manual', url: u }));
  } else {
    muestra.push({ tipo: 'home', url: `${base}/` });
    repartir(colecciones.sort((a, b) => (b.productsCount?.count ?? 0) - (a.productsCount?.count ?? 0)), 3)
      .forEach((c) => muestra.push({ tipo: 'coleccion', url: `${base}/collections/${c.handle}`, ref: c }));
    repartir(productos, nProd).forEach((p) => muestra.push({ tipo: 'producto', url: `${base}/products/${p.handle}`, ref: p }));
    const pc = productos.find((p) => p.collections?.nodes?.length);
    if (pc) muestra.push({ tipo: 'producto-en-coleccion', url: `${base}/collections/${pc.collections.nodes[0].handle}/products/${pc.handle}`, ref: pc });
    if (colecciones[0]) muestra.push({ tipo: 'coleccion-paginada', url: `${base}/collections/${colecciones[0].handle}?page=2` });
    repartir(paginas, 2).forEach((p) => muestra.push({ tipo: 'pagina', url: `${base}/pages/${p.handle}`, ref: p }));
    repartir(articulos, 2).forEach((a) => muestra.push({ tipo: 'articulo', url: `${base}/blogs/${a.blog?.handle}/${a.handle}`, ref: a }));
    if (articulos[0]) muestra.push({ tipo: 'blog', url: `${base}/blogs/${articulos[0].blog?.handle}` });
    muestra.push({ tipo: 'todos-los-productos', url: `${base}/collections/all` });
    muestra.push({ tipo: 'busqueda', url: `${base}/search?q=a` });
    muestra.push({ tipo: '404', url: `${base}/pagina-que-no-existe-auditoria-seo` });
  }
  return muestra;
}

// DIAGNÓSTICO: función async con `obtener` inyectado en vez de script de nivel superior.
export async function revisarUrls(dir, { obtener = obtenerReal, productos, urls = [], conContraseña = false } = {}) {
  const base = leerJSON(join(dir, 'datos', 'shop.json'))?.data?.shop?.primaryDomain?.url?.replace(/\/$/, '');
  const muestra = muestraUrls(dir, { productos, urls, conContraseña });
  // --- descarga y análisis ---------------------------------------------------------
  const detalle = [];
  for (const m of muestra) {
    // DIAGNÓSTICO: se quita el process.stdout.write de progreso (el original imprimía cada URL).
    const r = await obtener(m.url);
    const a = r.html ? analizarHTML(r.html, r.final) : null;
    detalle.push({ ...m, ref: m.ref ? { id: m.ref.id, handle: m.ref.handle, title: m.ref.title } : undefined, estado: r.estado, final: r.final, cadena: r.cadena, xRobots: r.cabeceras?.['x-robots-tag'] || null, error: r.error, seo: a });
    m.r = r; m.a = a;
  }
  guardarJSON(join(dir, 'analisis', 'urls.detalle.json'), { base, generado: new Date().toISOString(), urls: detalle });

  // --- hallazgos ---------------------------------------------------------------------
  const H = [];
  const agrupa = (id, filtro, { extra, ...datos }) => {
    const afect = muestra.filter((m) => m.a && filtro(m));
    if (afect.length) H.push(hallazgo({ id, fuente: 'navegador', afectados: afect.length, total: muestra.filter((m) => m.a).length, recursos: afect.map((m) => ({ tipo: m.tipo, titulo: m.url, ...(extra ? extra(m) : {}) })), ...datos }));
  };
  const indexables = (m) => !['busqueda', '404', 'coleccion-paginada', 'todos-los-productos'].includes(m.tipo);
  const noindex = (m) => /noindex/i.test(m.a?.robots || '') || /noindex/i.test(m.r?.cabeceras?.['x-robots-tag'] || '');

  agrupa('web.sin-title', (m) => indexables(m) && !m.a.title, {
    area: 'on-page', arreglo: 'tema', titulo: 'Páginas sin <title>', severidad: 'critica', impacto: 'alto', esfuerzo: 'bajo',
    detalle: 'El HTML real no tiene etiqueta title.', recomendacion: 'Revisar layout/theme.liquid.',
    cliente: { titulo: 'Páginas sin título para Google', texto: 'Algunas páginas no le dicen a Google cómo se llaman.' },
  });
  agrupa('web.sin-meta', (m) => indexables(m) && !m.a.metaDescription, {
    area: 'on-page', arreglo: 'tema', audiencia: 'interno', titulo: 'Páginas sin meta description en el HTML', severidad: 'media', impacto: 'medio', esfuerzo: 'bajo',
    detalle: 'El HTML real no lleva meta description (ni siquiera la automática de Shopify): suele ser el tema.', recomendacion: 'Comprobar que el layout imprime page_description.',
  });
  agrupa('web.h1', (m) => indexables(m) && m.a.h1.length !== 1, {
    area: 'on-page', arreglo: 'tema', audiencia: 'interno', titulo: 'Páginas sin H1 o con varios H1', severidad: 'media', impacto: 'medio', esfuerzo: 'bajo',
    detalle: 'Lo recomendable es un único H1 que describa la página.', recomendacion: 'Ajustar la sección/plantilla correspondiente en el tema.',
    extra: (m) => ({ h1: m.a.h1 }),
  });
  agrupa('web.noindex-importante', (m) => indexables(m) && noindex(m), {
    area: 'rastreo', arreglo: 'tema', titulo: 'Páginas importantes marcadas como noindex', severidad: 'critica', impacto: 'alto', esfuerzo: 'bajo',
    detalle: 'Google no las indexará.', recomendacion: 'Quitar el noindex (tema, app de SEO o seo.hidden en el Admin).',
    cliente: { titulo: 'Páginas ocultas a Google por error', texto: 'Algunas páginas importantes le dicen a Google que no las muestre.' },
  });
  agrupa('web.busqueda-indexable', (m) => m.tipo === 'busqueda' && !noindex(m), {
    area: 'rastreo', arreglo: 'tema', audiencia: 'interno', titulo: 'La búsqueda interna no lleva noindex', severidad: 'baja', impacto: 'bajo', esfuerzo: 'bajo',
    detalle: 'Shopify la bloquea en robots.txt, pero sin noindex puede indexarse si recibe enlaces.', recomendacion: 'Añadir noindex en la plantilla search.',
  });
  agrupa('web.canonical', (m) => indexables(m) && m.tipo !== 'producto-en-coleccion' && m.a.canonical && m.a.canonical.replace(/\/$/, '') !== m.r.final.split('?')[0].replace(/\/$/, ''), {
    area: 'rastreo', arreglo: 'tema', audiencia: 'interno', titulo: 'Canonical que apunta a otra URL', severidad: 'alta', impacto: 'alto', esfuerzo: 'bajo',
    detalle: 'La URL se declara copia de otra: Google indexará la otra.', recomendacion: 'Revisar la etiqueta canonical del tema o de la app de SEO.', extra: (m) => ({ canonical: m.a.canonical }),
  });
  agrupa('web.sin-canonical', (m) => indexables(m) && !m.a.canonical, {
    area: 'rastreo', arreglo: 'tema', audiencia: 'interno', titulo: 'Páginas sin canonical', severidad: 'media', impacto: 'medio', esfuerzo: 'bajo',
    detalle: 'Sin canonical, Google decide qué versión indexar (parámetros, mayúsculas, colecciones).', recomendacion: 'Añadir <link rel="canonical" href="{{ canonical_url }}"> en el layout.',
  });
  agrupa('web.canonical-producto-coleccion', (m) => m.tipo === 'producto-en-coleccion' && (!/\/products\//.test(m.a.canonical || '') || /\/collections\/[^/]+\/products\//.test(m.a.canonical || '')), {
    area: 'rastreo', arreglo: 'tema', audiencia: 'interno', titulo: 'Producto dentro de colección sin canonical a /products/', severidad: 'alta', impacto: 'alto', esfuerzo: 'bajo',
    detalle: 'Las URLs /collections/x/products/y deben declarar canonical a /products/y; si no, se crean duplicados.', recomendacion: 'Usar canonical_url en el layout y enlazar productos con product.url (no within: collection).', extra: (m) => ({ canonical: m.a.canonical }),
  });
  agrupa('web.404-falso', (m) => m.tipo === '404' && m.r.estado === 200, {
    area: 'rastreo', arreglo: 'tema', titulo: 'Las páginas que no existen responden 200 (soft 404)', severidad: 'alta', impacto: 'alto', esfuerzo: 'medio',
    detalle: 'Una URL inventada devuelve 200 en vez de 404.', recomendacion: 'Revisar apps de redirección/404 y la plantilla 404.',
  });
  agrupa('web.cadena-redirecciones', (m) => m.r.cadena.length > 1, {
    area: 'rastreo', arreglo: 'admin', audiencia: 'interno', titulo: 'URLs con varias redirecciones seguidas', severidad: 'media', impacto: 'medio', esfuerzo: 'bajo',
    detalle: 'Cada salto suma tiempo y pierde señal.', recomendacion: 'Redirigir directamente al destino final.', extra: (m) => ({ cadena: m.r.cadena.map((c) => `${c.estado} ${c.hacia}`) }),
  });
  agrupa('web.contenido-mixto', (m) => m.a.contenidoMixto > 0, {
    area: 'seguridad', arreglo: 'tema', audiencia: 'interno', titulo: 'Recursos cargados por http:// (contenido mixto)', severidad: 'media', impacto: 'medio', esfuerzo: 'bajo',
    detalle: 'El navegador los bloquea o avisa de página no segura.', recomendacion: 'Cambiar a https:// o a rutas relativas.', extra: (m) => ({ recursos: m.a.contenidoMixto }),
  });
  agrupa('web.lazy-primera-imagen', (m) => ['home', 'producto', 'coleccion'].includes(m.tipo) && m.a.primeraImagenLazy, {
    area: 'rendimiento', arreglo: 'tema', audiencia: 'interno', estado: 'pendiente_verificar', titulo: 'La primera imagen de la página es lazy', severidad: 'media', impacto: 'alto', esfuerzo: 'bajo',
    detalle: 'Si esa imagen es la del LCP, el lazy-loading retrasa la carga. Cruzar con rendimiento.elementos-lcp.', recomendacion: 'loading="eager" + fetchpriority="high" en la imagen principal.',
  });
  agrupa('web.imagenes-sin-alt', (m) => m.a.imagenes > 0 && m.a.imagenesSinAlt / m.a.imagenes > 0.3, {
    area: 'on-page', arreglo: 'tema', audiencia: 'interno', titulo: 'Más del 30 % de imágenes sin alt en el HTML', severidad: 'baja', impacto: 'bajo', esfuerzo: 'medio',
    detalle: 'Incluye imágenes decorativas del tema (que pueden llevar alt vacío a propósito).', recomendacion: 'Revisar las de contenido: producto, colección, banners con texto.', extra: (m) => ({ sinAlt: m.a.imagenesSinAlt, total: m.a.imagenes }),
  });
  agrupa('web.jsonld-invalido', (m) => m.a.jsonld.some((j) => j.tipo === 'ERROR'), {
    area: 'datos-estructurados', arreglo: 'tema', audiencia: 'interno', titulo: 'JSON-LD con errores de sintaxis', severidad: 'alta', impacto: 'alto', esfuerzo: 'bajo',
    detalle: 'Google ignora el bloque entero.', recomendacion: 'Localizar el snippet/app y corregir (comas, comillas, valores Liquid sin | json).', extra: (m) => ({ errores: m.a.jsonld.filter((j) => j.tipo === 'ERROR').map((j) => j.error) }),
  });

  // DIAGNÓSTICO: texto de relleno (Lorem ipsum) visible o en los datos estructurados: plantillas con contenido de ejemplo.
  const relleno = (m) => {
    const visible = (textoPlano(m.r.html || '').match(RELLENO) || [])[0];
    const enSchema = m.a.jsonld.some((j) => RELLENO.test(JSON.stringify(j.datos || '')));
    return visible || enSchema ? { muestra: visible || null, enDatosEstructurados: enSchema } : null;
  };
  agrupa('web.texto-relleno', (m) => relleno(m), {
    area: 'contenido', arreglo: 'tema', titulo: 'Texto de relleno (Lorem ipsum) en páginas publicadas', severidad: 'alta', impacto: 'alto', esfuerzo: 'bajo',
    detalle: 'El HTML real contiene texto de ejemplo en latín. Si está en los datos estructurados (p. ej. FAQPage), Google también lo lee.',
    recomendacion: 'Localizar la sección o el bloque (suele ser una plantilla del tema con contenido de ejemplo) y escribir el texto real o quitarlo.',
    extra: (m) => relleno(m),
    cliente: { titulo: 'Hay textos de prueba en la web', texto: 'Algunas páginas muestran un texto de relleno en latín, visible para los clientes y para Google. Da imagen de web sin terminar.' },
  });

  const tipos = (m, t) => m.a.jsonld.filter((j) => j.tipo.split(',').includes(t));
  agrupa('web.producto-sin-schema', (m) => m.tipo === 'producto' && !tipos(m, 'Product').length && !tipos(m, 'ProductGroup').length, {
    area: 'datos-estructurados', arreglo: 'tema', titulo: 'Fichas de producto sin datos estructurados de Product (en el HTML)', severidad: 'alta', impacto: 'alto', esfuerzo: 'bajo',
    detalle: 'Sin schema Product no hay precio/stock/estrellas en Google. Si lo añade una app por JS, comprobar en Chrome o Rich Results Test.', recomendacion: 'Añadir {{ product | structured_data }} o el snippet JSON-LD en la sección de producto.', estado: 'pendiente_verificar',
    cliente: { titulo: 'Los productos no muestran precio ni estrellas en Google', texto: 'Falta la información estructurada que Google usa para enseñar precio, disponibilidad y valoraciones en los resultados.' },
  });
  agrupa('web.producto-schema-duplicado', (m) => m.tipo === 'producto' && tipos(m, 'Product').length + tipos(m, 'ProductGroup').length > 1, {
    area: 'datos-estructurados', arreglo: 'tema', audiencia: 'interno', titulo: 'Schema Product duplicado', severidad: 'media', impacto: 'medio', esfuerzo: 'bajo',
    detalle: 'Varios bloques Product en la misma página (tema + app de reseñas/SEO, normalmente) con datos que pueden contradecirse.', recomendacion: 'Dejar una sola fuente (ver tema.datos-estructurados).', extra: (m) => ({ bloques: tipos(m, 'Product').length + tipos(m, 'ProductGroup').length }),
  });
  agrupa('web.sin-breadcrumb', (m) => ['producto', 'coleccion'].includes(m.tipo) && !tipos(m, 'BreadcrumbList').length, {
    area: 'datos-estructurados', arreglo: 'tema', audiencia: 'interno', titulo: 'Sin BreadcrumbList en productos/colecciones', severidad: 'baja', impacto: 'bajo', esfuerzo: 'bajo',
    detalle: 'Las migas en el resultado de Google mejoran el CTR y la comprensión de la estructura.', recomendacion: 'Añadir migas de pan con marcado BreadcrumbList.',
  });
  agrupa('web.home-sin-organization', (m) => m.tipo === 'home' && !tipos(m, 'Organization').length && !tipos(m, 'OnlineStore').length, {
    area: 'datos-estructurados', arreglo: 'tema', audiencia: 'interno', titulo: 'La home no declara Organization', severidad: 'baja', impacto: 'bajo', esfuerzo: 'bajo',
    detalle: 'Ayuda a Google y a los asistentes de IA a entender la marca (logo, redes, contacto).', recomendacion: 'Añadir JSON-LD Organization (+ WebSite) en la home.',
  });

  // Coherencia schema ↔ Admin (precio y disponibilidad)
  const incoherentes = [];
  for (const m of muestra.filter((x) => x.tipo === 'producto' && x.a && x.ref)) {
    const prod = [...tipos(m, 'Product'), ...tipos(m, 'ProductGroup')][0]?.datos;
    if (!prod) continue;
    const ofertas = [].concat(prod.offers || [], ...(prod.hasVariant || []).map((v) => v.offers || [])).flatMap((o) => (o.offers ? [].concat(o.offers) : [o]));
    const precios = ofertas.map((o) => Number(o.price ?? o.lowPrice)).filter((x) => !Number.isNaN(x));
    const preciosAdmin = (m.ref.variants?.nodes || []).map((v) => Number(v.price));
    const disponibleSchema = ofertas.some((o) => /InStock|PreOrder|BackOrder|LimitedAvailability/i.test(o.availability || ''));
    const disponibleAdmin = (m.ref.variants?.nodes || []).some((v) => v.availableForSale);
    const problemas = [];
    if (precios.length && preciosAdmin.length && !precios.some((p) => preciosAdmin.some((a) => Math.abs(a - p) < 0.01))) problemas.push(`precio schema ${precios.join('/')} ≠ Admin ${preciosAdmin.join('/')}`);
    if (ofertas.length && disponibleSchema !== disponibleAdmin) problemas.push(`disponibilidad schema ${disponibleSchema ? 'en stock' : 'agotado'} ≠ Admin ${disponibleAdmin ? 'en stock' : 'agotado'}`);
    if (!prod.brand) problemas.push('sin brand');
    if (!prod.image) problemas.push('sin image');
    // El GTIN puede ir en el producto, en las ofertas o, con ProductGroup, en cada variante (hasVariant).
    const conGtin = (x) => !!(x && (x.gtin || x.gtin13 || x.gtin12 || x.gtin8 || x.gtin14));
    if (!(conGtin(prod) || ofertas.some(conGtin) || (prod.hasVariant || []).some(conGtin)) && (m.ref.variants?.nodes || []).some((v) => v.barcodes?.nodes?.length)) problemas.push('el Admin tiene código de barras pero el schema no lo publica (gtin)');
    if (problemas.length) incoherentes.push({ tipo: 'producto', titulo: m.url, problemas });
  }
  if (incoherentes.length) H.push(hallazgo({
    id: 'web.schema-incoherente', area: 'datos-estructurados', fuente: 'navegador', arreglo: 'tema', audiencia: 'interno',
    titulo: 'Datos estructurados de producto incompletos o distintos al Admin',
    detalle: 'Google puede retirar los resultados enriquecidos (y Merchant Center rechazar productos) si precio o stock del schema no coinciden con la página.',
    recomendacion: 'Corregir el snippet JSON-LD del tema para usar los datos reales de la variante seleccionada.',
    severidad: incoherentes.some((x) => x.problemas.some((p) => /precio|disponibilidad/.test(p))) ? 'alta' : 'baja', impacto: 'alto', esfuerzo: 'bajo',
    afectados: incoherentes.length, total: muestra.filter((x) => x.tipo === 'producto').length, recursos: incoherentes,
  }));

  // title real ≠ title del Admin (lo pisa el tema o una app)
  const pisados = muestra.filter((m) => m.a?.title && m.ref?.seo?.title && !m.a.title.toLowerCase().includes(m.ref.seo.title.toLowerCase().slice(0, 25)));
  if (pisados.length) H.push(hallazgo({
    id: 'web.title-pisado', area: 'on-page', fuente: 'navegador', arreglo: 'tema', audiencia: 'interno',
    titulo: 'El title real no es el escrito en el Admin', detalle: 'El tema o una app de SEO lo sobrescribe: lo que se edite en el Admin no tendrá efecto.',
    recomendacion: 'Localizar quién lo pisa (tema/app) antes de reescribir títulos.', severidad: 'media', impacto: 'alto', esfuerzo: 'bajo',
    afectados: pisados.length, total: muestra.filter((m) => m.ref?.seo?.title).length,
    recursos: pisados.map((m) => ({ tipo: m.tipo, titulo: m.url, admin: m.ref.seo.title, real: m.a.title })),
  }));

  const terceros = [...new Set(muestra.flatMap((m) => m.a?.scriptsTerceros || []))];
  if (terceros.length) H.push(hallazgo({
    id: 'web.scripts-terceros', area: 'rendimiento', fuente: 'navegador', arreglo: 'app', audiencia: 'interno', estado: 'pendiente_verificar',
    titulo: `${terceros.length} dominios de terceros cargan scripts en el HTML`, detalle: terceros.join(', '),
    recomendacion: 'Identificar a qué app/servicio pertenece cada uno y si sigue en uso.', severidad: terceros.length > 10 ? 'media' : 'info', impacto: 'medio', esfuerzo: 'bajo',
    afectados: terceros.length, total: null, recursos: terceros.map((d) => ({ tipo: 'dominio', titulo: d })),
  }));

  const salida = join(dir, 'analisis', 'urls.hallazgos.json');
  guardarJSON(salida, { fuente: 'navegador', generado: new Date().toISOString(), hallazgos: H });
  return H;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { pos, opt } = argumentos();
  // DIAGNÓSTICO: sin carpetaAuditoria (no hay auditorias/<fecha>): la carpeta es obligatoria.
  if (!pos[0]) throw new Error('Uso: node scripts/diagnostico/revisar-urls.mjs <carpeta del diagnóstico> [--url <url>] [--productos 5]');
  const dir = resolve(pos[0]);
  const H = await revisarUrls(dir, { productos: opt.productos, urls: opt.url ? [].concat(opt.url) : [] });
  console.log(`${H.length} hallazgos → ${join(dir, 'analisis', 'urls.hallazgos.json')}`);
}
