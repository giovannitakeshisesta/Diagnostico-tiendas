import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tempDir } from './helpers.mjs';
import { leerJSONTema, menusDelTema, bloqueConClase, compararMenuMovil } from '../scripts/diagnostico/lib/menus-tema.mjs';

function escribir(raiz, ruta, contenido) {
  const f = join(raiz, ruta);
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, typeof contenido === 'string' ? contenido : JSON.stringify(contenido));
}

const schema = obj => `<div>{{ x }}</div>\n{% schema %}\n${JSON.stringify(obj)}\n{% endschema %}\n`;

function temaFalso({ movil = false } = {}) {
  const raiz = tempDir('tema-');
  escribir(raiz, 'sections/header-group.json', '/* Generado por Shopify */\n' + JSON.stringify({
    sections: {
      cab: {
        type: 'header',
        settings: { customer_account_menu: 'cuenta', ...(movil ? { mobile_menu: 'menu-movil' } : {}) },
        blocks: { m: { type: '_header-menu', settings: { menu: 'main-menu' } } },
      },
    },
  }));
  escribir(raiz, 'sections/footer-group.json', {
    sections: {
      pie: { type: 'footer-custom', settings: { menu_title_1: 'Catálogo', menu_1: 'catalogo', menu_2: 'empresa' } },
      sub: { type: 'subfooter-custom', settings: { menu: 'legal' } },
    },
  });
  escribir(raiz, 'sections/header.liquid', schema({
    settings: [
      { type: 'link_list', id: 'customer_account_menu', label: 'Cuenta' },
      ...(movil ? [{ type: 'link_list', id: 'mobile_menu', label: 'Menú móvil' }] : []),
    ],
  }));
  escribir(raiz, 'blocks/_header-menu.liquid', schema({ settings: [{ type: 'link_list', id: 'menu', label: 'Menú' }] }));
  escribir(raiz, 'sections/footer-custom.liquid', schema({
    settings: [
      { type: 'text', id: 'menu_title_1', label: 'Título' },
      { type: 'link_list', id: 'menu_1', label: 'Menú' },
      { type: 'link_list', id: 'menu_2', label: 'Menú' },
    ],
  }));
  escribir(raiz, 'sections/subfooter-custom.liquid', schema({ settings: [{ type: 'link_list', id: 'menu', label: 'Menú legal' }] }));
  return raiz;
}

test('menusDelTema: lee link_list de secciones y bloques por el schema, no por el nombre; el menú de cuenta va al final', () => {
  assert.deepEqual(menusDelTema(temaFalso()), {
    cabecera: ['main-menu', 'cuenta'], pie: ['catalogo', 'empresa', 'legal'], movilAparte: null,
  });
});

test('menusDelTema: un link_list «mobile_menu» distinto es menú móvil aparte', () => {
  const r = menusDelTema(temaFalso({ movil: true }));
  assert.equal(r.movilAparte, 'menu-movil');
});

test('menusDelTema sin header-group.json devuelve null', () => {
  assert.equal(menusDelTema(tempDir('tema-vacio-')), null);
});

test('leerJSONTema quita el comentario inicial de Shopify', () => {
  const raiz = tempDir('tema-');
  escribir(raiz, 'config/settings_data.json', '/*\n * IMPORTANT: The contents of this file are auto-generated.\n */\n{"current":{"a":1}}');
  assert.deepEqual(leerJSONTema(join(raiz, 'config/settings_data.json')), { current: { a: 1 } });
  assert.equal(leerJSONTema(join(raiz, 'no-existe.json')), null);
});

test('bloqueConClase toma el elemento entero, con anidados de la misma etiqueta', () => {
  const html = '<div class="x"><div class="a header-menu b"><div><a href="/1">1</a></div><a href="/2">2</a></div><a href="/3">3</a></div>';
  assert.equal(bloqueConClase(html, ['header-menu']), '<div class="a header-menu b"><div><a href="/1">1</a></div><a href="/2">2</a></div>');
  assert.equal(bloqueConClase(html, ['header-menu__inner']), null);
});

