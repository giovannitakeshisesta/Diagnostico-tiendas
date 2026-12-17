// Foto de la tienda (SOLO LECTURA).
// Uso: node scripts/foto.mjs [--partes a,b] [--solo x,y] [--productos N] [--muestra N] [--url U]... [--scopes] [--estimar]
// Descarga datos de la Admin API, el tema publicado y el HTML público a foto/.
// La interpretación (foto/RESUMEN.md, seo/encabezados.md) la hace Claude con la skill ficha-tienda.
import { readdirSync, readFileSync, writeFileSync, rmSync, existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readEnv } from './lib/env.mjs';
import { makeCli } from './lib/cli.mjs';
import { runQueryFile } from './lib/graphql-runner.mjs';
import { runShopifyql } from './lib/shopifyql.mjs';
import { downloadTheme } from './lib/theme.mjs';
import { selectUrls } from './lib/urls.mjs';
import { comprobarContraseña, downloadPages, WEB_BLOQUEADA } from './lib/pages.mjs';
import { writeMeta, summarize } from './lib/meta.mjs';
import { PARTES, resolverPartes, conjuntosDe, scopesDe } from './lib/partes.mjs';
import { estimar } from './lib/estimacion.mjs';
import { descargarTraducciones } from './lib/traducciones.mjs';
import { crearRegistro } from './lib/registro-web.mjs';
import { detectarLogin } from './lib/login.mjs';
import { materializar } from './diagnostico/lib/materializar.mjs';
import { revisarSitemap } from './diagnostico/revisar-sitemap.mjs';
import { revisarUrls } from './diagnostico/revisar-urls.mjs';

// Resultado de la comprobación de contraseña de --estimar, en lenguaje llano.
export const MENSAJE_CONTRASEÑA = {
  abierta: 'Web: la tienda online está abierta (sin contraseña).',
  correcta: 'Web: la tienda tiene contraseña y la que has dado entra.',
  falta: 'AVISO: la tienda online tiene contraseña y no se ha dado (SHOPIFY_STOREFRONT_PASSWORD). Sin ella la web queda sin auditar.',
  incorrecta: 'AVISO: la tienda online tiene contraseña y la que has dado NO entra. Revísala antes de lanzar la foto.',
  error: 'Web: no se pudo comprobar la tienda online (sin conexión o error). La foto lo volverá a intentar.',
};

// Nombre del conjunto = fichero sin .graphql, sin .bulk y sin .shopifyql.
const nombreDe = (ruta) => ruta.split(/[\\/]/).pop().replace(/\.graphql$/, '').replace(/\.bulk$/, '').replace(/\.shopifyql$/, '');

function leerJSONSeguro(ruta) {
  try { return JSON.parse(readFileSync(ruta, 'utf8')); } catch { return null; }
}

// Idiomas publicados distintos del principal, de la foto (datos/idiomas.json).
export function localesSecundarios(datos) {
  return (leerJSONSeguro(join(datos, 'idiomas.json'))?.shopLocales || []).filter((l) => l.published && !l.primary).map((l) => l.locale);
}

