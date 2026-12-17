# Inventario — fusión de «foto de la tienda» + «auditoría SEO»

Fecha: 2026-12-15. Requisito del usuario: **las funcionalidades de las dos, ni una menos.**
Esta lista es el criterio de aceptación: al terminar, cada fila tiene que funcionar.

- **F** = foto (esta plantilla).
- **A** = auditoría SEO (`<carpeta del proyecto original de auditoría SEO>`).
- **Nuevo** = añadido por el usuario el 2026-12-16. (La petición de móvil / escritorio queda descartada.)

## 1. Conexión y seguridad

| # | Funcionalidad | F | A | Notas para la fusión |
|---|---|---|---|---|
| 1.1 | Dominio solo de `.env`, validado | ✓ | ✓ | |
| 1.2 | Script que se niega a lanzar mutations y nunca pasa `--allow-mutations` | ✓ | ✓ | |
| 1.3 | Hook guardián: otra tienda, `shopify app/theme/hydrogen/store create` | ✓ | ✓ | A bloquea además `store delete` → añadirlo |
| 1.4 | Hook: cualquier `mutation` y cualquier `write_*` bloqueados | — | ✓ | **Choca**: esta plantilla sí escribe (blogs, metacampos). Ver decisión D2 |
| 1.5 | `--no-input`, stdin cerrado, UTF-8 seguro, variables en fichero | ✓ | ? | A usa `spawnSync`; se conserva lo de F |
| 1.6 | Entrar en una tienda con contraseña (`SHOPIFY_STOREFRONT_PASSWORD`) | ✓ | — | A solo detecta la contraseña y deja la web sin auditar |
| 1.7 | Telemetría del plugin desactivada | ✓ | ✓ | |
| 1.8 | Skill `acceso-tienda` con la lista de permisos | ✓ | ✓ | Unir listas: F + `read_reports` (+ `read_online_store_navigation` ya está) |

## 2. Descarga de datos (Admin API)

| # | Conjunto | F | A | Campos que solo tiene uno |
|---|---|---|---|---|
| 2.1 | Tienda | ✓ | ✓ | A: `url`, `description`, `primaryDomain.sslEnabled` · F: plan, recuentos `*Count` |
| 2.2 | Productos | ✓ bulk | ✓ paginado (20/llamada) | A: `seo{title,description}`, `description`, `publishedAt`, `legacyResourceId`, `totalInventory`, `tracksInventory`, `hasOutOfStockVariants`, `variantsCount`, `mediaCount`, `featuredMedia` (alt, tamaño), `media(5)` alt, variantes (`compareAtPrice`, `availableForSale`, `inventoryQuantity`, `barcodes`) · F: metacampos con valor, `category`, todas las variantes y colecciones, bulk para catálogos grandes |
| 2.3 | Colecciones | ✓ | ✓ | A: `seo`, `description`, `sortOrder`, `image` (alt) · F: `sources` (reglas), metacampos |
| 2.4 | Páginas | ✓ | ✓ | A: `body`, `publishedAt`, SEO (`global.title_tag/description_tag`) · F: metacampos |
| 2.5 | Blogs | ✓ | (vía artículos) | F: plantilla, recuento, metacampos |
| 2.6 | Artículos | ✓ | ✓ | A: `tags`, `summary`, `body`, autor, imagen (alt), SEO |
| 2.7 | Menús (3 niveles) | ✓ | ✓ | |
| 2.8 | Idiomas | ✓ | ✓ | |
| 2.9 | Mercados y presencias web (URL raíz por idioma) | ✓ | — | |
| 2.10 | Redirecciones (`urlRedirects`) | — | ✓ | |
| 2.11 | Definiciones de metacampos (con recuento de uso) | ✓ | — | |
| 2.12 | Definiciones de metaobjetos | ✓ | — | |
| 2.13 | Temas (todos, rol, `themeStoreId`) | ✓ | solo MAIN | |
| 2.14 | Ficheros del tema | `templates/*` + 2 config + listado de los 514 | `layout`, `templates` (+`customers`), `sections`, `snippets`, `blocks`, 2 config (sin assets) | Unión: el patrón de A + el listado completo de F |
| 2.15 | Velocidad real (ShopifyQL `web_performance`, 9 consultas: resumen 30 d, por tipo y dispositivo, 25 peores URLs por LCP/CLS/INP, elemento culpable de LCP/CLS/INP, tendencia diaria) | — | ✓ | Permiso `read_reports` (+ acceso a datos protegidos de nivel 2, si la API lo exige) |
| 2.16 | Registro de qué se leyó y qué falló (y por qué permiso) | `_meta.json` | `_export.json` | Uno solo |
| 2.17 | Relanzar solo un bloque (`--solo products`) | — | ✓ | |
| 2.18 | Ampliar con un `.graphql` nuevo sin tocar código | ✓ | — (lista `BLOQUES`) | |
| 2.19 | Estado `en_curso`/`completa`, `truncado`, `parcial`, `sin_permiso` | ✓ | parcial | |

