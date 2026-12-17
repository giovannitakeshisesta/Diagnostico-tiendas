// Adaptador foto → datos/ de la auditoría: fabrica <destDir>/datos/ con la forma que
// guardaba exportar-todo.mjs (envoltorio { data }), para que los scripts de la auditoría
// se porten literales. Solo lee de <rootDir>/foto y de las cabeceras de graphql/foto.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { leerCabecera } from '../../lib/partes.mjs';
import { WEB_BLOQUEADA } from '../../lib/pages.mjs';

const NO_MARCADA = 'Parte no marcada en este diagnóstico';

// nombre de bloque de la auditoría → conjunto de la foto (y fichero .graphql con la cabecera)
const BLOQUES = [
  { nombre: 'shop', conjunto: 'tienda', query: 'tienda' },
  { nombre: 'shop-locales', conjunto: 'idiomas', query: 'idiomas' },
  { nombre: 'products', conjunto: 'productos', query: 'productos.bulk' },
  { nombre: 'collections', conjunto: 'colecciones', query: 'colecciones' },
  { nombre: 'pages', conjunto: 'paginas', query: 'paginas' },
  { nombre: 'articles', conjunto: 'articulos', query: 'articulos' },
  { nombre: 'blogs', conjunto: 'blogs', query: 'blogs' }, // DIAGNÓSTICO: para los enlaces de menú a blogs

  { nombre: 'url-redirects', conjunto: 'redirecciones', query: 'redirecciones' },
  { nombre: 'menus', conjunto: 'menus', query: 'menus' },
  { nombre: 'theme-main', conjunto: 'temas', query: 'temas' },
];

// DIAGNÓSTICO: nodosDe/buscarConexion de la auditoría solo reconocen conexiones con `pageInfo`;
// se añade a toda raíz con `nodes` que no lo traiga (productos del JSONL, conjuntos vacíos).
const SIN_PAGINAS = { hasNextPage: false, endCursor: null };
function conPageInfo(data) {
  if (!data || typeof data !== 'object') return data;
  const r = {};
  for (const [k, v] of Object.entries(data)) {
    r[k] = v && Array.isArray(v.nodes) && !v.pageInfo ? { ...v, pageInfo: SIN_PAGINAS } : v;
  }
  return r;
}

const leerJSON = (ruta) => (existsSync(ruta) ? JSON.parse(readFileSync(ruta, 'utf8')) : null);
function guardar(destDatos, nombre, obj) {
  writeFileSync(join(destDatos, `${nombre}.json`), JSON.stringify(obj, null, 2));
}

function cabecera(rootDir, query) {
  const ruta = join(rootDir, 'graphql', 'foto', `${query}.graphql`);
  return existsSync(ruta) ? leerCabecera(readFileSync(ruta, 'utf8')) : { parte: 'base', scopes: [] };
}
const scopeDe = (c) => (c.scopes.length ? c.scopes.join(',') : '—');

// El tipo de cada línea hija sale del gid; los metacampos pueden venir sin id.
function tipoDe(l) {
  const m = typeof l.id === 'string' ? l.id.match(/^gid:\/\/shopify\/([A-Za-z0-9_]+)\//) : null;
  if (m) return m[1];
  return l.namespace !== undefined && l.key !== undefined ? 'Metafield' : null;
}

// Dos pasadas: 1) productos raíz, 2) hijos por __parentId. No depende del orden.
export function productosDeJsonl(texto) {
  const lineas = texto.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));
  const porId = new Map();
  const orden = [];
  for (const l of lineas) {
    if (l.__parentId) continue;
    const p = { ...l, variants: { nodes: [] }, media: { nodes: [] }, collections: { nodes: [] }, metafields: { nodes: [] } };
    porId.set(l.id, p);
    orden.push(p);
  }
  for (const l of lineas) {
    if (!l.__parentId) continue;
    const p = porId.get(l.__parentId);
    if (!p) continue;
    const { __parentId, ...hijo } = l;
    const tipo = tipoDe(l);
    if (tipo === 'ProductVariant') {
      // R8: el código de barras es el escalar `barcode`; se expone con la forma `barcodes.nodes` de la auditoría.
      hijo.barcodes = { nodes: l.barcode ? [{ type: null, value: l.barcode }] : [] };
      p.variants.nodes.push(hijo);
    } else if (tipo === 'Collection') p.collections.nodes.push(hijo);
    else if (tipo === 'Metafield') p.metafields.nodes.push(hijo);
    else if (tipo) p.media.nodes.push(hijo); // MediaImage, Video, ExternalVideo, Model3d…
  }
  return orden;
}

