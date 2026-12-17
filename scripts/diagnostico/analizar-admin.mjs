// PASO 2a (diagnóstico): analiza los datos del Admin (productos, colecciones, páginas, blog,
// redirecciones, menús) y genera hallazgos agrupados por problema.
// Port literal de referencia/auditoria-seo/scripts/analizar-admin.mjs.
//
// Uso suelto: node scripts/diagnostico/analizar-admin.mjs <carpeta del diagnóstico>
// Salida: <dir>/analisis/admin.hallazgos.json
//
// Umbrales: los habituales en SEO (title ~30-60 car., meta ~70-160 car.).
// No es dogma: el informe debe hablar de "conviene", no de "error".

import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { argumentos, guardarJSON, hallazgo, leerJSON, nodosDe, normalizar, palabras, publicadoEnTienda, textoPlano } from './lib/comun.mjs';

/**
 * DIAGNÓSTICO: clasifica los destinos de los enlaces de menú.
 * items: [{ title, url, menu }] · locales: códigos de idioma (para quitar el prefijo /en/ que devuelve la API)
 * productos: lista o null si la parte `productos` no se descargó (entonces no se juzgan los enlaces a productos).
 */
export function destinosDeMenu(items, { locales = [], host = null, paginas = null, colecciones = null, blogs = null, articulos = [], productos = null } = {}) {
  const rotos = [], vacios = [];
  const set = (lista) => (lista ? new Set(lista.map((x) => String(x.handle).toLowerCase())) : null);
  const pags = set(paginas && paginas.filter((p) => p.isPublished !== false));
  const cols = colecciones ? new Map(colecciones.map((c) => [String(c.handle).toLowerCase(), c])) : null;
  const bls = set(blogs);
  const arts = articulos.filter((a) => a.isPublished !== false);
  const prods = productos ? set(productos.filter(publicadoEnTienda)) : null;
  for (const item of items) {
    let ruta;
    try {
      const u = new URL(item.url || '', 'https://relativa.invalid');
      if (u.host !== 'relativa.invalid' && u.host !== host) continue; // enlace externo
      ruta = decodeURIComponent(u.pathname).toLowerCase().replace(/\/+$/, '');
    } catch { continue; }
    const seg = ruta.split('/').filter(Boolean);
    if (seg.length && locales.includes(seg[0])) seg.shift();
    const [tipo, h, h2] = seg;
    const anota = (lista, motivo) => lista.push({ item, ruta: '/' + seg.join('/'), motivo });
    if (tipo === 'pages' && h && pags && !pags.has(h)) anota(rotos, 'página inexistente o sin publicar');
    else if (tipo === 'collections' && h && h !== 'all' && !h2 && cols) {
      const c = cols.get(h);
      if (!c) anota(rotos, 'colección inexistente');
      else if ((c.productsCount?.count ?? 1) === 0) anota(vacios, 'colección sin productos');
    } else if (tipo === 'products' && h && prods && !prods.has(h)) anota(rotos, 'producto inexistente o sin publicar');
    else if (tipo === 'blogs' && h && bls) {
      if (!bls.has(h)) anota(rotos, 'blog inexistente');
      else if (h2 && !arts.some((a) => a.blog?.handle?.toLowerCase() === h && a.handle.toLowerCase() === h2)) anota(rotos, 'artículo inexistente o sin publicar');
      else if (!h2 && !arts.some((a) => a.blog?.handle?.toLowerCase() === h)) anota(vacios, 'blog sin artículos publicados');
    }
  }
  return { rotos, vacios };
}