## 3. Web pública

| # | Funcionalidad | F | A |
|---|---|---|---|
| 3.1 | Elección de URLs: una por plantilla en uso + menús principal y pie + idiomas (home y producto) | ✓ | — |
| 3.2 | Muestra SEO: home, 3 colecciones (las más grandes), N productos (`--productos`), producto dentro de colección, colección `?page=2`, 2 páginas, 2 artículos, blog, `/collections/all`, búsqueda, 404 inventada | — | ✓ |
| 3.3 | URLs a mano (`--url`) | — | ✓ |
| 3.4 | Guarda el HTML completo de cada página | ✓ | — |
| 3.5 | Encabezados H1–H6 limpios (comentarios, script, template, noscript; `alt` del logo; entidades) | ✓ | solo H1 |
| 3.6 | Secciones en orden y filtros `filter.*` | ✓ | — |
| 3.7 | Idioma (`lang`) frente al pedido | ✓ | `lang` y `hreflang` |
| 3.8 | `title` (y cuántos), meta description, robots, canonical (y cuántos), Open Graph | — | ✓ |
| 3.9 | JSON-LD: tipos, errores de sintaxis, datos | — | ✓ |
| 3.10 | Imágenes: total, sin `alt`, primera imagen `lazy` | — | ✓ |
| 3.11 | Scripts y dominios de terceros | — | ✓ |
| 3.12 | Contenido mixto (`http://`) | — | ✓ |
| 3.13 | Cadena de redirecciones de cada URL, estado HTTP, `X-Robots-Tag`, reintento en 429 | — | ✓ |
| 3.14 | robots.txt, sitemap (lectura recursiva), https/www, 10 bots de IA, `llms.txt`, muestra de URLs del sitemap (`--muestra`) | — | ✓ |
| 3.15 | Ritmo prudente (F: 1/s · A: 300 ms) | ✓ | ✓ |

## 4. Revisión en Chrome (manual, skill `seo-navegador`)

| # | Funcionalidad | F | A |
|---|---|---|---|
| 4.1 | Contenido que pinta JS (reseñas, precios, widgets) | — | ✓ |
| 4.2 | JSON-LD final (incluido el de apps) | — | ✓ |
| 4.3 | Rich Results Test de Google | — | ✓ |
| 4.4 | Móvil (~390×844): menú, filtros, buscador, pop-ups, botón de compra | — | ✓ |
| 4.5 | Filtros: URL que generan y canonical/noindex | — | ✓ |
| 4.6 | Errores de consola | — | ✓ |
| 4.7 | Prohibiciones: no iniciar sesión en el Admin, no formularios, no carrito | — | ✓ |

## 5. Análisis (hallazgos)

**Admin** (34): title/meta de productos, colecciones, páginas y artículos (sin personalizar, largo, corto, duplicado; vacía, larga, corta, duplicada) · inventario · producto sin descripción / descripción fina / duplicada / sin imagen / imagen sin alt / sin GTIN / sin marca / sin categoría / sin colección / agotados / URL mejorable · colección vacía / sin texto · página fina · artículo sin imagen · blog inactivo · redirección en bucle / en cadena / a la home / sin efecto · enlaces de menú mal hechos · colecciones grandes fuera de los menús · tienda sin SSL / sin meta en la home / multi-idioma (verificar hreflang). — **A**

**Tema** (12): sin datos · `<head>` incompleto · `noindex` · robots.txt personalizado · fuentes de JSON-LD · `<h1>` en la cabecera · `<img>` sin dimensiones · lazy en el hero · scripts bloqueantes · scripts de terceros · app embeds activos · fuentes sin `font-display`. Todos `pendiente_verificar`. Inventario del tema. — **A**

**Rendimiento** (5 familias): sin datos · LCP / CLS / INP (cada uno con valor global, peores URLs y elemento culpable) · TTFB. Umbrales de Google. — **A**

**Web: sitemap y robots** (11): tienda con contraseña · versiones del dominio sin 301 · robots no responde · robots bloquea secciones · robots sin sitemap · bots de IA · `llms.txt` · sitemaps rotos · productos publicados fuera del sitemap · URLs del sitemap no activas en el Admin · URLs del sitemap que no dan 200. — **A**