// Ficheros de texto de foto/tema (sin _ficheros.json, .url ni binarios).
function ficherosDeTema(temaDir) {
  const nodes = [];
  const recorrer = (dir, prefijo) => {
    for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const rel = prefijo ? `${prefijo}/${e.name}` : e.name;
      if (e.isDirectory()) recorrer(join(dir, e.name), rel);
      else if (rel !== '_ficheros.json' && !rel.endsWith('.url')) {
        const buf = readFileSync(join(dir, e.name));
        if (!buf.includes(0)) nodes.push({ filename: rel, body: { content: buf.toString('utf8') } });
      }
    }
  };
  if (existsSync(temaDir)) recorrer(temaDir, '');
  return nodes;
}

export function materializar(rootDir, destDir, partes) {
  const foto = join(rootDir, 'foto');
  const datosFoto = join(foto, 'datos');
  const destDatos = join(destDir, 'datos');
  mkdirSync(destDatos, { recursive: true });

  const meta = leerJSON(join(datosFoto, '_meta.json')) || {};
  const metaDe = (n) => (meta.conjuntos || []).find((c) => c.nombre === n);
  const activa = (parte) => parte === 'base' || partes.includes(parte);
  const exportadoEn = meta.fecha || null;
  const bloques = {};

  // Resultado de un bloque según la meta del conjunto.
  const estado = (conjunto, scope) => {
    const m = metaDe(conjunto);
    if (!m) return { ok: false, scope, error: 'Conjunto no descargado en la foto' };
    if (m.status !== 'ok') return { ok: false, scope, error: m.mensaje || m.status };
    return { ok: true, scope };
  };

  for (const b of BLOQUES) {
    const cab = cabecera(rootDir, b.query);
    const scope = scopeDe(cab);
    // DIAGNÓSTICO: parte no marcada → fichero sin nodos (los scripts de la auditoría lo leen como vacío) y bloque ok:false, aunque haya datos viejos en la foto.
    if (!activa(cab.parte)) {
      bloques[b.nombre] = { ok: false, scope, error: NO_MARCADA };
      if (b.nombre === 'products') guardar(destDatos, 'products', { fuente: 'foto', exportadoEn, data: conPageInfo({ products: { nodes: [] } }) });
      else if (b.nombre === 'url-redirects') guardar(destDatos, 'url-redirects', { fuente: 'foto', exportadoEn, data: conPageInfo({ urlRedirects: { nodes: [] } }) });
      continue;
    }
    let r = estado(b.conjunto, scope);
    let data = null;
    if (r.ok) {
      if (b.nombre === 'products') {
        const ruta = join(datosFoto, 'productos.jsonl');
        if (existsSync(ruta)) data = { products: { nodes: productosDeJsonl(readFileSync(ruta, 'utf8')) } };
      } else {
        data = leerJSON(join(datosFoto, `${b.conjunto}.json`));
      }
      if (!data) r = { ok: false, scope, error: 'Fichero de la foto no encontrado' };
    }
    if (data) {
      if (b.nombre === 'shop') {
        // R4: customerAccountsV2 viene de cuentas-cliente.json (parte login).
        const cc = activa(cabecera(rootDir, 'cuentas-cliente').parte) ? leerJSON(join(datosFoto, 'cuentas-cliente.json')) : null;
        data = { ...data, shop: { ...data.shop, ...(cc?.shop?.customerAccountsV2 ? { customerAccountsV2: cc.shop.customerAccountsV2 } : {}) } };
      } else if (b.nombre === 'theme-main') {
        const main = (data.themes?.nodes || []).find((t) => t.role === 'MAIN');
        data = { themes: { nodes: main ? [main] : [] } };
        if (!main) r = { ok: false, scope, error: 'La tienda no tiene tema publicado (rol MAIN)' };
      }
      guardar(destDatos, b.nombre, { fuente: 'foto', exportadoEn, data: conPageInfo(data) });
    }
    if (r.ok) {
      const n = data && Object.values(data).map((v) => v?.nodes?.length).find((x) => x !== undefined);
      if (n !== undefined) r.n = n;
    }
    bloques[b.nombre] = r;
  }

  // theme-files: parte `tema`, desde foto/tema/.
  {
    const scope = 'read_themes';
    const mainTema = ((leerJSON(join(datosFoto, 'temas.json')) || {}).themes?.nodes || []).find((t) => t.role === 'MAIN');
    const nombre = mainTema?.name ?? null;
    if (!partes.includes('tema')) {
      bloques['theme-files'] = { ok: false, scope, error: NO_MARCADA };
      guardar(destDatos, 'theme-files', { tema: nombre, exportadoEn, data: { theme: { name: nombre, files: { nodes: [] } } } });
    } else if (!meta.tema || !['ok', 'parcial'].includes(meta.tema.status)) {
      bloques['theme-files'] = { ok: false, scope, error: meta.tema?.mensaje || meta.tema?.status || 'Tema no descargado en la foto' };
    } else {
      const nodes = ficherosDeTema(join(foto, 'tema'));
      guardar(destDatos, 'theme-files', { tema: nombre, exportadoEn, data: { theme: { name: nombre, files: { nodes } } } });
      bloques['theme-files'] = { ok: true, scope, n: nodes.length, tema: nombre };
    }
  }

  // rendimiento-<n>: un bloque por consulta ShopifyQL.
  {
    const cab = cabecera(rootDir, 'rendimiento.shopifyql');
    const scope = scopeDe(cab);
    const dirQL = join(rootDir, 'graphql', 'foto', 'shopifyql');
    const nombres = existsSync(dirQL)
      ? readdirSync(dirQL).filter((f) => f.endsWith('.shopifyql')).sort().map((f) => f.replace(/^\d+-/, '').replace('.shopifyql', ''))
      : [];
    const dirRend = join(datosFoto, 'rendimiento');
    for (const n of existsSync(dirRend) ? readdirSync(dirRend) : []) {
      const m = n.match(/^rendimiento-(.+)\.json$/);
      if (m && !nombres.includes(m[1])) nombres.push(m[1]);
    }
    for (const n of nombres) {
      const bloque = `rendimiento-${n}`;
      if (!activa(cab.parte)) { bloques[bloque] = { ok: false, scope, error: NO_MARCADA }; continue; }
      const origen = join(dirRend, `${bloque}.json`);
      if (existsSync(origen)) {
        copyFileSync(origen, join(destDatos, `${bloque}.json`));
        bloques[bloque] = { ok: true, scope };
      } else {
        const r = estado('rendimiento', scope);
        bloques[bloque] = r.ok ? { ok: false, scope, error: 'Fichero de la foto no encontrado' } : r;
      }
    }
  }

  // Copias de la parte web (las crea la Task 11; pueden no existir).
  if (partes.includes('login')) {
    if (existsSync(join(foto, 'web', 'login.json'))) copyFileSync(join(foto, 'web', 'login.json'), join(destDatos, 'login.json'));
  }
  // DIAGNÓSTICO: opciones.json se copia siempre que exista (no depende de una parte concreta).
  if (existsSync(join(foto, 'web', 'opciones.json'))) copyFileSync(join(foto, 'web', 'opciones.json'), join(destDatos, 'web-opciones.json'));

  // DIAGNÓSTICO: revisión de idiomas (básica): el índice de páginas con los pares de cada idioma.
  if (partes.includes('idiomas')) {
    const indice = join(foto, 'html', '_indice.json');
    if (existsSync(indice)) {
      copyFileSync(indice, join(destDatos, 'paginas-html.json'));
      bloques['paginas-html'] = { ok: true, scope: '—' };
    } else bloques['paginas-html'] = { ok: false, scope: '—', error: 'La foto no tiene las páginas de la web (foto/html/_indice.json)' };
  }
  // DIAGNÓSTICO: revisión de traducciones (intermedia): datos/traducciones.json de la foto.
  if (partes.includes('traducciones')) {
    const t = meta.traducciones || { status: 'omitido' };
    const origen = join(datosFoto, 'traducciones.json');
    if (['ok', 'parcial'].includes(t.status) && existsSync(origen)) {
      copyFileSync(origen, join(destDatos, 'traducciones.json'));
      bloques.traducciones = t.status === 'ok' ? { ok: true, scope: 'read_translations', n: t.recursos } : { ok: false, scope: 'read_translations', error: t.mensaje || 'parcial' };
    } else if (t.status === 'omitido' && /un solo idioma/.test(t.mensaje || '')) {
      bloques.traducciones = { ok: true, scope: 'read_translations', n: 0 }; // nada que revisar
    } else {
      bloques.traducciones = { ok: false, scope: 'read_translations', error: t.mensaje || t.status || 'Traducciones no descargadas en la foto' };
    }
  }

  // DIAGNÓSTICO: la web pública como bloque: «sin datos» si se quedó en la página de contraseña.
  if (WEB_BLOQUEADA.includes(meta.web?.status)) {
    bloques.web = { ok: false, scope: 'contraseña de la tienda online', error: meta.web.status === 'contraseña_incorrecta' ? 'La contraseña dada no entra' : 'Tienda con contraseña y no se dio' };
  }

  guardar(destDatos, '_export', { tienda: meta.tienda ?? null, fecha: exportadoEn, bloques });
  return { bloques };
}
