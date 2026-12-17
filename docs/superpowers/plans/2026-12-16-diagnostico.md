# Diagnóstico (foto + auditoría SEO) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fusionar la foto de esta plantilla y la auditoría SEO del repo externo en una sola herramienta, «diagnóstico». Una descarga, comprobaciones que leen de la foto, preguntas con casillas al empezar y el chequeo nuevo de login de clientes. Sin perder ninguna funcionalidad.

**Architecture:**
- `scripts/foto.mjs` sigue siendo la única descarga. Se amplía con «partes» (cada `.graphql` declara la suya), velocidad ShopifyQL y una visita web que **graba** cada respuesta en `foto/web/`.
- Los scripts de la auditoría se trasladan casi literales a `scripts/diagnostico/`, convertidos en funciones `(dir) → hallazgos`.
- Un adaptador **materializa** desde la foto la carpeta `datos/` con el formato exacto que esperaban (`diagnosticos/<fecha>/datos/`). Así su lógica no cambia.
- Las comprobaciones web (`revisar-sitemap`, `revisar-urls`) reciben un `obtener` inyectado:
  - en la foto, el real que graba;
  - en el análisis, uno que **reproduce** lo grabado.

  El mismo código decide qué se visita, y cada URL se visita una sola vez.

**Tech Stack:**
- Node 24 ESM, solo librería estándar y `fetch`; tests con `node:test`.
- Shopify CLI 5.2.4 (`shopify store execute`, `shopify store bulk execute`).
- Admin GraphQL validado con `validate.mjs` del plugin shopify-ai-toolkit.

**Spec:** `docs/superpowers/specs/2026-12-16-diagnostico-design.md`. Criterio de aceptación: `docs/superpowers/specs/2026-12-15-inventario-fusion.md`.

## Global Constraints

- Reglas de `CLAUDE.md`:
  - dominio solo de `.env`, nunca escrito a mano (en los tests se construye por partes como `tests/helpers.mjs` → `TEST_DOMAIN`);
  - nada de `shopify app|theme|hydrogen|store create|store delete`;
  - nada de mutations de tema ni `write_themes`;
  - nada de `--allow-mutations` en ningún script del diagnóstico.
- Todo acceso a la Admin API pasa por `scripts/lib/cli.mjs` (`makeCli`), que ya rechaza mutations con `assertReadOnlyQuery`.
- Cada `.graphql` nuevo o modificado:
  - se valida con `OPT_OUT_INSTRUMENTATION=true node <caché de plugins de Claude>/shopify-ai-toolkit/<versión>/skills/shopify-admin/scripts/validate.mjs --code "$(cat <fichero>)"`, sin `--user-prompt-base64`;
  - lleva en su cabecera la URL de shopify.dev;
  - lleva la línea `# Scopes:` sacada de `Required scopes:` del validador.
- Sin dependencias nuevas. Debe funcionar en Windows + Git Bash: rutas con `join`, ficheros con saltos `\r\n` tolerados.
- La contraseña de la tienda solo llega por `SHOPIFY_STOREFRONT_PASSWORD`. Nunca se escribe en `foto/`, `diagnosticos/`, el registro web ni los logs.
- El repo de la auditoría se copia una vez a `referencia/auditoria-seo/` (Task 1). Desde ahí se porta y se compara; **no se vuelve a leer `<carpeta del proyecto original de auditoría SEO>`** después de la Task 1.
- Al portar comprobaciones se conservan **literales**:
  - ids, áreas, severidades, impacto, esfuerzo, arreglo y audiencia;
  - los textos `titulo`, `detalle`, `recomendacion` y `cliente`;
  - umbrales (title 25–60, meta 70–160, LCP 2500/4000 ms, CLS 0.1/0.25, INP 200/500 ms, TTFB 800 ms);
  - pesos de la nota (crítica 25, alta 12, media 5, baja 2, info 0), lista `BOTS_IA` y user-agent de `web.mjs`.

  Toda desviación lleva un comentario `// DIAGNÓSTICO:` que diga por qué, y una línea `Ruling:` en el ledger.
- Partes válidas (nombres exactos): `resumen`, `seo`, `encabezados`, `login`, `productos`, `tema`, `velocidad`, `chrome`.
- Carpetas:
  - `foto/` (`datos/`, `tema/`, `html/`, `web/`, `RESUMEN.md`);
  - `seo/encabezados.md`;
  - `diagnosticos/<AAAA-MM-DD>/` (`partes.json`, `foto-meta.json`, `datos/`, `analisis/`, `hallazgos.json`, `informes/`).

  `diagnosticos/` va al `.gitignore`.
- El proyecto **no es un repo git**: no hay pasos de commit. El progreso se registra en el ledger.
- Suite completa: `node --test "tests/*.test.mjs"`. Los tests nuevos van en `tests/` con el prefijo `diag-` o el nombre del módulo.

## Review Focus

1. **Datos viejos de una parte no marcada.** Una foto anterior dejó `productos.jsonl` y hoy no se marca `productos`. El análisis no debe usarlos: products vacío, y en `_export.json` el bloque figura como «Parte no marcada». (Test en Task 6.)
2. **Tienda con contraseña.**
   - `web.tienda-con-password` sigue saliendo crítico, aunque la visita entre con cookie.
   - La muestra de `revisar-urls` incluye productos aunque `onlineStoreUrl` sea `null`.

   (Tests en Task 9.)
3. **Reproducir una URL no grabada.** Por ejemplo, cambian `--productos` o `--url` entre la foto y el análisis. No se cae: devuelve `{estado: 0, error: 'no descargada en la foto'}`. El análisis usa las opciones guardadas en `foto/web/opciones.json`. (Tests en Task 5 y Task 11.)
4. **JSONL de bulk con hijos antes que el padre, o mezclados.** El adaptador no depende del orden de las líneas. (Test en Task 6.)
5. **Fuga al informe de cliente.** `cliente.html` no contiene ningún `id`, URL, `detalle`, `recomendacion` ni `evidencia` de hallazgos, ni ningún hallazgo con `audiencia: interno`. (Test en Task 12.)

---

### Task 1: Copia de referencia, partes y cabeceras

