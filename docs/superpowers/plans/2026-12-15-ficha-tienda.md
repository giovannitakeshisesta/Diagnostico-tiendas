# Ficha de la tienda + auditoría de encabezados — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un script de solo lectura que hace una «foto» completa de la tienda (Admin API, tema y HTML público) en una pasada, más una skill con la que Claude la interpreta (`RESUMEN.md`, `seo/encabezados.md`) y responde preguntas desde ella.

**Architecture:** `scripts/foto.mjs` orquesta módulos pequeños de `scripts/lib/`. Las consultas viven en `graphql/foto/` (una por conjunto) y el script ejecuta todo lo que haya ahí, con `shopify store bulk execute` si el nombre acaba en `.bulk.graphql`. Después lee el tema publicado, elige las URLs públicas a partir de los datos descargados y guarda el HTML. Todo lo que toca el exterior (CLI, `fetch`) se inyecta, para poder probarlo con dobles.

**Tech Stack:** Node 24 (ESM, `fetch` nativo, `node:test`), Shopify CLI 5.2.4, Admin GraphQL API. Sin dependencias npm.

**Spec:** `docs/superpowers/specs/2026-12-15-ficha-tienda-design.md` (léelo entero antes de empezar).

## Global Constraints

- Las reglas de `CLAUDE.md` aplican a todo. Sobre todo:
  - El dominio sale **solo** de `SHOPIFY_STORE_DOMAIN` en `.env`.
  - **Ningún dominio de tienda literal** en código, tests, fixtures ni documentos: el hook bloquea el Write.
  - En los tests, el dominio de prueba se construye en tiempo de ejecución a partir de trozos: `['tienda-prueba', 'myshopify', 'com'].join('.')`.
- Solo lectura: nunca `--allow-mutations`, nunca una `mutation` en `graphql/foto/`, nunca `write_*`.
- Prohibido `shopify app|theme|hydrogen|store create` (el hook lo bloquea).
- Sin dependencias nuevas: solo la librería estándar de Node.
- Windows + Git Bash:
  - rutas con `path.join`;
  - `.env` puede tener CRLF;
  - el binario es `shopify.cmd`, y Node 24 exige `shell: true` para lanzarlo.
- **Validación de cada `.graphql` nuevo** con `validate.mjs` del plugin (`.../shopify-ai-toolkit/<versión>/skills/shopify-admin/scripts/validate.mjs`):
  - pasar **solo** `--code` (y `--version` si `SHOPIFY_API_VERSION` está definida), con `OPT_OUT_INSTRUMENTATION=true`;
  - nunca `--user-prompt-base64`.
- Cabecera de cada `.graphql`: qué hace, URL de shopify.dev y comando de uso.
- Peticiones públicas: `User-Agent: ficha-tienda/1.0`, **1 petición por segundo** como máximo.
- Salidas:
  - `foto/datos/`, `foto/tema/`, `foto/html/`, `foto/RESUMEN.md`, `seo/encabezados.md`.
  - Una foto nueva **sobrescribe** la anterior: el script borra `foto/datos`, `foto/tema` y `foto/html` al empezar.
- No es un repositorio git: no hay pasos de commit. Tests: `node --test tests/`.

## Review Focus

1. **Tienda con contraseña**: el HTML público devuelve `/password`. La parte de HTML queda como `bloqueada_por_contraseña` en `_meta.json` y el resto de la foto se completa (test en Task 7).
2. **Un conjunto sin permiso** (scope no concedido): ese conjunto queda `sin_permiso` con el mensaje del CLI, y los demás siguen (test en Task 8).
3. **Resultados truncados**: una consulta sin `$cursor` cuya respuesta trae `hasNextPage: true` se guarda, pero queda marcada `truncado` (test en Task 2).
4. **Tienda vacía o casi**: sin blogs, sin productos o con colecciones vacías. La selección de URLs omite lo que no existe sin fallar (test en Task 6).
5. **HTML real con ruido**: encabezados con etiquetas dentro, entidades, saltos de línea, y `<h1>` dentro de `<script>`, `<template>` o `<noscript>` (estos últimos no cuentan) (test en Task 5).