export function analizarAdmin(dir) {
  const H = [];
  const shop = leerJSON(join(dir, 'datos', 'shop.json'))?.data?.shop;
  const base = (shop?.primaryDomain?.url || '').replace(/\/$/, '');
  const url = (ruta) => (base ? base + ruta : ruta);

  const TITLE_MAX = 60, TITLE_MIN = 25, META_MAX = 160, META_MIN = 70;
  const disponible = (nombre) => (existsSync(join(dir, 'datos', `${nombre}.json`)) ? nodosDe(dir, nombre) : null);
  const recurso = (tipo, o, extra = {}) => ({ tipo, titulo: o.title, handle: o.handle, id: o.id, ...extra });

  function duplicados(lista, clave) {
    const m = new Map();
    for (const o of lista) {
      const k = clave(o);
      if (!k) continue;
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(o);
    }
    return [...m.values()].filter((g) => g.length > 1);
  }

  function revisarSeo(tipo, nombre, lista, ruta, getTitle, getMeta, area = 'on-page') {
    if (!lista.length) return;
    const total = lista.length;
    const titulos = lista.map((o) => ({ o, t: (getTitle(o) || o.title || '').trim(), propio: !!getTitle(o) }));
    const metas = lista.map((o) => ({ o, m: (getMeta(o) || '').trim() }));

    const sinTitle = titulos.filter((x) => !x.propio);
    if (sinTitle.length) H.push(hallazgo({
      id: `admin.${tipo}.title-sin-personalizar`, area, fuente: 'admin', arreglo: 'admin',
      titulo: `${nombre}: title SEO sin personalizar`,
      detalle: `${sinTitle.length} de ${total} usan el nombre tal cual como <title> (campo SEO vacío en el Admin).`,
      recomendacion: 'Escribir un title SEO con la keyword principal y la marca, 30-60 caracteres.',
      severidad: sinTitle.length / total > 0.5 ? 'media' : 'baja', impacto: 'medio', esfuerzo: 'medio',
      afectados: sinTitle.length, total,
      recursos: sinTitle.map((x) => recurso(tipo, x.o, { url: url(ruta(x.o)) })),
    }));

    const largos = titulos.filter((x) => x.t.length > TITLE_MAX);
    const cortos = titulos.filter((x) => x.t.length > 0 && x.t.length < TITLE_MIN);
    if (largos.length) H.push(hallazgo({
      id: `admin.${tipo}.title-largo`, area, fuente: 'admin', arreglo: 'admin',
      titulo: `${nombre}: title de más de ${TITLE_MAX} caracteres`,
      detalle: `Google lo corta en los resultados. ${largos.length} de ${total}.`,
      recomendacion: `Acortar a ${TITLE_MAX} caracteres como máximo, con lo importante al principio.`,
      severidad: 'baja', impacto: 'bajo', esfuerzo: 'bajo', afectados: largos.length, total,
      recursos: largos.map((x) => recurso(tipo, x.o, { valor: x.t, longitud: x.t.length, url: url(ruta(x.o)) })),
    }));
    if (cortos.length) H.push(hallazgo({
      id: `admin.${tipo}.title-corto`, area, fuente: 'admin', arreglo: 'admin',
      titulo: `${nombre}: title de menos de ${TITLE_MIN} caracteres`,
      detalle: `Desaprovecha espacio para keywords y para convencer al usuario. ${cortos.length} de ${total}.`,
      recomendacion: 'Ampliar con tipo de producto, atributo diferencial o marca.',
      severidad: 'baja', impacto: 'bajo', esfuerzo: 'bajo', afectados: cortos.length, total,
      recursos: cortos.map((x) => recurso(tipo, x.o, { valor: x.t, longitud: x.t.length, url: url(ruta(x.o)) })),
    }));

    const dupT = duplicados(titulos, (x) => x.t.toLowerCase());
    if (dupT.length) {
      const n = dupT.reduce((a, g) => a + g.length, 0);
      H.push(hallazgo({
        id: `admin.${tipo}.title-duplicado`, area, fuente: 'admin', arreglo: 'admin',
        titulo: `${nombre}: titles duplicados`,
        detalle: `${dupT.length} títulos se repiten en ${n} URLs. Google no sabe cuál mostrar y compiten entre sí.`,
        recomendacion: 'Hacer cada title único (variante, color, formato, uso).',
        severidad: 'alta', impacto: 'alto', esfuerzo: 'medio', afectados: n, total,
        recursos: dupT.flatMap((g) => g.map((x) => recurso(tipo, x.o, { valor: x.t, url: url(ruta(x.o)) }))),
        cliente: { titulo: `Hay ${nombre.toLowerCase()} con el mismo título`, texto: 'Varias páginas se presentan igual en Google y compiten entre ellas en vez de sumar.' },
      }));
    }

    const sinMeta = metas.filter((x) => !x.m);
    if (sinMeta.length) H.push(hallazgo({
      id: `admin.${tipo}.meta-vacia`, area, fuente: 'admin', arreglo: 'admin',
      titulo: `${nombre}: meta description vacía`,
      detalle: `${sinMeta.length} de ${total} sin meta description: Shopify usa el inicio del texto y Google suele reescribirla.`,
      recomendacion: 'Escribir una meta description persuasiva de 70-160 caracteres con beneficio y llamada a la acción.',
      severidad: sinMeta.length / total > 0.3 ? 'media' : 'baja', impacto: 'medio', esfuerzo: 'medio',
      afectados: sinMeta.length, total,
      recursos: sinMeta.map((x) => recurso(tipo, x.o, { url: url(ruta(x.o)) })),
      cliente: sinMeta.length / total > 0.3 ? { titulo: `${/^(Productos|Artículos)/.test(nombre) ? 'Muchos' : 'Muchas'} ${nombre.toLowerCase()} sin descripción para Google`, texto: 'El texto que aparece bajo el título en Google lo improvisa el buscador; escribirlo mejora los clics.' } : null,
    }));

    const metaLarga = metas.filter((x) => x.m.length > META_MAX);
    const metaCorta = metas.filter((x) => x.m && x.m.length < META_MIN);
    if (metaLarga.length) H.push(hallazgo({
      id: `admin.${tipo}.meta-larga`, area, fuente: 'admin', arreglo: 'admin',
      titulo: `${nombre}: meta description de más de ${META_MAX} caracteres`,
      detalle: `Se corta en los resultados. ${metaLarga.length} de ${total}.`,
      recomendacion: `Reducir a ${META_MAX} caracteres como máximo.`,
      severidad: 'baja', impacto: 'bajo', esfuerzo: 'bajo', afectados: metaLarga.length, total,
      recursos: metaLarga.map((x) => recurso(tipo, x.o, { longitud: x.m.length, url: url(ruta(x.o)) })),
    }));
    if (metaCorta.length) H.push(hallazgo({
      id: `admin.${tipo}.meta-corta`, area, fuente: 'admin', arreglo: 'admin',
      titulo: `${nombre}: meta description de menos de ${META_MIN} caracteres`,
      detalle: `${metaCorta.length} de ${total}.`, recomendacion: 'Ampliar con beneficio y llamada a la acción.',
      severidad: 'baja', impacto: 'bajo', esfuerzo: 'bajo', afectados: metaCorta.length, total,
      recursos: metaCorta.map((x) => recurso(tipo, x.o, { valor: x.m, url: url(ruta(x.o)) })),
    }));
    const dupM = duplicados(metas, (x) => x.m.toLowerCase());
    if (dupM.length) {
      const n = dupM.reduce((a, g) => a + g.length, 0);
      H.push(hallazgo({
        id: `admin.${tipo}.meta-duplicada`, area, fuente: 'admin', arreglo: 'admin',
        titulo: `${nombre}: meta descriptions duplicadas`,
        detalle: `${dupM.length} textos repetidos en ${n} URLs.`, recomendacion: 'Una meta description única por URL.',
        severidad: 'media', impacto: 'medio', esfuerzo: 'medio', afectados: n, total,
        recursos: dupM.flatMap((g) => g.map((x) => recurso(tipo, x.o, { valor: x.m, url: url(ruta(x.o)) }))),
      }));
    }
  }

  // ------------------------------------------------------------ productos --
  const productos = nodosDe(dir, 'products');
  const activos = productos.filter((p) => p.status === 'ACTIVE');
  // DIAGNÓSTICO: publicadoEnTienda (onlineStoreUrl o publishedAt): con la tienda cerrada onlineStoreUrl llega vacío y se saltaban todas las comprobaciones de producto.
  const publicados = activos.filter(publicadoEnTienda);
  const rutaP = (p) => `/products/${p.handle}`;

  if (productos.length) {
    const borr = productos.filter((p) => p.status !== 'ACTIVE');
    const noPub = activos.filter((p) => !publicadoEnTienda(p));
    H.push(hallazgo({
      id: 'admin.productos.inventario', area: 'fichas-producto', fuente: 'admin', arreglo: 'admin',
      titulo: 'Catálogo: resumen', severidad: 'info', impacto: 'bajo', esfuerzo: 'bajo',
      detalle: `${productos.length} productos: ${publicados.length} activos y publicados en la tienda online, ${noPub.length} activos pero no publicados en la tienda online, ${borr.length} en borrador o archivados.`,
      afectados: publicados.length, total: productos.length,
      recursos: noPub.map((p) => recurso('producto', p, { nota: 'activo, no publicado en tienda online' })),
    }));

    revisarSeo('producto', 'Productos', publicados, rutaP, (p) => p.seo?.title, (p) => p.seo?.description);

    const desc = publicados.map((p) => ({ p, txt: textoPlano(p.description || ''), n: palabras(textoPlano(p.description || '')) }));
    const sinDesc = desc.filter((x) => x.n === 0);
    const finas = desc.filter((x) => x.n > 0 && x.n < 50);
    if (sinDesc.length) H.push(hallazgo({
      id: 'admin.producto.sin-descripcion', area: 'fichas-producto', fuente: 'admin', arreglo: 'admin',
      titulo: 'Productos sin descripción', detalle: `${sinDesc.length} de ${publicados.length} productos publicados no tienen descripción.`,
      recomendacion: 'Redactar una descripción única: qué es, para quién, materiales/medidas, uso, cuidados.',
      severidad: 'alta', impacto: 'alto', esfuerzo: 'alto', afectados: sinDesc.length, total: publicados.length,
      recursos: sinDesc.map((x) => recurso('producto', x.p, { url: url(rutaP(x.p)) })),
      cliente: { titulo: 'Productos sin texto descriptivo', texto: 'Sin descripción, Google tiene poco que posicionar y el cliente poco para decidirse a comprar.' },
    }));
    if (finas.length) H.push(hallazgo({
      id: 'admin.producto.descripcion-fina', area: 'fichas-producto', fuente: 'admin', arreglo: 'admin',
      titulo: 'Productos con descripción muy corta (<50 palabras)', detalle: `${finas.length} de ${publicados.length}.`,
      recomendacion: 'Ampliar con información útil (beneficios, especificaciones, preguntas frecuentes).',
      severidad: finas.length / publicados.length > 0.3 ? 'media' : 'baja', impacto: 'medio', esfuerzo: 'alto',
      afectados: finas.length, total: publicados.length,
      recursos: finas.map((x) => recurso('producto', x.p, { palabras: x.n, url: url(rutaP(x.p)) })),
      cliente: finas.length / publicados.length > 0.3 ? { titulo: 'Descripciones de producto muy breves', texto: 'Muchas fichas tienen poco texto; ampliarlas ayuda a aparecer en más búsquedas y a vender más.' } : null,
    }));
    const dupD = duplicados(desc.filter((x) => x.n >= 15), (x) => normalizar(x.txt));
    if (dupD.length) {
      const n = dupD.reduce((a, g) => a + g.length, 0);
      H.push(hallazgo({
        id: 'admin.producto.descripcion-duplicada', area: 'contenido', fuente: 'admin', arreglo: 'admin',
        titulo: 'Descripciones de producto idénticas entre productos', detalle: `${dupD.length} textos repetidos en ${n} productos.`,
        recomendacion: 'Diferenciar cada descripción. Si son variantes del mismo producto, valorar unirlas en un producto con variantes.',
        severidad: 'alta', impacto: 'alto', esfuerzo: 'alto', afectados: n, total: publicados.length,
        recursos: dupD.flatMap((g, i) => g.map((x) => recurso('producto', x.p, { grupo: i + 1, url: url(rutaP(x.p)) }))),
        cliente: { titulo: 'Textos de producto copiados entre fichas', texto: 'Google penaliza el contenido repetido: esas fichas compiten entre sí y posicionan peor.' },
      }));
    }

    const sinImg = publicados.filter((p) => !p.mediaCount?.count);
    if (sinImg.length) H.push(hallazgo({
      id: 'admin.producto.sin-imagen', area: 'fichas-producto', fuente: 'admin', arreglo: 'admin',
      titulo: 'Productos sin imágenes', detalle: `${sinImg.length} productos publicados sin ninguna imagen.`,
      recomendacion: 'Subir al menos una foto de calidad; sin imagen no hay resultados enriquecidos ni Google Shopping.',
      severidad: 'alta', impacto: 'alto', esfuerzo: 'medio', afectados: sinImg.length, total: publicados.length,
      recursos: sinImg.map((p) => recurso('producto', p, { url: url(rutaP(p)) })),
      cliente: { titulo: 'Productos sin fotos', texto: 'Hay productos a la venta sin ninguna imagen.' },
    }));
    const sinAlt = publicados.filter((p) => (p.media?.nodes || []).some((m) => m.mediaContentType === 'IMAGE' && !(m.alt || '').trim()));
    if (sinAlt.length) {
      const imgs = publicados.flatMap((p) => (p.media?.nodes || []).filter((m) => m.mediaContentType === 'IMAGE'));
      const vacias = imgs.filter((m) => !(m.alt || '').trim()).length;
      H.push(hallazgo({
        id: 'admin.producto.imagen-sin-alt', area: 'on-page', fuente: 'admin', arreglo: 'admin',
        titulo: 'Imágenes de producto sin texto alternativo (alt)',
        detalle: `${sinAlt.length} productos tienen imágenes sin alt (${vacias} de ${imgs.length} imágenes revisadas, primeras 5 de cada producto).`,
        recomendacion: 'Añadir un alt descriptivo (producto + atributo visible). Ayuda a Google Imágenes y a la accesibilidad.',
        severidad: vacias / Math.max(imgs.length, 1) > 0.5 ? 'media' : 'baja', impacto: 'medio', esfuerzo: 'medio',
        afectados: sinAlt.length, total: publicados.length,
        recursos: sinAlt.map((p) => recurso('producto', p, { url: url(rutaP(p)) })),
        cliente: vacias / Math.max(imgs.length, 1) > 0.5 ? { titulo: 'Fotos sin descripción para buscadores', texto: 'La mayoría de imágenes no tienen texto alternativo: se pierde tráfico de Google Imágenes y accesibilidad.' } : null,
      }));
    }

    const sinGtin = publicados.filter((p) => (p.variants?.nodes || []).some((v) => !(v.barcodes?.nodes || []).length));
    if (sinGtin.length) H.push(hallazgo({
      id: 'admin.producto.sin-gtin', area: 'datos-estructurados', fuente: 'admin', arreglo: 'admin',
      titulo: 'Variantes sin código de barras (GTIN/EAN)',
      detalle: `${sinGtin.length} de ${publicados.length} productos tienen variantes sin código de barras. Google Shopping y los resultados de producto lo usan para identificar el artículo.`,
      recomendacion: 'Rellenar el código de barras de cada variante si el producto lo tiene. Si es producto propio sin GTIN, documentarlo y no inventarlo.',
      severidad: sinGtin.length / publicados.length > 0.5 ? 'media' : 'baja', impacto: 'medio', esfuerzo: 'medio',
      afectados: sinGtin.length, total: publicados.length,
      recursos: sinGtin.map((p) => recurso('producto', p, { url: url(rutaP(p)) })),
    }));
    const sinMarca = publicados.filter((p) => !(p.vendor || '').trim());
    if (sinMarca.length) H.push(hallazgo({
      id: 'admin.producto.sin-marca', area: 'datos-estructurados', fuente: 'admin', arreglo: 'admin',
      titulo: 'Productos sin proveedor/marca (vendor)', detalle: `${sinMarca.length} productos. El tema suele usarlo como "brand" en el schema.`,
      recomendacion: 'Rellenar el proveedor con la marca real.', severidad: 'baja', impacto: 'bajo', esfuerzo: 'bajo',
      afectados: sinMarca.length, total: publicados.length, recursos: sinMarca.map((p) => recurso('producto', p)),
    }));
    const sinCat = publicados.filter((p) => !p.category?.fullName);
    if (sinCat.length) H.push(hallazgo({
      id: 'admin.producto.sin-categoria', area: 'datos-estructurados', fuente: 'admin', arreglo: 'admin',
      titulo: 'Productos sin categoría de la taxonomía de Shopify',
      detalle: `${sinCat.length} de ${publicados.length}. La categoría alimenta Google Shopping y los filtros.`,
      recomendacion: 'Asignar la categoría estándar en cada producto.', severidad: 'baja', impacto: 'bajo', esfuerzo: 'bajo',
      afectados: sinCat.length, total: publicados.length, recursos: sinCat.map((p) => recurso('producto', p)),
    }));
    const huerfanos = publicados.filter((p) => !(p.collections?.nodes || []).length);
    if (huerfanos.length) H.push(hallazgo({
      id: 'admin.producto.sin-coleccion', area: 'arquitectura', fuente: 'admin', arreglo: 'admin',
      titulo: 'Productos que no están en ninguna colección',
      detalle: `${huerfanos.length} productos publicados no pertenecen a ninguna colección: solo se llega a ellos por buscador o enlaces sueltos.`,
      recomendacion: 'Asignarlos a su colección/categoría para que reciban enlaces internos.',
      severidad: 'media', impacto: 'medio', esfuerzo: 'bajo', afectados: huerfanos.length, total: publicados.length,
      recursos: huerfanos.map((p) => recurso('producto', p, { url: url(rutaP(p)) })),
      cliente: { titulo: 'Productos difíciles de encontrar', texto: 'Algunos productos no están en ninguna categoría de la tienda, así que ni clientes ni Google llegan a ellos navegando.' },
    }));
    const agotados = publicados.filter((p) => (p.variants?.nodes || []).length && (p.variants.nodes).every((v) => !v.availableForSale));
    if (agotados.length) H.push(hallazgo({
      id: 'admin.producto.agotados', area: 'fichas-producto', fuente: 'admin', arreglo: 'admin',
      titulo: 'Productos publicados y agotados', severidad: 'info', impacto: 'medio', esfuerzo: 'bajo',
      detalle: `${agotados.length} productos publicados no se pueden comprar (todas las variantes agotadas).`,
      recomendacion: 'Decidir estrategia por producto: mantener la URL con alternativas si vuelve, o redirección 301 a la colección si está descatalogado. No borrar sin redirigir.',
      afectados: agotados.length, total: publicados.length,
      recursos: agotados.map((p) => recurso('producto', p, { url: url(rutaP(p)) })),
    }));
    const handlesRaros = publicados.filter((p) => p.handle.length > 70 || /(^|-)(copy|copia|\d+)$/.test(p.handle));
    if (handlesRaros.length) H.push(hallazgo({
      id: 'admin.producto.url-mejorable', area: 'arquitectura', fuente: 'admin', arreglo: 'admin',
      titulo: 'URLs de producto mejorables', detalle: `${handlesRaros.length} handles muy largos o terminados en "-copy"/"-copia"/número (duplicados de producto).`,
      recomendacion: 'Revisar caso a caso. Cambiar un handle crea una URL nueva: siempre con redirección 301 desde la antigua.',
      severidad: 'baja', impacto: 'bajo', esfuerzo: 'medio', afectados: handlesRaros.length, total: publicados.length,
      recursos: handlesRaros.map((p) => recurso('producto', p, { url: url(rutaP(p)) })),
    }));
  }

  // ----------------------------------------------------------- colecciones --
  const colecciones = nodosDe(dir, 'collections');
  if (colecciones.length) {
    const rutaC = (c) => `/collections/${c.handle}`;
    revisarSeo('coleccion', 'Colecciones', colecciones, rutaC, (c) => c.seo?.title, (c) => c.seo?.description);
    const vacias = colecciones.filter((c) => (c.productsCount?.count ?? 0) === 0);
    if (vacias.length) H.push(hallazgo({
      id: 'admin.coleccion.vacia', area: 'rastreo', fuente: 'admin', arreglo: 'admin',
      titulo: 'Colecciones vacías', detalle: `${vacias.length} colecciones sin productos: páginas sin contenido que Google puede indexar.`,
      recomendacion: 'Rellenarlas, ocultarlas del canal o eliminarlas con 301 a la colección más cercana.',
      severidad: 'media', impacto: 'medio', esfuerzo: 'bajo', afectados: vacias.length, total: colecciones.length,
      recursos: vacias.map((c) => recurso('coleccion', c, { url: url(rutaC(c)) })),
      cliente: { titulo: 'Categorías vacías', texto: 'Hay categorías sin productos: a Google y al cliente les llegan páginas vacías.' },
    }));
    const sinTexto = colecciones.filter((c) => (c.productsCount?.count ?? 0) > 0 && palabras(textoPlano(c.description || '')) < 30);
    if (sinTexto.length) H.push(hallazgo({
      id: 'admin.coleccion.sin-texto', area: 'contenido', fuente: 'admin', arreglo: 'admin',
      titulo: 'Colecciones sin texto (o con menos de 30 palabras)',
      detalle: `${sinTexto.length} de ${colecciones.length}. Las colecciones son las páginas que mejor posicionan búsquedas genéricas.`,
      recomendacion: 'Añadir un texto útil de introducción (y, si el tema lo permite, uno más largo al pie con preguntas frecuentes).',
      severidad: sinTexto.length / colecciones.length > 0.5 ? 'alta' : 'media', impacto: 'alto', esfuerzo: 'medio',
      afectados: sinTexto.length, total: colecciones.length,
      recursos: sinTexto.map((c) => recurso('coleccion', c, { url: url(rutaC(c)) })),
      cliente: { titulo: 'Categorías sin texto', texto: 'Las páginas de categoría son las que más búsquedas pueden captar, y ahora casi no tienen contenido.' },
    }));
  }

  // -------------------------------------------------- páginas y artículos --
  const paginas = nodosDe(dir, 'pages').filter((p) => p.isPublished);
  if (paginas.length) {
    revisarSeo('pagina', 'Páginas', paginas, (p) => `/pages/${p.handle}`, (p) => p.seoTitle?.value, (p) => p.seoDescription?.value, 'on-page');
    const finas = paginas.filter((p) => palabras(textoPlano(p.body)) < 80);
    if (finas.length) H.push(hallazgo({
      id: 'admin.pagina.fina', area: 'contenido', fuente: 'admin', arreglo: 'admin', audiencia: 'interno',
      titulo: 'Páginas con muy poco texto (<80 palabras)', detalle: `${finas.length} de ${paginas.length}. Puede ser normal en contacto o legales.`,
      recomendacion: 'Revisar si deben posicionar; si no, no pasa nada.', severidad: 'baja', impacto: 'bajo', esfuerzo: 'medio',
      afectados: finas.length, total: paginas.length,
      recursos: finas.map((p) => recurso('pagina', p, { palabras: palabras(textoPlano(p.body)), url: url(`/pages/${p.handle}`) })),
    }));
  }
  const articulos = nodosDe(dir, 'articles').filter((a) => a.isPublished);
  if (articulos.length) {
    const rutaA = (a) => `/blogs/${a.blog?.handle}/${a.handle}`;
    revisarSeo('articulo', 'Artículos del blog', articulos, rutaA, (a) => a.seoTitle?.value, (a) => a.seoDescription?.value, 'contenido');
    const sinImg = articulos.filter((a) => !a.image);
    const sinAlt = articulos.filter((a) => a.image && !(a.image.altText || '').trim());
    if (sinImg.length || sinAlt.length) H.push(hallazgo({
      id: 'admin.articulo.imagen', area: 'contenido', fuente: 'admin', arreglo: 'admin',
      titulo: 'Artículos sin imagen destacada o sin alt', detalle: `${sinImg.length} sin imagen, ${sinAlt.length} con imagen sin alt.`,
      recomendacion: 'Imagen destacada con alt en cada artículo (la usan Discover y las redes al compartir).',
      severidad: 'baja', impacto: 'bajo', esfuerzo: 'bajo', afectados: sinImg.length + sinAlt.length, total: articulos.length,
      recursos: [...sinImg, ...sinAlt].map((a) => recurso('articulo', a, { url: url(rutaA(a)) })),
    }));
    const ultimo = articulos.map((a) => a.publishedAt).sort().at(-1);
    const meses = ultimo ? (Date.now() - Date.parse(ultimo)) / (30 * 864e5) : null;
    if (meses !== null && meses > 6) H.push(hallazgo({
      id: 'admin.blog.inactivo', area: 'contenido', fuente: 'admin', arreglo: 'admin',
      titulo: 'Blog sin publicaciones recientes', detalle: `El último artículo es de hace ${Math.round(meses)} meses (${ultimo.slice(0, 10)}).`,
      recomendacion: 'Plan editorial de guías de compra que enlacen a colecciones y productos.',
      severidad: 'baja', impacto: 'medio', esfuerzo: 'alto', afectados: 1, total: 1,
      cliente: { titulo: 'El blog está parado', texto: `No se publica desde hace ${Math.round(meses)} meses. Los artículos atraen búsquedas informativas que luego se convierten en ventas.` },
    }));
  }

  // -------------------------------------------------------- redirecciones --
  const redirs = nodosDe(dir, 'url-redirects');
  if (redirs.length) {
    const porPath = new Map(redirs.map((r) => [r.path.toLowerCase(), r]));
    const destinoPath = (t) => { try { return new URL(t, 'https://x.invalid').pathname.toLowerCase(); } catch { return t.toLowerCase(); } };
    const cadenas = [], bucles = [];
    for (const r of redirs) {
      const visto = new Set([r.path.toLowerCase()]);
      let actual = destinoPath(r.target), saltos = 1;
      while (porPath.has(actual)) {
        if (visto.has(actual)) { bucles.push(r); break; }
        visto.add(actual);
        actual = destinoPath(porPath.get(actual).target);
        saltos++;
      }
      if (saltos > 1 && !bucles.includes(r)) cadenas.push({ r, saltos });
    }
    if (bucles.length) H.push(hallazgo({
      id: 'admin.redireccion.bucle', area: 'rastreo', fuente: 'admin', arreglo: 'admin',
      titulo: 'Redirecciones en bucle', detalle: `${bucles.length} redirecciones acaban volviendo a sí mismas: la página no carga.`,
      recomendacion: 'Corregir el destino en Admin → Navegación → Redirecciones de URL.', severidad: 'critica', impacto: 'alto', esfuerzo: 'bajo',
      afectados: bucles.length, total: redirs.length, recursos: bucles.map((r) => ({ tipo: 'redireccion', path: r.path, target: r.target })),
      cliente: { titulo: 'Redirecciones rotas', texto: 'Algunas direcciones antiguas mandan a un bucle infinito y no cargan.' },
    }));
    if (cadenas.length) H.push(hallazgo({
      id: 'admin.redireccion.cadena', area: 'rastreo', fuente: 'admin', arreglo: 'admin', audiencia: 'interno',
      titulo: 'Cadenas de redirecciones', detalle: `${cadenas.length} redirecciones pasan por otra antes de llegar al destino final.`,
      recomendacion: 'Apuntar cada redirección directamente al destino final.', severidad: 'media', impacto: 'medio', esfuerzo: 'bajo',
      afectados: cadenas.length, total: redirs.length, recursos: cadenas.map(({ r, saltos }) => ({ tipo: 'redireccion', path: r.path, target: r.target, saltos })),
    }));
    const aHome = redirs.filter((r) => destinoPath(r.target) === '/');
    if (aHome.length > 5) H.push(hallazgo({
      id: 'admin.redireccion.a-home', area: 'rastreo', fuente: 'admin', arreglo: 'admin', audiencia: 'interno',
      titulo: 'Muchas redirecciones a la home', detalle: `${aHome.length} URLs antiguas redirigen a la portada. Google suele tratarlas como 404 suaves y se pierde su autoridad.`,
      recomendacion: 'Redirigir cada URL a su equivalente más cercano (producto o colección).', severidad: 'media', impacto: 'medio', esfuerzo: 'medio',
      afectados: aHome.length, total: redirs.length, recursos: aHome.map((r) => ({ tipo: 'redireccion', path: r.path, target: r.target })),
    }));
    const handlesP = new Set(productos.map((p) => `/products/${p.handle}`));
    const pisadas = redirs.filter((r) => handlesP.has(r.path.toLowerCase()));
    if (pisadas.length) H.push(hallazgo({
      id: 'admin.redireccion.sin-efecto', area: 'rastreo', fuente: 'admin', arreglo: 'admin', audiencia: 'interno',
      titulo: 'Redirecciones que no se aplican', detalle: `${pisadas.length} redirecciones salen de una URL de producto que existe: Shopify sirve el producto y la redirección no funciona.`,
      recomendacion: 'Borrar la redirección o el producto, según lo que se quisiera.', severidad: 'baja', impacto: 'bajo', esfuerzo: 'bajo',
      afectados: pisadas.length, total: redirs.length, recursos: pisadas.map((r) => ({ tipo: 'redireccion', path: r.path, target: r.target })),
    }));
  }

  // ----------------------------------------------------------------- menús --
  const menus = nodosDe(dir, 'menus');
  if (menus.length) {
    const items = [];
    const recorre = (lista, menu, nivel) => (lista || []).forEach((i) => { items.push({ ...i, menu, nivel }); recorre(i.items, menu, nivel + 1); });
    menus.forEach((m) => recorre(m.items, m.handle, 1));
    const malos = items.filter((i) => !i.url || i.url === '#' || /^http:\/\//i.test(i.url) || /\/collections\/all\/?$/.test(i.url));
    if (malos.length) H.push(hallazgo({
      id: 'admin.menu.enlaces', area: 'arquitectura', fuente: 'admin', arreglo: 'admin', audiencia: 'interno',
      titulo: 'Enlaces de menú mejorables', detalle: `${malos.length} enlaces vacíos, con "#", con http:// o a /collections/all.`,
      recomendacion: 'Enlazar a URLs reales, en https, y a colecciones concretas en lugar de "todos los productos".',
      severidad: 'baja', impacto: 'bajo', esfuerzo: 'bajo', afectados: malos.length, total: items.length,
      recursos: malos.map((i) => ({ tipo: 'menu', menu: i.menu, titulo: i.title, url: i.url, nivel: i.nivel })),
    }));
    // DIAGNÓSTICO: enlaces de menú a recursos que no existen o están vacíos (comprobado contra los datos del Admin).
    const { rotos, vacios } = destinosDeMenu(items, {
      locales: (leerJSON(join(dir, 'datos', 'shop-locales.json'))?.data?.shopLocales || []).map((l) => l.locale.toLowerCase()),
      host: base ? new URL(base).host : null,
      // null = conjunto no descargado: sus enlaces no se juzgan (sin datos no hay roto).
      paginas: disponible('pages'), colecciones: disponible('collections'), blogs: disponible('blogs'), articulos: disponible('articles') || [],
      productos: productos.length ? productos : null,
    });
    const recursoMenu = (x) => ({ tipo: 'menu', menu: x.item.menu, titulo: x.item.title, url: x.ruta, motivo: x.motivo });
    if (rotos.length) H.push(hallazgo({
      id: 'admin.menu.enlace-roto', area: 'arquitectura', fuente: 'admin', arreglo: 'admin',
      titulo: 'Enlaces de menú a páginas que no existen', detalle: `${rotos.length} enlaces llevan a una página, colección, producto, blog o artículo que no existe o no está publicado: el visitante ve un error 404.`,
      recomendacion: 'En Contenido → Menús, corregir el destino o crear el contenido que falta.', severidad: 'media', impacto: 'medio', esfuerzo: 'bajo',
      afectados: rotos.length, total: items.length, recursos: rotos.map(recursoMenu),
      cliente: { titulo: 'El menú tiene enlaces rotos', texto: 'Algunos enlaces del menú o del pie llevan a páginas que no existen. Dan mala imagen y Google los ve como errores.' },
    }));
    if (vacios.length) H.push(hallazgo({
      id: 'admin.menu.enlace-vacio', area: 'arquitectura', fuente: 'admin', arreglo: 'admin',
      titulo: 'Enlaces de menú a blogs o colecciones vacíos', detalle: `${vacios.length} enlaces llevan a un blog sin artículos publicados o a una colección sin productos.`,
      recomendacion: 'Apuntar el enlace al blog o la colección que tiene el contenido, o rellenar el destino.', severidad: 'media', impacto: 'medio', esfuerzo: 'bajo',
      afectados: vacios.length, total: items.length, recursos: vacios.map(recursoMenu),
      cliente: { titulo: 'El menú lleva a secciones vacías', texto: 'Algún enlace del menú abre una página sin contenido (por ejemplo, un blog sin artículos) aunque ese contenido existe en otra parte de la tienda.' },
    }));

    const enlazadas = new Set(items.map((i) => (i.url || '').toLowerCase().replace(/\/$/, '').split('?')[0]).filter(Boolean));
    const grandes = colecciones.filter((c) => (c.productsCount?.count ?? 0) >= 10 && ![...enlazadas].some((u) => u.endsWith(`/collections/${c.handle}`)));
    if (grandes.length) H.push(hallazgo({
      id: 'admin.menu.colecciones-fuera', area: 'arquitectura', fuente: 'admin', arreglo: 'admin', audiencia: 'interno',
      titulo: 'Colecciones con 10+ productos que no están en ningún menú', detalle: `${grandes.length} colecciones relevantes sin enlace desde la navegación.`,
      recomendacion: 'Valorar enlazarlas desde el menú principal o el pie (o desde colecciones padre).', severidad: 'baja', impacto: 'medio', esfuerzo: 'bajo',
      afectados: grandes.length, total: colecciones.length, recursos: grandes.map((c) => recurso('coleccion', c, { productos: c.productsCount?.count })),
    }));
  }

  // -------------------------------------------------- tienda e idiomas --
  if (shop) {
    if (!shop.primaryDomain?.sslEnabled) H.push(hallazgo({
      id: 'admin.tienda.sin-ssl', area: 'seguridad', fuente: 'admin', arreglo: 'configuracion',
      titulo: 'El dominio principal no tiene SSL activo', detalle: shop.primaryDomain?.host,
      recomendacion: 'Revisar Configuración → Dominios.', severidad: 'critica', impacto: 'alto', esfuerzo: 'bajo', afectados: 1, total: 1,
      cliente: { titulo: 'La web no es segura (sin https)', texto: 'Los navegadores la marcan como no segura y Google la penaliza.' },
    }));
    const d = (shop.description || '').trim();
    if (!d || d.length < META_MIN || d.length > META_MAX) H.push(hallazgo({
      id: 'admin.tienda.meta-home', area: 'on-page', fuente: 'admin', arreglo: 'admin',
      titulo: 'Meta description de la home', detalle: d ? `Tiene ${d.length} caracteres: "${d}"` : 'Vacía.',
      recomendacion: 'Preferencias de la tienda online: 70-160 caracteres con propuesta de valor.', severidad: d ? 'baja' : 'media', impacto: 'medio', esfuerzo: 'bajo',
      afectados: 1, total: 1,
      cliente: d ? null : { titulo: 'La portada no tiene descripción para Google', texto: 'El texto bajo el nombre de la tienda en Google lo improvisa el buscador.' },
    }));
  }
  const locales = leerJSON(join(dir, 'datos', 'shop-locales.json'))?.data?.shopLocales || [];
  const publicadosLoc = locales.filter((l) => l.published);
  if (publicadosLoc.length > 1) H.push(hallazgo({
    id: 'admin.tienda.multi-idioma', area: 'rastreo', fuente: 'admin', arreglo: 'tema', estado: 'pendiente_verificar', audiencia: 'interno',
    titulo: 'Tienda en varios idiomas: verificar hreflang', severidad: 'info', impacto: 'medio', esfuerzo: 'bajo',
    detalle: `Idiomas publicados: ${publicadosLoc.map((l) => l.locale + (l.primary ? ' (principal)' : '')).join(', ')}.`,
    recomendacion: 'Comprobar en el HTML real que cada versión declara hreflang a las demás y que las traducciones existen.',
    afectados: publicadosLoc.length, total: locales.length,
  }));


  const salida = join(dir, 'analisis', 'admin.hallazgos.json');
  guardarJSON(salida, { fuente: 'admin', generado: new Date().toISOString(), hallazgos: H });
  return H;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { pos } = argumentos();
  // DIAGNÓSTICO: sin carpetaAuditoria (no hay auditorias/<fecha>): la carpeta es obligatoria.
  if (!pos[0]) throw new Error('Uso: node scripts/diagnostico/analizar-admin.mjs <carpeta del diagnóstico>');
  const dir = resolve(pos[0]);
  const H = analizarAdmin(dir);
  console.log(`${H.length} hallazgos → ${join(dir, 'analisis', 'admin.hallazgos.json')}`);
}
