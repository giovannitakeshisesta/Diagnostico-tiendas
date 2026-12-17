// FICHA DE LA TIENDA: la tienda «de un vistazo» para quien no la conoce. Lee foto/ (sin red,
// solo lectura) y calcula identidad, mercados, cifras de catálogo y contenido, y el mapa de menús.
// Diseño: docs/superpowers/specs/2026-12-17-ficha-visual-design.md
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { leerJSON } from './lib/comun.mjs';
import { productosDeJsonl } from './lib/materializar.mjs';
import { destinosDeMenu } from './analizar-admin.mjs';
import { leerJSONTema, menusDelTema, compararMenuMovil } from './lib/menus-tema.mjs';
import { WEB_BLOQUEADA } from '../lib/pages.mjs';

// Namespaces de metacampos que deja una app conocida → handle de la app.
export const APPS_POR_NAMESPACE = { judgeme: 'judge-me-reviews' };

const nodos = (obj, clave) => obj?.[clave]?.nodes ?? [];
const sufijo = s => s || null; // Shopify da '' o null para la plantilla por defecto

export function leerFoto(rootDir) {
  const foto = join(rootDir, 'foto');
  const datos = n => leerJSON(join(foto, 'datos', n), null);
  const meta = datos('_meta.json') ?? {};
  const partes = meta.partes ?? [];
  const conjunto = n => (meta.conjuntos ?? []).find(c => c.nombre === n);
  const jsonl = join(foto, 'datos', 'productos.jsonl');
  const productosOk = !conjunto('productos') || conjunto('productos').status === 'ok';
  const productos = partes.includes('productos') && productosOk && existsSync(jsonl) ? productosDeJsonl(readFileSync(jsonl, 'utf8')) : null;
  const temaDir = join(foto, 'tema');
  const listado = partes.includes('tema') ? leerJSON(join(temaDir, '_ficheros.json'), null) : null;
  const tema = Array.isArray(listado) ? { dir: temaDir, ficheros: listado.map(f => f.filename) } : null;
  const leidos = {
    tienda: datos('tienda.json'), idiomas: datos('idiomas.json'), mercados: datos('mercados.json'), temas: datos('temas.json'),
    colecciones: datos('colecciones.json'), paginas: datos('paginas.json'), blogs: datos('blogs.json'),
    articulos: datos('articulos.json'), menus: datos('menus.json'), defs: datos('metacampos-definiciones.json') ?? {},
  };
  // Por qué falta cada dato: parte no marcada, o descarga que no salió bien (con su estado).
  const motivoConjunto = n => {
    if (leidos[n]) return null;
    const c = conjunto(n);
    if (!c) return 'no está en la foto';
    return c.status === 'sin_permiso' ? `falta permiso${c.mensaje ? ` (${c.mensaje})` : ''}` : `la descarga dio «${c.status}»`;
  };
  const motivos = {
    tema: !partes.includes('tema') ? 'marcar Tema' : tema ? null : `el tema no se descargó (${meta.tema?.status ?? 'sin estado'})`,
    productos: !partes.includes('productos') ? 'marcar Productos' : productos ? null
      : `los productos no se descargaron (${conjunto('productos')?.status ?? 'falta productos.jsonl'})`,
    mercados: motivoConjunto('mercados'), menus: motivoConjunto('menus'),
    blogs: motivoConjunto('blogs') ?? motivoConjunto('articulos'),
    colecciones: motivoConjunto('colecciones'), paginas: motivoConjunto('paginas'),
  };
  const indice = leerJSON(join(foto, 'html', '_indice.json'), []);
  const home = Array.isArray(indice) ? indice.find(p => p.kind === 'home' && p.file) : null;
  const rutaHome = home ? join(foto, 'html', home.file) : null;
  return {
    meta, productos, tema, motivos, ...leidos,
    htmlHome: rutaHome && existsSync(rutaHome) ? readFileSync(rutaHome, 'utf8') : null,
  };
}

// ------------------------------------------------------------------ identidad --
function nombreApp(handle) {
  return handle.split('-').filter(Boolean).map(p => p[0].toUpperCase() + p.slice(1)).join(' ');
}

