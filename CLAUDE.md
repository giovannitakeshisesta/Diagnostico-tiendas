# CLAUDE.md — Plantilla Shopify: Admin API vía CLI (sin tema)

Instrucciones para Claude Code en este proyecto. Este fichero se carga automáticamente
al inicio de cada sesión: todo lo que esté aquí tiene prioridad sobre el comportamiento por defecto.

---

## 1. Contexto del proyecto

- **Qué es:** una plantilla que se duplica por tienda para **leer y escribir datos** de
  una tienda **Shopify** (blogs, artículos, productos, metacampos, metaobjetos,
  traducciones…) a través de la **Admin GraphQL API**.
- **Qué NO es:** desarrollo de temas. **El tema de la tienda no se toca** (ver 2.3).
- **Cómo se conecta:** **Shopify CLI** (`shopify store execute`).
  **No se crean apps** (ni custom, ni de Partners) y **no hay token en `.env`**:
  la autenticación la guarda el propio CLI tras `shopify auth login` + `shopify store auth`.
- **Stack:** Shopify CLI global (`@shopify/cli`, npm) sobre Node. Admin GraphQL API.
  Docs y validación con el plugin `shopify-ai-toolkit` (ver 2.5).
- **Estructura de carpetas:**
  - `graphql/` — queries y mutations en ficheros `.graphql` (se pasan con `--query-file`)
  - `graphql/vars/` — variables en JSON (se pasan con `--variable-file`)
  - `scripts/` — `foto.mjs` (descarga), `diagnostico.mjs` (análisis, unión e informes), `ver.mjs`
    (ver los informes en local, con vista de móvil) y sus librerías
  - `foto/`, `seo/`, `diagnosticos/<fecha>/` — datos de un cliente concreto (fuera de git, ver 2.8 y 2.9)
  - `backups/` — copias del contenido antes de sobrescribirlo (fuera de git)
  - `.claude/` — hooks, skills y settings del proyecto
  - `.env` — solo `SHOPIFY_STORE_DOMAIN` (y opcionalmente `SHOPIFY_API_VERSION`).
    Es lo único que hay que rellenar al arrancar un proyecto nuevo.

- **Puesta en marcha en una tienda nueva:** ver `README.md`. En resumen:
  1. Escribir el dominio en `.env`: `SHOPIFY_STORE_DOMAIN=<tienda>.myshopify.com`.
  2. El usuario ejecuta `shopify auth login` y `shopify store auth` (ver 2.7).
  3. Comprobar la conexión con `shopify store info -s "$SHOPIFY_STORE_DOMAIN"`.

  Mientras `.env` no tenga tienda, el hook de `.claude/hooks/` **bloquea** cualquier
  operación que mencione una tienda Shopify: falla cerrado a propósito.

---

## 2. Reglas de Shopify (CRÍTICAS)

### 2.1 La tienda siempre sale de la variable de entorno

El dominio de la tienda **nunca** se escribe a mano en el código, ni en un comando,
ni en una URL. Sale siempre de:

```
SHOPIFY_STORE_DOMAIN   # <tienda>.myshopify.com — única tienda permitida
SHOPIFY_API_VERSION    # opcional (ej. 2026-10). Si no está, se usa la última estable
```

No hay `SHOPIFY_ADMIN_TOKEN`: el token de acceso lo gestiona y almacena el Shopify CLI
fuera del proyecto. Si algo pide un token a mano, es que se está saliendo del flujo
correcto: **parar y preguntar**.

**Antes de CADA operación de escritura** (crear, editar, publicar, borrar) Claude debe:

1. Leer `SHOPIFY_STORE_DOMAIN` del entorno / `.env`.
2. **Comprobar que la tienda destino coincide con esa variable.** Si la URL, el script
   o el payload apuntan a otro dominio: **parar y avisar**, no ejecutar.
3. Decir en voz alta contra qué tienda se va a escribir, antes de escribir.

Prohibido:
- Dominios `.myshopify.com` hardcodeados en el código o en comandos.
- Usar una tienda "de pruebas" o cualquier otra que no sea la de la variable, aunque
  parezca lo razonable. Si hace falta otra tienda, **se pide primero**.
- Cambiar el valor de `SHOPIFY_STORE_DOMAIN` sin petición explícita del usuario.

### 2.2 Cómo se habla con la tienda: Shopify CLI + GraphQL