**Files:**
- Create: `referencia/auditoria-seo/` (copia), `scripts/lib/partes.mjs`, `tests/partes.test.mjs`
- Modify: las 12 cabeceras de `graphql/foto/*.graphql` y `graphql/foto-tema/*.graphql`, `.gitignore`

**Interfaces:**
- Produces:
  - `PARTES` (objeto). Clave = nombre de parte; valor = `{ requiere: string[], web: boolean, sitemap: boolean, tema: boolean, analisis: string[] }`.
  - `resolverPartes(nombres: string[]|null) → { partes: string[], añadidas: string[], web, sitemap, tema }`.
  - `leerCabecera(texto: string) → { parte: string, scopes: string[] }`.
  - `conjuntosDe(queryDir, partes) → string[]` (rutas, orden alfabético).
  - `scopesDe(rootDir, partes) → string[]` (sin repetir, ordenado).

- [ ] **Step 1: Copiar la auditoría**
  - Copiar `<carpeta del proyecto original de auditoría SEO>` a `referencia/auditoria-seo/` **sin** `.env` ni `auditorias/`, con `cp -r` y borrando después esas dos rutas de la copia.
  - Añadir al principio un `referencia/auditoria-seo/LEEME.md`: «Copia del 2026-12-16, solo referencia para portar y comparar; no se ejecuta.»
  - Añadir `diagnosticos/` al `.gitignore`.

  Expected: `ls referencia/auditoria-seo/scripts` lista 11 `.mjs` y no existe `referencia/auditoria-seo/.env`.

- [ ] **Step 2: Write the failing tests** en `tests/partes.test.mjs`
  - `leerCabecera lee Parte y Scopes con CRLF`: en `'# Parte: productos\r\n# Scopes: read_products\r\nquery X { shop { id } }'` → `{ parte: 'productos', scopes: ['read_products'] }`.
  - `sin línea Parte la parte es base`: `parte === 'base'`.
  - `resolverPartes(['login'])`:
    - `partes` incluye `'tema'`;
    - `añadidas` deepEqual `['tema']`;
    - `web === true`.
  - `resolverPartes(null)` → las 8 partes. `resolverPartes(['foo'])` lanza `Error` con `/Parte desconocida: foo/`.
  - `resolverPartes(['productos'])` → `web === false`.
  - `resolverPartes(['seo'])` → `web === true`, `sitemap === true`.
  - `conjuntosDe(['resumen'])` devuelve solo los de parte `base` (directorio temporal con `a.graphql` sin cabecera y `b.graphql` con `# Parte: productos`).
  - `scopesDe` une los scopes de los conjuntos elegidos y añade `read_themes` solo si la parte `tema` está activa.

- [ ] **Step 3: Run** `node --test tests/partes.test.mjs` → Expected: FAIL «Cannot find module».

- [ ] **Step 4: Implement `scripts/lib/partes.mjs`**

  Dependencias y flags de `PARTES`:
  - `login.requiere = ['tema']`.
  - `web = true` en `resumen`, `seo`, `encabezados` y `login`.
  - `sitemap = true` solo en `seo`.
  - `tema = true` en `tema`.
  - `analisis`:
    - `seo: ['admin','tema','rendimiento','sitemap','urls']`;
    - `login: ['login']`;
    - el resto `[]`.

  Cabecera:
  - `# Parte: <nombre>`; si no hay línea, la parte es `base`;
  - `# Scopes: a,b` separados por coma.

  `base` siempre está incluida.

- [ ] **Step 5: Cabeceras.** Añadir `# Parte:` y `# Scopes:` a cada `.graphql` de `graphql/foto/` y `graphql/foto-tema/`.
  - Partes: `productos.bulk` → `productos`; el resto → `base`.
  - Scopes: los que diga `validate.mjs` para cada fichero.

  Expected: `validate.mjs` sigue dando `VALID` en los 12 ficheros.

- [ ] **Step 6: Run** `node --test "tests/*.test.mjs"` → Expected: todo PASS (71 + nuevos).

### Task 2: Consultas ampliadas y nuevas

**Files:**
- Modify: `graphql/foto/tienda.graphql`, `colecciones.graphql`, `paginas.graphql`, `articulos.graphql`, `productos.bulk.graphql`
- Create: `graphql/foto/redirecciones.graphql` (Parte: seo), `graphql/foto/cuentas-cliente.graphql` (Parte: login), `graphql/foto/variantes.bulk.graphql` (Parte: productos), `tests/campos.test.mjs`

**Interfaces:**
- Produces: ficheros en `foto/datos/`:
  - `redirecciones.json`, raíz `urlRedirects.nodes`;
  - `cuentas-cliente.json`, raíz `shop.customerAccountsV2`;
  - `variantes.jsonl`: líneas `ProductVariant` con `product{id}`, e hijos con códigos de barras y `__parentId`.
- Produces: en `productos.jsonl`, toda línea hija lleva `id`, para que el adaptador distinga su tipo por el gid.

- [ ] **Step 1: Write the failing test** `tests/campos.test.mjs`
  - Tokenizador: identificadores y alias (`alias:`) de un `.graphql`, quitando comentarios `#`, nombres de argumento y estas palabras: `query`, `edges`, `node`, `nodes`, `pageInfo`, `hasNextPage`, `endCursor`, `first`, `after`, `cursor`, `sortKey`, `on`.
  - `cada campo de la auditoría está en la foto`: para cada par, el conjunto de la auditoría ⊆ el conjunto de la foto.

  | Auditoría (`referencia/auditoria-seo/graphql/auditoria/`) | Foto (`graphql/foto/`) |
  |---|---|
  | `shop` | `tienda` |
  | `products` | `productos.bulk` ∪ `variantes.bulk` |
  | `collections` | `colecciones` |
  | `pages` | `paginas` |
  | `articles` | `articulos` |
  | `url-redirects` | `redirecciones` |
  | `menus` | `menus` |
  | `shop-locales` | `idiomas` |
  | `theme-main` | `temas` |

  El mensaje de fallo lista los que faltan.

- [ ] **Step 2: Run** `node --test tests/campos.test.mjs` → Expected: FAIL, con la lista de campos ausentes (seo, description, body, barcodes…).