---

## Estructura de ficheros

```
scripts/
  foto.mjs                 orquestador (único punto de entrada)
  lib/env.mjs              lee y valida .env
  lib/cli.mjs              lanza el Shopify CLI y aplica las barreras de solo lectura
  lib/graphql-runner.mjs   ejecuta un .graphql: paginación, truncado, bulk
  lib/theme.mjs            tema publicado: listado de ficheros y descarga
  lib/html.mjs             parseo puro del HTML (encabezados, secciones, filtros, idioma)
  lib/urls.mjs             elige qué URLs públicas descargar (puro)
  lib/pages.mjs            descarga el HTML público (ritmo, contraseña, idioma)
  lib/meta.mjs             registro de la foto (_meta.json)
graphql/foto/*.graphql     consultas de la foto (Task 3)
graphql/foto-tema/         consultas del tema con variables (Task 4)
tests/*.test.mjs           un fichero por módulo
tests/fixtures/            HTML y JSON de ejemplo
.claude/skills/ficha-tienda/SKILL.md
```

---

### Task 1: Entorno y barreras de solo lectura

**Files:**
- Create: `scripts/lib/env.mjs`, `scripts/lib/cli.mjs`, `tests/env.test.mjs`, `tests/cli.test.mjs`
- Modify: `.gitignore` (añadir `foto/` y `seo/` con un comentario: datos de un cliente concreto)

**Interfaces:**
- Produces:
  - `readEnv(rootDir: string) -> { domain: string, apiVersion: string|null }`. Lanza `Error` si el dominio está vacío o no cumple `/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/` (tras pasarlo a minúsculas y quitar comillas, espacios y `\r`). Ignora las líneas comentadas.
  - `assertReadOnlyQuery(text: string, name: string) -> void`. Lanza si el texto, sin las líneas de comentario `#`, contiene `mutation` como palabra o cualquier nombre de mutation de tema (misma regex que el hook: `theme(Files(Upsert|Copy|Delete)|Create|Delete|Duplicate|Publish|Update)`).
  - `makeCli({ domain, apiVersion, exec? }) -> { execute(queryFile, variables?) -> Promise<object>, bulk(queryFile, outputFile) -> Promise<void> }`.
    - `execute` lanza `shopify store execute -s <domain> --query-file <f> --json` (más `--variables <json>` si hay variables y `--version` si hay `apiVersion`) y devuelve el JSON parseado.
    - `bulk` lanza `shopify store bulk execute -s <domain> --query-file <f> --watch --output-file <out> --json`.
    - Antes de lanzar nada, los dos leen el fichero y llaman a `assertReadOnlyQuery`.
    - `exec(cmd: string, args: string[]) -> Promise<{code, stdout, stderr}>` es inyectable. El de verdad usa `spawn(cmd, args, { shell: true })`, con cada argumento entre comillas dobles y las comillas internas escapadas.
    - Si el código de salida no es 0, lanzan `CliError { kind: 'sin_permiso'|'error', message }`: `sin_permiso` cuando stdout o stderr contienen `access denied`, `ACCESS_DENIED` o `scope` (sin distinguir mayúsculas).
  - El array de argumentos **nunca** contiene `--allow-mutations` (lo comprueba un test).

- [ ] **Step 1: Write the failing tests**
  - `env.test.mjs`: escribe `.env` temporales en `os.tmpdir()`, con el dominio construido por trozos.
    - Con `SHOPIFY_STORE_DOMAIN=<dominio en mayúsculas mezcladas>\r\n`, `readEnv` lo devuelve en minúsculas y sin `\r`.
    - Con el valor vacío lanza.
    - Con `otra.com` lanza.
    - Con `# SHOPIFY_API_VERSION=2026-10` devuelve `apiVersion: null`.
  - `cli.test.mjs`:
    - `assertReadOnlyQuery('mutation X { a }')` lanza.
    - `assertReadOnlyQuery('# mutation\nquery Q { shop { name } }')` no lanza.
    - `assertReadOnlyQuery('query { themeFilesUpsert }')` lanza.
    - Con un `exec` falso, `execute` pasa exactamente `['store','execute','-s',domain,'--query-file',f,'--json']`.
    - `bulk` incluye `--watch` y `--output-file`.
    - Ningún argumento es `--allow-mutations`.
    - Con `code: 1` y `stderr: 'Access denied for products'`, se rechaza con `kind: 'sin_permiso'`.