**Autenticación** (una sola vez, y la ejecuta **el usuario**: son interactivas y abren
el navegador — Claude no las lanza por su cuenta):

```bash
shopify auth login
shopify store auth --store "$SHOPIFY_STORE_DOMAIN" --scopes <según el recurso, ver 2.7>
```

**Lectura** (por defecto las mutations están deshabilitadas):

```bash
shopify store execute -s "$SHOPIFY_STORE_DOMAIN" \
  --query-file graphql/blogs-list.graphql --json
```

**Escritura** (solo tras confirmación explícita del usuario, ver 2.4):

```bash
shopify store execute -s "$SHOPIFY_STORE_DOMAIN" \
  --query-file graphql/article-create.graphql \
  --variable-file graphql/vars/article-create.json \
  --allow-mutations --json
```

Reglas de uso:
- Siempre `-s "$SHOPIFY_STORE_DOMAIN"` leído del entorno, nunca el dominio escrito a mano.
- `--allow-mutations` **solo** en operaciones de escritura ya confirmadas. Nunca "por si acaso".
- Preferir `--query-file` / `--variable-file` (ficheros guardados en `graphql/`) a queries
  inline largas: así quedan revisables antes de ejecutarse.
- `--version` solo si `SHOPIFY_API_VERSION` está definida; si no, se deja la estable por defecto.
- Nada de `curl` a la Admin API con tokens a mano, ni SDKs que exijan crear una app.
- **Comandos prohibidos del CLI:** `shopify app *`, `shopify theme *`, `shopify hydrogen *`,
  `shopify store create`, `shopify store delete`. Si una tarea parece necesitarlos: parar y preguntar.
- `shopify store graphiql` es aceptable para explorar el esquema en local, pero cualquier
  mutation que salga de ahí pasa igualmente por las reglas 2.1, 2.3 y 2.4.

### 2.3 El tema no se toca

Este proyecto **no modifica el tema** de la tienda, ni por CLI ni por API:

- Nada de `shopify theme *` (dev, pull, push, publish…).
- Nada de mutations de tema: `themeFilesUpsert`, `themeFilesCopy`, `themeFilesDelete`,
  `themeCreate`, `themeDuplicate`, `themeUpdate`, `themePublish`, `themeDelete`.
- Nunca pedir el scope `write_themes`. `read_themes` sí vale si hace falta **leer**
  algo del tema (por ejemplo, qué tema está publicado).
- No se crean ni editan ficheros Liquid, CSS o JS del tema en esta carpeta.

Si una tarea parece necesitar tocar el tema (un texto que vive en una sección, un
ajuste de `settings_data.json`…), **parar y decírselo al usuario**: eso se hace en
el proyecto del tema, no aquí.

### 2.4 Antes de escribir

- Toda operación destructiva (`articleDelete`, `productDelete`, sobrescribir contenido…)
  se **confirma con el usuario** antes de ejecutarse.
- Antes de sobrescribir un recurso existente, leer primero su contenido actual y
  guardarlo en `backups/` (por ejemplo con `--output-file backups/article-<id>-<fecha>.json`)
  para poder revertir.
- Preferir borradores / no publicado cuando el usuario no diga explícitamente que se publique.
- Nada de operaciones en lote sin confirmación explícita y sin listar antes qué se va a
  tocar. Para lotes grandes existe `shopify store bulk`, pero requiere la misma
  confirmación previa.
- Revisar siempre `userErrors` en la respuesta: una mutation puede devolver HTTP 200 y
  aun así no haber hecho nada.
- Metacampos y metaobjetos: seguir siempre la skill `metacampos` (hay mutations que
  borran lo que no se lista).

### 2.5 Documentación oficial y validación: plugin `shopify-ai-toolkit`

La fuente de verdad es **shopify.dev**. Se consulta con el plugin
`shopify-ai-toolkit@claude-plugins-official` (activado en `.claude/settings.json`).
De sus skills, en este proyecto **solo se usan estas**:

| Skill del plugin | Para qué |
|---|---|
| `shopify-admin` | escribir queries/mutations de la Admin API: `scripts/search_docs.mjs` para buscar y `scripts/validate.mjs` para validar contra el esquema |
| `shopify-use-shopify-cli` | flujo `shopify store auth` / `shopify store execute` |
| `shopify-custom-data` | metacampos y metaobjetos (además de la skill `metacampos` del proyecto) |
| `shopify-dev` | dudas generales de la plataforma |