const pagina = (escritorio, movil) => `<header><nav class="header-menu">${escritorio.map(h => `<a href="${h}">x</a>`).join('')}</nav></header>` +
  (movil ? `<details class="menu-drawer-container"><nav class="menu-drawer__navigation">${movil.map(h => `<a href="${h}">x</a>`).join('')}</nav><a href="/account">cuenta</a></details>` : '');

test('compararMenuMovil por HTML: mismos enlaces → mismo; distintos → distinto; sin cajón → no determinado', () => {
  const tema = { cabecera: ['main-menu'], pie: [], movilAparte: null };
  assert.deepEqual(compararMenuMovil({ tema, htmlHome: pagina(['/pages/a', '/collections/all'], ['https://tienda.test/pages/a/', '/collections/all', '/pages/a']) }),
    { estado: 'mismo', metodo: 'html' });
  assert.deepEqual(compararMenuMovil({ tema, htmlHome: pagina(['/pages/a'], ['/pages/b']) }), { estado: 'distinto', metodo: 'html' });
  assert.deepEqual(compararMenuMovil({ tema, htmlHome: pagina(['/pages/a'], null) }), { estado: 'no determinado', metodo: null });
  assert.deepEqual(compararMenuMovil({ tema: null, htmlHome: null }), { estado: 'no determinado', metodo: null });
});

test('compararMenuMovil: menú móvil aparte en el tema gana sobre el HTML', () => {
  const tema = { cabecera: ['main-menu'], pie: [], movilAparte: 'menu-movil' };
  assert.deepEqual(compararMenuMovil({ tema, htmlHome: pagina(['/a'], ['/a']) }), { estado: 'distinto', metodo: 'tema', menu: 'menu-movil' });
});

// ------------------------------------------------------------- Task 3: datos de la ficha --
import { fotoFicha, MENUS } from './ficha-helpers.mjs';
import { leerFoto, identidad, mercadosFicha, plantillas, catalogo, contenido, mapa, datosFicha } from '../scripts/diagnostico/ficha.mjs';

test('identidad: contraseña solo si la tiene', () => {
  assert.equal(identidad(leerFoto(fotoFicha({ web: { status: 'ok', conContraseña: true } }))).contraseña, true);
  assert.equal(identidad(leerFoto(fotoFicha({ web: { status: 'bloqueada_por_contraseña' } }))).contraseña, true);
  const sin = identidad(leerFoto(fotoFicha()));
  assert.equal(sin.contraseña, false);
  assert.deepEqual([sin.nombre, sin.plan, sin.dominio], ['Tienda Test', 'Development', 'tienda.test']);
  assert.deepEqual(sin.idiomas, { principal: 'Spanish', otros: ['English'] });
});

test('identidad: tema modificado sin themeStoreId; original con él aunque cambie el nombre', () => {
  const mod = identidad(leerFoto(fotoFicha())).tema;
  assert.equal(mod.estado, 'modificado');
  assert.deepEqual([mod.nombre, mod.base, mod.version], ['Mi tema', 'Horizon', '4.3.0']);
  assert.equal(mod.motivos.length, 1);
  const orig = identidad(leerFoto(fotoFicha({ themeStoreId: 2481 }))).tema;
  assert.deepEqual([orig.nombre, orig.estado, orig.motivos.length], ['Mi tema', 'original', 1]);
});

test('identidad: apps de app embed y metacampos en una sola entrada; sin tema, apps y tema null', () => {
  assert.deepEqual(identidad(leerFoto(fotoFicha())).apps,
    [{ nombre: 'Judge Me Reviews', handle: 'judge-me-reviews', fuentes: ['app embed', 'metacampos'] }]);
  const sinTema = identidad(leerFoto(fotoFicha({ partes: ['resumen', 'productos'] })));
  assert.equal(sinTema.apps, null);
  assert.equal(sinTema.tema, null);
});

