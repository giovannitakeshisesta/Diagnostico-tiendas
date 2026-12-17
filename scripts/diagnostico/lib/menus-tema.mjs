// Menús del tema publicado (solo lectura de foto/tema/): qué menús van en la cabecera y el pie,
// y si el menú del móvil es distinto del de escritorio. Lo usa la ficha de la tienda.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Shopify escribe un comentario /* … */ al principio de algunos JSON del tema.
export function leerJSONTema(ruta) {
  if (!existsSync(ruta)) return null;
  try {
    return JSON.parse(readFileSync(ruta, 'utf8').replace(/^\uFEFF/, '').replace(/^\s*\/\*[\s\S]*?\*\/\s*/, ''));
  } catch {
    return null;
  }
}

const cacheSchemas = new Map();
function schemaDe(temaDir, carpeta, tipo) {
  const ruta = join(temaDir, carpeta, `${tipo}.liquid`);
  if (cacheSchemas.has(ruta)) return cacheSchemas.get(ruta);
  let schema = null;
  if (existsSync(ruta)) {
    const m = readFileSync(ruta, 'utf8').match(/\{%-?\s*schema\s*-?%\}([\s\S]*?)\{%-?\s*endschema\s*-?%\}/);
    try { schema = m ? JSON.parse(m[1]) : null; } catch { schema = null; }
  }
  cacheSchemas.set(ruta, schema);
  return schema;
}

const MOVIL = /mobile|m[oó]vil|drawer/i;
const enOrden = (obj = {}, orden) => (orden?.length ? orden.filter(k => obj[k]) : Object.keys(obj)).map(k => obj[k]);

// Recorre secciones y bloques (también anidados) y devuelve los ajustes link_list con valor.
function linkLists(temaDir, grupo) {
  const datos = leerJSONTema(join(temaDir, 'sections', grupo));
  if (!datos) return null;
  const salida = [];
  const anotar = (settings = {}, definiciones = []) => {
    for (const def of definiciones) {
      if (def?.type !== 'link_list') continue;
      const valor = settings[def.id];
      if (valor) salida.push({ id: def.id, label: def.label ?? '', valor });
    }
  };
  const recorrerBloques = (bloques, orden, schemaPadre) => {
    for (const b of enOrden(bloques, orden)) {
      if (!b?.type || b.type.startsWith('shopify://') || b.disabled) continue;
      const local = (schemaPadre?.blocks ?? []).find(x => x.type === b.type && x.settings);
      const schema = local ?? schemaDe(temaDir, 'blocks', b.type);
      anotar(b.settings, schema?.settings);
      recorrerBloques(b.blocks, b.block_order, schema);
    }
  };
  for (const s of enOrden(datos.sections, datos.order)) {
    if (!s?.type || s.disabled) continue;
    const schema = schemaDe(temaDir, 'sections', s.type);
    anotar(s.settings, schema?.settings);
    recorrerBloques(s.blocks, s.block_order, schema);
  }
  return salida;
}

const unicos = lista => [...new Set(lista)];

export function menusDelTema(temaDir) {
  const cab = linkLists(temaDir, 'header-group.json');
  if (!cab) return null;
  const pie = linkLists(temaDir, 'footer-group.json') ?? [];
  const movil = cab.filter(l => MOVIL.test(l.id) || MOVIL.test(l.label));
  const escritorio = cab.filter(l => !movil.includes(l)).map(l => l.valor);
  const aparte = movil.find(l => !escritorio.includes(l.valor));
  // El menú de la cuenta de cliente va detrás de la navegación principal.
  const cuenta = l => /customer|account|cuenta/i.test(l.id);
  return {
    cabecera: unicos([...cab.filter(l => !cuenta(l)), ...cab.filter(cuenta)].map(l => l.valor)),
    pie: unicos(pie.map(l => l.valor)),
    movilAparte: aparte ? aparte.valor : null,
  };
}

// HTML del primer elemento con una de esas clases exactas, hasta su cierre. Las clases van por
// prioridad: se prueba la primera en todo el documento antes de pasar a la siguiente.
export function bloqueConClase(html, clases) {
  if (!html) return null;
  for (const clase of clases) {
    const bloque = bloqueDe(html, clase);
    if (bloque) return bloque;
  }
  return null;
}

function bloqueDe(html, clase) {
  const re = /<([a-zA-Z][\w-]*)\b[^>]*\sclass\s*=\s*["']([^"']*)["'][^>]*>/g;
  let m;
  while ((m = re.exec(html))) {
    if (!m[2].split(/\s+/).includes(clase)) continue;
    const etiqueta = m[1].toLowerCase();
    const marcas = new RegExp(`<(/?)${etiqueta}\\b[^>]*>`, 'gi');
    marcas.lastIndex = m.index + m[0].length;
    let nivel = 1, x;
    while ((x = marcas.exec(html))) {
      nivel += x[1] ? -1 : 1;
      if (nivel === 0) return html.slice(m.index, x.index + x[0].length);
    }
    return null;
  }
  return null;
}

// Solo enlaces internos del menú: fuera los absolutos (redes, otros dominios) y los de la cuenta,
// que el cajón del móvil añade aparte en muchos temas (Dawn y derivados).
function rutasDe(bloque) {
  const rutas = new Set();
  for (const [, href] of bloque.matchAll(/<a\b[^>]*\shref\s*=\s*["']([^"']*)["']/gi)) {
    if (!href || /^(#|[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) continue;
    let ruta;
    try { ruta = new URL(href, 'https://base.invalid').pathname; } catch { continue; }
    try { ruta = decodeURIComponent(ruta); } catch { /* % mal formado: se compara tal cual */ }
    ruta = ruta.toLowerCase().replace(/\/+$/, '') || '/';
    if (/^\/account(\/|$)/.test(ruta)) continue;
    rutas.add(ruta);
  }
  return rutas;
}

const ESCRITORIO = ['header-menu', 'header__inline-menu'];
const CAJON = ['menu-drawer__navigation', 'menu-drawer'];

export function compararMenuMovil({ tema, htmlHome }) {
  if (tema?.movilAparte) return { estado: 'distinto', metodo: 'tema', menu: tema.movilAparte };
  const escritorio = bloqueConClase(htmlHome, ESCRITORIO);
  const cajon = bloqueConClase(htmlHome, CAJON);
  if (!escritorio || !cajon) return { estado: 'no determinado', metodo: null };
  const a = rutasDe(escritorio), b = rutasDe(cajon);
  if (!a.size || !b.size) return { estado: 'no determinado', metodo: null };
  const iguales = a.size === b.size && [...a].every(r => b.has(r));
  return { estado: iguales ? 'mismo' : 'distinto', metodo: 'html' };
}