// Recorre un JSON del tema y devuelve los handles de los bloques de app activos.
function appsEn(obj) {
  const handles = [];
  const visitar = o => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) return o.forEach(visitar);
    if (typeof o.type === 'string' && o.disabled !== true) {
      const m = o.type.match(/^shopify:\/\/apps\/([^/]+)\//);
      if (m) handles.push(m[1]);
    }
    if (o.disabled === true) return;
    Object.values(o).forEach(visitar);
  };
  visitar(obj);
  return handles;
}

function detectarApps(f) {
  const apps = new Map();
  const anotar = (handle, fuente) => {
    if (!apps.has(handle)) apps.set(handle, { nombre: nombreApp(handle), handle, fuentes: [] });
    const a = apps.get(handle);
    if (!a.fuentes.includes(fuente)) a.fuentes.push(fuente);
  };
  const enTema = ruta => leerJSONTema(join(f.tema.dir, ruta));
  const datos = enTema('config/settings_data.json');
  const embeds = datos?.current && typeof datos.current === 'object' ? datos.current.blocks : null;
  appsEn(embeds).forEach(h => anotar(h, 'app embed'));
  for (const fichero of f.tema.ficheros.filter(x => /^templates\/.+\.json$/.test(x))) appsEn(enTema(fichero)).forEach(h => anotar(h, 'plantillas'));
  for (const fichero of f.tema.ficheros.filter(x => /^sections\/[^/]+-group\.json$/.test(x))) appsEn(enTema(fichero)).forEach(h => anotar(h, 'cabecera/pie'));
  const namespaces = new Set([
    ...(f.productos ?? []).flatMap(p => p.metafields.nodes.map(m => m.namespace)),
    ...nodos(f.defs, 'producto').map(d => d.namespace),
  ]);
  for (const ns of namespaces) if (APPS_POR_NAMESPACE[ns]) anotar(APPS_POR_NAMESPACE[ns], 'metacampos');
  return [...apps.values()];
}

export function identidad(f) {
  const shop = f.tienda?.shop ?? {};
  const web = f.meta.web ?? {};
  const locales = f.idiomas?.shopLocales ?? [];
  const principal = locales.find(l => l.primary);
  let tema = null;
  if (f.tema) {
    const main = nodos(f.temas, 'themes').find(t => t.role === 'MAIN') ?? {};
    const schema = leerJSONTema(join(f.tema.dir, 'config', 'settings_schema.json'));
    const info = Array.isArray(schema) ? schema.find(s => s?.name === 'theme_info') : null;
    const original = main.themeStoreId != null && main.themeStoreId !== '';
    tema = {
      nombre: main.name ?? null, base: info?.theme_name ?? null, version: info?.theme_version ?? null,
      estado: original ? 'original' : 'modificado',
      // Es una estimación y se dice: themeStoreId no ve los cambios hechos en el editor de código.
      motivos: original
        ? ['Sin indicios de cambios: viene de la Theme Store, aunque su código pudo editarse desde el editor de Shopify']
        : ['No viene directamente de la Theme Store (subido, copiado o conectado a GitHub)'],
    };
  }
  return {
    nombre: shop.name ?? null,
    plan: shop.plan?.publicDisplayName ?? null,
    dominio: shop.primaryDomain?.host ?? null,
    contraseña: web.conContraseña === true || WEB_BLOQUEADA.includes(web.status) || WEB_BLOQUEADA.includes(f.meta.html?.status),
    idiomas: {
      principal: principal ? principal.name ?? principal.locale : null,
      otros: locales.filter(l => !l.primary && l.published).map(l => l.name ?? l.locale),
    },
    tema,
    apps: f.tema ? detectarApps(f) : null,
  };
}

// ------------------------------------------------------------------- mercados --
export function mercadosFicha(f) {
  const shop = f.tienda?.shop ?? {};
  return {
    monedaTienda: shop.currencyCode ?? null,
    lista: !f.mercados ? null : nodos(f.mercados, 'markets').map(m => {
      // Sin direcciones propias (o foto antigua sin el campo), el mercado se sirve en el dominio principal.
      const urls = nodos(m, 'webPresences').flatMap(w => (w.rootUrls ?? []).map(r => r.url));
      return {
        nombre: m.name ?? null, estado: m.status ?? null,
        moneda: m.currencySettings?.baseCurrency?.currencyCode ?? null,
        // Solo un mercado por región se sirve en el dominio principal; los de tienda física, B2B o canal no.
      urls: urls.length ? urls : (!m.type || m.type === 'REGION') && shop.primaryDomain?.url ? [shop.primaryDomain.url] : [],
      };
    }),
  };
}