test('plantillas: por defecto, sufijos y liquid; enUso null sin entidades', () => {
  const f = ['templates/page.json', 'templates/page.contact.liquid', 'templates/page.contact.json', 'templates/page.vieja.json', 'templates/pages.json'];
  assert.deepEqual(plantillas(f, 'page', [null, 'contact']), { total: 3, enUso: 2, sinUso: ['vieja'] });
  assert.deepEqual(plantillas(f, 'page', [null]), { total: 3, enUso: 1, sinUso: ['contact', 'vieja'] });
  assert.deepEqual(plantillas(f, 'page', null), { total: 3, enUso: null, sinUso: [] });
  assert.deepEqual(plantillas(['templates/page.contact.json'], 'page', ['contact', null]), { total: 1, enUso: 1, sinUso: [] });
});

test('catalogo: 3 productos, 2 activos, { DRAFT: 1 }; plantillas de producto 3, 2 en uso, sin uso [regalo]', () => {
  const c = catalogo(leerFoto(fotoFicha()));
  assert.deepEqual(c.productos, { total: 3, activos: 2, noActivos: { DRAFT: 1 } });
  assert.deepEqual(c.metacampos, { definidos: 2, conValor: 1 });
  assert.deepEqual(c.plantillas, { total: 3, enUso: 2, sinUso: ['regalo'] });
});

test('catalogo sin la parte productos: total de tienda.json, estados null, plantillas enUso null', () => {
  const c = catalogo(leerFoto(fotoFicha({ partes: ['resumen', 'tema'] })));
  assert.deepEqual(c.productos, { total: 3, activos: null, noActivos: null });
  assert.equal(c.plantillas.enUso, null);
  assert.equal(catalogo(leerFoto(fotoFicha({ partes: ['resumen'] }))).plantillas, null);
});

test('contenido: blog news vacío; blog con 2 publicados y 1 borrador; plantillas de página cuentan el .liquid', () => {
  const c = contenido(leerFoto(fotoFicha()));
  assert.deepEqual(c.blogs, [
    { titulo: 'Noticias', handle: 'news', publicados: 0, borradores: 0, vacio: true },
    { titulo: 'Blog', handle: 'blog', publicados: 2, borradores: 1, vacio: false },
  ]);
  assert.deepEqual(c.paginas, { total: 2, plantillas: { total: 2, enUso: 2, sinUso: [] } });
  assert.deepEqual(c.colecciones, { total: 1, metacampos: { definidos: 1, conValor: 0 }, plantillas: { total: 1, enUso: 1, sinUso: [] } });
});

test('mercados: moneda y URL; foto antigua sin currencySettings → moneda null y dominio principal', () => {
  assert.deepEqual(mercadosFicha(leerFoto(fotoFicha())), { monedaTienda: 'EUR', lista: [
    { nombre: 'España', estado: 'ACTIVE', moneda: 'EUR', urls: ['https://tienda.test/', 'https://tienda.test/en/'] }] });
  const antigua = { markets: { nodes: [{ name: 'Spain', status: 'ACTIVE' }] }, webPresences: { nodes: [] } };
  assert.deepEqual(mercadosFicha(leerFoto(fotoFicha({ mercados: antigua }))).lista,
    [{ nombre: 'Spain', estado: 'ACTIVE', moneda: null, urls: ['https://tienda.test'] }]);
});

