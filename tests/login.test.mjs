// Tests de scripts/lib/login.mjs y scripts/diagnostico/analizar-login.mjs.
// Id cubierto aquí (control de ids de la Task 12): web.login.metodos
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tempDir } from './helpers.mjs';
import { detectarLogin } from '../scripts/lib/login.mjs';
import { analizarLogin } from '../scripts/diagnostico/analizar-login.mjs';
import { leerJSON } from '../scripts/diagnostico/lib/comun.mjs';

const NUEVAS = { customerAccountsVersion: 'NEW_CUSTOMER_ACCOUNTS', loginLinksVisibleOnStorefrontAndCheckout: true, loginRequiredAtCheckout: false, url: 'https://cuentas.example/login' };
const CLASICAS = { ...NUEVAS, customerAccountsVersion: 'CLASSIC' };
const resp = (html) => ({ url: 'u', final: 'u', estado: 200, cadena: [], cabeceras: {}, html });

test('cuentas nuevas con botón Shop y Google en el HTML', () => {
  const html = `<form><button data-testid="shop-login">Entrar con Shop</button>
    <a href="https://accounts.google.com/o/oauth2/auth">Google</a></form>`;
  const r = detectarLogin({ cuentas: NUEVAS, respuesta: resp(html), settingsData: null });
  assert.equal(r.version, 'NEW_CUSTOMER_ACCOUNTS');
  assert.equal(r.enlacesVisibles, true);
  assert.equal(r.obligatorioEnCheckout, false);
  assert.equal(r.url, 'https://cuentas.example/login');
  assert.deepEqual(r.proveedores, [{ nombre: 'Shop', fuente: 'html' }, { nombre: 'Google', fuente: 'html' }]);
  assert.equal(r.seguro, true);
});

test('cuentas clásicas sin botones → solo correo, seguro', () => {
  const html = '<form><input type="email" name="customer[email]"><input type="password"></form>';
  const r = detectarLogin({ cuentas: CLASICAS, respuesta: resp(html), settingsData: null });
  assert.equal(r.version, 'CLASSIC');
  assert.deepEqual(r.proveedores, []);
  assert.equal(r.seguro, true);
});

test('app embed de login social activo en el tema añade proveedor con fuente tema', () => {
  const settingsData = { current: { blocks: {
    a: { type: 'shopify://apps/social-login/blocks/google-login/0123-uuid' },
    b: { type: 'shopify://apps/otra/blocks/facebook-login/9999-uuid', disabled: true },
    c: { type: 'shopify://apps/reviews/blocks/stars/1111-uuid' },
  } } };
  const html = '<form><input type="email"></form>';
  const r = detectarLogin({ cuentas: CLASICAS, respuesta: resp(html), settingsData });
  assert.deepEqual(r.proveedores, [{ nombre: 'Google', fuente: 'tema' }]);
  assert.equal(r.seguro, true);
});

test('app embed de login genérico (social/login) sin marca conocida entra como Login social', () => {
  const settingsData = { current: { blocks: { a: { type: 'shopify://apps/x/blocks/social-login/uuid' } } } };
  const r = detectarLogin({ cuentas: CLASICAS, respuesta: resp('<input type="email">'), settingsData });
  assert.deepEqual(r.proveedores, [{ nombre: 'Login social (app)', fuente: 'tema' }]);
});

test('HTML vacío con script de cuentas → seguro false', () => {
  const html = '<html><body><div id="root"></div><script src="https://cdn.shopify.com/customer-accounts/app.js"></script></body></html>';
  const r = detectarLogin({ cuentas: NUEVAS, respuesta: resp(html), settingsData: null });
  assert.equal(r.seguro, false);
  assert.deepEqual(r.proveedores, []);
});

test('respuesta no descargada o cuentas nulas no rompe y no es segura', () => {
  const r = detectarLogin({ cuentas: null, respuesta: { estado: 0, error: 'no descargada en la foto', url: 'u' }, settingsData: null });
  assert.equal(r.seguro, false);
  assert.equal(r.version, null);
  assert.deepEqual(r.proveedores, []);
  const r2 = detectarLogin({ cuentas: null, respuesta: null, settingsData: null });
  assert.equal(r2.seguro, false);
});

function diagConLogin(login) {
  const dir = tempDir('login-');
  if (login) { mkdirSync(join(dir, 'datos')); writeFileSync(join(dir, 'datos', 'login.json'), JSON.stringify(login)); }
  return dir;
}

