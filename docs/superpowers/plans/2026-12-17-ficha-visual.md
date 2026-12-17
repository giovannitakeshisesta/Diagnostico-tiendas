# Ficha visual de la tienda — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un paso `ficha` de `diagnostico.mjs` que lee la foto y genera `diagnosticos/<fecha>/informes/ficha.html`: identidad, mercados, cifras de catálogo y contenido, y el mapa de menús.

**Architecture:** Funciones puras que calculan cada bloque a partir de la foto (`scripts/diagnostico/ficha.mjs`), un módulo aparte para leer menús y schemas del tema y comparar el menú móvil (`scripts/diagnostico/lib/menus-tema.mjs`), y una plantilla HTML (`plantillas/ficha.html`) que pinta un JSON incrustado, igual que `plantillas/informe.html`. Sin red.

**Tech Stack:** Node (ESM, sin dependencias nuevas), `node:test`, Shopify Admin GraphQL (solo la consulta de mercados cambia).

**Spec:** `docs/superpowers/specs/2026-12-17-ficha-visual-design.md`

## Global Constraints

- Solo lectura y sin red: la ficha lee `foto/` y nada más. Ni mutations ni `--allow-mutations`.
- Ninguna dependencia npm nueva.
- Tests sin dominios `*.myshopify.com` reales (el hook los bloquea): usar `tienda.test` o `TEST_DOMAIN` de `tests/helpers.mjs`.
- Textos en español, para el equipo. «Sin datos» siempre con el motivo: `sin datos: marcar Tema`, `sin datos: marcar Productos`.
- La línea de contraseña solo aparece si la tienda la tiene.
- Apps: aviso fijo «Detectadas por lo que dejan en el tema y en los datos: puede haber más».
- Todo texto de la tienda se pinta con `textContent` y el JSON se incrusta escapando `<` (como `incrustar` de `generar-informes.mjs`).
- Página: `<title>` y `<meta name="claude:search">` genérico (sin nombre de tienda), como `plantillas/informe.html`.
- Toda consulta nueva o cambiada de `graphql/` se valida con `validate.mjs` si está disponible; si no, contra la doc (`shopify doc fetch`) y se dice.

## Review Focus

1. Foto parcial (sin `tema`, sin `productos`, sin web grabada): cada bloque dice «sin datos: …» y la página se genera igual.
2. Foto antigua sin `currencySettings` ni `webPresences` en los mercados: moneda «—» y URL del dominio principal, sin error.
3. Enlaces de menú externos o absolutos al propio dominio: el externo sale como «externo», nunca como roto; el absoluto propio se juzga como relativo.
4. Texto de la tienda con `<script>` o comillas (título de menú, nombre de tienda): no rompe ni inyecta HTML.
5. `config/settings_data.json` que empieza con un comentario `/* … */` (Shopify lo hace): se lee bien.

---

### Task 1: Mercados con moneda y direcciones

**Files:**
- Modify: `graphql/foto/mercados.graphql`
- Test: `tests/partes.test.mjs`

**Interfaces:**
- Produces: `foto/datos/mercados.json` con `markets.nodes[].currencySettings.baseCurrency.{currencyCode,currencyName}`, `currencySettings.localCurrencies` y `webPresences.nodes[].rootUrls[].{locale,url}` (además de lo que ya trae).

- [ ] **Step 1: Test** `mercados.graphql conserva parte base y scopes de lectura` en `tests/partes.test.mjs`: `leerCabecera` del fichero real da `parte: 'base'` y scopes `['read_markets', 'read_markets_home']` (los actuales; comprobarlos en la cabecera antes de escribir el test), y el texto contiene `currencySettings` y `webPresences(first:`.
- [ ] **Step 2:** `node --test tests/partes.test.mjs` → falla (no contiene `currencySettings`).
- [ ] **Step 3:** En el nodo de `markets` añadir `currencySettings { baseCurrency { currencyCode currencyName } localCurrencies }` y `webPresences(first: 10) { nodes { rootUrls { locale url } } }`. Doc: https://shopify.dev/docs/api/admin-graphql/latest/objects/Market y …/objects/MarketCurrencySettings. Validar (Global Constraints); añadir la URL de doc a la cabecera.
- [ ] **Step 4:** `node --test "tests/*.test.mjs"` → todo en verde.
- [ ] **Step 5:** `git commit -m "foto: moneda y direcciones de cada mercado"`

