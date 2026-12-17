import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crearDiagnostico } from './diag-helpers.mjs';
import { analizarAdmin } from '../scripts/diagnostico/analizar-admin.mjs';

// Producto publicado y correcto; `n` lo hace único (title, meta, descripción, handle).
const palabrasN = (n, k) => Array.from({ length: k }, (_, i) => `palabra${n}x${i}`).join(' ');
function producto(n, extra = {}) {
  return {
    id: `gid://shopify/Product/${n}`, title: `Camiseta ${n}`, handle: `camiseta-lino-${String.fromCharCode(96 + n)}`,
    status: 'ACTIVE', onlineStoreUrl: `https://x.test/products/camiseta-${n}`,
    seo: { title: `Camiseta de lino modelo ${n} | Marca`, description: `Camiseta de lino ${n} fresca y cómoda para el verano, envío rápido y devoluciones gratis en 30 días` },
    description: `<p>${palabrasN(n, 60)}</p>`, mediaCount: { count: 1 },
    media: { nodes: [{ mediaContentType: 'IMAGE', alt: 'Camiseta azul' }] },
    variants: { nodes: [{ availableForSale: true, barcodes: { nodes: [{ type: null, value: '8412345678905' }] } }] },
    vendor: 'Marca', category: { fullName: 'Ropa > Camisetas' }, collections: { nodes: [{ id: 'c1' }] },
    ...extra,
  };
}
const analizar = (datos) => analizarAdmin(crearDiagnostico(datos));
const buscar = (H, id) => H.find((h) => h.id === id);
function esperar(H, id, severidad, afectados) {
  const h = buscar(H, id);
  assert.ok(h, `falta ${id}; hay: ${H.map((x) => x.id).join(', ')}`);
  assert.equal(h.severidad, severidad, `severidad de ${id}`);
  assert.equal(h.afectados, afectados, `afectados de ${id}`);
  return h;
}

// ---- revisarSeo con tipo = producto (analizar-admin.mjs líneas 34-124) ----
test('admin.producto.title-sin-personalizar: seo.title vacío (l. 40-49; 1/1 > 0.5 → media)', () => {
  const H = analizar({ products: [producto(1, { seo: { title: null, description: producto(1).seo.description } })] });
  esperar(H, 'admin.producto.title-sin-personalizar', 'media', 1);
});
test('admin.producto.title-largo: title > 60 caracteres (l. 51, 53-60)', () => {
  const H = analizar({ products: [producto(1, { seo: { title: 'T'.repeat(61), description: producto(1).seo.description } })] });
  esperar(H, 'admin.producto.title-largo', 'baja', 1);
});
test('admin.producto.title-corto: title de 1 a 24 caracteres (l. 52, 61-68)', () => {
  const H = analizar({ products: [producto(1, { seo: { title: 'Corto', description: producto(1).seo.description } })] });
  esperar(H, 'admin.producto.title-corto', 'baja', 1);
});
test('admin.producto.title-duplicado: mismo title en dos productos (l. 70-82)', () => {
  const t = 'Camiseta de lino igual | Marca';
  const H = analizar({ products: [1, 2].map((n) => producto(n, { seo: { title: t, description: producto(n).seo.description } })) });
  esperar(H, 'admin.producto.title-duplicado', 'alta', 2);
});
test('admin.producto.meta-vacia: sin meta description (l. 84-94; 1/1 > 0.3 → media)', () => {
  const H = analizar({ products: [producto(1, { seo: { title: producto(1).seo.title, description: '' } })] });
  esperar(H, 'admin.producto.meta-vacia', 'media', 1);
});
test('admin.producto.meta-larga: meta > 160 caracteres (l. 96, 98-105)', () => {
  const H = analizar({ products: [producto(1, { seo: { title: producto(1).seo.title, description: 'M'.repeat(161) } })] });
  esperar(H, 'admin.producto.meta-larga', 'baja', 1);
});
test('admin.producto.meta-corta: meta de 1 a 69 caracteres (l. 97, 106-112)', () => {
  const H = analizar({ products: [producto(1, { seo: { title: producto(1).seo.title, description: 'Meta corta' } })] });
  esperar(H, 'admin.producto.meta-corta', 'baja', 1);
});
test('admin.producto.meta-duplicada: misma meta en dos productos (l. 113-123)', () => {
  const m = 'Camiseta de lino fresca y cómoda para el verano, envío rápido y devoluciones gratis en 30 días';
  const H = analizar({ products: [1, 2].map((n) => producto(n, { seo: { title: producto(n).seo.title, description: m } })) });
  esperar(H, 'admin.producto.meta-duplicada', 'media', 2);
});

