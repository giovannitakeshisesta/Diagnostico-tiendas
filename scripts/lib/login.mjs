// Detecta cómo pueden iniciar sesión los clientes de la tienda: versión de cuentas
// (Admin API), botones de proveedores en el HTML de la página de login y app embeds
// de login social activos en el tema. Solo lectura; no descarga nada por sí mismo.

// Marcas reconocibles en el HTML de la página de login. Lista inicial y AMPLIABLE:
// para añadir un proveedor basta con añadir una línea { nombre, html, tema }.
//   html: expresión que, si aparece en el HTML, indica que la página ofrece ese acceso.
//   tema: expresión sobre el `type` del app embed (parte tras `shopify://apps/`).
export const PROVEEDORES = [
  { nombre: 'Shop', html: /shop\.app|shop[-_]login|shop[-_]sign[-_]?in|(?:con|with)\s+shop\b/i, tema: /shop[-_]?(?:login|sign[-_]?in)/i },
  { nombre: 'Google', html: /accounts\.google\.com/i, tema: /google/i },
  { nombre: 'Apple', html: /appleid\.apple\.com/i, tema: /apple/i },
  { nombre: 'Facebook', html: /facebook\.com\/[^"'\s]*oauth/i, tema: /facebook/i },
  { nombre: 'Amazon', html: /amazon\.[a-z.]+\/ap\/|login[-_ ]with[-_ ]amazon|amazon[-_]login/i, tema: /amazon/i },
];

// Contexto de login exigido junto a la marca en el `type` de un app embed.
const CONTEXTO_LOGIN = /login|sign[-_]?in|o?auth(?![a-z])|authenticat/i;

// Pista genérica de app de login social cuando el bloque no nombra una marca conocida.
const TEMA_GENERICO = /social|login/i;
const NOMBRE_GENERICO = 'Login social (app)';

function proveedoresHtml(html) {
  return PROVEEDORES.filter((p) => p.html.test(html)).map((p) => ({ nombre: p.nombre, fuente: 'html' }));
}

function proveedoresTema(settingsData) {
  const bloques = settingsData?.current?.blocks;
  if (!bloques || typeof bloques !== 'object') return [];
  const out = [];
  for (const b of Object.values(bloques)) {
    if (!b || b.disabled === true || typeof b.type !== 'string') continue;
    const tipo = b.type.replace(/^shopify:\/\/apps\//, '');
    // Una marca sola no cuenta (Google Analytics, Facebook Pixel, Amazon MCF no son login):
    // hace falta contexto de login en el mismo `type`.
    const marca = CONTEXTO_LOGIN.test(tipo) ? PROVEEDORES.find((p) => p.tema.test(tipo)) : null;
    if (marca) out.push({ nombre: marca.nombre, fuente: 'tema' });
    else if (TEMA_GENERICO.test(tipo)) out.push({ nombre: NOMBRE_GENERICO, fuente: 'tema' });
  }
  return out;
}

// Señales de que el formulario de login está en el HTML (no cualquier form/input: el
// buscador y la newsletter están en todas las páginas del tema):
//   - input type="password" (cuentas clásicas);
//   - name="customer[email]" / "customer[password]" (cuentas clásicas);
//   - un form con action que contenga /account (login, cuentas nuevas incluidas);
//   - input type="email" cuyo name no sea contact[...] (newsletter), p. ej. el login
//     por código al correo de las cuentas nuevas, que no lleva contraseña.
function hayFormularioLogin(html) {
  if (/type\s*=\s*["']?password/i.test(html)) return true;
  if (/name\s*=\s*["']customer\[(?:email|password)\]/i.test(html)) return true;
  if (/<form\b[^>]*action\s*=\s*["'][^"']*\/account/i.test(html)) return true;
  const inputs = html.match(/<input\b[^>]*>/gi) || [];
  return inputs.some((i) => /type\s*=\s*["']?email/i.test(i) && !/name\s*=\s*["']?contact\[/i.test(i));
}

/**
 * @returns {{version, enlacesVisibles, obligatorioEnCheckout, url, proveedores: {nombre, fuente}[], seguro: boolean}}
 * seguro=false cuando no se pudo ver la página, o el HTML no trae botones ni formulario
 * (se pinta con JS) y el tema tampoco da pistas.
 */
export function detectarLogin({ cuentas, respuesta, settingsData } = {}) {
  const html = typeof respuesta?.html === 'string' ? respuesta.html : '';
  const deHtml = proveedoresHtml(html);
  const deTema = proveedoresTema(settingsData);

  const proveedores = [];
  for (const p of [...deHtml, ...deTema]) {
    if (!proveedores.some((x) => x.nombre === p.nombre)) proveedores.push(p);
  }

  // Sin HTML no hay nada que ver. Con HTML: seguro si hay formulario de login o algún proveedor.
  const seguro = !!html && (hayFormularioLogin(html) || proveedores.length > 0);

  return {
    version: cuentas?.customerAccountsVersion ?? null,
    enlacesVisibles: cuentas?.loginLinksVisibleOnStorefrontAndCheckout ?? null,
    obligatorioEnCheckout: cuentas?.loginRequiredAtCheckout ?? null,
    url: cuentas?.url ?? null,
    proveedores,
    seguro,
  };
}