// ----------------------------------------------------------------- plantillas --
export function plantillas(ficheros, tipo, sufijos) {
  const re = new RegExp(`^templates/${tipo}(?:\\.([^/]+?))?\\.(?:json|liquid)$`);
  const existentes = [];
  for (const f of ficheros) {
    const m = f.match(re);
    if (!m) continue;
    const s = m[1] ?? null;
    if (!existentes.includes(s)) existentes.push(s);
  }
  if (sufijos === null) return { total: existentes.length, enUso: null, sinUso: [] };
  // Un sufijo sin plantilla propia hace que Shopify use la de por defecto.
  const usados = new Set(sufijos.map(s => (existentes.includes(sufijo(s)) ? sufijo(s) : null)));
  const sinUso = existentes.filter(s => !usados.has(s));
  return { total: existentes.length, enUso: existentes.length - sinUso.length, sinUso: sinUso.map(s => s ?? 'por defecto') };
}

const metacamposDe = defs => ({ definidos: defs.length, conValor: defs.filter(d => (d.metafieldsCount ?? 0) > 0).length });

// ------------------------------------------------------------------- catálogo --
export function catalogo(f) {
  const ps = f.productos;
  let noActivos = null;
  if (ps) {
    noActivos = {};
    for (const p of ps.filter(p => p.status !== 'ACTIVE')) noActivos[p.status ?? 'SIN_ESTADO'] = (noActivos[p.status ?? 'SIN_ESTADO'] ?? 0) + 1;
  }
  return {
    productos: {
      total: ps ? ps.length : f.tienda?.productsCount?.count ?? null,
      activos: ps ? ps.filter(p => p.status === 'ACTIVE').length : null,
      noActivos,
    },
    metacampos: metacamposDe(nodos(f.defs, 'producto')),
    plantillas: f.tema ? plantillas(f.tema.ficheros, 'product', ps ? ps.map(p => p.templateSuffix) : null) : null,
  };
}

// ------------------------------------------------------------------ contenido --
export function contenido(f) {
  const cols = nodos(f.colecciones, 'collections');
  const pags = nodos(f.paginas, 'pages');
  const arts = nodos(f.articulos, 'articles');
  // Sin la lista de entidades (conjunto que falló), las plantillas se cuentan pero «en uso» queda sin datos.
  const tpl = (tipo, obj, lista) => (f.tema ? plantillas(f.tema.ficheros, tipo, obj ? lista.map(x => x.templateSuffix) : null) : null);
  return {
    colecciones: {
      total: f.tienda?.collectionsCount?.count ?? cols.length,
      metacampos: metacamposDe(nodos(f.defs, 'coleccion')),
      plantillas: tpl('collection', f.colecciones, cols),
    },
    paginas: { total: f.tienda?.pagesCount?.count ?? pags.length, plantillas: tpl('page', f.paginas, pags) },
    blogs: !f.blogs || !f.articulos ? null : nodos(f.blogs, 'blogs').map(b => {
      const suyos = arts.filter(a => a.blog?.handle === b.handle);
      const publicados = suyos.filter(a => a.isPublished).length;
      return { titulo: b.title ?? b.handle, handle: b.handle, publicados, borradores: suyos.length - publicados, vacio: suyos.length === 0 };
    }),
  };
}