test('analizarLogin crea web.login.metodos info con el texto para cliente', () => {
  const dir = diagConLogin({ version: 'NEW_CUSTOMER_ACCOUNTS', proveedores: [{ nombre: 'Shop', fuente: 'html' }, { nombre: 'Google', fuente: 'tema' }], seguro: true });
  const H = analizarLogin(dir);
  assert.equal(H.length, 1);
  const h = H[0];
  assert.equal(h.id, 'web.login.metodos');
  assert.equal(h.area, 'seguridad');
  assert.equal(h.fuente, 'navegador');
  assert.equal(h.severidad, 'info');
  assert.equal(h.impacto, 'bajo');
  assert.equal(h.esfuerzo, 'bajo');
  assert.equal(h.arreglo, 'configuracion');
  assert.equal(h.audiencia, 'ambos');
  assert.equal(h.estado, 'confirmado');
  assert.deepEqual(h.cliente, { titulo: 'Formas de iniciar sesión', texto: 'Los clientes pueden entrar con correo, Shop y Google.' });
  const fichero = leerJSON(join(dir, 'analisis', 'login.hallazgos.json'));
  assert.equal(fichero.fuente, 'navegador');
  assert.ok(fichero.generado);
  assert.equal(fichero.hallazgos.length, 1);
});

test('analizarLogin: solo correo y no seguro → pendiente_verificar', () => {
  const H = analizarLogin(diagConLogin({ proveedores: [], seguro: false }));
  assert.equal(H[0].estado, 'pendiente_verificar');
  assert.equal(H[0].cliente.texto, 'Los clientes pueden entrar al menos con correo. Falta comprobar si la tienda ofrece además otras formas (Shop, Google, Apple…).');
});

test('sin login.json no hay hallazgo', () => {
  const dir = diagConLogin(null);
  assert.deepEqual(analizarLogin(dir), []);
  assert.equal(existsSync(join(dir, 'analisis', 'login.hallazgos.json')), false);
});

// ---- Ronda 1 ----
test('HTML con solo un form de búsqueda y newsletter → seguro false', () => {
  const html = '<form action="/search"><input type="search" name="q"></form>'
    + '<form action="/contact#newsletter"><input type="email" name="contact[email]"></form>';
  const r = detectarLogin({ cuentas: NUEVAS, respuesta: resp(html), settingsData: null });
  assert.equal(r.seguro, false);
});

test('cuentas nuevas: formulario con email (sin contraseña) → seguro true', () => {
  const html = '<form action="/account/login"><input type="email" name="email"></form>';
  assert.equal(detectarLogin({ cuentas: NUEVAS, respuesta: resp(html), settingsData: null }).seguro, true);
  const html2 = '<form method="post"><input type="email" name="username" autocomplete="email"></form>';
  assert.equal(detectarLogin({ cuentas: NUEVAS, respuesta: resp(html2), settingsData: null }).seguro, true);
});

test('formulario con contraseña o customer[email] → seguro true', () => {
  assert.equal(detectarLogin({ cuentas: CLASICAS, respuesta: resp('<form><input type="password"></form>'), settingsData: null }).seguro, true);
  assert.equal(detectarLogin({ cuentas: CLASICAS, respuesta: resp('<form><input name="customer[email]"></form>'), settingsData: null }).seguro, true);
});

test('app embed google-analytics activo no añade proveedor Google', () => {
  const settingsData = { current: { blocks: {
    a: { type: 'shopify://apps/google-channel/blocks/google-analytics/uuid' },
    b: { type: 'shopify://apps/meta/blocks/facebook-pixel/uuid' },
    c: { type: 'shopify://apps/amazon-mcf/blocks/fulfillment/uuid' },
  } } };
  const r = detectarLogin({ cuentas: CLASICAS, respuesta: resp('<input type="password">'), settingsData });
  assert.deepEqual(r.proveedores, []);
});

test('embed con marca y contexto de login (social-login/google-login, google-signin, oauth) → Google por tema', () => {
  for (const type of ['shopify://apps/social-login/blocks/google-login/u', 'shopify://apps/x/blocks/google-signin/u', 'shopify://apps/x/blocks/google-oauth/u']) {
    const r = detectarLogin({ cuentas: CLASICAS, respuesta: resp('<input type="password">'), settingsData: { current: { blocks: { a: { type } } } } });
    assert.deepEqual(r.proveedores, [{ nombre: 'Google', fuente: 'tema' }], type);
  }
});

test('analizarLogin sin comprobar: el texto de cliente no da la lista por cerrada', () => {
  const H = analizarLogin(diagConLogin({ version: 'NEW_CUSTOMER_ACCOUNTS', proveedores: [], seguro: false }));
  assert.equal(H[0].estado, 'pendiente_verificar');
  assert.match(H[0].cliente.texto, /al menos con correo/);
  assert.match(H[0].cliente.texto, /Falta comprobar/);
});