### Task 2: Menús del tema y menú móvil

**Files:**
- Create: `scripts/diagnostico/lib/menus-tema.mjs`
- Test: `tests/diag-ficha.test.mjs` (nuevo; este task crea el fichero)

**Interfaces:**
- Produces:
  - `leerJSONTema(ruta: string) -> object|null` — lee JSON del tema quitando un `/* … */` inicial.
  - `menusDelTema(temaDir: string) -> { cabecera: string[], pie: string[], movilAparte: string|null } | null` — handles de los ajustes de tipo `link_list` de `sections/header-group.json` y `sections/footer-group.json` (secciones y bloques, también anidados). El tipo de cada ajuste se saca del `{% schema %}` de `sections/<type>.liquid` o `blocks/<type>.liquid`. `movilAparte` = handle de un `link_list` de la cabecera cuyo id o label casa con `/mobile|m[oó]vil|drawer/i` y es distinto del de escritorio. `null` si no existe `header-group.json`.
  - `bloqueConClase(html: string, clase: RegExp) -> string|null` — HTML del primer elemento cuyo atributo `class` casa con `clase`, hasta su cierre (contando aperturas y cierres de la misma etiqueta).
  - `compararMenuMovil({ tema, htmlHome }) -> { estado: 'mismo'|'distinto'|'no determinado', metodo: 'tema'|'html'|null, menu?: string }` — 1) `tema.movilAparte` → distinto por tema; 2) si hay `htmlHome`: rutas de `<a href>` en `bloqueConClase(html, /\b(header-menu|header__inline-menu)\b/)` frente a `bloqueConClase(html, /\bmenu-drawer\b/)`, normalizadas a ruta sin host ni barra final; mismos conjuntos → mismo, distintos → distinto, falta algún bloque → no determinado.

- [ ] **Step 1: Tests** (con un tema falso en un `tempDir`, ficheros escritos a mano):
  - `menusDelTema: lee link_list de secciones y bloques por el schema, no por el nombre` — header con bloque `_header-menu` (`menu: 'main-menu'`, schema `link_list`), footer con sección `footer-custom` (`menu_1: 'catalogo'`, `menu_2: 'empresa'`, schema `link_list`) y otra sección con `menu: 'legal'`; un ajuste de texto llamado `menu_title_1` no cuenta. Espera `{ cabecera: ['main-menu'], pie: ['catalogo','empresa','legal'], movilAparte: null }`.
  - `menusDelTema: un link_list «mobile_menu» distinto es menú móvil aparte` → `movilAparte: 'menu-movil'`.
  - `leerJSONTema quita el comentario inicial de Shopify` (Review Focus 5).
  - `compararMenuMovil por HTML: mismos enlaces → mismo; distintos → distinto; sin cajón → no determinado`, con `metodo: 'html'`; enlace absoluto `https://tienda.test/pages/a` y relativo `/pages/a/` cuentan igual.
- [ ] **Step 2:** `node --test tests/diag-ficha.test.mjs` → falla (módulo no existe).
- [ ] **Step 3:** Implementar las cuatro funciones en `scripts/diagnostico/lib/menus-tema.mjs`. Schema: el JSON entre `{% schema %}` y `{% endschema %}`; ajustes en `settings` de la sección y en `blocks[].settings` si el bloque está definido dentro de la sección.
- [ ] **Step 4:** `node --test tests/diag-ficha.test.mjs` → pasa.
- [ ] **Step 5:** `git commit -m "ficha: menús del tema y comparación del menú móvil"`

### Task 3: Datos de la ficha

**Files:**
- Create: `scripts/diagnostico/ficha.mjs`
- Create: `tests/ficha-helpers.mjs`
- Test: `tests/diag-ficha.test.mjs`