- [ ] **Step 3: Ampliar y crear las consultas**
  - Usar los mismos nombres y alias que la auditoría (p. ej. `seoTitle: metafield(namespace: "global", key: "title_tag") { value }` en páginas y artículos).
  - `cuentas-cliente.graphql` va **separada de `tienda`** (el spec 7.3 la ponía dentro). Motivo: si pide un scope que la tienda no ha concedido, no debe hundir el conjunto `tienda`, que usa todo lo demás. El adaptador (Task 6) la vuelve a unir en `shop.json`. Registrarlo como Ruling.
    Contenido: `shop { customerAccountsV2 { customerAccountsVersion loginLinksVisibleOnStorefrontAndCheckout loginRequiredAtCheckout url } }`. Doc: https://shopify.dev/docs/api/admin-graphql/2026-10/objects/CustomerAccountsV2
  - Bulk:
    - consultar https://shopify.dev/docs/api/usage/bulk-operations/queries para los límites de conexiones y de anidación;
    - `productos.bulk` con `variants`, `media`, `metafields` y `collections`, cada nodo con `id`;
    - `variantes.bulk` sobre `productVariants`, con `product { id }` y `barcodes`.
  - Validar cada fichero y copiar su `Required scopes:` a `# Scopes:`.

- [ ] **Step 4: Run** `node --test tests/campos.test.mjs` → Expected: PASS. Y `validate.mjs` → `VALID` en los 8 ficheros tocados.

- [ ] **Step 5: Run** `node --test "tests/*.test.mjs"` → Expected: todo PASS.

### Task 3: Velocidad con ShopifyQL

**Files:**
- Create: `graphql/foto/rendimiento.shopifyql.graphql` (Parte: velocidad; copia de `referencia/auditoria-seo/graphql/auditoria/shopifyql.graphql` con cabecera nueva), `graphql/foto/shopifyql/01..09-*.shopifyql` (copia literal), `scripts/lib/shopifyql.mjs`, `tests/shopifyql.test.mjs`
- Modify: `scripts/lib/partes.mjs` (si hace falta para reconocer `.shopifyql.graphql`)

**Interfaces:**
- Produces: `runShopifyql(cli, file, qlDir, outDir) → { name: 'rendimiento', status: 'ok'|'parcial'|'error'|'sin_permiso', count: number, mensaje? }`.
  - Escribe `outDir/rendimiento/rendimiento-<nombre>.json`, donde `<nombre>` = fichero sin prefijo `NN-` ni extensión (p. ej. `rendimiento-resumen-30d.json`).
  - Contenido: `{ fuente, consulta, exportadoEn, data: { shopifyqlQuery } }`, la misma forma que esperaba `analizar-rendimiento`.

- [ ] **Step 1: Write the failing tests**
  - `ejecuta cada .shopifyql sin comentarios en $q`: con un cli falso, `execute(file, vars)` recibe `vars.q` sin líneas `#`.
  - `parseErrors en una consulta → status parcial con mensaje, y sigue con las demás`.
  - `CliError sin_permiso en todas → status sin_permiso`.
  - `count = filas totales`.
  - `un .shopifyql con la palabra mutation fuera de comentarios lanza` (reutilizar `assertReadOnlyQuery`).

- [ ] **Step 2: Run** `node --test tests/shopifyql.test.mjs` → Expected: FAIL (módulo inexistente).

- [ ] **Step 3: Implement `runShopifyql`.** Copiar las consultas y validar la `.graphql`.

- [ ] **Step 4: Run** `node --test tests/shopifyql.test.mjs` → Expected: PASS.

### Task 4: `foto.mjs` por partes, `--solo`, meta por conjunto, `--scopes` y `--estimar`

**Files:**
- Modify: `scripts/foto.mjs`, `scripts/lib/meta.mjs`, `scripts/lib/theme.mjs` (función `wanted`), `tests/foto.test.mjs`, `tests/theme.test.mjs`
- Create: `scripts/lib/estimacion.mjs`, `tests/estimacion.test.mjs`

**Interfaces:**
- Consumes: `resolverPartes`, `conjuntosDe`, `scopesDe` (Task 1), `runShopifyql` (Task 3).
- Produces:
  - `runFoto({ rootDir, cli, fetch, delayMs, now, storefrontPassword, partes = null, solo = null, opciones = {} }) → meta`.
  - `meta` incluye:
    - `partes: string[]`;
    - `conjuntos[i].fecha` (ISO);
    - `web: { status, conContraseña, ... }`, que rellena la Task 11.
  - `estimar({ tienda, partes, metaPrevio }) → { segundos: number, grande: boolean, detalle: {parte: segundos} }`.
  - CLI:
    - `node scripts/foto.mjs [--partes a,b] [--solo x,y] [--productos N] [--muestra N] [--url U]... [--scopes] [--estimar]`;
    - `--scopes` imprime la lista de scopes separada por comas y no toca la tienda;
    - `--estimar` ejecuta solo `tienda` e imprime la estimación;
    - `opciones` = `{ productos, muestra, urls }`.

- [ ] **Step 1: Write the failing tests** (en `tests/foto.test.mjs`, reutilizando su `project()`)
  - `solo se descargan los conjuntos de las partes marcadas`: con `partes: ['resumen']`, no se ejecuta un `.graphql` con `# Parte: productos`.
  - `conserva los datos de partes no marcadas y su fecha`:
    - primera ejecución sin filtro y segunda con `partes: ['resumen']`, `now` distinto;
    - `productos.jsonl` sigue existiendo;
    - su entrada en `_meta.json` conserva la `fecha` antigua;
    - `tienda` lleva la nueva.
  - `borra RESUMEN.md solo si se marca resumen` y `borra encabezados.md solo si se marca encabezados`.
  - `--solo menus ejecuta solo menus y no toca tema ni web`.
  - `meta.partes refleja la elección resuelta` (incluidas las añadidas).
  - En `tests/theme.test.mjs`: `descarga layout, sections, snippets y blocks además de templates y config`.
  - En `tests/estimacion.test.mjs`:
    - `más de 10 000 productos → grande`;
    - `estimación > 900 s → grande`;
    - `sin productos en las partes, el recuento de productos no suma`.

