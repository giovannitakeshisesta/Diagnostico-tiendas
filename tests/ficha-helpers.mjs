// Foto falsa (con la forma real de foto/) para los tests de la ficha de la tienda.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tempDir, TEST_DOMAIN } from './helpers.mjs';

let FALTAN = {};
export function escribir(raiz, ruta, contenido) {
  const m = ruta.match(/^foto\/datos\/([^/.]+)\.json$/);
  if (m && FALTAN[m[1]]) return;
  const f = join(raiz, ruta);
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, typeof contenido === 'string' ? contenido : JSON.stringify(contenido));
}

const schema = settings => `<div></div>\n{% schema %}\n${JSON.stringify({ settings })}\n{% endschema %}\n`;
const linkList = id => ({ type: 'link_list', id, label: 'Menú' });

const MERCADOS = {
  markets: { nodes: [{ id: 'gid://shopify/Market/1', name: 'España', handle: 'es', status: 'ACTIVE', type: 'REGION',
    currencySettings: { baseCurrency: { currencyCode: 'EUR', currencyName: 'Euro' }, localCurrencies: false },
    webPresences: { nodes: [{ rootUrls: [{ locale: 'es', url: 'https://tienda.test/' }, { locale: 'en', url: 'https://tienda.test/en/' }] }] } }] },
  webPresences: { nodes: [] },
};

export const MENUS = {
  menus: { nodes: [
    { handle: 'main-menu', title: 'Menú principal', items: [
      { title: 'Catálogo', url: '/collections/catalogo', items: [{ title: 'Uno', url: '/products/p1', items: [] }] },
      { title: 'Roto', url: '/pages/no-existe', items: [] },
      { title: 'Noticias', url: '/blogs/news', items: [] },
      { title: 'Instagram', url: 'https://instagram.com/x', items: [] },
    ] },
    { handle: 'footer', title: 'Pie', items: [{ title: 'Contacto', url: '/pages/contacto', items: [] }] },
  ] },
};

/**
 * Crea <raiz>/foto/ con datos falsos y devuelve la raíz.
 * partes: las de _meta.json · web: objeto meta.web · themeStoreId · mercados: sustituye mercados.json
 * menus: sustituye menus.json · nombre: nombre de la tienda
 * faltan: { conjunto: status } → ese conjunto no se escribe y _meta.conjuntos lo marca con ese status
 * temaStatus: status de meta.tema; si no es 'ok', no se escribe foto/tema/
 */
