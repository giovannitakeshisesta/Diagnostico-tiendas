---
name: seo-navegador
description: Paso 6 del diagnóstico. Comprueba "la realidad": lo que Google ve en la web pública de la tienda. La foto graba robots.txt, sitemap, https/www, bots de IA y el HTML real de una muestra de URLs (title, meta, canonical, H1, noindex, JSON-LD comparado con el Admin), y esta skill añade la revisión en Chrome de lo que solo se ve con JavaScript o en móvil. Úsala para verificar hallazgos pendientes, revisar URLs concretas o hacer la parte de navegador del diagnóstico. NO se usa para medir velocidad.
---

# La web real

Dos niveles, en este orden:

1. **Scripts (HTML sin JavaScript)**: lo primero que lee Google. Rápido y repetible.
2. **Chrome**: lo que solo aparece al ejecutar JavaScript, y la experiencia en móvil.

**Fuera de esta skill:** la velocidad (LCP, CLS, INP) sale de las estadísticas de
Shopify (`seo-rendimiento`), no de PageSpeed ni de DevTools. Search Console no se usa.

## 1. Scripts

La web se visita **una sola vez**, al hacer la foto, y queda grabada en `foto/web/`
(`respuestas.json`, `cuerpos/`, `opciones.json`, `login.json`). El análisis la reproduce
**sin usar la red**.

```bash
node scripts/foto.mjs --partes seo [--productos 10] [--muestra 80] [--url https://<dominio>/products/x]...
node scripts/foto.mjs --solo web [--productos 10] [--muestra 80] [--url U]...   # repetir solo la web
node scripts/diagnostico.mjs analizar                                           # robots, sitemap y URLs → hallazgos
```

- `--muestra N`: URLs del sitemap comprobadas (40 por defecto). `--productos N`: productos de la
  muestra (5 por defecto). `--url U` (repetible): URLs concretas.
- **Si se cambia `--productos`, `--muestra` o `--url`, hay que rehacer la foto con `--solo web`** y
  volver a `analizar`: el análisis no descarga nada nuevo.
- Tienda con contraseña: `SHOPIFY_STOREFRONT_PASSWORD=<pwd> node scripts/foto.mjs --solo web …`
  (solo por entorno, nunca en un fichero).

La web pública sale de `foto/datos/tienda.json` (`primaryDomain.url`). Solo se hacen GET a URLs
públicas, con pausa entre peticiones (y el POST de la contraseña, si la hay).

La revisión cubre home, 3 colecciones, N productos, un producto dentro de colección
(canonical), una página 2 de colección, páginas, artículos, blog, `/collections/all`,
búsqueda y una 404 inventada. Cruza el JSON-LD de cada producto con el Admin (precio,
disponibilidad, GTIN) y detecta cuándo el title real no es el del Admin (lo pisa el tema o
una app). Detalle de cada URL en `diagnosticos/<fecha>/analisis/urls.detalle.json`.

## 2. Chrome (Claude in Chrome)

**Tienda con contraseña:** Claude no escribe la contraseña en el navegador. Si la pestaña se queda en
`/password`, pedir al usuario que la escriba él en esa pestaña y esperar a que lo diga. (Los scripts
la reciben aparte, por entorno.)

Antes: cargar las herramientas en una sola llamada (ver skill
`anthropic-skills:chrome-browser`) y trabajar siempre en una **pestaña nueva**.

**Prohibido en el navegador:** iniciar sesión en el Admin o cambiar cualquier ajuste,
rellenar formularios, añadir al carrito o comprar, aceptar diálogos que modifiquen
algo. Solo mirar y leer. Nada de Search Console. (En la página de login de clientes, solo
mirar qué botones hay: nunca iniciar sesión.)

Qué revisar (2-3 URLs por tipo, las de `urls.detalle.json`):

| Qué | Cómo |
|---|---|
| Contenido que pinta JS (reseñas, precios, widgets) | Comparar el texto visible con `urls.detalle.json`: si las reseñas o el schema solo existen tras JS, anotarlo |
| JSON-LD final (incluido el que añaden apps) | `javascript_tool`: `[...document.querySelectorAll('script[type="application/ld+json"]')].map(s=>s.textContent)` |
| Datos estructurados según Google | Abrir `https://search.google.com/test/rich-results?url=<url>` y leer el resultado (errores, avisos, tipos detectados) |
| Móvil | `resize_window` a ~390×844: menú, filtros, buscador, pop-ups que tapen el contenido, botón de compra visible |
| Filtros | Aplicar un filtro de colección y anotar la URL que genera (`?filter.…`) y si lleva canonical/noindex |
| Errores | `read_console_messages` con patrón `error` |
| Login de clientes | Si `web.login.metodos` quedó `pendiente_verificar` (la página de login se pinta con JS), abrir la URL de login y anotar qué formas de entrar se ven (Shop, Google, Apple, Facebook…) |

Resultado: escribir `diagnosticos/<fecha>/analisis/manual.hallazgos.json` con el formato de
`../diagnostico/references/hallazgos.md` (`"fuente": "manual"`). Para confirmar un
hallazgo `pendiente_verificar` de los scripts, repetir su `id` con `"estado": "confirmado"`.
`diagnostico.mjs analizar` conserva este fichero al rehacerse.

Si Chrome no responde tras 2-3 intentos: parar, decirlo y seguir con lo que dan los
scripts (anotando en el informe interno qué quedó sin verificar).

**Ver nuestros propios informes** (no la tienda): `node scripts/ver.mjs` en segundo plano y abrir
`http://127.0.0.1:8765/`; la vista `/movil/<informe>.html` los enseña a 390 px sin redimensionar la
ventana (skill `seo-informe`, paso 5 de la revisión).