- [ ] **Step 2: Run** `node --test tests/foto.test.mjs tests/theme.test.mjs tests/estimacion.test.mjs` → Expected: FAIL en los nuevos y PASS en los antiguos.

- [ ] **Step 3: Implement**
  - Borrado solo de lo que se va a descargar (spec 7.3 bis):
    - `foto/datos/<conjunto>.json|.jsonl`;
    - `foto/datos/rendimiento/` si `velocidad`;
    - `foto/tema/` si `tema`;
    - `foto/html/` y `foto/web/` si `web`;
    - `RESUMEN.md` y `encabezados.md` según su parte.
  - `_meta.json`: leer el anterior y sustituir solo las entradas de los conjuntos relanzados.
  - Sin `--partes` se usan las 8 partes, que es el comportamiento de hoy.
  - Ficheros `*.shopifyql.graphql` → `runShopifyql`.
  - Fórmula de `estimar`: a criterio. Usar `duracionMs` de `metaPrevio` cuando exista. Umbral fijo: `grande` si `productsCount > 10000` o `segundos > 900`.

- [ ] **Step 4: Run** la misma orden → Expected: PASS. Después `node --test "tests/*.test.mjs"` → todo PASS.

### Task 5: `web.mjs` portado y registro que graba y reproduce

**Files:**
- Create: `scripts/lib/web.mjs` (port de `referencia/auditoria-seo/scripts/web.mjs`), `scripts/lib/registro-web.mjs`, `tests/web.test.mjs`, `tests/registro-web.test.mjs`
- Modify: `scripts/lib/pages.mjs`, `tests/pages.test.mjs` (solo para mocks con `headers` si hace falta)

**Interfaces:**
- Produces:
  - `obtener(url, { maxSaltos=10, cuerpo=true, pausa=300, fetch=globalThis.fetch, headers={} }) → { url, final, estado, cadena, cabeceras, html, error? }`.
    - Literal salvo dos cambios: `fetch` y cabeceras extra inyectables, y tolerar respuestas sin `headers`.
  - `analizarHTML(html, urlBase)`, literal.
  - `leerSitemap(url, { max, visitados, obtener })`, que usa el `obtener` recibido.
  - `crearRegistro({ fetch, cookie = '', pausa = 300 }) → { obtener(url, opts), entradas: Map, guardar(webDir), conContraseña: boolean }`.
    - Una URL ya pedida en esta ejecución devuelve la respuesta guardada, sin volver a pedirla.
    - `cuerpo: false` y después `cuerpo: true` sí vuelve a pedirla.
  - `cargarRegistro(webDir) → { obtener(url, opts), conContraseña }`.
    - Reproduce lo grabado.
    - Si la URL no está, devuelve `{ url, final: url, estado: 0, error: 'no descargada en la foto', cadena: [] }`.
  - Formato en disco:
    - `foto/web/respuestas.json` = `{ conContraseña, respuestas: [{ url, final, estado, cadena, cabeceras, error, cuerpo: 'cuerpos/NNN.html'|null }] }`;
    - los cuerpos en `foto/web/cuerpos/`.
    - **Nunca** se guarda la cabecera `Cookie` ni la contraseña.

- [ ] **Step 1: Write the failing tests**
  - `obtener registra la cadena de redirecciones`: fetch falso 301 → 200; `cadena[0].estado === 301`.
  - `obtener reintenta tras 429`: espera inyectable o `pausa: 0`.
  - `analizarHTML extrae title, canonical, h1 y jsonld inválido`: con un HTML de ejemplo.
  - `el registro no repite una URL ya pedida`: el fetch falso cuenta 1 llamada.
  - `guardar y cargar devuelve la misma respuesta`.
  - `cargar una URL no grabada → estado 0 y error 'no descargada en la foto'`.
  - `respuestas.json no contiene la cookie`: grabar con `cookie: 'storefront_digest=abc'`; el fichero no contiene `abc`.

- [ ] **Step 2: Run** `node --test tests/web.test.mjs tests/registro-web.test.mjs` → Expected: FAIL.

- [ ] **Step 3: Implement.** Después cambiar `downloadPages` para que acepte `registro` (opcional) y pida cada URL por `registro.obtener`.
  - La entrada del índice añade `cadena` y `xRobots`, y mantiene todo lo que ya guarda.
  - La detección de contraseña usa `final`.
  - El login POST no pasa por el registro.
  - El registro queda `conContraseña = true` si la primera URL era la página de contraseña.

- [ ] **Step 4: Run** `node --test "tests/*.test.mjs"` → Expected: todo PASS, incluidos los antiguos de `pages`.

### Task 6: Adaptador foto → `datos/` de la auditoría

**Files:**
- Create: `scripts/diagnostico/lib/materializar.mjs`, `tests/diag-materializar.test.mjs`

**Interfaces:**
- Consumes: `foto/datos/*`, `foto/tema/*`, `foto/web/*`, `PARTES`.
- Produces: `materializar(rootDir, destDir, partes) → { bloques }`, que escribe en `destDir/datos/` con la forma que leen los scripts portados (envoltorio `{ data: ... }`):
  - `shop.json`: `data.shop`, con los campos de `tienda.json` más `customerAccountsV2` si existe.
  - `shop-locales.json`: `data.shopLocales`.
  - `products.json`: `data.products.nodes`. Cada producto con `variants.nodes` (con `barcodes.nodes`), `media.nodes`, `collections.nodes` y `metafields.nodes` reconstruidos del JSONL.
  - `collections.json`, `pages.json`, `articles.json`, `menus.json`, `url-redirects.json`: `data.<raíz>.nodes`.
  - `theme-main.json`: `data.themes.nodes[0]` = el tema MAIN.
  - `theme-files.json`: `{ tema, data: { theme: { name, files: { nodes: [{ filename, body: { content } }] } } } }`, desde `foto/tema/`, solo ficheros de texto.
  - `rendimiento-*.json`: copiados.
  - `login.json`: copia de `foto/web/login.json`.
  - `web-opciones.json`: copia de `foto/web/opciones.json`.
  - `_export.json`: `{ bloques: { <nombre auditoría>: { ok, scope, error } } }`.
    - Sale de `_meta.json`.
    - Los bloques de partes no marcadas: `ok: false, error: 'Parte no marcada en este diagnóstico'`.