test('revisarSeo también genera admin.coleccion.*, admin.pagina.* y admin.articulo.* (l. 261, 287, 300)', () => {
  const H = analizar({
    collections: [{ id: 'c1', title: 'Verano', handle: 'verano', seo: {}, productsCount: { count: 3 }, description: '' }],
    pages: [{ id: 'p1', title: 'Sobre nosotros', handle: 'sobre-nosotros', isPublished: true, body: '<p>hola</p>' }],
    articles: [{ id: 'a1', title: 'Guía de compra', handle: 'guia', isPublished: true, publishedAt: new Date().toISOString(), blog: { handle: 'noticias' }, image: { altText: 'x' } }],
  });
  esperar(H, 'admin.coleccion.title-sin-personalizar', 'media', 1);
  esperar(H, 'admin.coleccion.meta-vacia', 'media', 1);
  esperar(H, 'admin.pagina.title-sin-personalizar', 'media', 1);
  esperar(H, 'admin.pagina.meta-vacia', 'media', 1);
  esperar(H, 'admin.articulo.title-sin-personalizar', 'media', 1);
  esperar(H, 'admin.articulo.meta-vacia', 'media', 1);
});

// ------------------------------------------------------------- productos --
test('admin.productos.inventario: resumen del catálogo (l. 132-141; info, afectados = publicados)', () => {
  const H = analizar({ products: [producto(1), producto(2), producto(3, { status: 'DRAFT' })] });
  const h = esperar(H, 'admin.productos.inventario', 'info', 2);
  assert.equal(h.total, 3);
});
test('admin.producto.sin-descripcion: description vacía (l. 146, 148-155)', () => {
  const H = analizar({ products: [producto(1, { description: '' })] });
  esperar(H, 'admin.producto.sin-descripcion', 'alta', 1);
});
test('admin.producto.descripcion-fina: 1-49 palabras (l. 147, 156-164; 1/1 > 0.3 → media)', () => {
  const H = analizar({ products: [producto(1, { description: '<p>Solo diez palabras en esta descripcion tan breve del producto</p>' })] });
  esperar(H, 'admin.producto.descripcion-fina', 'media', 1);
});
test('admin.producto.descripcion-duplicada: mismo texto de 15+ palabras (l. 165-176)', () => {
  const d = `<p>${palabrasN(9, 60)}</p>`;
  const H = analizar({ products: [producto(1, { description: d }), producto(2, { description: d })] });
  esperar(H, 'admin.producto.descripcion-duplicada', 'alta', 2);
});
test('admin.producto.sin-imagen: mediaCount 0 (l. 178-186)', () => {
  const H = analizar({ products: [producto(1, { mediaCount: { count: 0 }, media: { nodes: [] } })] });
  esperar(H, 'admin.producto.sin-imagen', 'alta', 1);
});
test('admin.producto.imagen-sin-alt: imagen sin alt (l. 187-201; 1/1 > 0.5 → media)', () => {
  const H = analizar({ products: [producto(1, { media: { nodes: [{ mediaContentType: 'IMAGE', alt: '' }] } })] });
  esperar(H, 'admin.producto.imagen-sin-alt', 'media', 1);
});
test('admin.producto.sin-gtin: variante sin barcodes (l. 203-212; 1/1 > 0.5 → media)', () => {
  const H = analizar({ products: [producto(1, { variants: { nodes: [{ availableForSale: true, barcodes: { nodes: [] } }] } })] });
  esperar(H, 'admin.producto.sin-gtin', 'media', 1);
});
test('admin.producto.sin-marca: vendor vacío (l. 213-219)', () => {
  const H = analizar({ products: [producto(1, { vendor: '' })] });
  esperar(H, 'admin.producto.sin-marca', 'baja', 1);
});
test('admin.producto.sin-categoria: sin category.fullName (l. 220-227)', () => {
  const H = analizar({ products: [producto(1, { category: null })] });
  esperar(H, 'admin.producto.sin-categoria', 'baja', 1);
});
test('admin.producto.sin-coleccion: sin colecciones (l. 228-237)', () => {
  const H = analizar({ products: [producto(1, { collections: { nodes: [] } })] });
  esperar(H, 'admin.producto.sin-coleccion', 'media', 1);
});
test('admin.producto.agotados: todas las variantes no vendibles (l. 238-246; info)', () => {
  const H = analizar({ products: [producto(1, { variants: { nodes: [{ availableForSale: false, barcodes: { nodes: [{ value: '1' }] } }] } })] });
  esperar(H, 'admin.producto.agotados', 'info', 1);
});
test('admin.producto.url-mejorable: handle acabado en -copy (l. 247-254)', () => {
  const H = analizar({ products: [producto(1, { handle: 'camiseta-copy' })] });
  esperar(H, 'admin.producto.url-mejorable', 'baja', 1);
});
test('un producto correcto no genera ningún admin.producto.*', () => {
  const H = analizar({ products: [producto(1), producto(2)] });
  assert.deepEqual(H.map((h) => h.id).filter((id) => id.startsWith('admin.producto.')), []);
});

