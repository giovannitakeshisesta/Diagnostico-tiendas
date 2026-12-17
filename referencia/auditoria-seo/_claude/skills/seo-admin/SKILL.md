---
name: seo-admin
description: Paso 2-3 de la auditoría SEO. Descarga (solo lectura) los datos del Admin de Shopify —productos, colecciones, páginas, artículos, redirecciones, menús, idiomas, tema— y los analiza: titles y meta descriptions, descripciones finas o duplicadas, imágenes sin alt, GTIN, colecciones vacías, redirecciones en cadena o en bucle, enlaces de menú. Úsala al exportar datos de la tienda, al analizar el catálogo o cuando el export falle por permisos.
---

# Datos del Admin

Todo se lee con `shopify store execute` (Admin GraphQL API) a través de los scripts.
**Nunca se escribe.** Las queries están en `graphql/auditoria/`.

## Exportar

```bash
node scripts/exportar-todo.mjs                    # todo, en auditorias/<hoy>/datos/
node scripts/exportar-todo.mjs --solo products    # solo un bloque (p. ej. tras arreglar un permiso)
node scripts/exportar.mjs graphql/auditoria/pages.graphql auditorias/<fecha>/datos/pages.json   # una query suelta
```

Al terminar, `datos/_export.json` dice qué se leyó y qué no. Si sale
`SIN PERMISO (necesita read_x)`: skill `acceso-tienda`, repetir la autorización con la
lista completa y relanzar con `--solo`.

| Bloque | Query | Permiso |
|---|---|---|
| shop | `shop.graphql` (dominio público, meta de la home, SSL) | — |
| shop-locales | `shop-locales.graphql` | `read_locales` |
| products | `products.graphql` (seo, descripción, media/alt, variantes, GTIN, colecciones) | `read_products` |
| collections | `collections.graphql` | `read_products` |
| pages | `pages.graphql` (SEO en metacampos `global.title_tag` / `global.description_tag`) | `read_content` |
| articles | `articles.graphql` (ídem) | `read_content` |
| url-redirects | `url-redirects.graphql` | `read_online_store_navigation` |
| menus | `menus.graphql` | `read_online_store_navigation` |
| theme-main / theme-files | `theme-main.graphql`, `theme-files.graphql` | `read_themes` |
| rendimiento-* | `shopifyql.graphql` + `shopifyql/*.shopifyql` | `read_reports` |

Detalles que ya costó averiguar:
- `Page` y `Article` **no tienen campo `seo`**: su title/meta van en los metacampos
  `global.title_tag` y `global.description_tag`. Product y Collection sí tienen `seo`.
- `ProductVariant.barcode` está deprecado: se usa `barcodes(first: 1) { nodes { type value } }`.
- `Collection.ruleSet` está deprecado: no se pide.
- `products.graphql` usa `first: 20` para quedar bajo el límite de 1000 puntos por
  llamada (media × variantes × colecciones multiplican). No subirlo sin recalcular.
- Catálogos muy grandes (> 5000 productos): el export pagina solo, pero tarda. Existe
  `shopify store bulk execute` (también solo lectura) si hiciera falta.

## Analizar

```bash
node scripts/analizar-admin.mjs     # → analisis/admin.hallazgos.json
```

Revisa solo lo **publicado** en la tienda online (lo que Google puede ver):
- Titles y metas: sin personalizar, largos (> 60 / > 160), cortos, **duplicados**.
- Descripciones de producto: vacías, < 50 palabras, **idénticas entre productos**.
- Imágenes: productos sin imagen, imágenes sin alt (primeras 5 por producto).
- Datos para schema/Google Shopping: GTIN, marca (vendor), categoría de la taxonomía.
- Arquitectura: productos sin colección, colecciones vacías o sin texto, colecciones
  grandes fuera de los menús, enlaces de menú a `#`, `http://` o `/collections/all`.
- Redirecciones: bucles, cadenas, muchas a la home, redirecciones pisadas por un producto existente.
- Tienda: SSL, meta description de la home, multi-idioma (→ verificar hreflang).

Umbrales y textos están en el propio script, cada uno con su `cliente` si debe salir
en el informe de cliente. Para añadir una comprobación: seguir el patrón `H.push(hallazgo({...}))`
y el formato de `../auditoria-seo/references/hallazgos.md`.

## Añadir una query nueva

1. Consultar la doc antes (CLAUDE.md 2.5): `shopify doc fetch --url https://shopify.dev/docs/api/admin-graphql/latest/objects/<Tipo>`.
2. Guardarla en `graphql/auditoria/` con cabecera (qué hace, URL de la doc, permiso, uso).
   Solo `query`: el hook rechaza cualquier fichero `.graphql` con una operación de escritura.
3. Validarla con `scripts/validate.mjs` del plugin `shopify-ai-toolkit` si está instalado.
4. Añadirla a `BLOQUES` en `scripts/exportar-todo.mjs` y, si pide un permiso nuevo, a la
   tabla de la skill `acceso-tienda`.
