---
name: diagnostico
description: Mapa del diagnóstico de una tienda Shopify (SOLO LECTURA) que junta la foto de la tienda y la auditoría SEO. Hace las preguntas con casillas, pide el acceso justo, descarga, analiza, revisa en Chrome, une hallazgos y publica los informes de cliente e interno. Úsala cuando el usuario pida un diagnóstico, una auditoría SEO, la nota de la tienda, un informe para el cliente, revisar indexación, títulos, metas, datos estructurados, velocidad (LCP, CLS, INP), el login de clientes, los idiomas o las traducciones (textos o URLs sin traducir, hreflang), o pregunte "¿cómo funciona?", "¿qué pasos hay?", "¿en qué paso estoy?", "empecemos con la tienda".
---

# Diagnóstico de una tienda Shopify

Esta skill es el **mapa**. Cada paso tiene su skill con el detalle. La lista de **qué** se
revisa está en `docs/checklist-auditoria-seo.md`. Diseño completo:
`docs/superpowers/specs/2026-12-16-diagnostico-design.md`.

Dos fases: **los scripts descargan y analizan; Claude interpreta, revisa en Chrome y escribe.**

## Reglas que no se negocian

1. **SOLO LECTURA.** Ningún script del diagnóstico escribe en la tienda: ni mutations ni
   `--allow-mutations` ni scopes `write_*` (y nunca `write_themes`). Lo que haya que corregir
   se **recomienda** en el informe interno; lo corrige una persona fuera de este diagnóstico.
   Las escrituras de la plantilla (blogs, metacampos) existen aparte, con su propia confirmación.
2. **Una tienda por carpeta**, la de `SHOPIFY_STORE_DOMAIN` en `.env`. Nunca un dominio escrito
   a mano en ficheros o scripts.
3. **La autenticación la ejecuta el usuario** (`shopify auth login`, `shopify store auth`): son
   interactivas. Claude solo entrega el bloque (skill `acceso-tienda`).
4. **La contraseña de la tienda online** (si la tiene) se pasa **solo como variable de entorno
   en el comando**: `SHOPIFY_STOREFRONT_PASSWORD=… node scripts/foto.mjs …`. **Nunca se escribe
   en un fichero** (ni `.env`, ni `foto/`, ni `diagnosticos/`, ni logs).
5. **El rendimiento (LCP, CLS, INP) sale de las estadísticas de Shopify**, no de PageSpeed ni
   del navegador (skill `seo-rendimiento`).
6. **Fuera de alcance:** Search Console, backlinks y GA4 (checklist bloques 8 y 11).
7. **Lo que dice el código no está confirmado hasta verlo en la web real.** Los hallazgos del
   tema salen `pendiente_verificar` hasta cruzarlos con el HTML.
8. **Dos informes:** cliente (panorámica, sin tecnicismos) e interno (técnico). Solo el de
   cliente se comparte fuera.
9. Quien use esto puede no saber programar: explicar cada paso en lenguaje llano, dar los
   comandos listos para copiar y decir qué esperar.
10. **No hay botón móvil/escritorio** en los informes: se descartó a propósito. Lo que sí hay es la
    revisión de móvil en Chrome (`seo-navegador`).

## Los pasos

| Paso | Qué se hace | Quién | Comando / skill |
|---|---|---|---|
| 1 | Preguntas con casillas | Claude | `AskUserQuestion` (ver abajo) |
| 2 | Acceso con los permisos de lo marcado | Usuario | `node scripts/foto.mjs --partes … --scopes` + `acceso-tienda` |
| 3 | Estimar el tiempo; preguntar si es grande | Claude | `node scripts/foto.mjs --partes … --estimar` |
| 4 | Descargar (foto ampliada) | Claude | `SHOPIFY_STOREFRONT_PASSWORD=<pwd> node scripts/foto.mjs --partes …` |
| 5 | Analizar | Claude | `node scripts/diagnostico.mjs analizar` |
| 6 | Revisión en Chrome (si se marcó) | Claude | `seo-navegador` → `manual.hallazgos.json` |
| 7 | Velocidad a mano si `rendimiento` quedó `sin_permiso` | Usuario + Claude | captura → `manual.hallazgos.json` |
| 8 | Unir, generar informes y la ficha, y publicar | Claude | `node scripts/diagnostico.mjs unir` · `informes` · `ficha` → `seo-informe` |
| 9 | `RESUMEN.md` y encabezados (si se marcaron) | Claude | `ficha-tienda` |