El resto (`shopify-liquid`, `shopify-hydrogen`, `shopify-polaris-*`, `shopify-functions`,
apps…) **no se usa aquí**: son para temas, apps y extensiones.

**Validar con `validate.mjs` es obligatorio** antes de lanzar cualquier operación nueva
de `graphql/`: coge los errores de esquema en local, sin gastar una llamada contra la
tienda, y devuelve la línea `Required scopes:` de la operación. Si `SHOPIFY_API_VERSION`
está definida, pasarla con `--version`.

El script vive en la caché del plugin (la versión cambia; coger la más alta que exista):

```bash
ls ~/.claude/plugins/cache/claude-plugins-official/shopify-ai-toolkit/*/skills/shopify-admin/scripts/validate.mjs
OPT_OUT_INSTRUMENTATION=true node <esa ruta> --file graphql/<fichero>.graphql [--version <SHOPIFY_API_VERSION>]
```

- Acepta `--file` (o `--code` con el texto); no tiene `--help`. Si de verdad no está, decirlo y
  validar contra la doc (`shopify doc fetch`), sin inventar.
- **`Required scopes:` lista alternativas**, no la suma: en consultas de solo lectura nombra
  también el `write_x` del recurso (p. ej. `read_markets, write_markets`). En la cabecera
  `# Scopes:` de una consulta de lectura van **solo los `read_*`**; con ellos basta (comprobado con
  `graphql/foto/mercados.graphql`, que descarga bien solo con `read_markets`).

Además, el CLI sirve para leer una página concreta:

```bash
shopify doc search --query "articleCreate input fields" --api-name admin
shopify doc fetch --url https://shopify.dev/docs/api/admin-graphql/latest/mutations/articleCreate
```

Es **obligatorio** consultar la documentación antes de:

1. Escribir una query o mutation que no se haya usado ya en este proyecto.
2. Usar un campo, argumento, enum o input del que no se esté completamente seguro.
3. Fijar o cambiar `SHOPIFY_API_VERSION`, o al ver un aviso de deprecación.
4. Decidir los `--scopes` **cuando el recurso no esté en la tabla de la skill
   `acceso-tienda`**.
5. Interpretar un error de esquema ("field doesn't exist on type…") o un `userError`
   cuyo código no esté claro.

Reglas:
- **Nunca inventar** nombres de campos, mutations o enums de memoria, ni traducir ejemplos
  de la REST Admin API: aquí se trabaja en GraphQL.
- Si la documentación contradice lo que hay en el repo, **gana la documentación**, y se
  avisa al usuario del desfase.
- Al proponer una query o mutation nueva, citar la URL de shopify.dev en la que se basa.
- Si la documentación no aclara la duda, **parar y preguntar**; no probar mutations a
  ciegas contra la tienda.
- **Telemetría:** los scripts y hooks del plugin envían a `shopify.dev` el código
  validado y el prompt del usuario. Está desactivada con `OPT_OUT_INSTRUMENTATION=true`
  en `.claude/settings.json`; no quitarla.

### 2.6 Refuerzo automático (hook + permisos)

Las reglas 2.1–2.3 no dependen solo de la buena fe. Hay un hook `PreToolUse` en
`.claude/settings.json` que ejecuta `.claude/hooks/guard-shopify-store.sh` antes de
cada `Bash`, `PowerShell`, `Write`, `Edit` y `WebFetch`, con tres comprobaciones:

1. **Tienda** (todas las herramientas) — bloquea la llamada si aparece un dominio
   `*.myshopify.com` distinto al de `SHOPIFY_STORE_DOMAIN` en `.env`.
2. **Topics del CLI** (comandos) — bloquea `shopify app`, `shopify theme`,
   `shopify hydrogen`, `shopify store create` y `shopify store delete`.
3. **Tema** — bloquea las mutations de tema de 2.3 y el scope `write_themes` en los
   comandos `shopify store …` (inline o dentro del `.graphql` de `--query-file`), y
   también al escribir un `.graphql` que las contenga.

Las comprobaciones 2 y 3 no se aplican al escribir documentación (`.md`): nombrar un
comando prohibido es legítimo, ejecutarlo no. Si el hook bloquea, **no se esquiva**:
se para y se avisa al usuario.

