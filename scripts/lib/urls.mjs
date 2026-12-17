// Elige qué URLs públicas descargar a partir de foto/datos (spec 7.5). Función pura sobre ficheros.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const MENU_HANDLES = ['main-menu', 'footer'];

function readJson(dir, name) {
  const f = join(dir, name);
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
}

function readProducts(dir) {
  const f = join(dir, 'productos.jsonl');
  if (!existsSync(f)) return [];
  return readFileSync(f, 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l))
    .filter((o) => !o.__parentId && o.handle);
}

const trimSlash = (u) => u.replace(/\/+$/, '');
const tpl = (suffix) => suffix || 'default';

// Primer elemento por cada plantilla distinta, en el orden de los datos.
function onePerTemplate(items) {
  const seen = new Map();
  for (const it of items) if (!seen.has(tpl(it.templateSuffix))) seen.set(tpl(it.templateSuffix), it);
  return [...seen.entries()];
}

function menuPaths(items, out = []) {
  for (const it of items || []) {
    if (typeof it.url === 'string' && it.url.startsWith('/')) out.push(it.url);
    menuPaths(it.items, out);
  }
  return out;
}

// idiomas: parte `idiomas` marcada (más páginas por idioma, emparejadas con el principal).
export function selectUrls(datosDir, { idiomas = false } = {}) {
  const tienda = readJson(datosDir, 'tienda.json');
  const base = trimSlash(tienda?.shop?.primaryDomain?.url || '');
  if (!base) return [];

  const locales = readJson(datosDir, 'idiomas.json')?.shopLocales || [];
  const primary = locales.find((l) => l.primary)?.locale || 'default';
  // Activos; dentro de cada plantilla se prefieren los que traen onlineStoreUrl (publicados).
  // No se descartan los que no la traen: con la tienda protegida por contraseña la API la
  // devuelve null aunque la página exista (comprobado en una tienda real).
  const active = readProducts(datosDir).filter((p) => p.status === 'ACTIVE');
  const publicado = (p) => p.onlineStoreUrl || p.publishedAt;
  const products = [...active.filter(publicado), ...active.filter((p) => !publicado(p))];

  const out = [];
  const seen = new Set();
  const add = (url, kind, template, locale, par = null) => {
    if (seen.has(url)) return;
    seen.add(url);
    out.push({ url, kind, template, locale, ...(par ? { par } : {}) });
  };

  // Idioma principal.
  add(base, 'home', 'index', primary);
  for (const [t, p] of onePerTemplate(products)) add(`${base}/products/${p.handle}`, 'producto', t, primary);

  const colecciones = (readJson(datosDir, 'colecciones.json')?.collections?.nodes || []).filter((c) => (c.productsCount?.count || 0) > 0);
  for (const [t, c] of onePerTemplate(colecciones)) add(`${base}/collections/${c.handle}`, 'coleccion', t, primary);

  const paginas = (readJson(datosDir, 'paginas.json')?.pages?.nodes || []).filter((p) => p.isPublished);
  for (const [t, p] of onePerTemplate(paginas)) add(`${base}/pages/${p.handle}`, 'pagina', t, primary);

  const blogs = readJson(datosDir, 'blogs.json')?.blogs?.nodes || [];
  for (const [t, b] of onePerTemplate(blogs)) add(`${base}/blogs/${b.handle}`, 'blog', t, primary);

  const articulos = (readJson(datosDir, 'articulos.json')?.articles?.nodes || []).filter((a) => a.isPublished && a.blog?.handle);
  for (const [t, a] of onePerTemplate(articulos)) add(`${base}/blogs/${a.blog.handle}/${a.handle}`, 'articulo', t, primary);

  // La API puede devolver los enlaces del menú con el prefijo de otro idioma (/en/...):
  // se quita para leerlos en el idioma principal.
  const otherLocales = locales.filter((l) => !l.primary).map((l) => l.locale.toLowerCase());
  const toPrimary = (path) => {
    for (const loc of otherLocales) {
      const prefix = `/${loc}`;
      if (path.toLowerCase() === prefix) return '/';
      if (path.toLowerCase().startsWith(`${prefix}/`)) return path.slice(prefix.length);
    }
    return path;
  };

  const menus = readJson(datosDir, 'menus.json')?.menus?.nodes || [];
  for (const handle of MENU_HANDLES) {
    const menu = menus.find((m) => m.handle === handle);
    if (!menu) continue;
    for (const path of menuPaths(menu.items).map(toPrimary)) {
      const url = path === '/' ? base : `${base}${path}`;
      add(url, 'menu', path.replace(/^\/+/, '').replace(/[^a-z0-9]+/gi, '-') || 'index', primary);
    }
  }

  // Idiomas adicionales publicados: home y el primer producto.
  const presences = readJson(datosDir, 'mercados.json')?.webPresences?.nodes || [];
  const rootFor = (locale) => {
    for (const wp of presences) {
      const r = (wp.rootUrls || []).find((x) => x.locale === locale);
      if (r?.url) return trimSlash(r.url);
    }
    return `${base}/${locale}`;
  };
  // Cada página de otro idioma lleva `par`: la URL equivalente en el idioma principal (la revisión de idiomas las compara).
  // Sin la parte `idiomas`: home y el primer producto. Con ella: home, 1 colección, 2 productos, 1 página y 1 artículo.
  const equivalentes = [{ ruta: '', kind: 'home', template: 'index' }];
  if (products[0]) equivalentes.push({ ruta: `/products/${products[0].handle}`, kind: 'producto', template: tpl(products[0].templateSuffix) });
  if (idiomas) {
    if (products[1]) equivalentes.push({ ruta: `/products/${products[1].handle}`, kind: 'producto', template: tpl(products[1].templateSuffix) });
    if (colecciones[0]) equivalentes.push({ ruta: `/collections/${colecciones[0].handle}`, kind: 'coleccion', template: tpl(colecciones[0].templateSuffix) });
    if (paginas[0]) equivalentes.push({ ruta: `/pages/${paginas[0].handle}`, kind: 'pagina', template: tpl(paginas[0].templateSuffix) });
    if (articulos[0]) equivalentes.push({ ruta: `/blogs/${articulos[0].blog.handle}/${articulos[0].handle}`, kind: 'articulo', template: tpl(articulos[0].templateSuffix) });
    for (const e of equivalentes) add(`${base}${e.ruta}`, e.kind, e.template, primary); // el par en el idioma principal
  }
  for (const l of locales.filter((x) => x.published && !x.primary)) {
    const root = rootFor(l.locale);
    for (const e of equivalentes) add(`${root}${e.ruta}`, e.kind, e.template, l.locale, `${base}${e.ruta}`);
  }

  return out;
}