### 1. Preguntas (siempre antes de pedir el acceso)

Con `AskUserQuestion`, **en una sola llamada**, estas cuatro preguntas (spec 7.2 y spec v2 2026-12-17):

| Pregunta | Tipo | Casillas → parte |
|---|---|---|
| ¿Qué quieres obtener? | multiSelect | Resumen de la tienda (`RESUMEN.md`) → `resumen` · Auditoría SEO con nota e informes → `seo` · Encabezados (`seo/encabezados.md`) → `encabezados` · Login de clientes → `login` |
| ¿Qué incluimos? | multiSelect | Productos → `productos` · Tema → `tema` · Velocidad real → `velocidad` · Revisión en Chrome → `chrome` |
| ¿Revisamos las traducciones? | una opción | No · Básica: compara en la web cada idioma con el principal (texto sin traducir, versiones que no responden, hreflang) → `idiomas` · Intermedia: además, cuánto está traducido en el Admin por tipo de recurso, SEO y **URLs (handles)** sin traducir → `traducciones` (pide `read_translations`) |
| ¿La tienda online está cerrada con contraseña? | una opción | No · Sí, y te la doy en el chat · Sí, pero no la quiero dar · No lo sé |

**La contraseña de la tienda online** sirve **a los scripts** (la web se descarga con ella), no a
Chrome: Claude nunca la escribe en el navegador (si se revisa en Chrome, **la escribe el usuario**
en la pestaña). Según la respuesta:

- **Sí, y la da** → va solo por entorno en `--estimar` y en la descarga (regla 4). No se repite en
  el chat ni se guarda.
- **Sí, sin darla** → la web queda sin auditar: decirlo antes de seguir (sale el hallazgo crítico
  `web.tienda-con-password`, el área de rastreo sin páginas y sin revisión básica de idiomas).
  Lo del Admin (incluida la revisión intermedia de traducciones) sí se hace.
- **No / No lo sé** → `--estimar` lo comprueba solo (paso 3) y avisa si hace falta.

- Lo no marcado no se descarga, no se visita, no se analiza y no se pide en permisos.
- Las dependencias evidentes se activan solas y **se dice cuáles** (p. ej. `login` requiere
  `tema`; `traducciones` requiere `idiomas`; `encabezados` y `resumen` necesitan la web pública).
  Salen de `scripts/lib/partes.mjs`.
- Si la tienda tiene **un solo idioma publicado**, la revisión de traducciones no tiene nada que
  comparar: `--estimar` lo dice y el área «Idiomas» no sale en los informes.
- Si una comprobación marcada necesita datos de una parte no marcada, se omite y queda en el
  informe como bloque «sin datos» (p. ej. auditoría SEO sin productos).
- Los datos básicos de la tienda (`tienda`, idiomas, menús…) se descargan siempre.
- Las partes se pasan a los scripts como `--partes resumen,seo,productos`.

### 2. Acceso

```bash
node scripts/foto.mjs --partes resumen,seo,productos --scopes
```

Imprime los scopes (separados por comas) de **solo lo marcado**: salen de la cabecera
`# Scopes:` de cada `.graphql`, no de una lista fija. Con esa lista, entregar el bloque de la
skill `acceso-tienda` (dominio leído de `.env`). Si falta `.env`, parar y pedirlo. Si ya se
autenticó con menos permisos, repetir `shopify store auth` con la lista **completa** (la
autorización sustituye a la anterior). Comprobar con `shopify store info -s <dominio de .env>`.