`.claude/settings.json` declara además permisos: `allow` para los comandos de solo
lectura del CLI (`doc search`, `doc fetch`, `search`, `version`, `store info`,
`store list`) y `deny` para los topics prohibidos y para `curl` contra la Admin API (el hook cubre además `store delete`).
`shopify store execute` **no** está en `allow` a propósito: cada ejecución se pide,
porque el mismo comando sirve para leer y —con `--allow-mutations`— para escribir.

### 2.7 Atajo: «dame el comando para acceder a la tienda»

Cuando el usuario abre una copia y pide el acceso —«dame el comando para entrar a la
tienda», «quiero modificar blogs y sus metacampos», «necesito tocar productos / pedidos /
traducciones»— la respuesta se da **en un solo mensaje y sin ir a la documentación**.
Detalle completo, y la tabla de scopes de toda la Admin API, en la skill `acceso-tienda`.

**Paso 1 — dominio.** Leerlo de `.env` (`grep -E '^SHOPIFY_STORE_DOMAIN=' .env`):

- Si tiene valor → va **literal** en el comando que se le entrega al usuario para que lo
  pegue en su terminal. Es la única excepción a 2.1 y solo vale porque el dominio se acaba
  de leer de `.env`; dentro de ficheros y scripts del repo se sigue usando
  `$SHOPIFY_STORE_DOMAIN`.
- Si está vacío → **parar** y decirle que lo escriba él a mano en `.env`
  (`SHOPIFY_STORE_DOMAIN=<tienda>.myshopify.com`). Nunca adivinarlo ni sacarlo de otra
  fuente.

**Paso 2 — scopes.** Un scope por **recurso** que se vaya a tocar, no por tarea: leer →
`read_x`, escribir → `read_x,write_x`, y nada «por si acaso». Nunca `write_themes` (2.3).
Los casos frecuentes:

| Lo que se va a hacer | `--scopes` |
|---|---|
| Solo leer blogs, artículos, comentarios, páginas | `read_content` |
| Crear / editar / publicar / borrar blogs y artículos | `read_content,write_content` |
| Productos y colecciones | `read_products,write_products` |
| Metacampos (valores) | el scope del recurso propietario (`ARTICLE`/`BLOG` → `read_content,write_content`; `PRODUCT` → `read_products,write_products`…) |
| Metaobjetos | `read_metaobjects,write_metaobjects` |
| Pedidos / clientes / traducciones / el resto… | **tabla completa en la skill `acceso-tienda`** (sección 3) |
| Definiciones de metacampos (`metafieldDefinition*`) | validar con `validate.mjs` y usar su línea `Required scopes:` |
| Diagnóstico o foto de la tienda (skills `diagnostico` y `ficha-tienda`, solo lectura) | los que imprime `node scripts/foto.mjs --partes <marcadas> --scopes` (salen de las cabeceras de `graphql/foto/`; la velocidad añade `read_reports`) |

Solo cuentan los scopes *authenticated* de la Admin API: los `unauthenticated_*`
(Storefront) y `customer_*` (Customer Account) no valen para `shopify store auth`.
Fuente: https://shopify.dev/docs/api/usage/access-scopes

**Paso 3 — entregar el bloque** (pasos 1 y 2 los ejecuta el usuario, son interactivos):

```bash
shopify auth login                                                    # solo la 1ª vez
shopify store auth --store <dominio de .env> --scopes <de la tabla>
shopify store info -s <dominio de .env>                               # comprobación
```

**Paso 4 — skills.** Mirar `.claude/skills/` y decir cuál cubre lo que viene después.
Si hay varias o ninguna clara, **preguntar** antes de seguir; no improvisar el flujo.

### 2.8 Foto de la tienda (solo lectura)

Para conocer una tienda ya creada se hace una **foto**: `node scripts/foto.mjs` descarga
en una pasada los datos de la Admin API (los `.graphql` de `graphql/foto/` que correspondan a las
partes elegidas), el tema publicado (solo lectura) y la web pública (HTML y respuestas grabadas) a
`foto/`. Después Claude escribe `foto/RESUMEN.md` y `seo/encabezados.md`. Todo el flujo está en
la skill `ficha-tienda`.

```
node scripts/foto.mjs [--partes a,b] [--solo x,y] [--productos N] [--muestra N] [--url U]... [--scopes] [--estimar]
```