- [ ] **Step 2: Run** `node --test tests/env.test.mjs tests/cli.test.mjs`. Expected: FAIL (módulos inexistentes).
- [ ] **Step 3: Implement** `env.mjs` y `cli.mjs` con las firmas de arriba. Añade el bloque al `.gitignore`.
- [ ] **Step 4: Run** lo mismo. Expected: PASS.

---

### Task 2: Ejecutor genérico de consultas

**Files:**
- Create: `scripts/lib/graphql-runner.mjs`, `tests/graphql-runner.test.mjs`

**Interfaces:**
- Consumes: `makeCli` (Task 1).
- Produces:
  - `runQueryFile(cli, file: string, outDir: string) -> Promise<{ name, status: 'ok'|'truncado', count: number|null, output: string }>`.
    - `name` = nombre del fichero sin `.graphql` ni `.bulk`.
    - **`.bulk.graphql`:** `cli.bulk(file, <outDir>/<name>.jsonl)`. `count` = líneas del JSONL.
    - **Otro fichero con `$cursor` en sus variables:** pagina. Busca en la respuesta el **único** objeto que tenga `pageInfo` (`findConnection(data) -> { path: string[], conn }`), acumula sus `nodes` y repite con `{ cursor: endCursor }` mientras `hasNextPage` sea true. Guarda la respuesta de la primera página con los `nodes` acumulados. Si hay más de una conexión con `pageInfo`, lanza.
    - **Otro fichero sin `$cursor`:** una llamada. Si algún `pageInfo.hasNextPage` de la respuesta es `true`, `status: 'truncado'`.
    - Escribe `<outDir>/<name>.json` (con indentación de 2 espacios).
    - Los errores de `cli` se propagan tal cual (los registra el orquestador).

- [ ] **Step 1: Write the failing tests** (con `cli` falso y un directorio temporal):
  - **Paginación:** dos páginas (`hasNextPage: true` → `false`) dan un fichero con los `nodes` de las dos y `count: 4`. La segunda llamada recibe `{ cursor: 'c1' }`.
  - **Truncado:** fichero sin `$cursor` y respuesta con `hasNextPage: true` → `status: 'truncado'`.
  - **Bulk:** `productos.bulk.graphql` llama a `cli.bulk` con salida `productos.jsonl`. Con un JSONL de 3 líneas, `count: 3`.
  - **Dos conexiones con `$cursor`:** lanza.