// ----------------------------------------------------------------------- mapa --
export function mapa(f) {
  const shop = f.tienda?.shop ?? {};
  const host = shop.primaryDomain?.host ?? null;
  const todos = nodos(f.menus, 'menus');
  // Dominios de la propia tienda: el principal, con y sin www, y el myshopify. Un enlace absoluto a
  // cualquiera de ellos se juzga como interno (se pasa como ruta a destinosDeMenu).
  const hostDe = url => { try { return new URL(url).host; } catch { return null; } };
  const propios = new Set([host, shop.myshopifyDomain, hostDe(shop.url)].filter(Boolean)
    .flatMap(h => [h, h.startsWith('www.') ? h.slice(4) : `www.${h}`]));
  const absoluta = url => {
    try { const u = new URL(url || '', 'https://relativa.invalid'); return u.host === 'relativa.invalid' ? null : u; } catch { return null; }
  };
  const items = [];
  const aplanar = lista => (lista ?? []).forEach(i => { items.push(i); aplanar(i.items); });
  todos.forEach(m => aplanar(m.items));
  const original = new Map();
  const copias = items.map(i => {
    const u = absoluta(i.url);
    const copia = { ...i, url: u && propios.has(u.host) ? u.pathname + u.search : i.url };
    original.set(copia, i);
    return copia;
  });
  const { rotos, vacios } = destinosDeMenu(copias, {
    locales: (f.idiomas?.shopLocales ?? []).map(l => String(l.locale).toLowerCase()),
    host,
    paginas: f.paginas ? nodos(f.paginas, 'pages') : null,
    colecciones: f.colecciones ? nodos(f.colecciones, 'collections') : null,
    blogs: f.blogs ? nodos(f.blogs, 'blogs') : null,
    articulos: nodos(f.articulos, 'articles'),
    productos: f.productos,
  });
  const marcas = new Map();
  rotos.forEach(x => marcas.set(original.get(x.item), { estado: 'roto', motivo: x.motivo }));
  vacios.forEach(x => marcas.set(original.get(x.item), { estado: 'vacio', motivo: x.motivo }));
  const externo = url => { const u = absoluta(url); return !!u && !propios.has(u.host); };
  // Los enlaces a la cuenta de cliente van al dominio de cuentas de Shopify: no «salen de la tienda».
  const estadoDe = i => (i.type === 'CUSTOMER_ACCOUNT_PAGE' ? 'cuenta' : externo(i.url) ? 'externo' : 'ok');
  const arbol = (lista, nivel) => (lista ?? []).map(i => ({
    titulo: i.title ?? '', url: i.url ?? '',
    ...(marcas.get(i) ?? { estado: estadoDe(i) }),
    hijos: nivel < 3 ? arbol(i.items, nivel + 1) : [],
  }));
  const menu = (m, zona) => ({ zona, handle: m.handle, titulo: m.title ?? m.handle, arbol: arbol(m.items, 1) });

  if (!f.menus) return { conTema: !!f.tema, menus: null, movil: null };
  const tema = f.tema ? menusDelTema(f.tema.dir) : null;
  if (!tema) return { conTema: false, menus: todos.map(m => menu(m, null)), movil: null };
  const porHandle = new Map(todos.map(m => [m.handle, m]));
  const usados = new Set();
  const enZona = (handles, zona) => handles.map(h => {
    usados.add(h);
    return porHandle.has(h) ? menu(porHandle.get(h), zona) : { zona, handle: h, titulo: null, arbol: [], noExiste: true };
  });
  const menus = [...enZona(tema.cabecera, 'cabecera'), ...enZona(tema.pie, 'pie')];
  menus.push(...todos.filter(m => !usados.has(m.handle)).map(m => menu(m, null)));
  return { conTema: true, menus, movil: compararMenuMovil({ tema, htmlHome: f.htmlHome }) };
}

export function datosFicha(rootDir) {
  const f = leerFoto(rootDir);
  return {
    fecha: f.meta.fecha ?? null,
    motivos: f.motivos,
    identidad: identidad(f),
    mercados: mercadosFicha(f),
    catalogo: catalogo(f),
    contenido: contenido(f),
    mapa: mapa(f),
  };
}

// Escapa "<" para que ningún texto de la tienda pueda cerrar el <script> de los datos.
const incrustar = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');

/** Escribe <dir>/informes/ficha.html; null si la foto no tiene la parte resumen. */
export function generarFicha(dir, { rootDir }) {
  const partes = leerJSON(join(rootDir, 'foto', 'datos', '_meta.json'), {})?.partes ?? [];
  if (!partes.includes('resumen')) return null;
  const datos = datosFicha(rootDir);
  const plantilla = readFileSync(join(rootDir, 'plantillas', 'ficha.html'), 'utf8');
  const titulo = `${datos.identidad.nombre || 'Tienda'} · Ficha de la tienda`.replace(/[<>&]/g, '');
  const html = plantilla.replace('__TITULO__', () => titulo).replace('__DATOS__', () => incrustar(datos));
  const out = join(dir, 'informes');
  mkdirSync(out, { recursive: true });
  const ruta = join(out, 'ficha.html');
  writeFileSync(ruta, html, 'utf8');
  return ruta;
}