- [ ] **Step 1: Write the failing tests**
  - `reconstruye productos del JSONL aunque los hijos lleguen antes que el padre`.
  - `une códigos de barras de variantes.jsonl por id de variante`.
  - `parte productos no marcada: products.json sin nodos aunque exista un productos.jsonl viejo, y _export lo marca como no marcado` (Review Focus 1).
  - `theme-files incluye layout/theme.liquid con su contenido`.
  - `conjunto sin_permiso en _meta → _export ok:false con su mensaje`.

- [ ] **Step 2: Run** `node --test tests/diag-materializar.test.mjs` → Expected: FAIL.

- [ ] **Step 3: Implement.** Dos pasadas sobre el JSONL. El tipo de cada hijo se saca del gid (`ProductVariant`, `MediaImage`/`Video`/…, `Collection`, `Metafield`).

- [ ] **Step 4: Run** `node --test tests/diag-materializar.test.mjs` → Expected: PASS.

### Task 7: Librería común y `analizar-admin`

**Files:**
- Create: `scripts/diagnostico/lib/comun.mjs`, `scripts/diagnostico/analizar-admin.mjs`, `tests/diag-helpers.mjs`, `tests/diag-admin.test.mjs`

**Interfaces:**
- Produces:
  - `comun.mjs`: copia literal de `referencia/auditoria-seo/scripts/lib.mjs`, solo `buscarConexion`, `guardarJSON`, `leerJSON`, `nodosDe`, `SEVERIDADES`, `hallazgo`, `textoPlano`, `palabras`, `normalizar` y `argumentos`. Sin `ejecutarQuery` ni `salir` con `process.exit`.
  - `analizarAdmin(dir) → Hallazgo[]`:
    - escribe `dir/analisis/admin.hallazgos.json` con `{ fuente: 'admin', generado, hallazgos }`;
    - cuerpo literal de `analizar-admin.mjs`, líneas 13–421, envuelto en la función;
    - se puede lanzar suelto: `node scripts/diagnostico/analizar-admin.mjs <dir>`.
  - `tests/diag-helpers.mjs`: `crearDiagnostico(datos: { shop?, products?, collections?, pages?, articles?, 'url-redirects'?, menus?, 'shop-locales'?, ... }) → dir`. Escribe cada clave como `dir/datos/<clave>.json` con el envoltorio `{ data }` que corresponda.

- [ ] **Step 1: Write the failing tests** `tests/diag-admin.test.mjs`. Una prueba por id, cada una con el dato mínimo que lo dispara y comprobando `id`, `severidad` y `afectados`:
  - con `tipo = producto`: `title-sin-personalizar`, `title-largo`, `title-corto`, `title-duplicado`, `meta-vacia`, `meta-larga`, `meta-corta`, `meta-duplicada`;
  - una prueba que compruebe que `revisarSeo` también genera `admin.coleccion.*`, `admin.pagina.*` y `admin.articulo.*`;
  - `admin.productos.inventario`;
  - los 11 `admin.producto.*`;
  - `admin.coleccion.vacia`, `admin.coleccion.sin-texto`, `admin.pagina.fina`, `admin.articulo.imagen`, `admin.blog.inactivo`;
  - los 4 `admin.redireccion.*`;
  - `admin.menu.enlaces`, `admin.menu.colecciones-fuera`;
  - `admin.tienda.sin-ssl`, `admin.tienda.meta-home`, `admin.tienda.multi-idioma`.

  Además: `un producto correcto no genera ningún admin.producto.*`. Los valores de cada caso salen de las condiciones del fuente.

- [ ] **Step 2: Run** `node --test tests/diag-admin.test.mjs` → Expected: FAIL.

- [ ] **Step 3: Implement** (port literal; `salir` → `throw new Error`).

- [ ] **Step 4: Run** `node --test tests/diag-admin.test.mjs` → Expected: PASS.

### Task 8: `analizar-tema` y `analizar-rendimiento`

**Files:**
- Create: `scripts/diagnostico/analizar-tema.mjs`, `scripts/diagnostico/analizar-rendimiento.mjs`, `tests/diag-tema.test.mjs`, `tests/diag-rendimiento.test.mjs`

**Interfaces:**
- Produces:
  - `analizarTema(dir) → Hallazgo[]`: escribe `tema.hallazgos.json` y `tema.inventario.json`.
  - `analizarRendimiento(dir) → Hallazgo[]`: escribe `rendimiento.hallazgos.json` y `rendimiento.resumen.json`.
  - Las dos son ports literales.

- [ ] **Step 1: Write the failing tests**
  - Tema: un test por cada id: `tema.sin-datos`, `head-incompleto`, `noindex`, `robots-personalizado`, `datos-estructurados`, `h1-en-cabecera`, `img-sin-dimensiones`, `lazy-en-hero`, `scripts-bloqueantes`, `scripts-terceros`, `apps-embed`, `fuentes-sin-swap`. Además, `todos los de tema salen pendiente_verificar` (salvo los que el fuente marque distinto).
  - Rendimiento:
    - `rendimiento.sin-datos` sin ficheros;
    - para LCP: `rendimiento.lcp` malo con `lcp_p75_ms: 4500`, más `rendimiento.lcp.urls` y `rendimiento.lcp.elementos`;
    - lo mismo para CLS con `p75_cls: 0.3` e INP con `inp_p75_ms: 600`;
    - `rendimiento.ttfb` con TTFB > 800 ms;
    - `filas como arrays con columnas se convierten a objetos`.

- [ ] **Step 2: Run** → Expected: FAIL.

- [ ] **Step 3: Implement** (port literal).

- [ ] **Step 4: Run** `node --test tests/diag-tema.test.mjs tests/diag-rendimiento.test.mjs` → Expected: PASS.

### Task 9: `revisar-sitemap` y `revisar-urls` con `obtener` inyectado

