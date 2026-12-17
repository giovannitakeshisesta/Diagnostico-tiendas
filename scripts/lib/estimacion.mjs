// Estimación del tiempo de una foto antes de lanzarla (spec 7.3 bis).
// estimar({ tienda, partes, metaPrevio, idiomas }) → { segundos, grande, detalle: { parte: segundos } }
// `tienda` es el contenido de foto/datos/tienda.json (solo se leen los *Count).
// `idiomas`: nº de idiomas secundarios publicados (para idiomas y traducciones).
// Si `metaPrevio` trae duracionMs de una foto anterior, se usa ese tiempo real.

const GRANDE_PRODUCTOS = 10000;
const GRANDE_SEGUNDOS = 900;

// Coeficientes aproximados (segundos). A criterio: se afinan con las fotos reales.
const FIJO = { resumen: 20, seo: 40, encabezados: 20, login: 15, productos: 30, tema: 60, velocidad: 30, chrome: 120, idiomas: 10, traducciones: 10 };
const POR_PRODUCTO = 0.05; // bulk de productos con variantes, imágenes y metacampos
const PAGINAS_POR_IDIOMA = 6; // home, colección, 2 productos, página y artículo (scripts/lib/urls.mjs)
const POR_PAGINA_WEB = 1.5; // 1 página/s más la descarga
const POR_LLAMADA_CLI = 2.5; // cada página de 100 recursos de translatableResources es una llamada al CLI
const TIPOS_SIN_RECUENTO = 6; // menús, tienda, metaobjetos, plantillas y grupos de secciones del tema, artículos (1 página cada uno de media)

function recuento(tienda, campo) {
  const n = Number(tienda?.[campo]?.count);
  return Number.isFinite(n) ? n : 0;
}

// Parte → nombres de conjunto de meta que la componen (para reutilizar tiempos reales).
const CONJUNTOS_DE_PARTE = { productos: ['productos'], velocidad: ['rendimiento'], traducciones: ['traducciones'] };

export function estimar({ tienda, partes, metaPrevio = null, idiomas = 1 }) {
  const detalle = {};
  const previos = new Map((metaPrevio?.conjuntos || []).map((c) => [c.nombre, c.duracionMs]));
  for (const parte of partes) {
    const reales = (CONJUNTOS_DE_PARTE[parte] || []).map((n) => (n === 'traducciones' ? metaPrevio?.traducciones?.duracionMs : previos.get(n)));
    if (reales.length && reales.every((ms) => Number.isFinite(ms))) {
      detalle[parte] = reales.reduce((a, b) => a + b, 0) / 1000;
      continue;
    }
    let s = FIJO[parte] ?? 30;
    if (parte === 'productos') s += recuento(tienda, 'productsCount') * POR_PRODUCTO;
    if (parte === 'idiomas') s += idiomas * PAGINAS_POR_IDIOMA * POR_PAGINA_WEB;
    if (parte === 'traducciones') {
      const paginas = ['productsCount', 'collectionsCount', 'pagesCount', 'blogsCount'].reduce((n, c) => n + Math.ceil(recuento(tienda, c) / 100), 0);
      s += idiomas * (paginas + TIPOS_SIN_RECUENTO) * POR_LLAMADA_CLI;
    }
    detalle[parte] = s;
  }
  const segundos = Math.round(Object.values(detalle).reduce((a, b) => a + b, 0));
  const productos = partes.includes('productos') ? recuento(tienda, 'productsCount') : 0;
  return { segundos, grande: productos > GRANDE_PRODUCTOS || segundos > GRANDE_SEGUNDOS, detalle };
}