// settings_data.json del tema puede empezar con un comentario /* … */ antes del JSON.
function leerSettingsData(tema) {
  try { return JSON.parse(readFileSync(join(tema, 'config', 'settings_data.json'), 'utf8').replace(/^\s*\/\*[\s\S]*?\*\//, '')); } catch { return null; }
}

function leerMetaPrevio(datos) {
  try { return JSON.parse(readFileSync(join(datos, '_meta.json'), 'utf8')); } catch { return null; }
}

// partes: lista de partes (null = todas). solo: nombres de conjunto más `tema` y `web`; si se da, gana sobre `partes`.
// opciones { productos, muestra, urls }: se guardan en meta.opciones y en foto/web/opciones.json (las usa el análisis web).
// storefrontPassword: contraseña de la tienda online si está protegida (nunca se guarda).
// pausa: ms que espera el registro de la web tras cada petición que no es página de la foto (300 salvo delayMs = 0, como en los tests).
export async function runFoto({ rootDir, cli, fetch, delayMs = 1000, pausa = delayMs === 0 ? 0 : 300, now = () => new Date(), storefrontPassword = null, partes = null, solo = null, opciones = {} }) {
  const env = readEnv(rootDir);
  const datos = join(rootDir, 'foto', 'datos');
  const tema = join(rootDir, 'foto', 'tema');
  const html = join(rootDir, 'foto', 'html');
  const web = join(rootDir, 'foto', 'web');
  const queryDir = join(rootDir, 'graphql', 'foto');

  // Qué se va a lanzar: se decide y valida todo antes de borrar nada.
  const todas = readdirSync(queryDir).filter((f) => f.endsWith('.graphql')).sort().map((f) => join(queryDir, f));
  let rutas, partesRes, hacerTema, hacerWeb, hacerTraducciones;
  if (solo) {
    const validos = new Set([...todas.map(nombreDe), 'tema', 'web', 'traducciones']);
    const malos = solo.filter((n) => !validos.has(n));
    if (malos.length) throw new Error(`--solo: nombre desconocido: ${malos.join(', ')}. Válidos: ${[...validos].join(', ')}`);
    rutas = todas.filter((r) => solo.includes(nombreDe(r)));
    partesRes = [];
    hacerTema = solo.includes('tema');
    hacerWeb = solo.includes('web');
    hacerTraducciones = solo.includes('traducciones');
  } else {
    const r = resolverPartes(partes);
    rutas = conjuntosDe(queryDir, r.partes);
    partesRes = r.partes;
    hacerTema = r.tema;
    hacerWeb = r.web;
    hacerTraducciones = r.partes.includes('traducciones');
  }
  const nombres = rutas.map(nombreDe);

  const previo = leerMetaPrevio(datos);

  // Con todas las partes la foto nueva sustituye por completo a la anterior; si no, se borra solo lo que se vuelve a descargar (spec 7.3 bis).
  if (!solo && partesRes.length === Object.keys(PARTES).length) {
    for (const d of [datos, tema, html, web]) rmSync(d, { recursive: true, force: true });
  }
  for (const n of nombres) {
    rmSync(join(datos, `${n}.json`), { force: true });
    rmSync(join(datos, `${n}.jsonl`), { force: true });
  }
  if (nombres.includes('rendimiento')) rmSync(join(datos, 'rendimiento'), { recursive: true, force: true });
  if (hacerTema) rmSync(tema, { recursive: true, force: true });
  if (hacerTraducciones) rmSync(join(datos, 'traducciones.json'), { force: true });
  if (hacerWeb) for (const d of [html, web]) rmSync(d, { recursive: true, force: true });
  if (!solo) {
    if (partesRes.includes('resumen')) rmSync(join(rootDir, 'foto', 'RESUMEN.md'), { force: true });
    if (partesRes.includes('encabezados')) rmSync(join(rootDir, 'seo', 'encabezados.md'), { force: true });
  }
  mkdirSync(datos, { recursive: true });

  const meta = {
    estado: 'en_curso',
    fecha: now().toISOString(),
    apiVersion: env.apiVersion || 'estable por defecto del CLI',
    cliVersion: cli.version ? await cli.version() : null,
    tienda: env.domain,
    partes: solo ? (previo?.partes ?? []) : partesRes, // R10: --solo conserva las partes de la foto anterior
    ...(solo ? { solo } : {}),
    opciones: !hacerWeb && previo?.opciones ? previo.opciones : opciones, // R10: se conservan si no se relanza web
    // Los conjuntos que no se relanzan conservan su entrada y su fecha.
    conjuntos: (previo?.conjuntos || []).filter((c) => !nombres.includes(c.nombre)),
    tema: !hacerTema && previo?.tema ? previo.tema : { status: 'omitido' },
    traducciones: !hacerTraducciones && previo?.traducciones ? previo.traducciones : { status: 'omitido' },
    html: !hacerWeb && previo?.html ? previo.html : { status: 'omitido' },
    web: !hacerWeb && previo?.web ? previo.web : { status: 'omitido' }, // la rellena la visita web (paso 3)
  };
  const guardar = () => { meta.conjuntos.sort((a, b) => a.nombre.localeCompare(b.nombre)); writeMeta(datos, meta); };

  // El registro existe desde el principio: si la foto se corta, se ve que está a medias.
  guardar();

  // 1. Admin API: los conjuntos de las partes activas, uno a uno.
  for (const ruta of rutas) {
    const start = Date.now();
    const nombre = nombreDe(ruta);
    const fecha = now().toISOString();
    try {
      let r;
      if (/\.shopifyql\.graphql$/.test(ruta)) r = await runShopifyql(cli, ruta, join(queryDir, 'shopifyql'), datos);
      else r = await runQueryFile(cli, ruta, datos);
      meta.conjuntos.push({ nombre, status: r.status, count: r.count, fecha, duracionMs: Date.now() - start, ...(r.mensaje ? { mensaje: r.mensaje } : {}) });
      if (r.apiVersion && !env.apiVersion) meta.apiVersion = r.apiVersion;
    } catch (e) {
      meta.conjuntos.push({ nombre, status: e.kind || 'error', count: null, fecha, duracionMs: Date.now() - start, mensaje: e.message });
    }
    guardar();
  }

  // 1 bis. Traducciones (parte `traducciones`): un idioma y un tipo de recurso cada vez.
  if (hacerTraducciones) {
    const start = Date.now();
    const locales = localesSecundarios(datos);
    if (!locales.length) meta.traducciones = { status: 'omitido', mensaje: 'La tienda tiene un solo idioma publicado' };
    else {
      try {
        meta.traducciones = await descargarTraducciones(cli, join(rootDir, 'graphql', 'foto-traducciones', 'traducciones.graphql'), datos, { locales });
      } catch (e) {
        meta.traducciones = { status: e.kind || 'error', mensaje: e.message };
      }
    }
    meta.traducciones.fecha = now().toISOString();
    meta.traducciones.duracionMs = Date.now() - start;
    guardar();
  }

  // 2. Tema publicado.
  if (hacerTema && existsSync(join(datos, 'temas.json'))) {
    try {
      meta.tema = await downloadTheme(cli, datos, tema, join(rootDir, 'graphql', 'foto-tema'));
    } catch (e) {
      meta.tema = { status: e.kind || 'error', mensaje: e.message };
    }
  }

  // 3. Visita web completa: una sola vez, todo lo que el análisis necesitará (se reproduce después sin red).
  if (hacerWeb && existsSync(join(datos, 'tienda.json'))) {
    const partesWeb = meta.partes; // con --solo web, las de la foto anterior
    const hacerLogin = partesWeb.includes('login');
    const hacerSeo = partesWeb.includes('seo');
    const hacerSitemap = resolverPartes(partesWeb).sitemap;
    let temporal = null;
    try {
      const base = String(leerJSONSeguro(join(datos, 'tienda.json'))?.shop?.primaryDomain?.url || '').replace(/\/+$/, '');
      // R12: el host de la tienda se fija explícito; la cookie de la contraseña no sale de él.
      const registro = crearRegistro({ fetch, pausa: 0, host: base ? new URL(base).host : null });

      // 3.1 Páginas de la foto (ritmo de delayMs; el registro no añade pausa).
      const r = await downloadPages(selectUrls(datos, { idiomas: partesWeb.includes('idiomas') }), html, { fetch, delayMs, password: storefrontPassword, registro });
      const errores = r.pages.filter((p) => p.error || (p.httpStatus && p.httpStatus >= 400)).length;
      meta.html = {
        status: r.status === 'ok' && errores ? 'parcial' : r.status,
        paginas: r.pages.length,
        errores,
        idiomaDistinto: r.pages.filter((p) => p.langMismatch).length,
      };

      // 3.2 Resto de la visita, con la pausa del registro.
      // Web bloqueada (sin contraseña o contraseña incorrecta): todo lo demás devolvería la página de contraseña; no se visita.
      const bloqueada = WEB_BLOQUEADA.includes(r.status);
      registro.pausa = pausa;
      const problemas = [];
      const norm = { productos: opciones.productos ?? null, muestra: opciones.muestra ?? null, urls: opciones.urls ?? [] };
      if (!bloqueada && (hacerSitemap || hacerSeo)) {
        // revisarSitemap/revisarUrls escriben ficheros: van contra un temporal que se borra; sus hallazgos se descartan aquí.
        temporal = mkdtempSync(join(tmpdir(), 'foto-web-'));
        try {
          materializar(rootDir, temporal, partesWeb);
          const obtener = (u, o) => registro.obtener(u, o);
          const conContraseña = registro.conContraseña;
          if (hacerSitemap) await revisarSitemap(temporal, { obtener, muestra: norm.muestra ?? undefined, conContraseña });
          if (hacerSeo) await revisarUrls(temporal, { obtener, productos: norm.productos ?? undefined, urls: norm.urls, conContraseña });
        } catch (e) {
          problemas.push(e.message);
        }
      }

      // 3.3 Página de login de clientes (puede saltar a otro host: la cookie no la sigue).
      let login = null;
      if (hacerLogin && base && !bloqueada) {
        const cuentas = leerJSONSeguro(join(datos, 'cuentas-cliente.json'))?.shop?.customerAccountsV2 ?? null;
        const respuesta = await registro.obtener(`${base}/account/login`);
        login = detectarLogin({ cuentas, respuesta, settingsData: leerSettingsData(tema) });
      }

      // 3.4 Se graba todo.
      registro.guardar(web);
      writeFileSync(join(web, 'opciones.json'), JSON.stringify(norm, null, 2));
      if (login) writeFileSync(join(web, 'login.json'), JSON.stringify(login, null, 2));
      meta.web = {
        status: bloqueada ? r.status : problemas.length ? 'parcial' : (r.status === 'ok' ? 'ok' : r.status),
        respuestas: registro.entradas.size,
        conContraseña: registro.conContraseña,
        ...(problemas.length ? { mensaje: problemas.join(' · ') } : {}),
      };
    } catch (e) {
      meta.html = { status: 'error', mensaje: e.message };
      meta.web = { status: 'error', mensaje: e.message };
    } finally {
      if (temporal) rmSync(temporal, { recursive: true, force: true });
    }
  }

  meta.estado = 'completa';
  guardar();
  return meta;
}

// Argumentos de la línea de comandos. Repetible: --url.
export function parseArgs(argv) {
  const a = { partes: null, solo: null, scopes: false, estimar: false, opciones: { productos: null, muestra: null, urls: [] } };
  const lista = (v) => v.split(',').map((x) => x.trim()).filter(Boolean);
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const valor = () => {
      const v = argv[++i];
      if (v == null || v.startsWith('--')) throw new Error(`Falta el valor de ${k}`);
      return v;
    };
    if (k === '--partes') a.partes = lista(valor());
    else if (k === '--solo') a.solo = lista(valor());
    else if (k === '--productos' || k === '--muestra') {
      const n = Number(valor());
      if (!Number.isInteger(n) || n < 0) throw new Error(`${k} necesita un número entero`);
      a.opciones[k.slice(2)] = n;
    } else if (k === '--url') a.opciones.urls.push(valor());
    else if (k === '--scopes') a.scopes = true;
    else if (k === '--estimar') a.estimar = true;
    else throw new Error(`Opción desconocida: ${k}`);
  }
  return a;
}

const isMain = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isMain) {
  const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..');
  try {
    const args = parseArgs(process.argv.slice(2));
    if (args.scopes) {
      // No necesita tienda ni CLI: solo lee las cabeceras de graphql/foto.
      console.log(scopesDe(rootDir, resolverPartes(args.partes).partes).join(','));
    } else if (args.estimar) {
      const env = readEnv(rootDir);
      const cli = makeCli(env);
      const datos = join(rootDir, 'foto', 'datos');
      const metaPrevio = leerMetaPrevio(datos);
      const partesPedidas = resolverPartes(args.partes).partes;
      // Con idiomas o traducciones también hace falta saber cuántos idiomas hay publicados.
      const conIdiomas = partesPedidas.some((p) => p === 'idiomas' || p === 'traducciones');
      await runFoto({ rootDir, cli, fetch: globalThis.fetch, solo: conIdiomas ? ['tienda', 'idiomas'] : ['tienda'] });
      const tienda = JSON.parse(readFileSync(join(datos, 'tienda.json'), 'utf8'));
      const idiomas = conIdiomas ? localesSecundarios(datos).length : 0;
      const r = estimar({ tienda, partes: partesPedidas, metaPrevio, idiomas });
      if (conIdiomas) console.log(idiomas ? `Idiomas secundarios publicados: ${idiomas}.` : 'La tienda tiene un solo idioma publicado: la revisión de traducciones no tendrá nada que comparar.');
      console.log(`Estimación: ~${r.segundos} s (${Object.entries(r.detalle).map(([p, s]) => `${p} ${Math.round(s)} s`).join(', ')})`);
      console.log(r.grande ? 'Tienda grande: conviene confirmar antes de lanzar la foto completa.' : 'Tamaño normal.');
      // Si alguna parte marcada visita la web, se comprueba antes la contraseña de la tienda online.
      const base = tienda?.shop?.primaryDomain?.url;
      if (resolverPartes(args.partes).web && base) {
        const c = await comprobarContraseña({ url: base, password: process.env.SHOPIFY_STOREFRONT_PASSWORD || null });
        console.log(MENSAJE_CONTRASEÑA[c]);
        if (c === 'falta' || c === 'incorrecta') process.exitCode = 2; // aviso: no es un fallo del script, pero no conviene lanzar así
      }
    } else {
      const cli = makeCli(readEnv(rootDir));
      // La contraseña de la tienda online llega por entorno, nunca desde un fichero del repo.
      const storefrontPassword = process.env.SHOPIFY_STOREFRONT_PASSWORD || null;
      const meta = await runFoto({ rootDir, cli, fetch: globalThis.fetch, storefrontPassword, partes: args.partes, solo: args.solo, opciones: args.opciones });
      console.log(summarize(meta));
    }
  } catch (e) {
    console.error(`No se pudo hacer la foto: ${e.message}`);
    process.exitCode = 1;
  }
}