**Files:**
- Create: `scripts/diagnostico/revisar-sitemap.mjs`, `scripts/diagnostico/revisar-urls.mjs`, `tests/diag-sitemap.test.mjs`, `tests/diag-urls.test.mjs`

**Interfaces:**
- Consumes: `obtener`, `analizarHTML`, `leerSitemap` (Task 5); `comun.mjs` (Task 7).
- Produces:
  - `revisarSitemap(dir, { obtener, muestra = 40, conContraseña = false }) → Hallazgo[]`: escribe `sitemap.hallazgos.json` y `datos/sitemap-urls.json`.
  - `muestraUrls(dir, { productos = 5, urls = [], conContraseña = false }) → [{ tipo, url, ref? }]`: la selección de las líneas 22–48 del fuente.
  - `revisarUrls(dir, { obtener, productos, urls, conContraseña }) → Hallazgo[]`: escribe `urls.hallazgos.json` y `urls.detalle.json`.
- Desviaciones permitidas (cada una con comentario `// DIAGNÓSTICO:` y su Ruling):
  - `web.tienda-con-password` se dispara si `conContraseña || /\/password/.test(home.final)`.
  - En `muestraUrls`, con `conContraseña` los productos ACTIVE sin `onlineStoreUrl` también entran.
  - `salir` → `throw`.

- [ ] **Step 1: Write the failing tests** (un `obtener` falso que responde desde un mapa URL → respuesta)
  - Sitemap: un test por cada id: `web.tienda-con-password` (por redirección **y** por `conContraseña: true` con home 200), `versiones-dominio`, `robots-no-responde`, `robots-bloqueos`, `robots-sin-sitemap`, `bots-ia`, `llms-txt`, `sitemap-roto`, `sitemap-faltan-productos`, `sitemap-sobran-productos`, `sitemap-urls-malas`.
  - URLs: un test por cada id: `web.sin-title`, `sin-meta`, `h1`, `noindex-importante`, `busqueda-indexable`, `canonical`, `sin-canonical`, `canonical-producto-coleccion`, `404-falso`, `cadena-redirecciones`, `contenido-mixto`, `lazy-primera-imagen`, `imagenes-sin-alt`, `jsonld-invalido`, `producto-sin-schema`, `producto-schema-duplicado`, `sin-breadcrumb`, `home-sin-organization`, `schema-incoherente`, `title-pisado`, `scripts-terceros`.
  - `muestraUrls con conContraseña incluye productos sin onlineStoreUrl` (Review Focus 2).
  - `muestraUrls con urls manuales devuelve solo esas`.

- [ ] **Step 2: Run** → Expected: FAIL.

- [ ] **Step 3: Implement** (port literal con las tres desviaciones).

- [ ] **Step 4: Run** `node --test tests/diag-sitemap.test.mjs tests/diag-urls.test.mjs` → Expected: PASS.

### Task 10: Login de clientes

**Files:**
- Create: `scripts/lib/login.mjs`, `scripts/diagnostico/analizar-login.mjs`, `tests/login.test.mjs`

**Interfaces:**
- Produces:
  - `detectarLogin({ cuentas, respuesta, settingsData }) → { version, enlacesVisibles, obligatorioEnCheckout, url, proveedores: [{ nombre, fuente: 'html'|'tema' }], seguro: boolean }`.
    - `cuentas` = `shop.customerAccountsV2` o `null`.
    - `respuesta` = lo que devolvió `obtener` para la página de login.
    - `settingsData` = el JSON de `config/settings_data.json` o `null`.
    - `seguro = false` cuando el HTML no trae botones, la página parece pintarse con JS y no hay pistas del tema.
  - `analizarLogin(dir) → Hallazgo[]`. Lee `datos/login.json` y devuelve un hallazgo con:
    - `id: 'web.login.metodos'`, `area: 'seguridad'`, `fuente: 'navegador'`;
    - `severidad: 'info'`, `impacto: 'bajo'`, `esfuerzo: 'bajo'`, `arreglo: 'configuracion'`, `audiencia: 'ambos'`;
    - `estado: seguro ? 'confirmado' : 'pendiente_verificar'`;
    - `cliente: { titulo: 'Formas de iniciar sesión', texto: 'Los clientes pueden entrar con <lista>.' }`;
    - escribe `login.hallazgos.json`.
  - Sin `login.json` devuelve `[]`.
- Marcas de proveedores (lista inicial ampliable, a criterio del constructor):
  - HTML: `shop.app`/«Shop», `accounts.google.com`/«Google», `appleid.apple.com`/«Apple», `facebook.com/…/oauth`/«Facebook», `amazon`/«Amazon».
  - App embeds activos (`disabled !== true`) en `settings_data.json` cuyo `type` contenga `social`, `login` o el nombre de un proveedor.

- [ ] **Step 1: Write the failing tests**
  - `cuentas nuevas con botón Shop y Google en el HTML`.
  - `cuentas clásicas sin botones → solo correo, seguro`.
  - `app embed de login social activo en el tema añade proveedor con fuente tema`.
  - `HTML vacío con script de cuentas → seguro false`.
  - `analizarLogin crea web.login.metodos info con el texto para cliente`.
  - `sin login.json no hay hallazgo`.

- [ ] **Step 2: Run** `node --test tests/login.test.mjs` → Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run** `node --test tests/login.test.mjs` → Expected: PASS.

### Task 11: Visita web completa dentro de la foto

**Files:**
- Modify: `scripts/foto.mjs`, `tests/foto.test.mjs`

**Interfaces:**
- Consumes: `crearRegistro` (Task 5), `materializar` (Task 6), `revisarSitemap` y `revisarUrls` (Task 9), `detectarLogin` (Task 10).
- Produces: si la parte `web` está activa, en `foto/web/`:
  - `respuestas.json` y `cuerpos/`;
  - `opciones.json` = `{ productos, muestra, urls }`;
  - `login.json`, si `login`.

  Y en `_meta.json`: `meta.web = { status, respuestas: n, conContraseña }`.

