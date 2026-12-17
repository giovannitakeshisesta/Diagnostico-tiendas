---
name: seo-navegador
description: Paso 4 de la auditoría SEO. Comprueba "la realidad": lo que Google ve en la web pública de la tienda. Scripts para robots.txt, sitemap, https/www, bots de IA y el HTML real de una muestra de URLs (title, meta, canonical, H1, noindex, JSON-LD comparado con el Admin), más una revisión en Chrome de lo que solo se ve con JavaScript o en móvil. Úsala para verificar hallazgos pendientes, revisar URLs concretas o hacer la parte de navegador de la auditoría. NO se usa para medir velocidad.
---

# La web real

Dos niveles, en este orden:

1. **Scripts (HTML sin JavaScript)**: lo primero que lee Google. Rápido y repetible.
2. **Chrome**: lo que solo aparece al ejecutar JavaScript, y la experiencia en móvil.

**Fuera de esta skill:** la velocidad (LCP, CLS, INP) sale de las estadísticas de
Shopify (`seo-rendimiento`), no de PageSpeed ni de DevTools. Search Console no se usa.

## 1. Scripts

```bash
node scripts/revisar-sitemap.mjs              # robots.txt, sitemap, https/www, bots de IA, llms.txt
node scripts/revisar-sitemap.mjs --muestra 80 # más URLs del sitemap comprobadas
node scripts/revisar-urls.mjs                 # muestra automática por tipo de página
node scripts/revisar-urls.mjs --productos 10  # más productos en la muestra
node scripts/revisar-urls.mjs --url https://dominio.com/products/x --url https://...   # URLs concretas
```

La web pública sale de `datos/shop.json` (`primaryDomain.url`). Solo hacen GET a URLs
públicas, con pausa entre peticiones.

`revisar-urls.mjs` revisa home, 3 colecciones, N productos, un producto dentro de
colección (canonical), una página 2 de colección, páginas, artículos, blog,
`/collections/all`, búsqueda y una 404 inventada. Cruza el JSON-LD de cada producto
con el Admin (precio, disponibilidad, GTIN) y detecta cuándo el title real no es el
del Admin (lo pisa el tema o una app). Detalle completo de cada URL en
`analisis/urls.detalle.json`.

## 2. Chrome (Claude in Chrome)

Antes: cargar las herramientas en una sola llamada (ver skill
`anthropic-skills:chrome-browser`) y trabajar siempre en una **pestaña nueva**.

**Prohibido en el navegador:** iniciar sesión en el Admin o cambiar cualquier ajuste,
rellenar formularios, añadir al carrito o comprar, aceptar diálogos que modifiquen
algo. Solo mirar y leer. Nada de Search Console.

Qué revisar (2-3 URLs por tipo, las de `urls.detalle.json`):

| Qué | Cómo |
|---|---|
| Contenido que pinta JS (reseñas, precios, widgets) | Comparar el texto visible con `urls.detalle.json`: si las reseñas o el schema solo existen tras JS, anotarlo |
| JSON-LD final (incluido el que añaden apps) | `javascript_tool`: `[...document.querySelectorAll('script[type="application/ld+json"]')].map(s=>s.textContent)` |
| Datos estructurados según Google | Abrir `https://search.google.com/test/rich-results?url=<url>` y leer el resultado (errores, avisos, tipos detectados) |
| Móvil | `resize_window` a ~390×844: menú, filtros, buscador, pop-ups que tapen el contenido, botón de compra visible |
| Filtros | Aplicar un filtro de colección y anotar la URL que genera (`?filter.…`) y si lleva canonical/noindex |
| Errores | `read_console_messages` con patrón `error` |

Resultado: escribir `analisis/manual.hallazgos.json` con el formato de
`../auditoria-seo/references/hallazgos.md` (`"fuente": "manual"`). Para confirmar un
hallazgo `pendiente_verificar` de los scripts, repetir su `id` con `"estado": "confirmado"`.

Si Chrome no responde tras 2-3 intentos: parar, decirlo y seguir con lo que dan los
scripts (anotando en el informe interno qué quedó sin verificar).