- **Partes:** `resumen, seo, encabezados, login, productos, tema, velocidad, chrome, idiomas,
  traducciones` (`login` requiere `tema`; `traducciones` requiere `idiomas` y pide `read_translations`,
  su consulta está en `graphql/foto-traducciones/`). Cada `.graphql` declara en su cabecera su `# Parte:` y sus `# Scopes:`.
  `--scopes` imprime los permisos de las partes pedidas; `--estimar` el tiempo aproximado y, si se
  visita la web, si la contraseña de la tienda online hace falta o no entra (código 2: no lanzar así).
- Con partes sueltas o `--solo`, solo se borra y se vuelve a bajar lo de esas partes; `_meta.json`
  guarda la fecha de cada conjunto.
- **Las preguntas sobre la tienda se responden desde la foto**, diciendo su fecha, y solo de
  conjuntos presentes. Si el dato no está, se propone añadir un `.graphql` a `graphql/foto/`; no
  se consulta la tienda por libre.
- **Actualizar** = volver a lanzar el script.
- **Contraseña de la tienda online:** solo como variable de entorno del comando,
  `SHOPIFY_STOREFRONT_PASSWORD=… node scripts/foto.mjs …`. Nunca en un fichero.
- El hook no ve los comandos que el script lanza por dentro, así que **el script repite
  las barreras**: dominio solo de `.env`, rechaza cualquier `mutation` y nunca pasa
  `--allow-mutations`. `node scripts/foto.mjs` no está en `allow`: se pide permiso una vez
  por foto.
- `foto/` y `seo/` están fuera de git: son datos de un cliente concreto.
- Tests del script: `node --test "tests/*.test.mjs"`.

### 2.9 Diagnóstico (solo lectura)

El **diagnóstico** junta la foto y la auditoría SEO: una descarga, unas comprobaciones sobre
ella, una nota por área y dos informes (cliente e interno). Mapa y pasos en la skill
`diagnostico`; diseño en `docs/superpowers/specs/2026-12-16-diagnostico-design.md`; qué se
revisa, en `docs/checklist-auditoria-seo.md`.

```
node scripts/foto.mjs --partes … [--estimar | --scopes]       # descarga a foto/
node scripts/diagnostico.mjs <analizar|unir|informes|ficha|todo> [--fecha AAAA-MM-DD]
node scripts/ver.mjs [--fecha AAAA-MM-DD] [--puerto 8765]       # ver los informes en local (127.0.0.1)
```

- **Flujo:** preguntas con casillas (qué obtener y qué incluir) → acceso con los scopes de
  `--scopes` → `--estimar` (si es grande, preguntar) → descarga → `analizar` → revisión en
  Chrome si se marcó → `unir`, `informes` y `ficha` → publicar como artifacts (`seo-informe`).
- **Salida:** `diagnosticos/<fecha>/` con `partes.json`, `foto-meta.json`, `analisis/`,
  `hallazgos.json` e `informes/` (`cliente.html`, `interno.html` y, con la parte `resumen`,
  `ficha.html`: la tienda de un vistazo, leída directamente de `foto/`). `manual.hallazgos.json` (Chrome, velocidad a mano) se
  conserva al rehacer `analizar`. Fuera de git.
- **El análisis no usa la red:** reproduce lo que grabó la foto en `foto/web/`. Si se cambia
  `--productos` o `--url`, hay que rehacer la foto con `--solo web`.
- **Solo lectura:** ningún script del diagnóstico escribe en la tienda; las visitas web solo hacen
  GET (salvo el POST de la contraseña de la tienda). El tema no se toca (2.3).
- **Traducciones:** básica (`idiomas`, compara en la web cada idioma con el principal) e intermedia
  (`traducciones`, cobertura en el Admin, SEO y URLs/handles). No se juzga la calidad de la traducción.
- **Fuera de alcance:** Search Console, backlinks y GA4. No hay botón móvil/escritorio en los
  informes (descartado); sí la revisión de móvil en Chrome.
- Los hallazgos `info` que responden a una pregunta expresa del cliente salen en su informe tras
  las 8 prioridades (`RESPUESTAS_CLIENTE` en `scripts/diagnostico/unir-hallazgos.mjs`).

---

## 3. Reglas de trabajo generales

### Alcance de ficheros
- Trabaja solo dentro de esta carpeta y sus subcarpetas.
- Si falta un fichero necesario (CSV, export, catálogo, credenciales), **para y pídelo**.
  No busques un sustituto parecido en otra carpeta.