**Interfaces:**
- Consumes: Task 2 (`leerJSONTema`, `menusDelTema`, `compararMenuMovil`); `destinosDeMenu(items, opts) -> {rotos:[{item,ruta,motivo}], vacios:[…]}` de `scripts/diagnostico/analizar-admin.mjs`; `productosDeJsonl(texto)` de `scripts/diagnostico/lib/materializar.mjs` (productos con sus hijos: metacampos y colecciones); `WEB_BLOQUEADA` de `scripts/lib/pages.mjs`.
- Produces:
  - `leerFoto(rootDir: string) -> Foto` — `{ meta, tienda, idiomas, mercados, temas, productos: object[]|null, colecciones, paginas, blogs, articulos, menus, defs, tema: { dir, ficheros: string[] } | null, htmlHome: string|null }`. `productos` es `null` si `meta.partes` no incluye `productos`; `tema` es `null` si no incluye `tema` o no hay `foto/tema/_ficheros.json`; `htmlHome` del fichero `kind: 'home'` de `foto/html/_indice.json`.
  - `identidad(f: Foto) -> { nombre, plan, dominio, contraseña: boolean, idiomas: { principal, otros: string[] }, tema: { nombre, base, version, estado: 'original'|'modificado', motivos: string[] } | null, apps: { nombre, handle, fuentes: string[] }[] | null }`.
  - `mercadosFicha(f) -> { monedaTienda, lista: { nombre, estado, moneda: string|null, urls: string[] }[] }`.
  - `plantillas(ficheros: string[], tipo: 'product'|'collection'|'page', sufijos: (string|null)[] | null) -> { total, enUso: number|null, sinUso: string[] }` — fichero `templates/<tipo>.json|liquid` = sufijo `null` («por defecto»); `templates/<tipo>.<sufijo>.json|liquid` = ese sufijo. `sufijos === null` → `enUso: null`, `sinUso: []`.
  - `catalogo(f) -> { productos: { total, activos: number|null, noActivos: { DRAFT?: n, ARCHIVED?: n, … } | null }, metacampos: { definidos, conValor }, plantillas: ReturnType<plantillas> | null }`.
  - `contenido(f) -> { colecciones: { total, metacampos: {definidos, conValor}, plantillas }, paginas: { total, plantillas }, blogs: { titulo, handle, publicados, borradores, vacio: boolean }[] }`.
  - `mapa(f) -> { conTema: boolean, menus: { zona: 'cabecera'|'pie'|null, handle, titulo, arbol: Nodo[] }[], movil: ReturnType<compararMenuMovil> | null }` con `Nodo = { titulo, url, estado: 'ok'|'roto'|'vacio'|'externo', motivo?: string, hijos: Nodo[] }`.
  - `datosFicha(rootDir) -> { fecha, identidad, mercados, catalogo, contenido, mapa }` (`fecha` = `meta.fecha`).

Reglas que el implementador no puede deducir:
- Contraseña: `meta.web?.conContraseña === true` o `meta.web?.status` en `WEB_BLOQUEADA` (`scripts/lib/pages.mjs`).
- Tema publicado: el de `role: 'MAIN'` en `temas.json`. `base`/`version` de `theme_info` en `foto/tema/config/settings_schema.json`. `modificado` si `themeStoreId` vacío, motivo `'No viene directamente de la Theme Store (subido, copiado o conectado a GitHub)'`; si no, `original` con `motivos: []`. El nombre nunca decide.
- Apps: handles de `shopify://apps/<handle>/…` en `config/settings_data.json` (`current.blocks`, sin `disabled: true`; fuente `'app embed'`), en `templates/*.json` (fuente `'plantillas'`) y `sections/*-group.json` (fuente `'cabecera/pie'`); y namespaces de metacampos de producto del JSONL según `APPS_POR_NAMESPACE = { judgeme: 'judge-me-reviews' }` (fuente `'metacampos'`). Una entrada por handle con todas sus fuentes. `nombre` = handle con guiones a espacios y mayúscula inicial en cada palabra. `apps: null` sin tema.
- Mercados: moneda `currencySettings?.baseCurrency?.currencyCode ?? null`; URLs de `webPresences.nodes[].rootUrls[].url`; si el mercado no trae `webPresences`, `[tienda.shop.primaryDomain.url]` (Review Focus 2).
- Metacampos «con valor»: `metafieldsCount > 0` en la definición (`defs.producto.nodes`, `defs.coleccion.nodes`).
- Blogs: `publicados`/`borradores` contando `articulos.json` por `blog.handle` e `isPublished`; `vacio` = 0 artículos en total.
- Mapa con tema: un menú por handle de `menusDelTema`, en orden cabecera → pie, con su zona; sin tema, todos los menús de `menus.json` con `zona: null` y `conTema: false`. Estados con `destinosDeMenu` sobre los items aplanados (mismo objeto item → se marca por identidad), pasando `locales`, `host` del dominio principal, `paginas`, `colecciones`, `blogs`, `articulos` y `productos` (o `null`). Enlace a otro host → `externo` (Review Focus 3). Árbol hasta 3 niveles.