// ----------------------------------------------- colecciones, páginas, blog --
test('admin.coleccion.vacia: productsCount 0 (l. 262-270)', () => {
  const H = analizar({ collections: [{ id: 'c1', title: 'Vacía', handle: 'vacia', productsCount: { count: 0 } }] });
  esperar(H, 'admin.coleccion.vacia', 'media', 1);
});
test('admin.coleccion.sin-texto: con productos y < 30 palabras (l. 271-281; 1/1 > 0.5 → alta)', () => {
  const H = analizar({ collections: [{ id: 'c1', title: 'Verano', handle: 'verano', productsCount: { count: 4 }, description: 'Poco' }] });
  esperar(H, 'admin.coleccion.sin-texto', 'alta', 1);
});
test('admin.pagina.fina: página publicada con < 80 palabras (l. 288-295)', () => {
  const H = analizar({ pages: [{ id: 'p1', title: 'Contacto', handle: 'contacto', isPublished: true, body: '<p>Escríbenos</p>' }] });
  esperar(H, 'admin.pagina.fina', 'baja', 1);
});
test('admin.articulo.imagen: artículo sin imagen destacada (l. 301-309)', () => {
  const H = analizar({ articles: [{ id: 'a1', title: 'Guía', handle: 'guia', isPublished: true, publishedAt: new Date().toISOString(), blog: { handle: 'noticias' }, image: null }] });
  esperar(H, 'admin.articulo.imagen', 'baja', 1);
});
test('admin.blog.inactivo: último artículo de hace más de 6 meses (l. 310-318)', () => {
  const H = analizar({ articles: [{ id: 'a1', title: 'Vieja', handle: 'vieja', isPublished: true, publishedAt: '2020-01-01T00:00:00Z', blog: { handle: 'noticias' }, image: { altText: 'x' } }] });
  esperar(H, 'admin.blog.inactivo', 'baja', 1);
});