test('mapa con tema: cabecera y pie con zona; enlace roto, blog vacío y externo marcados', () => {
  const m = mapa(leerFoto(fotoFicha()));
  assert.equal(m.conTema, true);
  assert.deepEqual(m.menus.map(x => [x.zona, x.handle, x.titulo]), [['cabecera', 'main-menu', 'Menú principal'], ['pie', 'footer', 'Pie']]);
  const [catalogo, roto, noticias, insta] = m.menus[0].arbol;
  assert.deepEqual([catalogo.estado, catalogo.hijos[0].estado, catalogo.hijos[0].titulo], ['ok', 'ok', 'Uno']);
  assert.deepEqual([roto.estado, roto.motivo], ['roto', 'página inexistente o sin publicar']);
  assert.deepEqual([noticias.estado, noticias.motivo], ['vacio', 'blog sin artículos publicados']);
  assert.equal(insta.estado, 'externo');
  assert.deepEqual(m.movil, { estado: 'mismo', metodo: 'html' });
});

test('mapa con tema: menús fuera de cabecera y pie salen al final con zona null', () => {
  const menus = { menus: { nodes: [...MENUS.menus.nodes, { handle: 'otro', title: 'Otro', items: [] }] } };
  assert.deepEqual(mapa(leerFoto(fotoFicha({ menus }))).menus.map(x => [x.zona, x.handle]),
    [['cabecera', 'main-menu'], ['pie', 'footer'], [null, 'otro']]);
});

test('mapa: enlace absoluto al propio dominio se juzga como relativo', () => {
  const menus = { menus: { nodes: [{ handle: 'main-menu', title: 'M', items: [{ title: 'Abs', url: 'https://tienda.test/pages/no-existe', items: [] }] }] } };
  assert.equal(mapa(leerFoto(fotoFicha({ menus }))).menus[0].arbol[0].estado, 'roto');
});

test('mapa sin tema: todos los menús con zona null y conTema false', () => {
  const m = mapa(leerFoto(fotoFicha({ partes: ['resumen', 'productos'] })));
  assert.equal(m.conTema, false);
  assert.deepEqual(m.menus.map(x => [x.zona, x.handle]), [[null, 'main-menu'], [null, 'footer']]);
  assert.equal(m.movil, null);
});

test('datosFicha junta todos los bloques con la fecha de la foto', () => {
  const d = datosFicha(fotoFicha());
  assert.equal(d.fecha, '2026-12-17T08:00:00.000Z');
  assert.deepEqual(Object.keys(d), ['fecha', 'motivos', 'identidad', 'mercados', 'catalogo', 'contenido', 'mapa']);
});

// ------------------------------------------------------------- Task 4: página de la ficha --
import { cpSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { generarFicha } from '../scripts/diagnostico/ficha.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
function conPlantillas(root) {
  cpSync(join(REPO, 'plantillas'), join(root, 'plantillas'), { recursive: true });
  return root;
}

test('generarFicha escribe informes/ficha.html con los datos incrustados', () => {
  const root = conPlantillas(fotoFicha());
  const dir = join(root, 'diagnosticos', '2026-12-17');
  const ruta = generarFicha(dir, { rootDir: root });
  assert.equal(ruta, join(dir, 'informes', 'ficha.html'));
  const html = readFileSync(ruta, 'utf8');
  assert.match(html, /Tienda Test/);
  assert.match(html, /<title>Tienda Test · Ficha de la tienda<\/title>/);
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /<\/title>\r?\n<meta name="claude:search"/);
  assert.ok(!html.includes('__DATOS__') && !html.includes('__TITULO__'));
});

test('generarFicha no deja pasar HTML de la tienda', () => {
  const menus = { menus: { nodes: [{ handle: 'main-menu', title: '</script><script>alert(1)</script>', items: [] }] } };
  const root = conPlantillas(fotoFicha({ menus, nombre: '<b>Mala</b>' }));
  const html = readFileSync(generarFicha(join(root, 'diagnosticos', 'x'), { rootDir: root }), 'utf8');
  assert.ok(!html.includes('</script><script>alert'));
  assert.ok(!html.includes('<title><b>'));
  assert.ok(!/innerHTML\s*=/.test(html), 'la plantilla pinta con textContent, nunca con innerHTML');
});