### 3. Estimar

```bash
node scripts/foto.mjs --partes resumen,seo,productos --estimar
SHOPIFY_STOREFRONT_PASSWORD=<pwd> node scripts/foto.mjs --partes … --estimar   # si la tienda tiene contraseña
```

Lee solo los recuentos de la tienda (y los idiomas, si se marcó la revisión de traducciones) y da
el tiempo aproximado por parte. Si alguna parte visita la web, **comprueba también la contraseña
de la tienda online** y lo dice en lenguaje llano: abierta, contraseña correcta, falta la
contraseña o no entra. En los dos últimos casos termina con código 2: **no lanzar la descarga**
hasta aclararlo con el usuario (o seguir sabiendo que la web quedará sin auditar). Si dice
`Tienda grande`, **preguntar** si seguir antes de lanzar (más de 10 000 productos o más de
15 minutos estimados). Un catálogo grande no cambia el método (el tamaño solo afecta a la
descarga), pero hay que avisar.

### 4. Descargar

```bash
node scripts/foto.mjs --partes resumen,seo,productos [--productos N] [--muestra N] [--url U]...
SHOPIFY_STOREFRONT_PASSWORD=<pwd> node scripts/foto.mjs --partes …     # tienda con contraseña
```

- `--productos N`: productos de la muestra web (5 por defecto). `--muestra N`: URLs del sitemap
  comprobadas (40 por defecto). `--url U` (repetible): URLs concretas a revisar.
- `--solo x,y`: repite solo esos conjuntos (nombres de `graphql/foto/`, más `tema` y `web`) y
  no toca el resto. Útil tras arreglar un permiso: `node scripts/foto.mjs --solo rendimiento`.
- Grande → lanzarlo **en segundo plano** (puede pasar de los 10 minutos de una llamada normal).
- Un diagnóstico **solo borra y vuelve a bajar lo de las partes marcadas**; lo demás de `foto/`
  se queda. Cada conjunto lleva su fecha en `foto/datos/_meta.json`.
- Leer `foto/datos/_meta.json`: `estado` debe ser `completa`; todo conjunto que no esté `ok` se
  explica (`sin_permiso` → falta un scope; `truncado`; `parcial`; `error` → leer `mensaje`).
  Detalle de cada estado en la skill `ficha-tienda`.

### 5. Analizar

```bash
node scripts/diagnostico.mjs analizar [--fecha AAAA-MM-DD]
```

- **El análisis no usa la red.** Reproduce lo que grabó la foto en `foto/web/`
  (`respuestas.json`, `cuerpos/`, `opciones.json`, `login.json`). Por eso, **si se cambia
  `--productos` o `--url`, hay que rehacer la foto con `--solo web`** y volver a analizar.
- La carpeta de salida es `diagnosticos/<fecha>/` (hoy por defecto; repetir el mismo día la
  sobrescribe):

```
diagnosticos/<AAAA-MM-DD>/
  partes.json         lo que se marcó (sale de la meta de la foto)
  foto-meta.json      copia de foto/datos/_meta.json: de qué foto salió
  analisis/           <fuente>.hallazgos.json de cada análisis + manual.hallazgos.json
  hallazgos.json      unión + notas por área (fuente de los dos informes)
  informes/           cliente.html, interno.html y ficha.html (si se marcó Resumen)
```

- `analizar` rehace `analisis/`, pero **conserva `manual.hallazgos.json`** (lo escribe Claude a
  mano tras Chrome o la captura de velocidad). También borra `hallazgos.json` e `informes/`:
  hay que volver a `unir` e `informes`.
- Solo cuentan las partes marcadas en `partes.json`: nunca se mezclan datos de dos fechas.
- Si la foto no tiene `foto/web/respuestas.json`, se omiten sitemap y URLs con un aviso.

### 6. Chrome (si se marcó `chrome`)