// --------------------------------------------------------- redirecciones --
test('admin.redireccion.bucle: A→B y B→A (l. 327-337, 338-344)', () => {
  const H = analizar({ 'url-redirects': [{ path: '/a', target: '/b' }, { path: '/b', target: '/a' }] });
  esperar(H, 'admin.redireccion.bucle', 'critica', 2);
});
test('admin.redireccion.cadena: X→Y→Z (l. 336, 345-350)', () => {
  const H = analizar({ 'url-redirects': [{ path: '/x', target: '/y' }, { path: '/y', target: '/z' }] });
  esperar(H, 'admin.redireccion.cadena', 'media', 1);
});
test('admin.redireccion.a-home: más de 5 redirecciones a la portada (l. 351-357)', () => {
  const H = analizar({ 'url-redirects': Array.from({ length: 6 }, (_, i) => ({ path: `/vieja-${i}`, target: '/' })) });
  esperar(H, 'admin.redireccion.a-home', 'media', 6);
});
test('admin.redireccion.sin-efecto: redirección desde una URL de producto existente (l. 358-365)', () => {
  const H = analizar({ products: [producto(1)], 'url-redirects': [{ path: '/products/camiseta-lino-a', target: '/otra' }] });
  esperar(H, 'admin.redireccion.sin-efecto', 'baja', 1);
});

// ----------------------------------------------------------------- menús --
test('admin.menu.enlaces: enlace "#" en un menú (l. 374-381)', () => {
  const H = analizar({ menus: [{ handle: 'main-menu', items: [{ title: 'Inicio', url: '#', items: [] }] }] });
  esperar(H, 'admin.menu.enlaces', 'baja', 1);
});
test('admin.menu.colecciones-fuera: colección de 10+ productos sin enlace (l. 382-389)', () => {
  const H = analizar({
    collections: [{ id: 'c1', title: 'Grande', handle: 'grande', productsCount: { count: 10 } }],
    menus: [{ handle: 'main-menu', items: [{ title: 'Otra', url: 'https://x.test/collections/otra', items: [] }] }],
  });
  esperar(H, 'admin.menu.colecciones-fuera', 'baja', 1);
});

// ---------------------------------------------------------------- tienda --
const tienda = (extra = {}, dominio = {}) => ({ description: 'D'.repeat(100), primaryDomain: { url: 'https://x.test', host: 'x.test', sslEnabled: true, ...dominio }, ...extra });
test('admin.tienda.sin-ssl: dominio principal sin SSL (l. 394-399)', () => {
  const H = analizar({ shop: tienda({}, { sslEnabled: false }) });
  esperar(H, 'admin.tienda.sin-ssl', 'critica', 1);
});
test('admin.tienda.meta-home: description vacía (l. 400-407; vacía → media)', () => {
  const H = analizar({ shop: tienda({ description: '' }) });
  esperar(H, 'admin.tienda.meta-home', 'media', 1);
  assert.equal(buscar(analizar({ shop: tienda({ description: 'Corta' }) }), 'admin.tienda.meta-home').severidad, 'baja');
});
test('admin.tienda.multi-idioma: más de un idioma publicado (l. 409-417; info)', () => {
  const H = analizar({ shop: tienda(), 'shop-locales': [{ locale: 'es', primary: true, published: true }, { locale: 'en', primary: false, published: true }] });
  esperar(H, 'admin.tienda.multi-idioma', 'info', 2);
  assert.equal(buscar(H, 'admin.tienda.sin-ssl'), undefined);
});

test('escribe analisis/admin.hallazgos.json con { fuente, generado, hallazgos }', () => {
  const dir = crearDiagnostico({ products: [producto(1)] });
  const H = analizarAdmin(dir);
  const ruta = join(dir, 'analisis', 'admin.hallazgos.json');
  assert.ok(existsSync(ruta));
  const j = JSON.parse(readFileSync(ruta, 'utf8'));
  assert.equal(j.fuente, 'admin');
  assert.ok(j.generado);
  assert.equal(j.hallazgos.length, H.length);
});