test('generarFicha sin la parte resumen devuelve null y no escribe', () => {
  const root = conPlantillas(fotoFicha({ partes: ['seo'] }));
  const dir = join(root, 'diagnosticos', 'x');
  assert.equal(generarFicha(dir, { rootDir: root }), null);
  assert.ok(!existsSync(join(dir, 'informes', 'ficha.html')));
});

test('mercados: un mercado sin direcciones propias se sirve en el dominio principal', () => {
  const mercados = { markets: { nodes: [{ name: 'Spain', status: 'ACTIVE',
    currencySettings: { baseCurrency: { currencyCode: 'EUR', currencyName: 'Euro' }, localCurrencies: false },
    webPresences: { nodes: [] } }] }, webPresences: { nodes: [] } };
  assert.deepEqual(mercadosFicha(leerFoto(fotoFicha({ mercados }))).lista[0].urls, ['https://tienda.test']);
});

// ------------------------------------------------------------- revisión final --
import { pintar, conClase } from './ficha-helpers.mjs';
const PLANTILLA = readFileSync(join(REPO, 'plantillas', 'ficha.html'), 'utf8');

test('la plantilla pinta las cifras a cero (no en blanco)', () => {
  const d = datosFicha(fotoFicha());
  d.catalogo.productos.total = 0; d.contenido.colecciones.total = 0; d.contenido.paginas.total = 0;
  assert.deepEqual(conClase(pintar(d, PLANTILLA), 'valor').map((n) => n.textContent), ['0', '0', '0', '2 blogs']);
});

test('la plantilla se pinta sin errores con fotos parciales', () => {
  for (const opciones of [{}, { partes: ['resumen'] }, { partes: ['resumen', 'tema'] }, { web: { conContraseña: true } },
    { faltan: { mercados: 'sin_permiso', menus: 'error', blogs: 'error', colecciones: 'error' } }]) {
    assert.ok(pintar(datosFicha(fotoFicha(opciones)), PLANTILLA).textContent.includes('Tienda Test'));
  }
});

test('la plantilla enseña de dónde sale cada app, no solo al pasar el ratón', () => {
  assert.match(pintar(datosFicha(fotoFicha()), PLANTILLA).textContent, /app embed, metacampos/);
});

test('un conjunto que falló sale como «sin datos» con su motivo, no como un hecho de la tienda', () => {
  const d = datosFicha(fotoFicha({ faltan: { mercados: 'sin_permiso', menus: 'error', blogs: 'error', colecciones: 'error' } }));
  assert.equal(d.mercados.lista, null);
  assert.match(d.motivos.mercados, /permiso/);
  assert.equal(d.mapa.menus, null);
  assert.match(d.motivos.menus, /error/);
  assert.equal(d.contenido.blogs, null);
  assert.equal(d.contenido.colecciones.plantillas.enUso, null);
  const texto = pintar(d, PLANTILLA).textContent;
  assert.ok(!/no tiene mercados|no tiene menús/.test(texto));
  assert.match(texto, /sin datos: falta permiso/);
});

test('tema o productos marcados pero sin descargar: el motivo no es «marcar …»', () => {
  const d = datosFicha(fotoFicha({ temaStatus: 'error', faltan: { productos: 'parcial' } }));
  assert.match(d.motivos.tema, /no se descargó/);
  assert.doesNotMatch(d.motivos.tema, /marcar/);
  assert.equal(datosFicha(fotoFicha({ partes: ['resumen'] })).motivos.tema, 'marcar Tema');
  assert.equal(datosFicha(fotoFicha({ partes: ['resumen'] })).motivos.productos, 'marcar Productos');
});

test('identidad: «original» también avisa de que es una estimación', () => {
  const t = identidad(leerFoto(fotoFicha({ themeStoreId: 2481 }))).tema;
  assert.equal(t.estado, 'original');
  assert.equal(t.motivos.length, 1);
  assert.match(t.motivos[0], /editor/);
});