### Estilo de código
- Queries y mutations en ficheros `.graphql` dentro de `graphql/`, con nombre de operación
  explícito (`query BlogsList {...}`, `mutation ArticleCreate($article: ArticleCreateInput!) {...}`)
  y, en la cabecera, un comentario con qué hace, la URL de la doc y el comando de uso.
- Las variables, en JSON aparte, dentro de `graphql/vars/`.
- Los `.graphql` que vienen en la plantilla (blogs, artículos, autor, metacampos) son
  ejemplos de un proyecto anterior: sirven de modelo, pero comprobar campos y namespaces
  (`custom.autor`…) contra la tienda actual antes de usarlos.

### Qué NO hacer
- No instalar dependencias nuevas sin avisar antes (incluye `shopify upgrade` y plugins).
- No borrar ni sobrescribir ficheros sin revisarlos primero.
- No ejecutar comandos interactivos del CLI (`shopify auth login`, `shopify store auth`):
  se le indican al usuario para que los ejecute él.

### Comandos habituales
```bash
# versión del CLI
shopify version

# autenticación (la ejecuta el usuario, una sola vez)
shopify auth login
shopify store auth --store "$SHOPIFY_STORE_DOMAIN" --scopes <scopes>

# comprobar la conexión
shopify store info -s "$SHOPIFY_STORE_DOMAIN"

# leer
shopify store execute -s "$SHOPIFY_STORE_DOMAIN" --query-file graphql/<fichero>.graphql --json

# escribir (solo confirmado)
shopify store execute -s "$SHOPIFY_STORE_DOMAIN" --query-file graphql/<fichero>.graphql \
  --variable-file graphql/vars/<fichero>.json --allow-mutations --json

# documentación
shopify doc search --query "<tema>" --api-name admin
shopify doc fetch --url <url de shopify.dev>
```

---

## 4. Datos y credenciales

- `.env` contiene únicamente `SHOPIFY_STORE_DOMAIN` (y opcionalmente `SHOPIFY_API_VERSION`).
  Nunca se muestra completo en pantalla ni se comparte.
- El token de acceso a la Admin API lo genera y guarda el Shopify CLI al ejecutar
  `shopify store auth`; **no se copia al proyecto ni a `.env`**.
- Si el CLI dice que el token falta, ha caducado o no tiene los scopes necesarios, la
  solución es volver a ejecutar `shopify store auth` — nunca pegar un token a mano.
- `backups/` puede contener datos reales de la tienda: está fuera de git (`.gitignore`).

---

## 5. Skills del proyecto

Las skills viven en `.claude/skills/<nombre>/SKILL.md` y se invocan con `/<nombre>`.

| Skill | Para qué sirve |
|-------|----------------|
| `acceso-tienda` | Comando de autenticación listo para pegar: dominio de `.env` + scopes según el recurso, con la tabla completa de scopes de la Admin API (ver 2.7) |
| `metacampos` | Escribir metacampos y metaobjetos sin destruir lo que no tocas: qué mutations borran lo omitido (`values`, `productSet`), por qué un `list.*` no admite append, y el procedimiento leer-respaldar-validar-escribir-verificar |
| `ficha-tienda` | Hacer, actualizar e interpretar la foto de la tienda (solo lectura): `RESUMEN.md` (con «Cuentas de cliente»), auditoría de encabezados y respuestas a preguntas sobre la tienda (ver 2.8) |
| `diagnostico` | Mapa del diagnóstico (foto + auditoría SEO): preguntas con casillas, acceso, estimación, descarga, análisis, Chrome, informes (ver 2.9) |
| `seo-admin` | Datos del Admin para SEO y sus comprobaciones (productos, colecciones, páginas, redirecciones, menús) |
| `seo-tema` | Revisión del código del tema publicado, solo lectura |
| `seo-navegador` | La web real: lo que graba la foto y la revisión en Chrome (con sus prohibiciones) |
| `seo-rendimiento` | LCP, CLS, INP y TTFB desde las estadísticas de Shopify (ShopifyQL), y el plan B manual |
| `seo-informe` | Unir hallazgos, informes de cliente e interno y publicación como artifacts |
| `ejemplo` | Plantilla de referencia — duplícala para crear skills nuevas |

Para crear una skill nueva:
1. `mkdir .claude/skills/mi-skill`
2. Copiar `SKILL.md` de `ejemplo` y editar el frontmatter (`name`, `description`).
3. La `description` es lo que Claude lee para decidir cuándo usarla: sé concreto y añade palabras clave disparadoras.