export function fotoFicha({
  partes = ['resumen', 'productos', 'tema'], web = { status: 'ok', respuestas: 10 }, themeStoreId = null,
  mercados = MERCADOS, menus = MENUS, nombre = 'Tienda Test', faltan = {}, temaStatus = 'ok',
} = {}) {
  FALTAN = faltan;
  const raiz = tempDir('ficha-foto-');
  const d = ruta => `foto/datos/${ruta}`;
  const conTema = partes.includes('tema') && temaStatus === 'ok';
  escribir(raiz, d('_meta.json'), {
    estado: 'completa', fecha: '2026-12-17T08:00:00.000Z', tienda: 'x', partes,
    conjuntos: Object.entries(faltan).map(([nombre, status]) => ({ nombre, status, mensaje: `fallo en ${nombre}` })),
    web, html: { status: 'ok' }, ...(partes.includes('tema') ? { tema: { status: temaStatus } } : {}),
  });
  escribir(raiz, d('tienda.json'), {
    shop: { name: nombre, myshopifyDomain: TEST_DOMAIN, url: 'https://tienda.test', currencyCode: 'EUR',
      primaryDomain: { url: 'https://tienda.test', host: 'tienda.test', sslEnabled: true }, plan: { publicDisplayName: 'Development' } },
    productsCount: { count: 3 }, collectionsCount: { count: 1 }, pagesCount: { count: 2 }, blogsCount: { count: 2 },
  });
  escribir(raiz, d('idiomas.json'), { shopLocales: [
    { locale: 'es', name: 'Spanish', primary: true, published: true },
    { locale: 'en', name: 'English', primary: false, published: true },
    { locale: 'fr', name: 'French', primary: false, published: false },
  ] });
  escribir(raiz, d('mercados.json'), mercados);
  escribir(raiz, d('temas.json'), { themes: { nodes: [
    { name: 'Mi tema', role: 'MAIN', themeStoreId, updatedAt: '2026-12-01T00:00:00Z' },
    { name: 'Horizon', role: 'UNPUBLISHED', themeStoreId: 2481, updatedAt: '2026-12-01T00:00:00Z' },
  ] } });
  escribir(raiz, d('colecciones.json'), { collections: { nodes: [
    { id: 'c1', handle: 'catalogo', title: 'Catálogo', templateSuffix: null, productsCount: { count: 2 } },
  ] } });
  escribir(raiz, d('paginas.json'), { pages: { nodes: [
    { title: 'Contacto', handle: 'contacto', isPublished: true, templateSuffix: 'contact' },
    { title: 'Sobre', handle: 'sobre', isPublished: true, templateSuffix: null },
  ] } });
  escribir(raiz, d('blogs.json'), { blogs: { nodes: [
    { id: 'b1', handle: 'news', title: 'Noticias', templateSuffix: null, articlesCount: { count: 0 } },
    { id: 'b2', handle: 'blog', title: 'Blog', templateSuffix: null, articlesCount: { count: 3 } },
  ] } });
  escribir(raiz, d('articulos.json'), { articles: { nodes: [
    { handle: 'a1', isPublished: true, blog: { handle: 'blog' } },
    { handle: 'a2', isPublished: true, blog: { handle: 'blog' } },
    { handle: 'a3', isPublished: false, blog: { handle: 'blog' } },
  ] } });
  escribir(raiz, d('menus.json'), menus);
  const def = (namespace, key, metafieldsCount) => ({ namespace, key, name: key, type: { name: 'single_line_text_field' }, metafieldsCount });
  escribir(raiz, d('metacampos-definiciones.json'), {
    producto: { nodes: [def('custom', 'origen', 3), def('custom', 'nada', 0)] },
    coleccion: { nodes: [def('custom', 'banner', 0)] },
    pagina: { nodes: [] }, blog: { nodes: [] }, articulo: { nodes: [] }, variante: { nodes: [] }, tienda: { nodes: [] },
  });
  if (partes.includes('productos')) {
    const lineas = [
      { id: 'gid://shopify/Product/1', handle: 'p1', status: 'ACTIVE', templateSuffix: '', publishedAt: '2026-01-01T00:00:00Z' },
      { id: 'gid://shopify/Product/2', handle: 'p2', status: 'ACTIVE', templateSuffix: 'pack', publishedAt: '2026-01-01T00:00:00Z' },
      { id: 'gid://shopify/Product/3', handle: 'p3', status: 'DRAFT', templateSuffix: null, publishedAt: null },
      { namespace: 'judgeme', key: 'widget', type: 'string', __parentId: 'gid://shopify/Product/1' },
    ];
    escribir(raiz, d('productos.jsonl'), lineas.map(l => JSON.stringify(l)).join('\n') + '\n');
  }
  if (conTema) {
    const t = ruta => `foto/tema/${ruta}`;
    const ficheros = ['templates/product.json', 'templates/product.pack.json', 'templates/product.regalo.json',
      'templates/collection.json', 'templates/page.json', 'templates/page.contact.liquid', 'templates/index.json',
      'templates/customers/account.json', 'config/settings_data.json', 'config/settings_schema.json'];
    escribir(raiz, t('_ficheros.json'), ficheros.map(filename => ({ filename })));
    escribir(raiz, t('config/settings_schema.json'), [{ name: 'theme_info', theme_name: 'Horizon', theme_version: '4.3.0' }]);
    escribir(raiz, t('config/settings_data.json'), '/* auto-generated */\n' + JSON.stringify({ current: { blocks: {
      j: { type: 'shopify://apps/judge-me-reviews/blocks/judgeme_core/1', disabled: false },
      k: { type: 'shopify://apps/apagada/blocks/x/2', disabled: true },
    } } }));
    escribir(raiz, t('templates/index.json'), { sections: {} });
    escribir(raiz, t('sections/header-group.json'), { sections: { h: { type: 'header', settings: {},
      blocks: { m: { type: '_header-menu', settings: { menu: 'main-menu' } } } } } });
    escribir(raiz, t('sections/footer-group.json'), { sections: { f: { type: 'footer', settings: { menu: 'footer' } } } });
    escribir(raiz, t('sections/header.liquid'), schema([]));
    escribir(raiz, t('blocks/_header-menu.liquid'), schema([linkList('menu')]));
    escribir(raiz, t('sections/footer.liquid'), schema([linkList('menu')]));
  }
  const enlaces = ['/collections/catalogo', '/pages/no-existe', '/blogs/news', 'https://instagram.com/x'].map(h => `<a href="${h}">x</a>`).join('');
  escribir(raiz, 'foto/html/home.html', `<html><nav class="header-menu">${enlaces}</nav><nav class="menu-drawer__navigation">${enlaces}</nav></html>`);
  escribir(raiz, 'foto/html/_indice.json', [{ url: 'https://tienda.test', file: 'home.html', kind: 'home', locale: 'es' }]);
  FALTAN = {};
  return raiz;
}

// ---- DOM mínimo para ejecutar el script de plantillas/ficha.html en los tests ----
class Nodo {
  constructor(tag, texto = null) { this.tagName = tag; this.hijos = []; this.attrs = {}; this.className = ''; this._texto = texto; }
  append(...xs) { for (const x of xs) this.hijos.push(x); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  get textContent() { return this._texto ?? this.hijos.map((h) => h.textContent).join(''); }
  set textContent(v) { this._texto = String(v); this.hijos = []; }
  todos() { return [this, ...this.hijos.flatMap((h) => h.todos())]; }
}

/** Ejecuta el script de la plantilla con estos datos y devuelve el nodo #app. */
export function pintar(datos, plantilla) {
  const script = plantilla.match(/<script>\r?\n([\s\S]*?)<\/script>/)[1];
  const app = new Nodo('div');
  const document = {
    createElement: (tag) => new Nodo(tag),
    createTextNode: (t) => new Nodo('#text', t),
    getElementById: (id) => (id === 'datos' ? { textContent: JSON.stringify(datos) } : id === 'app' ? app : null),
    documentElement: { dataset: {} },
  };
  new Function('document', 'Node', script)(document, Nodo);
  return app;
}
export const conClase = (raiz, clase) => raiz.todos().filter((n) => n.className.split(' ').includes(clase));