test('compararMenuMovil con un cajón tipo Dawn (cuenta y redes dentro): mismo', () => {
  const nav = '<a href="/collections/all">a</a><a href="/pages/b">b</a>';
  const html = `<nav class="header__inline-menu">${nav}</nav>` +
    `<div id="menu-drawer" class="gradient menu-drawer motion-reduce"><div class="menu-drawer__inner-container"><nav class="menu-drawer__navigation">${nav}</nav>` +
    '<div class="menu-drawer__utility-links"><a href="/account/login">Entrar</a><ul class="list-social"><li><a href="https://instagram.com/x">ig</a></li></ul></div></div></div>';
  assert.deepEqual(compararMenuMovil({ tema: { movilAparte: null }, htmlHome: html }), { estado: 'mismo', metodo: 'html' });
});

test('compararMenuMovil no se cae con un % mal formado en un enlace', () => {
  const nav = '<a href="/collections/50%-off">x</a>';
  const html = `<nav class="header-menu">${nav}</nav><nav class="menu-drawer__navigation">${nav}</nav>`;
  assert.deepEqual(compararMenuMovil({ tema: null, htmlHome: html }), { estado: 'mismo', metodo: 'html' });
});

// ------------------------------------------------------------- menores de la revisión --
import { TEST_DOMAIN } from './helpers.mjs';

test('mapa: los enlaces de la cuenta de cliente salen como «cuenta», no como externos', () => {
  const menus = { menus: { nodes: [{ handle: 'cuenta', title: 'Cuenta', items: [
    { title: 'Pedidos', type: 'CUSTOMER_ACCOUNT_PAGE', url: 'https://shopify.com/1/account/orders', items: [] }] }] } };
  assert.equal(mapa(leerFoto(fotoFicha({ menus }))).menus.find((m) => m.handle === 'cuenta').arbol[0].estado, 'cuenta');
});

test('mapa: www y el dominio myshopify de la propia tienda se juzgan como enlaces internos', () => {
  const menus = { menus: { nodes: [{ handle: 'main-menu', title: 'M', items: [
    { title: 'Con www', url: 'https://www.tienda.test/pages/no-existe', items: [] },
    { title: 'Myshopify', url: `https://${TEST_DOMAIN}/pages/contacto`, items: [] }] }] } };
  const [www, propio] = mapa(leerFoto(fotoFicha({ menus }))).menus[0].arbol;
  assert.equal(www.estado, 'roto');
  assert.equal(propio.estado, 'ok');
});

test('la plantilla concuerda en singular: «1 borrador», «1 definido»', () => {
  const texto = pintar(datosFicha(fotoFicha()), PLANTILLA).textContent;
  assert.match(texto, /2 activos · 1 borrador(?!es)/);
  assert.match(texto, /1 definido · 0 con valor/);
  assert.match(texto, /1 publicado(?!s)|2 publicados/);
});

test('leerJSONTema quita un BOM aunque no haya comentario', () => {
  const raiz = tempDir('tema-');
  escribir(raiz, 'config/settings_data.json', '\uFEFF{"current":{"a":2}}');
  assert.deepEqual(leerJSONTema(join(raiz, 'config/settings_data.json')), { current: { a: 2 } });
});

test('mercados: el dominio principal solo se supone para mercados por región (o fotos sin tipo)', () => {
  const mercado = (type) => ({ name: type ?? 'Sin tipo', status: 'ACTIVE', ...(type ? { type } : {}), webPresences: { nodes: [] } });
  const mercados = { markets: { nodes: [mercado('REGION'), mercado('LOCATION'), mercado('COMPANY_LOCATION'), mercado(null)] }, webPresences: { nodes: [] } };
  assert.deepEqual(mercadosFicha(leerFoto(fotoFicha({ mercados }))).lista.map((m) => m.urls),
    [['https://tienda.test'], [], [], ['https://tienda.test']]);
});