- [ ] **Step 2: Run** `node --test tests/graphql-runner.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** `runQueryFile` y `findConnection`.
- [ ] **Step 4: Run.** Expected: PASS.

---

### Task 3: Consultas de la foto

**Files:**
- Create en `graphql/foto/` (cada una con su cabecera, validada, y con las conexiones paginables declarando `$cursor: String` y `first: 250, after: $cursor`):

| Fichero | Contenido | Pagina |
|---|---|---|
| `tienda.graphql` | `shop`: nombre, `myshopifyDomain`, `primaryDomain { url host }`, moneda, plan; `productsCount`, `collectionsCount` y similares disponibles | no |
| `productos.bulk.graphql` | productos: id, handle, title, status, productType, vendor, tags, `category { fullName }`, `templateSuffix`, `onlineStoreUrl`; variantes (id, sku, precio); metafields (namespace, key, type); colecciones (id, handle) | bulk |
| `colecciones.graphql` | id, handle, title, `templateSuffix`, `ruleSet` (reglas), `productsCount`, `onlineStoreUrl` | sí |
| `metacampos-definiciones.graphql` | un alias por `ownerType` (PRODUCT, PRODUCTVARIANT, COLLECTION, PAGE, BLOG, ARTICLE, SHOP, CUSTOMER), con `first: 250`: namespace, key, name, description, `type { name }`, validaciones y el recuento de recursos con valor si el esquema lo ofrece | no (truncado avisa) |
| `metaobjetos-definiciones.graphql` | type, name, `metaobjectsCount`, campos (key, name, type, required) | sí |
| `paginas.graphql` | id, handle, title, `templateSuffix`, `isPublished`, metafields (namespace, key, type) | sí |
| `blogs.graphql` | id, handle, title, `templateSuffix`, `articlesCount` | sí |
| `articulos.graphql` | id, handle, title, `blog { handle }`, `templateSuffix`, `isPublished`, metafields (namespace, key, type) | sí |
| `menus.graphql` | `menus(first: 50)`: handle, title, items en 3 niveles (title, type, url, resourceId) | no |
| `idiomas.graphql` | `shopLocales`: locale, name, primary, published | no |
| `mercados.graphql` | markets: name, handle, status/enabled, `webPresences` / `rootUrls` (locale, url), monedas | no |
| `temas.graphql` | `themes(first: 20)`: id, name, role, `themeStoreId`, prefix, createdAt, updatedAt | no |

Los nombres de campo de esta tabla son una **guía**: el esquema manda. Lo que el validador rechace se corrige según la doc y se deja anotado en la cabecera.

- [ ] **Step 1:** Para cada consulta, busca la doc con `shopify doc search --query "<recurso>" --api-name admin` y escribe el `.graphql`.
- [ ] **Step 2:** Valida cada fichero: `OPT_OUT_INSTRUMENTATION=true node "<ruta validate.mjs>" --code "$(cat graphql/foto/<f>)"`. Expected: válido. Anota la línea `Required scopes:` de cada uno.
- [ ] **Step 3:** Compara la unión de scopes con la lista del spec (sección 5). Si falta o sobra alguno, corrige la lista en el spec (la de `acceso-tienda` se escribe en la Task 9) y avisa al usuario.
- [ ] **Step 4:** Añade a `tests/cli.test.mjs` un test que pasa `assertReadOnlyQuery` sobre **todos** los ficheros de `graphql/foto/` y `graphql/foto-tema/`, y comprueba que ninguno lanza. Run `node --test tests/`. Expected: PASS.

---

### Task 4: Tema publicado

**Files:**
- Create: `scripts/lib/theme.mjs`, `tests/theme.test.mjs`
- Create en `graphql/foto-tema/`, validados como en la Task 3. Van en una carpeta **distinta** de `graphql/foto/` porque necesitan variables que salen de otro resultado:
  - `tema-ficheros.graphql`: listado paginado con `$id: ID!` y `$cursor`; por fichero: filename, size, checksumMd5, contentType, updatedAt.
  - `tema-contenido.graphql`: con `$id` y `$filenames: [String!]!`; por fichero: filename y `body` en sus tres variantes.

**Interfaces:**
- Consumes: `cli.execute(file, variables)` (Task 1). Lee `temas.json` de la Task 3.
- Produces: `downloadTheme(cli, datosDir: string, temaDir: string) -> Promise<{ status, themeId, files: number, downloaded: number }>`.
  - Toma el tema con `role: 'MAIN'` de `<datosDir>/temas.json`.
  - Guarda el listado completo en `<temaDir>/_ficheros.json`.
  - Descarga, en lotes de 50 nombres, todo `templates/*`, `config/settings_schema.json` y `config/settings_data.json`, y escribe cada uno en `<temaDir>/<filename>`, creando las subcarpetas. El base64 se decodifica a binario. Si el body es una URL, se guarda el `.url` con la URL dentro.
  - Si no hay tema `MAIN`: `status: 'sin_tema_publicado'`, sin lanzar.

- [ ] **Step 1: Write the failing tests** (con un `cli` falso):
  - Listado de 2 páginas → `_ficheros.json` con todos.
  - Con 120 ficheros, 60 de ellos en `templates/`, los 62 a descargar (los 60 de `templates/` más los 2 de `config/`) van en 2 lotes (50 + 12). Cada body de texto se escribe con su ruta.
  - Sin tema `MAIN` → `sin_tema_publicado`.
- [ ] **Step 2: Run** `node --test tests/theme.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** `downloadTheme`.
- [ ] **Step 4: Run.** Expected: PASS.

---

### Task 5: Parseo del HTML

**Files:**
- Create: `scripts/lib/html.mjs`, `tests/html.test.mjs`, `tests/fixtures/pagina-ruido.html`

**Interfaces:**
- Produces (funciones puras):
  - `extractHeadings(html) -> Array<{ level: 1..6, text: string }>`, en orden del documento.
    - Antes de buscar, quita los bloques `<script>`, `<style>`, `<template>` y `<noscript>`.
    - El texto va sin etiquetas, con las entidades HTML comunes y numéricas decodificadas y los espacios colapsados.
    - Un encabezado vacío se devuelve con `text: ''`.
  - `extractSections(html) -> string[]`: los ids `shopify-section-<id>` en orden, sin duplicados.
  - `extractFilters(html) -> string[]`: los valores únicos de `name="filter.…"`, en orden.
  - `extractLang(html) -> string|null`: el atributo `lang` de `<html>`.

- [ ] **Step 1: Write the failing tests** con la fixture, que contiene:
  - `<h1 class="x">\n  Camisa &amp; <span>Lino</span>\n</h1>` → `{1, 'Camisa & Lino'}`;
  - un `<h1>` dentro de `<script>` y otro dentro de `<template>` → no aparecen;
  - `<h2></h2>` → `{2, ''}`;
  - `<h3>` con `&#8217;` → apóstrofo curvo;
  - dos secciones con el mismo id → aparece una vez;
  - `name="filter.v.price.gte"` y `name="filter.p.m.custom.color"` → los dos;
  - `<html lang="es">` → `'es'`.
- [ ] **Step 2: Run** `node --test tests/html.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement**, con expresiones regulares y sin librerías.
- [ ] **Step 4: Run.** Expected: PASS.

---

### Task 6: Selección de URLs

**Files:**
- Create: `scripts/lib/urls.mjs`, `tests/urls.test.mjs`, `tests/fixtures/datos-minimos/` (JSON y JSONL mínimos con la forma de los ficheros de la Task 3)

**Interfaces:**
- Consumes: los ficheros de `foto/datos/` (Task 3).
- Produces: `selectUrls(datosDir: string) -> Array<{ url, kind: 'home'|'producto'|'coleccion'|'pagina'|'blog'|'articulo'|'menu', template: string, locale: string }>`, sin URLs repetidas.
  - Las URLs se construyen como `<primaryDomain.url>/<ruta>`. Para el idioma principal, `locale` es el principal de `shopLocales`.
  - **Idioma principal:**
    - la home;
    - un producto `ACTIVE` por cada `templateSuffix` distinto (con `null` como `'default'`);
    - una colección con `productsCount > 0` por cada `templateSuffix`;
    - una página publicada por `templateSuffix`;
    - un blog por `templateSuffix`;
    - un artículo publicado por `templateSuffix`;
    - los items de los menús con handle `main-menu` y `footer` (y sus subniveles) cuya `url` sea interna (empieza por `/`).
  - **Cada idioma publicado no principal:** la home y el primer producto del idioma principal. La URL raíz del idioma sale de `mercados.json` (`rootUrls`/`webPresences`). Si no está, se usa `<dominio>/<prefijo-del-idioma>`.
  - Lo que no existe se omite.

- [ ] **Step 1: Write the failing tests:**
  - Con 3 productos (2 con `templateSuffix: null`, 1 con `'pack'`) salen 2 URLs de producto, con `template` `'default'` y `'pack'`.
  - Una colección con `productsCount: 0` no sale.
  - Un item de menú `https://instagram.com/x` no sale.
  - Con `en` publicado y `rootUrls` `{locale:'en', url:'https://x.com/en'}`, salen `https://x.com/en` y `https://x.com/en/products/<handle>`.
  - Sin `blogs.json` ni `articulos.json` (tienda sin blog), no lanza y no hay URLs `blog`/`articulo`.
- [ ] **Step 2: Run** `node --test tests/urls.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** `selectUrls`.
- [ ] **Step 4: Run.** Expected: PASS.

---

### Task 7: Descarga del HTML público

**Files:**
- Create: `scripts/lib/pages.mjs`, `tests/pages.test.mjs`

**Interfaces:**
- Consumes: `selectUrls` (Task 6), `extractLang` (Task 5).
- Produces: `downloadPages(urls, htmlDir: string, { fetch?, delayMs = 1000 }) -> Promise<{ status: 'ok'|'bloqueada_por_contraseña', pages: Array<{ url, finalUrl, httpStatus, file, kind, template, locale, langFound, langMismatch: boolean }> }>`.
  - `fetch` con `redirect: 'follow'` y la cabecera `User-Agent: ficha-tienda/1.0`.
  - Escribe `<htmlDir>/<kind>-<template>-<locale>.html` (sanitizado) y `<htmlDir>/_indice.json` con `pages`.
  - Si la **primera** respuesta acaba en una ruta `/password` o devuelve 401, para: `status: 'bloqueada_por_contraseña'`, sin descargar nada más.
  - `langMismatch`: el `lang` que se encuentra no empieza por el `locale` pedido.
  - Un error de red en una URL se registra en su entrada (`httpStatus: null`, `error`) y se sigue.

- [ ] **Step 1: Write the failing tests** (con `fetch` falso y `delayMs: 0`):
  - 2 URLs OK → 2 ficheros e índice.
  - Primera respuesta con `url` final `https://x.com/password` → `bloqueada_por_contraseña` y `fetch` llamado una sola vez.
  - Se pide `en`, el HTML trae `lang="es"` → `langMismatch: true`.
  - `fetch` rechaza en la segunda URL → la tercera se descarga igual.
- [ ] **Step 2: Run** `node --test tests/pages.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** `downloadPages`.
- [ ] **Step 4: Run.** Expected: PASS.

---

### Task 8: Orquestador y registro

**Files:**
- Create: `scripts/lib/meta.mjs`, `scripts/foto.mjs`, `tests/foto.test.mjs`

**Interfaces:**
- Consumes: todo lo anterior.
- Produces:
  - `runFoto({ rootDir, cli, fetch, delayMs, now }) -> Promise<Meta>`, exportada para los tests.
  - `node scripts/foto.mjs` la llama con las dependencias de verdad, escribe `foto/datos/_meta.json`, imprime un resumen de una línea por conjunto y sale con código 0, aunque haya conjuntos fallidos: lo que falló queda en el meta.
  - `Meta = { fecha, apiVersion, cliVersion, tienda, conjuntos: Array<{ nombre, status: 'ok'|'truncado'|'sin_permiso'|'error', count, duracionMs, mensaje? }>, tema: {...}, html: {...} }`.
  - Orden de trabajo:
    1. `readEnv`.
    2. Borrar `foto/datos`, `foto/tema` y `foto/html`.
    3. Lanzar `runQueryFile` sobre cada fichero de `graphql/foto/`, en orden alfabético y uno a uno. Cada error se recoge en su conjunto y se continúa.
    4. `downloadTheme`, si existe `temas.json`.
    5. `selectUrls` + `downloadPages`, si existe `tienda.json`.
    6. Escribir el meta.
  - `cliVersion` sale de `shopify version`.

- [ ] **Step 1: Write the failing tests**, con una carpeta temporal que tiene un `graphql/foto/` propio (dos ficheros falsos) y un `.env` con el dominio construido por trozos:
  - Un conjunto rechaza con `CliError('sin_permiso')` → en el meta aparece `sin_permiso` con su mensaje, y el otro `ok`.
  - Un fichero sobrante de una foto anterior en `foto/datos/` desaparece.
  - Sin `temas.json` → `tema.status: 'omitido'` y no lanza.
- [ ] **Step 2: Run** `node --test tests/foto.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** `meta.mjs` y `foto.mjs`.
- [ ] **Step 4: Run** `node --test tests/`. Expected: todo PASS.

---

### Task 9: Skill y documentación de la plantilla

**Files:**
- Create: `.claude/skills/ficha-tienda/SKILL.md` (a partir de `.claude/skills/ejemplo/SKILL.md`)
- Modify: `CLAUDE.md` (sección nueva «Foto de la tienda» + fila en la tabla de skills de la sección 5), `.claude/skills/acceso-tienda/SKILL.md` (caso «hacer la foto» con la lista de scopes confirmada en la Task 3), `README.md` (paso «Hacer la foto»), `PREGUNTAS.md` (enlace a la skill)

La skill cubre, con este contenido fijado por el spec (7.4, 7.7 y 7.9):

- **Disparadores** en la `description`: foto, ficha, resumen de la tienda, auditoría de encabezados, y preguntas sobre productos, plantillas, metacampos, menús, idiomas o tema.
- **Hacer o actualizar la foto:**
  1. Comprobar `.env`.
  2. Pedir **un** permiso y lanzar `node scripts/foto.mjs`.
  3. Leer `_meta.json`.
  4. Escribir `foto/RESUMEN.md`, que empieza por el estado de la foto (fecha y conjuntos que no están `ok`) y sigue por secciones: productos, colecciones, metacampos, metaobjetos, filtros, páginas/blogs/artículos, plantillas (cuántas por tipo y cuáles se usan), idiomas y mercados, menús en árbol, tema (con la estimación de «modificado» y en qué se basa).
  5. Escribir `seo/encabezados.md`: por página, los encabezados en orden y los avisos (ningún H1 o más de uno, H1 que no describe la página, saltos de nivel, encabezados vacíos o repetidos, encabezados usados como estilo), y al final qué se debe a la plantilla y qué al contenido. Los idiomas adicionales, aparte, marcando `langMismatch`.
- **Responder preguntas:** primero `RESUMEN.md`, después `foto/`. Decir siempre la fecha de la foto. Si el dato no está, decirlo y proponer añadir un `.graphql` en `graphql/foto/`, sin consultar la tienda por libre.
- **Ampliar:** cómo añadir un campo o un conjunto (spec 7.2).

- [ ] **Step 1:** Escribe la skill y los cambios de documentación.
- [ ] **Step 2:** Comprueba que la tabla de skills de `CLAUDE.md`, el README y `acceso-tienda` nombran los mismos scopes y la misma orden (`node scripts/foto.mjs`). Expected: coinciden.

---

### Task 10: Primera foto real *(necesita al usuario)*

Requisitos del usuario:
- `SHOPIFY_STORE_DOMAIN` en `.env` (hoy está **vacío**).
- `shopify store auth` lanzado con los scopes de la Task 3.

- [ ] **Step 1:** Pide al usuario el dominio y la autenticación con la skill `acceso-tienda`. Espera a que confirme.
- [ ] **Step 2:** `shopify store info -s "$SHOPIFY_STORE_DOMAIN"`. Expected: datos de la tienda.
- [ ] **Step 3:** `node scripts/foto.mjs`. Expected: `_meta.json` sin `error`. Los `sin_permiso` o `truncado` se explican al usuario antes de seguir.
- [ ] **Step 4:** Sigue la skill `ficha-tienda` para escribir `RESUMEN.md` y `seo/encabezados.md`.
- [ ] **Step 5:** Comprueba 3 recuentos del resumen (productos, colecciones, páginas) contra los `*Count` de `tienda.json`. Expected: coinciden.
