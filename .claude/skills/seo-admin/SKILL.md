---
name: seo-admin
description: Pasos 4-5 del diagnóstico. Descarga (solo lectura) los datos del Admin de Shopify —productos, colecciones, páginas, artículos, redirecciones, menús, idiomas, tema— y los analiza: titles y meta descriptions, descripciones finas o duplicadas, imágenes sin alt, GTIN, colecciones vacías, redirecciones en cadena o en bucle, enlaces de menú. Úsala al descargar datos de la tienda para SEO, al analizar el catálogo o cuando la descarga falle por permisos.
---

# Datos del Admin

Todo se lee con `shopify store execute` (Admin GraphQL API) a través de `scripts/foto.mjs`.
**Nunca se escribe.** Las queries están en `graphql/foto/` (una por conjunto) y
`graphql/foto-tema/`. El mapa del flujo es la skill `diagnostico`.

## Descargar

```bash
node scripts/foto.mjs --partes seo,productos         # lo que pide la auditoría SEO con productos
node scripts/foto.mjs --solo productos                # solo un conjunto (p. ej. tras arreglar un permiso)
```

Los datos quedan en `foto/datos/` (un JSON por conjunto; los productos en `productos.jsonl`
porque van por bulk operation). `foto/datos/_meta.json` dice qué se leyó y qué no, con la
fecha de cada conjunto. Si sale `sin_permiso (necesita read_x)`: skill `acceso-tienda`,
repetir la autorización con la lista completa de `--scopes` y relanzar con `--solo`.

| Conjunto de la foto | Query | Permiso |
|---|---|---|
| tienda | `tienda.graphql` (dominio público, meta de la home, SSL, cuentas de cliente) | — |
| idiomas | `idiomas.graphql` | `read_locales` |
| productos | `productos.bulk.graphql` (seo, descripción, media/alt, variantes, GTIN, colecciones) | `read_products` |
| colecciones | `colecciones.graphql` | `read_products` |
| paginas | `paginas.graphql` (SEO en metacampos `global.title_tag` / `global.description_tag`) | `read_content` |
| articulos | `articulos.graphql` (ídem) | `read_content` |
| redirecciones | `redirecciones.graphql` | `read_online_store_navigation` |
| menus | `menus.graphql` | `read_online_store_navigation` |
| temas | `temas.graphql` | `read_themes` |
| rendimiento | `rendimiento.shopifyql.graphql` + `shopifyql/*.shopifyql` | `read_reports` |

La tabla de arriba es orientativa: la fuente de verdad de parte y permiso de cada conjunto es
la cabecera `# Parte:` / `# Scopes:` de su `.graphql`, y `node scripts/foto.mjs --partes … --scopes`
imprime los de lo marcado.

Detalles que ya costó averiguar:
- `Page` y `Article` **no tienen campo `seo`**: su title/meta van en los metacampos
  `global.title_tag` y `global.description_tag`. Product y Collection sí tienen `seo`.
- `ProductVariant.barcode` está deprecado: se usa `barcodes(first: 1) { nodes { type value } }`.
- `Collection.ruleSet` está deprecado: no se pide.
- Los productos van por **bulk operation** (`shopify store bulk execute`, también solo
  lectura): el tamaño del catálogo no cambia el método, solo el tiempo. Ver `--estimar`.

## Analizar

```bash
node scripts/diagnostico.mjs analizar     # → diagnosticos/<fecha>/analisis/admin.hallazgos.json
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

Sin la parte `productos`, las comprobaciones de producto no se lanzan y salen como bloque
«sin datos». Umbrales y textos están en `scripts/diagnostico/analizar-admin.mjs`, cada uno
con su `cliente` si debe salir en el informe de cliente. Para añadir una comprobación:
seguir el patrón `H.push(hallazgo({...}))`, el formato de
`../diagnostico/references/hallazgos.md` y añadir su test (`tests/diag-*.test.mjs`).

## Añadir una query nueva

1. Consultar la doc antes (CLAUDE.md 2.5): `shopify doc fetch --url https://shopify.dev/docs/api/admin-graphql/latest/objects/<Tipo>`.
2. Guardarla en `graphql/foto/` con cabecera (qué hace, URL de la doc, `# Parte:`, `# Scopes:`,
   uso). Solo `query`: el hook rechaza cualquier `.graphql` con una operación de escritura.
3. Validarla con `validate.mjs` del plugin `shopify-ai-toolkit` (obligatorio, CLAUDE.md 2.5);
   su línea `Required scopes:` es la que va en `# Scopes:`.
4. No hay que tocar código: el script ejecuta todo lo que haya en la carpeta según su parte. Si
   pide un permiso nuevo, añadirlo a la tabla de la skill `acceso-tienda`.