Skill `seo-navegador`. Resultado: `diagnosticos/<fecha>/analisis/manual.hallazgos.json`.

### 7. Velocidad a mano

La casilla Velocidad analiza el rendimiento por sí sola (no hace falta marcar SEO); con SEO sin
Velocidad, el área sale «sin datos». Si en `_meta.json` el conjunto `rendimiento` está `sin_permiso` (falta `read_reports`, o la API
exige acceso de nivel 2 a datos protegidos y no se puede conceder): pedir al usuario una captura
o exportación de **Admin → Analíticas → Informes → Rendimiento web** y convertirla en hallazgos
en `manual.hallazgos.json` (skill `seo-rendimiento`). Si tampoco hay captura, el bloque sale
como «sin datos» y el diagnóstico cuenta como completo.

### 8. Unir, informes y publicar

```bash
node scripts/diagnostico.mjs unir        # → hallazgos.json (notas, prioridades de cliente)
node scripts/diagnostico.mjs informes    # → informes/cliente.html e interno.html
node scripts/diagnostico.mjs ficha       # → informes/ficha.html (solo con la parte resumen)
node scripts/diagnostico.mjs todo        # analizar + unir + informes + ficha de una vez
node scripts/ver.mjs                     # verlos en local (y en móvil) antes de publicar
```

Revisar y publicar los dos informes y la ficha como artifacts: skill `seo-informe`.

**La ficha de la tienda** (`informes/ficha.html`) es la tienda de un vistazo para quien no la
conoce: identidad (plan, dominio, idiomas, contraseña solo si la tiene, tema original o modificado,
apps detectadas), mercados y moneda, cifras de productos, colecciones, páginas y blog (con sus
metacampos y plantillas en uso) y el mapa de menús de cabecera y pie en árbol, con los enlaces
rotos, vacíos y externos marcados y si el menú del móvil es distinto. Lee `foto/` directamente
(no necesita `analizar`) y solo se genera si se marcó **Resumen**. Sin la parte Tema o Productos,
esos datos salen como «sin datos: marcar …». Diseño:
`docs/superpowers/specs/2026-12-17-ficha-visual-design.md`.

**R19 — respuestas a preguntas expresas del cliente.** Los hallazgos `info` no entran en las
8 prioridades. Los que responden a algo que el cliente pidió saber salen en el informe de cliente
**después de las 8 prioridades**. La lista vive en `RESPUESTAS_CLIENTE`, en
`scripts/diagnostico/unir-hallazgos.mjs`, y de momento solo contiene `web.login.metodos` (con
qué formas de entrar ofrece la tienda). Se amplía añadiendo una línea a esa lista (el hallazgo
debe tener `cliente` y no ser `audiencia: interno`).

### 9. Resumen y encabezados

Skill `ficha-tienda`: `foto/RESUMEN.md` (incluida la sección «Cuentas de cliente») y
`seo/encabezados.md`, solo si se marcaron.

## Atajos

- **«¿Cómo funciona?» / «¿qué pasos hay?»** → resumir la tabla de pasos en lenguaje llano y
  ofrecer empezar por el que toque. Antes, mirar el estado real.
- **«¿En qué paso estoy?»** → se responde mirando, sin preguntar:
  1. `.env`: ¿tiene dominio? (`grep -E '^SHOPIFY_STORE_DOMAIN=' .env`; no imprimirlo entero).
  2. `foto/datos/_meta.json`: ¿existe?, `estado`, `partes`, fecha, conjuntos no `ok`.
  3. `diagnosticos/<último>/`: ¿hay `analisis/`? ¿`manual.hallazgos.json`? ¿`hallazgos.json`?
     ¿`informes/`?
  4. Decir el paso siguiente y el comando.
- **Comparar dos diagnósticos** de la misma tienda: abrir los dos `hallazgos.json` de
  `diagnosticos/<fecha>/` y comparar la nota global y la de cada área (y los ids que aparecen o
  desaparecen); comentarlo en la entrega. Cada diagnóstico se conserva en su carpeta; la foto, no.