- [ ] **Step 1:** `tests/ficha-helpers.mjs`: `fotoFicha({ partes, tema, productos, web, mercados, … } = {}) -> rootDir`, que escribe en un `tempDir` una foto falsa con la forma real (`foto/datos/*.json`, `productos.jsonl`, `_meta.json`, `foto/tema/…`, `foto/html/_indice.json`). Valores por defecto: tienda «Tienda Test» en `https://tienda.test`, plan `Development`, es (principal) + en, 3 productos (2 `ACTIVE`, 1 `DRAFT`; uno con sufijo `pack`), plantillas `product.json`, `product.pack.json`, `product.regalo.json`, `collection.json`, `page.json`, `page.contact.liquid`; blogs `news` (0 artículos) y `blog` (3: 2 publicados); menús `main-menu` (con un enlace a página inexistente, uno a `/blogs/news` y uno a `https://instagram.com/x`) y `footer`; app embed `shopify://apps/judge-me-reviews/blocks/core/1` y metacampo `judgeme.widget`; `themeStoreId: null`.
- [ ] **Step 2: Tests** en `tests/diag-ficha.test.mjs`:
  - `identidad: contraseña solo si la tiene` — con `web.conContraseña: true` → `true`; sin ella → `false`.
  - `identidad: tema modificado sin themeStoreId; original con él aunque cambie el nombre`.
  - `identidad: apps de app embed y metacampos en una sola entrada` → `[{ nombre: 'Judge Me Reviews', handle: 'judge-me-reviews', fuentes: ['app embed', 'metacampos'] }]`.
  - `catalogo: 3 productos, 2 activos, { DRAFT: 1 }; plantillas de producto 3, 2 en uso, sin uso ['regalo']`.
  - `catalogo sin la parte productos: total de tienda.json, estados null, plantillas enUso null` (Review Focus 1).
  - `contenido: blog news vacío; blog con 2 publicados y 1 borrador; plantillas de página cuentan el .liquid`.
  - `mercados: moneda y URL; foto antigua sin currencySettings → moneda null y dominio principal` (Review Focus 2).
  - `mapa con tema: cabecera y pie con zona; enlace roto, blog vacío y externo marcados`.
  - `mapa sin tema: todos los menús con zona null y conTema false` (Review Focus 1).
- [ ] **Step 3:** `node --test tests/diag-ficha.test.mjs` → fallan.
- [ ] **Step 4:** Implementar en `scripts/diagnostico/ficha.mjs`.
- [ ] **Step 5:** `node --test "tests/*.test.mjs"` → todo en verde.
- [ ] **Step 6:** `git commit -m "ficha: datos de identidad, mercados, cifras y mapa"`

### Task 4: Plantilla, paso `ficha` y documentación

**Files:**
- Create: `plantillas/ficha.html`
- Modify: `scripts/diagnostico/ficha.mjs` (añadir `generarFicha`)
- Modify: `scripts/diagnostico.mjs` (`PASOS`, `runDiagnostico`)
- Modify: `.claude/skills/diagnostico/SKILL.md` (pasos 8 y 9, comandos), `.claude/skills/seo-informe/SKILL.md` (tercer artifact), `.claude/skills/ficha-tienda/SKILL.md` (mención), `CLAUDE.md` 2.9, `README.md` (tabla de ficheros)
- Test: `tests/diag-ficha.test.mjs`, `tests/diagnostico.test.mjs`

**Interfaces:**
- Consumes: `datosFicha(rootDir)` (Task 3).
- Produces: `generarFicha(dir: string, { rootDir }) -> string|null` (ruta de `informes/ficha.html`, o `null` si la foto no tiene la parte `resumen`); `runDiagnostico({ paso: 'ficha' })`.