- [ ] **Step 1: Write the failing tests**
  - `con seo, la foto graba robots.txt, sitemap y la muestra de urls una sola vez cada URL` (fetch falso que cuenta llamadas por URL: ninguna > 1).
  - `sin seo no se pide robots.txt`.
  - `con login se graba la página de login y foto/web/login.json`.
  - `opciones.json guarda --productos y --url`.
  - `la contraseña no aparece en ningún fichero de foto/` (recorrer `foto/` y buscar el texto de la contraseña).

- [ ] **Step 2: Run** `node --test tests/foto.test.mjs` → Expected: FAIL en los nuevos.

- [ ] **Step 3: Implement.** Orden:
  1. páginas de la foto (`downloadPages` con registro);
  2. `materializar` a un temporal;
  3. `revisarSitemap` (si `sitemap`) y `revisarUrls` (si `seo`) con `registro.obtener`, descartando sus hallazgos;
  4. página de login (si `login`) → `detectarLogin` → `login.json`;
  5. `registro.guardar`.

  Ritmo: `delayMs` de la foto para sus páginas; `pausa` 300 ms de `obtener` para el resto, como el fuente.

- [ ] **Step 4: Run** `node --test "tests/*.test.mjs"` → Expected: todo PASS.

### Task 12: Orquestador `diagnostico.mjs`, unión e informes

**Files:**
- Create:
  - `scripts/diagnostico.mjs`;
  - `scripts/diagnostico/unir-hallazgos.mjs` y `scripts/diagnostico/generar-informes.mjs` (ports literales);
  - `plantillas/informe.html` (copia literal);
  - `tests/diag-unir.test.mjs`, `tests/diag-informes.test.mjs`, `tests/diag-ids.test.mjs`, `tests/diagnostico.test.mjs`.

**Interfaces:**
- Produces:
  - `runDiagnostico({ rootDir, paso: 'analizar'|'unir'|'informes'|'todo', fecha = hoy }) → { dir, hallazgos: number }`.
  - CLI: `node scripts/diagnostico.mjs <paso> [--fecha AAAA-MM-DD]`.
  - **analizar:**
    1. crea `diagnosticos/<fecha>/`;
    2. borra `datos/` y los `analisis/*.hallazgos.json` salvo `manual.hallazgos.json`;
    3. escribe `partes.json` (= `meta.partes` de la foto) y `foto-meta.json`;
    4. ejecuta `materializar`;
    5. lanza los análisis de `PARTES[p].analisis` de cada parte elegida. Las web reproducen con `cargarRegistro(foto/web)` y las opciones de `opciones.json`.
  - **unir:** `unirHallazgos(dir)`, port literal.
  - **informes:** `generarInformes(dir)`, port literal, con la plantilla `plantillas/informe.html`.
  - **todo:** analizar → unir → informes.

- [ ] **Step 1: Write the failing tests**
  - `diag-unir`:
    - `nota por área con los pesos 25/12/5/2/0, ponderada por % afectado y a la mitad si pendiente` (caso numérico: una alta con 5 de 10 afectados → 100 − 12·0.75 = 91);
    - `el manual gana a un id repetido`;
    - `máximo 8 prioridades para cliente`;
    - `sinDatos lista los bloques ok:false de _export`.
  - `diag-informes`: `cliente.html no contiene ids, urls, detalle, recomendacion, evidencia ni hallazgos internos` (Review Focus 5) y `interno.html contiene todos los hallazgos`.
  - `diag-ids`:
    - la lista literal de ids de la auditoría (ver abajo), y para cada id existe al menos un test en `tests/diag-*.test.mjs` que lo contiene como texto;
    - las plantillas `admin.${tipo}` y `rendimiento.${m}` se comprueban con `tipo=producto` y `m=lcp|cls|inp`.
  - `diagnostico`:
    - `analizar sin la parte seo no genera admin.hallazgos.json`;
    - `analizar conserva manual.hallazgos.json`;
    - `analizar reproduce la web grabada sin llamar a fetch` (fetch que lanza si se llama);
    - `una URL no grabada no rompe el análisis` (Review Focus 3).

  Lista de ids para `diag-ids`:
  - `admin.producto.{title-sin-personalizar,title-largo,title-corto,title-duplicado,meta-vacia,meta-larga,meta-corta,meta-duplicada}`
  - `admin.articulo.imagen admin.blog.inactivo admin.coleccion.sin-texto admin.coleccion.vacia admin.menu.colecciones-fuera admin.menu.enlaces admin.pagina.fina`
  - `admin.producto.{agotados,descripcion-duplicada,descripcion-fina,imagen-sin-alt,sin-categoria,sin-coleccion,sin-descripcion,sin-gtin,sin-imagen,sin-marca,url-mejorable}`
  - `admin.productos.inventario admin.redireccion.{a-home,bucle,cadena,sin-efecto} admin.tienda.{meta-home,multi-idioma,sin-ssl}`
  - `rendimiento.{lcp,cls,inp} rendimiento.{lcp,cls,inp}.urls rendimiento.{lcp,cls,inp}.elementos rendimiento.sin-datos rendimiento.ttfb`
  - `tema.{apps-embed,datos-estructurados,fuentes-sin-swap,h1-en-cabecera,head-incompleto,img-sin-dimensiones,lazy-en-hero,noindex,robots-personalizado,scripts-bloqueantes,scripts-terceros,sin-datos}`
  - `web.{bots-ia,llms-txt,robots-bloqueos,robots-no-responde,robots-sin-sitemap,sitemap-faltan-productos,sitemap-roto,sitemap-sobran-productos,sitemap-urls-malas,tienda-con-password,versiones-dominio}`
  - `web.{404-falso,busqueda-indexable,cadena-redirecciones,canonical,canonical-producto-coleccion,contenido-mixto,h1,home-sin-organization,imagenes-sin-alt,jsonld-invalido,lazy-primera-imagen,noindex-importante,producto-schema-duplicado,producto-sin-schema,schema-incoherente,scripts-terceros,sin-breadcrumb,sin-canonical,sin-meta,sin-title,title-pisado}`
  - `web.login.metodos`

- [ ] **Step 2: Run** → Expected: FAIL.

- [ ] **Step 3: Implement.**
  - Unir e informes: port literal. `salir` → `throw`. `ROOT` → `rootDir` recibido.
  - En `meta`, `tema` sale de `theme-main.json` materializado.