## Qué cubre cada fuente (mapa del checklist)

| Bloque del checklist | Admin | Tema | Web real | Estadísticas | Chrome |
|---|---|---|---|---|---|
| 1 Rastreo e indexación | colecciones vacías, redirecciones | noindex, robots.txt.liquid | robots, sitemap, canonical, 404, https/www | — | — |
| 2 Arquitectura y URLs | productos sin colección, menús, handles | — | canonical producto-en-colección | — | navegación |
| 3 SEO on-page | title/meta/alt de todo el catálogo | head, H1 | title, meta, H1 reales | — | — |
| 4 Datos estructurados | GTIN, marca, categoría | fuentes de JSON-LD | JSON-LD real vs Admin | — | Rich Results Test |
| 5 Rendimiento | — | lazy, scripts, apps, fuentes | scripts de terceros | **LCP, CLS, INP, TTFB** | — |
| 6 Móvil y UX | — | — | — | — | menú, filtros, pop-ups |
| 7 Fichas de producto | descripciones, imágenes, agotados | — | — | — | reseñas, variantes |
| 9 Contenido | textos de colección, blog | — | — | — | — |
| 10 Seguridad | SSL | — | contenido mixto | — | errores de consola |
| 12 SEO para IA | — | — | bots de IA, llms.txt | — | — |
| 8 Off-page, 11 Analítica | **fuera de alcance** (sin Search Console, backlinks ni GA4) |

Además, el diagnóstico añade **Idiomas** (`idiomas` básica en la web; `traducciones` intermedia en el Admin, con las URLs traducidas): área opcional que solo sale en los informes si hay hallazgos. No juzga la calidad de la traducción ni los textos fijos del tema.

Y **Cuentas de cliente** (`login`): qué sistema de cuentas usa la
tienda y qué formas de entrar ofrece además del correo (hallazgo `web.login.metodos`).

## Formato de hallazgo

Referencia completa (campos, valores, cómo escribir `cliente`, hallazgos manuales y cálculo de
la nota): `references/hallazgos.md` (copia literal de la de la auditoría). Resumen:
`id` (`fuente.tipo.problema`), `area`, `fuente`, `titulo`, `detalle`, `recomendacion`,
`severidad` (`critica|alta|media|baja|info`), `impacto`/`esfuerzo`, `arreglo`, `estado`
(`confirmado|pendiente_verificar`), `afectados`/`total`, `recursos`, `evidencia`, `audiencia`
(`ambos|interno`) y `cliente` (`{titulo, texto}` o `null`). Si un `manual` repite un `id`, gana el
manual.

## Cuando algo falla

- **«Falta la tienda»** → el usuario escribe el dominio en `.env` (`SHOPIFY_STORE_DOMAIN=<tienda>.myshopify.com`).
- **`sin_permiso (necesita read_x)`** en `_meta.json` → repetir el acceso con la lista completa
  (`--scopes`) y relanzar solo ese conjunto: `node scripts/foto.mjs --solo <conjunto>`.
- **El hook bloquea algo** → no rodearlo; explicar al usuario qué se intentaba.
- **Tienda con contraseña** → pedírsela y pasarla solo por entorno (regla 4). Si no se da, la web
  queda sin auditar y el hallazgo crítico `web.tienda-con-password` lo dice. Si se dio y no entra,
  `_meta.json` dice `web.status: contraseña_incorrecta` (distinto de no haberla dado): pedirla de
  nuevo y repetir con `--solo web`.
- **`traducciones` en `omitido`** con «un solo idioma publicado» → no es un error: no hay nada que
  comparar. En `sin_permiso` → falta `read_translations` en la autorización.
- **ShopifyQL da error de sintaxis** → las consultas están en `graphql/foto/shopifyql/`;
  consultar la doc del dataset antes de tocarlas.
- **«No hay foto»** al analizar → falta el paso 4.