- [ ] **Step 1: Tests:**
  - `generarFicha escribe informes/ficha.html con los datos incrustados` — contiene `Tienda Test`, no contiene `__DATOS__` ni `__TITULO__`.
  - `generarFicha no deja pasar HTML de la tienda` — menú titulado `</script><script>alert(1)</script>`: el fichero no contiene `</script><script>alert` (Review Focus 4).
  - `generarFicha sin la parte resumen devuelve null y no escribe`.
  - En `tests/diagnostico.test.mjs`: `todo genera la ficha la última` (tras `todo` existe `informes/ficha.html` junto a `cliente.html`) y `paso ficha funciona sin haber pasado por analizar`.
- [ ] **Step 2:** `node --test tests/diag-ficha.test.mjs tests/diagnostico.test.mjs` → fallan.
- [ ] **Step 3:** `plantillas/ficha.html`: misma línea visual que `plantillas/informe.html` (tipografía, colores, tema claro/oscuro), `__TITULO__` y `__DATOS__` en un `<script type="application/json">`. Orden: cabecera de identidad (línea de contraseña solo si `true`; tema con estado y motivos; apps con el aviso fijo), fila de cifras grandes (Productos · Colecciones · Páginas · Blog) con su detalle debajo, mercados, y los menús en árbol (cabecera y pie lado a lado; uno bajo otro por debajo de 720 px) con roto/vacío/externo marcados y la línea del menú móvil con su método. Fecha de la foto visible. Plantillas «sin uso» en un `<details>`. Todo con `textContent`.
- [ ] **Step 4:** `generarFicha` en `ficha.mjs` (título `«<nombre> · Ficha de la tienda»`, incrustado como en `generar-informes.mjs`). En `diagnostico.mjs`: `'ficha'` en `PASOS`; `paso === 'ficha' || paso === 'todo'` → `generarFicha(dir, { rootDir })` **después** de `informes`; si devuelve `null`, aviso `'La foto no tiene la parte resumen: no se genera la ficha.'`.
- [ ] **Step 5:** `node --test "tests/*.test.mjs"` → todo en verde.
- [ ] **Step 6:** Docs: skill `diagnostico` (paso 8: `node scripts/diagnostico.mjs ficha`, y que `todo` la incluye con Resumen), skill `seo-informe` (tercer artifact «<tienda> · Ficha de la tienda», interno, misma forma de crear y actualizar), `ficha-tienda` (la ficha visual es el resumen de un vistazo; `RESUMEN.md` sigue siendo el técnico), CLAUDE.md 2.9 (pasos y salida), README (fila de `plantillas/ficha.html`).
- [ ] **Step 7:** `git commit -m "ficha: plantilla, paso ficha y documentación"`

### Task 5: Prueba real en la tienda del `.env`

**Files:** ninguno nuevo (solo si la prueba destapa un fallo: arreglo + test en el task que corresponda).

- [ ] **Step 1:** Decir contra qué tienda se lee y lanzar `node scripts/foto.mjs --solo mercados` (pide permiso; solo lectura). Esperado: `mercados: ok` y `currencySettings` en `foto/datos/mercados.json`.
- [ ] **Step 2:** `node scripts/diagnostico.mjs ficha`. Esperado: `informes/ficha.html`. Contrastar cada cifra con la foto: productos, colecciones y páginas con los `*Count` de `foto/datos/tienda.json`; metacampos, plantillas, blogs, menús y tema con `foto/RESUMEN.md`; cabecera `main-menu` y pie `catalogo`, `empresa`, `legal` (los handles vistos en `header-group.json` y `footer-group.json`); Judge.me entre las apps. Cualquier diferencia es un fallo: test que lo reproduzca en el task que corresponda, arreglo y repetir.
- [ ] **Step 3:** Abrir el HTML y revisar a ojo que nada se sale en un ancho de 390 px (si la ventana de Chrome no se deja estrechar, decirlo).
- [ ] **Step 4:** Crear el artifact «<tienda> · Ficha de la tienda» con la herramienta de artifacts y dar la URL.
- [ ] **Step 5:** `git commit` de lo que haya cambiado y avisar al usuario; **no** hacer `git push` sin que lo pida.