- [ ] **Step 4: Run** `node --test "tests/*.test.mjs"` → Expected: todo PASS.

### Task 13: Hook, skills y documentación

**Files:**
- Modify:
  - `.claude/hooks/guard-shopify-store.sh` (regex de la línea 71 y mensaje de la 75: añadir `store delete`);
  - `CLAUDE.md` (secciones 2.2, 2.6, 2.7 y 2.8, más una sección nueva «2.9 Diagnóstico» y filas de la tabla de skills);
  - `README.md`;
  - `.claude/skills/acceso-tienda/SKILL.md`;
  - `.claude/skills/ficha-tienda/SKILL.md`.
- Create:
  - `.claude/skills/diagnostico/SKILL.md` y `.claude/skills/diagnostico/references/hallazgos.md` (copia literal);
  - `.claude/skills/seo-admin/`, `seo-tema/`, `seo-navegador/`, `seo-rendimiento/` y `seo-informe/SKILL.md` (ports de `referencia/auditoria-seo/_claude/skills/`, con rutas y comandos ajustados);
  - `docs/checklist-auditoria-seo.md` (copia literal);
  - `tests/hook.test.mjs`.

**Interfaces:**
- Consumes: los comandos de las Tasks 4 y 12.

- [ ] **Step 1: Write the failing test** `tests/hook.test.mjs`
  - Ejecutar `bash .claude/hooks/guard-shopify-store.sh` con un payload JSON de herramienta Bash cuyo `command` sea `shopify store delete -s x`. La salida contiene `deny`.
  - Con `shopify store info -s <TEST_DOMAIN>` no hay `deny` por topic. Para eso se crea un `.env` temporal: el hook usa `$root`. Mirar en el propio hook cómo lo calcula y preparar el entorno igual.

- [ ] **Step 2: Run** `node --test tests/hook.test.mjs` → Expected: FAIL en el caso `store delete`.

- [ ] **Step 3: Implement el hook.** Después, las skills y los documentos.
  - **`diagnostico/SKILL.md`** es el mapa:
    1. las dos preguntas con `AskUserQuestion` multiSelect y las 4 casillas de cada una (spec 7.2);
    2. `node scripts/foto.mjs --partes … --scopes` → bloque de autenticación según la skill `acceso-tienda`;
    3. `--estimar` y preguntar si `grande`;
    4. `SHOPIFY_STOREFRONT_PASSWORD=<pwd> node scripts/foto.mjs --partes …` (en segundo plano si es grande);
    5. `node scripts/diagnostico.mjs analizar`;
    6. Chrome con `seo-navegador`, si se marcó;
    7. velocidad manual si `rendimiento` quedó `sin_permiso`: captura de *Admin → Analíticas → Informes → Rendimiento web* → `manual.hallazgos.json`;
    8. `unir` e `informes` → publicar con `seo-informe`;
    9. `RESUMEN.md` y encabezados con `ficha-tienda`, si se marcaron.

    Incluye además:
    - los atajos «¿cómo funciona?» / «¿en qué paso estoy?», que se responden mirando `foto/datos/_meta.json` y `diagnosticos/<último>/`;
    - comparar dos diagnósticos;
    - fuera de alcance: Search Console, backlinks y GA4;
    - el formato de hallazgo.
  - **`ficha-tienda`:**
    - sección «Cuentas de cliente» en `RESUMEN.md`, desde `foto/web/login.json`;
    - la fecha de cada bloque cuando no coinciden;
    - la regla «solo se responde de conjuntos presentes».
  - **`acceso-tienda`:** «los scopes salen de `--scopes`», más `read_reports` y los scopes nuevos en su tabla.
  - **`seo-navegador`:** se conservan las prohibiciones (no Admin, no formularios, no carrito) y la revisión de móvil a ~390×844.

- [ ] **Step 4: Run** `node --test "tests/*.test.mjs"` → Expected: todo PASS.

- [ ] **Step 5: Inventario.** Recorrer `docs/superpowers/specs/2026-12-15-inventario-fusion.md`, secciones 1–8, y anotar en el ledger, para cada fila, el fichero, función o skill que la cumple.

  Expected: ninguna fila sin destino. Las filas 1.4 y 7.6 se cumplen según las decisiones D2 y D4.

### Task 14: Diagnóstico real en la tienda de prueba

**Files:** ninguno nuevo (salidas en `foto/`, `seo/` y `diagnosticos/`).

- [ ] **Step 1: Permisos.** `node scripts/foto.mjs --scopes` (todas las partes).
  - **Parada obligatoria:** dar al usuario el bloque `shopify store auth` con esos scopes (regla 2.7) y esperar a que confirme que lo ha ejecutado. Claude no lo ejecuta.

- [ ] **Step 2: Ejecutar** `SHOPIFY_STOREFRONT_PASSWORD=<la que dé el usuario> node scripts/foto.mjs`, sin `--partes` (todo).
  - Expected: `estado: completa`.
  - Los conjuntos `ok` o, con su motivo, `sin_permiso`. `rendimiento` puede quedar `sin_permiso`.
  - `web.conContraseña: true`.

- [ ] **Step 3: Ejecutar** `node scripts/diagnostico.mjs todo`.
  - Expected: existen `diagnosticos/<hoy>/informes/cliente.html` e `interno.html`.
  - `hallazgos.json` contiene `web.tienda-con-password` y `web.login.metodos`.

- [ ] **Step 4: Parte limitada.** `node scripts/foto.mjs --partes resumen --scopes`.
  - Expected: sin `read_reports`.
  - Luego `node scripts/foto.mjs --partes resumen`: `productos.jsonl` conserva su fecha anterior en `_meta.json` y no se visita ninguna URL `/products/`. Comprobarlo en `foto/web/respuestas.json`.

- [ ] **Step 5: Publicar y cerrar.**
  - Publicar los dos informes como artifacts privados según `seo-informe`.
  - Escribir `RESUMEN.md` (con cuentas de cliente) y `seo/encabezados.md` según `ficha-tienda`.
  - Ejecutar `node --test "tests/*.test.mjs"` → todo PASS.