**Web: URLs** (20): sin title · sin meta · H1 ausente o múltiple · noindex en páginas importantes · búsqueda indexable · canonical a otra URL · sin canonical · canonical de producto en colección · soft 404 · cadena de redirecciones · contenido mixto · primera imagen lazy · >30 % imágenes sin alt · JSON-LD inválido · producto sin schema · schema Product duplicado · sin BreadcrumbList · home sin Organization · schema incoherente con el Admin (precio, stock, marca, imagen, GTIN) · title pisado por el tema o una app · dominios de terceros. — **A**

**Encabezados detallados** (por página, avisos, plantilla frente a contenido, idiomas sin traducir) → `seo/encabezados.md`. — **F**

**Ficha técnica de la tienda** (productos, colecciones con reglas, metacampos y su uso, metaobjetos, filtros, plantillas y cuáles se usan, idiomas, mercados, menús en árbol, tema y estimación de «modificado») → `foto/RESUMEN.md`. — **F**

**Manuales** (`manual.hallazgos.json`): confirman o descartan los `pendiente_verificar`. — **A**

## 6. Unión, nota e informes

| # | Funcionalidad | F | A |
|---|---|---|---|
| 6.1 | Formato común de hallazgo (id, área, fuente, severidad, impacto, esfuerzo, arreglo, estado, afectados/total, recursos, evidencia, audiencia, texto para cliente) | — | ✓ |
| 6.2 | Nota 0–100 por área (10 áreas del checklist) y global; los pendientes restan la mitad | — | ✓ |
| 6.3 | Prioridades para cliente (máx. 8), victorias rápidas, lo que está bien, bloques sin datos | — | ✓ |
| 6.4 | Informe **cliente** (sin tecnicismos; lo interno no viaja en el HTML) e informe **interno** (todo, filtrable por área, severidad, fuente, arreglo, estado y texto) | — | ✓ |
| 6.5 | Plantilla única de informe, tema claro/oscuro | — | ✓ |
| 6.6 | Publicación como artifacts privados (republicar el mismo para conservar la URL) | — | ✓ |
| 6.7 | Comparar dos auditorías de la misma tienda (notas) | — | ✓ |
| 6.8 | Checklist de auditoría SEO para ecommerce (12 bloques + extra Shopify) y mapa de qué fuente cubre cada bloque | — | ✓ |
| 6.9 | Fuera de alcance declarado: Search Console, backlinks, GA4 | — | ✓ |

## 7. Uso y documentación

| # | Funcionalidad | F | A |
|---|---|---|---|
| 7.1 | Responder preguntas desde la foto, diciendo su fecha | ✓ | — |
| 7.2 | «¿Cómo funciona?», «¿en qué paso estoy?», explicado para quien no programa | — | ✓ |
| 7.3 | Skills: `ficha-tienda`, `acceso-tienda`, `metacampos` (escritura), `ejemplo` | ✓ | — |
| 7.4 | Skills: `auditoria-seo` (mapa), `seo-admin`, `seo-tema`, `seo-navegador`, `seo-rendimiento`, `seo-informe` | — | ✓ |
| 7.5 | Tests automáticos | ✓ (71) | — |
| 7.6 | Escribir en la tienda (blogs, metacampos…) con confirmación | ✓ | — (prohibido) |

## 8. Nuevo (2026-12-16)

| # | Funcionalidad |
|---|---|
| 8.1 | **Login de clientes.** Qué sistema de cuentas usa la tienda (nuevas o clásicas, API `shop.customerAccountsV2`: versión, enlaces visibles, login obligatorio en el checkout, URL de cuentas). Qué formas de entrar ofrece además del correo (Shop, Google, Apple, Facebook…), mirando la página de login pública, las apps de login social del tema y Chrome si hace falta. |
| 8.2 | **Preguntas al empezar**, marcando casillas, para no gastar tiempo en lo que no se quiere en esa tienda: qué partes se hacen (foto, auditoría SEO, velocidad, revisión en Chrome…) y qué se hace con los productos. |
| 8.3 | **Productos:** el mismo trato para cualquier tamaño (el usuario: «si la diferencia de tiempo no es mucha, que sea todo igual»). Una casilla «incluir productos sí/no», más un aviso de tiempo antes de empezar si el catálogo es enorme. |
| 8.4 | Nombre del conjunto: **diagnóstico**. |

## Decisiones tomadas (2026-12-16)

- **D1 — Historial.** La foto se sobrescribe. Cada auditoría se guarda en su carpeta con fecha, para poder compararlas (6.7).
- **D2 — Hook.** Se queda el de esta plantilla, que permite escribir con confirmación, más lo que solo tiene A (bloquear `store delete`). Los scripts de foto y auditoría siguen negándose a escribir.
- **D3 — Productos.** Los campos de A se meten sin perder el bulk. Es una decisión técnica.
- **D4 — Móvil / escritorio.** Descartado. Se mantiene la revisión de móvil en Chrome que ya tenía A (4.4).
