# Diseño — «Diagnóstico»: foto de la tienda + auditoría SEO en una sola herramienta

Fecha: 2026-12-16. Lectores: el equipo (técnicos). El informe de cliente puede salir fuera.

Documentos relacionados:
- `docs/superpowers/specs/2026-12-15-ficha-tienda-design.md`: diseño de la foto, ya construida y probada (71 tests, ejecución real completa en la tienda de prueba).
- `docs/superpowers/specs/2026-12-15-inventario-fusion.md`: **inventario de las dos herramientas.** Es el criterio de aceptación: cada fila tiene que funcionar al terminar.
- Repo de origen de la auditoría: `<carpeta del proyecto original de auditoría SEO>` (ruta dada por el usuario). **Se lee y se copia, no se modifica.**

## 1. Intención y por qué

Hay dos herramientas que funcionan por separado sobre la misma tienda:

- **La foto** (esta plantilla) descarga todo lo que define la tienda y Claude lo resume: catálogo, metacampos, metaobjetos, colecciones, plantillas, menús, idiomas, mercados y tema. Además audita los encabezados. Entra en tiendas con contraseña y aguanta catálogos grandes.
- **La auditoría SEO** (repo aparte) descarga lo que importa para SEO y le pasa unas 80 comprobaciones. Con eso saca una nota por área y genera un informe para el cliente y otro interno. Incluye una revisión manual en Chrome.

El usuario las quiere juntas: **«las funcionalidades de las dos, ni una menos»**. Juntas significa una sola descarga y un solo sitio donde ampliar. Y al empezar, unas preguntas con casillas para hacer solo lo que esa tienda necesita, porque lo que le preocupa es **el tiempo**.

El conjunto se llama **diagnóstico**.

## 2. Objetivos

1. Todo lo del inventario funciona: ninguna fila de las secciones 1–8 se pierde.
2. **Una sola descarga.** La foto es la base. Se amplía con los campos y conjuntos que pedía la auditoría, y las comprobaciones leen de ella.
3. **Preguntas al empezar** con casillas (sección 7.2). Según lo que se marque, se descarga, se analiza y se pide en permisos solo lo necesario.
4. **Productos:** el mismo trato para cualquier tamaño, con una única casilla «incluir productos sí/no». Si el catálogo es enorme, se avisa del tiempo antes de empezar.
5. **Chequeo nuevo: login de clientes.** Qué sistema de cuentas usa la tienda y qué formas de entrar ofrece además del correo (Shop, Google, Apple, Facebook…).
6. Se conserva lo que ya funciona en cada una:
   - de la foto: repetible, ampliable con un `.graphql` sin tocar código, tests, contraseña de la tienda y estados `ok/truncado/parcial/sin_permiso`;
   - de la auditoría: formato de hallazgo, umbrales, nota, informes, revisión en Chrome, comparar auditorías y relanzar un solo bloque.

## 3. No-objetivos

- **Botón móvil / escritorio** en el informe (lo pidió una compañera; el usuario lo descarta). Se mantiene la revisión de móvil en Chrome que ya tenía la auditoría.
- Search Console, backlinks y GA4: fuera de alcance, como en la auditoría.
- Arreglar nada en la tienda. El diagnóstico solo lee. Las escrituras de la plantilla (blogs, metacampos) siguen existiendo, pero aparte y con su propia confirmación.
- Tocar el tema (regla 2.3 de `CLAUDE.md`).
- Rediseñar los informes. La plantilla HTML de la auditoría se traslada tal cual.

## 4. Anti-objetivos (fallos aunque «funcione»)

- Perder una comprobación, un umbral o un texto para el cliente de la auditoría al moverla.
- Descargar la tienda dos veces, o tener dos formatos de datos para lo mismo.
- Gastar tiempo en partes no marcadas: descargarlas, visitarlas o pedir sus permisos.
- Que un script del diagnóstico pueda escribir en la tienda.
- Que el informe de cliente lleve dentro datos internos (hallazgos con `audiencia: interno`, URLs, evidencias).
- Guardar la contraseña de la tienda en un fichero.
- Que un catálogo grande deje el diagnóstico corriendo sin avisar de cuánto va a tardar.

## 5. Restricciones

- Todas las reglas de `CLAUDE.md`:
  - dominio solo de `.env`;
  - comandos prohibidos del CLI;
  - el tema no se toca;
  - validar cada `.graphql` nuevo con `validate.mjs` (telemetría desactivada) y citar la URL de shopify.dev en su cabecera;
  - el usuario ejecuta `shopify auth login` y `shopify store auth`.
- Acceso solo con `shopify store execute` y `shopify store bulk execute`, sin `--allow-mutations`. La barrera ya está en `scripts/lib/cli.mjs` y la usa todo.
- Sin dependencias nuevas: Node 24 con la librería estándar y `fetch`. Tiene que funcionar en Windows + Git Bash.
- La contraseña de la tienda solo viaja en la variable `SHOPIFY_STOREFRONT_PASSWORD` del comando.
- Las bulk operations tienen límites de anidación y de número de conexiones. Se comprueban con la documentación al escribir la consulta.
- Permisos posibles, todos de lectura, confirmados con `Required scopes:`:
  - los de la foto: `read_products,read_content,read_online_store_pages,read_online_store_navigation,read_themes,read_metaobject_definitions,read_locales,read_markets`;
  - `read_reports` para la velocidad;
  - el que pida `urlRedirects` y el que pida `shop.customerAccountsV2`.

## 6. Enfoques considerados

1. **La foto como base y la auditoría encima.** ← **elegido por el usuario.** Una descarga ampliada. Las comprobaciones de la auditoría pasan a leer de `foto/`. Las reglas, la nota, los informes y Chrome se trasladan tal cual.
2. **Las dos juntas sin integrar**: copiar la auditoría y añadir un lanzador. Es rápido, pero descarga dos veces, mantiene dos formatos y la auditoría seguiría sin entrar en tiendas con contraseña.
3. **La auditoría como base y la foto encima.** Habría que rehacer lo que la foto ya resuelve con tests: contraseña, descarga por lotes y encabezados.

Por qué el 1: es el único que cumple «ni una menos» sin duplicar, y mantiene lo de «repetible y ampliable» que el usuario pidió para la foto.

## 7. Lo decidido sobre cómo se hace

### 7.1 Flujo

```
1. Preguntas (casillas)              → partes elegidas
2. Comando de acceso                 → permisos de esas partes (lo ejecuta el usuario)
3. Estimación de tiempo              → lectura rápida de recuentos; aviso si es grande
4. Descarga (node scripts/foto.mjs)  → foto/ (se sobrescribe), solo lo de esas partes
5. Análisis (scripts)                → diagnosticos/<fecha>/analisis/*.hallazgos.json
6. Revisión en Chrome (si marcada)   → diagnosticos/<fecha>/analisis/manual.hallazgos.json
7. Unión y nota                      → diagnosticos/<fecha>/hallazgos.json
8. Informes                          → diagnosticos/<fecha>/informes/{cliente,interno}.html → artifacts
9. Resumen y encabezados (Claude)    → foto/RESUMEN.md, seo/encabezados.md (si marcados)
```

Siguen las dos fases: **el script descarga y analiza; Claude interpreta, revisa en Chrome y escribe.**

Cada paso se puede relanzar solo. Con `--solo <conjunto>` se repite la descarga de un único conjunto; equivale al `exportar-todo --solo` y al `exportar.mjs` de la auditoría.

### 7.2 Preguntas al empezar

Claude las hace con casillas de selección múltiple antes de pedir el acceso. La skill `diagnostico` fija estas dos preguntas, con 4 casillas cada una:

| Pregunta | Casillas |
|---|---|
| ¿Qué quieres obtener? | Resumen de la tienda (`RESUMEN.md`) · Auditoría SEO con nota e informes · Encabezados (`seo/encabezados.md`) · Login de clientes |
| ¿Qué incluimos? | Productos · Tema · Velocidad real · Revisión en Chrome |

- La elección se guarda en `diagnosticos/<fecha>/partes.json` y se pasa a los scripts (por ejemplo `--partes resumen,seo,productos`).
- **Cada parte declara lo que necesita:** qué conjuntos descargar, qué URLs visitar, qué comprobaciones lanzar y qué permisos pedir. Lo no marcado no se descarga, no se visita, no se analiza y no se pide en permisos.
- Si una comprobación marcada necesita datos de una parte no marcada, se omite y queda en el informe como bloque «sin datos», igual que hace ya la auditoría. Ejemplo: auditoría SEO sin productos.
- Las dependencias evidentes se activan solas y se dice qué se ha activado. Ejemplo: «Encabezados» necesita la web pública.
- Datos de la tienda (`tienda`, idiomas, menús…) se descargan siempre: son rápidos y todo los usa.

### 7.3 Una sola descarga: la foto ampliada

Se mantiene el principio de la foto: **un conjunto = un `.graphql` en `graphql/foto/`**. Cada fichero declara en su cabecera la parte a la que pertenece y su permiso. Se amplía así (campos sacados de `graphql/auditoria/*` del repo de origen):

| Conjunto | Cambio |
|---|---|
| `tienda` | + `url`, `description`, `primaryDomain { sslEnabled }`, `customerAccountsV2 { customerAccountsVersion, loginLinksVisibleOnStorefrontAndCheckout, loginRequiredAtCheckout, url }` |
| `productos.bulk` | + `seo`, `description`, `publishedAt`, `legacyResourceId`, `totalInventory`, `tracksInventory`, `hasOutOfStockVariants`, `hasOnlyDefaultVariant`, `createdAt`, `updatedAt`, imagen destacada (alt, tamaño), media con alt; en variantes `compareAtPrice`, `availableForSale`, `inventoryQuantity`, códigos de barras |
| `colecciones` | + `seo`, `description`, `sortOrder`, `image { altText }`, `legacyResourceId` |
| `paginas` | + `body`, `publishedAt`, metacampos `global.title_tag/description_tag` |
| `articulos` | + `body`, `summary`, `tags`, autor, imagen (alt), `publishedAt`, SEO |
| `redirecciones` (nuevo) | `urlRedirects`, paginado |
| `rendimiento` (nuevo) | las 9 consultas ShopifyQL de `web_performance`, copiadas literales a `graphql/foto/shopifyql/` y ejecutadas con una única query `shopifyqlQuery($q)`; salida en `foto/datos/rendimiento/` |

- **Productos:** se conserva la bulk operation, que es la que hace que el tamaño del catálogo no importe. Si los límites del bulk no dejan meter todo en una consulta (por ejemplo, códigos de barras dentro de variantes), se reparte en dos consultas bulk que se unen por id. Por ejemplo, la segunda sobre `productVariants`. *(Decisión de Claude; la forma exacta, a criterio del constructor.)*
- **Tema:** al patrón de la foto (`templates/*`, `config/settings_*.json`, listado completo) se añaden `layout/*`, `sections/*`, `snippets/*`, `blocks/*` y `templates/customers/*`, que es lo que lee el análisis de tema.
- La velocidad queda marcada `sin_permiso` si falta `read_reports` o el acceso a esos datos, igual que cualquier otro conjunto, y el resto sigue.
  - La doc de `shopifyqlQuery` exige además acceso de nivel 2 a datos protegidos de clientes. Con el acceso de `shopify store auth` puede que no se consiga.
  - En ese caso se usa el **método manual que ya tenía la auditoría**, y entra en la skill `diagnostico` como paso del flujo: el usuario pasa una captura o exportación de *Admin → Analíticas → Informes → Rendimiento web* y Claude lo convierte en hallazgos en `manual.hallazgos.json`.
  - Si tampoco hay captura, el bloque sale como «sin datos» y el diagnóstico cuenta como completo.

### 7.3 bis Partes no marcadas y datos de otra fecha *(decisión de Claude)*

- Un diagnóstico **solo borra y vuelve a descargar los conjuntos de las partes marcadas**. Lo demás de `foto/` se queda como estaba.
  - Así la foto sigue sirviendo para responder preguntas (por ejemplo, sobre productos) aunque el último diagnóstico no los incluyera.
- `_meta.json` registra la fecha de cada conjunto, no solo una fecha global.
- El análisis y los informes usan **solo** las partes marcadas en `partes.json`, así que nunca mezclan datos de dos fechas.
- `RESUMEN.md` indica la fecha de cada bloque cuando no coinciden.
- `--solo` funciona igual: refresca un conjunto y no toca los demás.

### 7.4 Web pública: una visita por URL

`scripts/lib/urls.mjs` y `pages.mjs` se amplían para que **una sola visita** sirva a la foto y a la auditoría.

- **URLs** = unión sin repetir de:
  - las de la foto: una por plantilla en uso, menús principal y de pie, e idiomas (home y producto);
  - la muestra de la auditoría: home, 3 colecciones más grandes, 5 productos (configurable), producto dentro de colección, colección `?page=2`, 2 páginas, 2 artículos, blog, `/collections/all`, `/search?q=a` y una URL 404 inventada;
  - las URLs a mano (`--url`).

  Sin la parte «Productos» no se visitan productos.
- **De cada visita se guarda:**
  - lo que ya guarda la foto: HTML, encabezados, secciones, filtros e idioma;
  - lo que extrae la auditoría (`analizarHTML` de `web.mjs`): title, meta, robots, canonical, hreflang, Open Graph, JSON-LD, imágenes y alt, primera imagen lazy, scripts y dominios de terceros, contenido mixto;
  - la cadena de redirecciones, el estado HTTP y `X-Robots-Tag`.
- **Ritmo:** se mantiene el de la foto, y la espera de 5 s ante un 429 de la auditoría. Entrada con contraseña igual que hoy.
- **Tienda con contraseña:** se conserva tal cual el hallazgo crítico `web.tienda-con-password` de la auditoría, porque la tienda está cerrada a Google. Aun así, se lanzan todas las comprobaciones web y de sitemap entrando con la contraseña. *(Decisión de Claude: es lo único que respeta «ni una menos» y aprovecha que la foto sí puede entrar.)*
- La muestra web es fija (5 productos, configurable con `--productos`; 40 URLs del sitemap con `--muestra`) y no crece con el catálogo. Así el tamaño de la tienda solo afecta a la descarga.
- `robots.txt`, sitemaps, https/www, bots de IA y `llms.txt` (de `revisar-sitemap.mjs`) van en su propio paso de descarga. Guardan sus datos en `foto/web/` y sus hallazgos los saca el análisis.

### 7.5 Login de clientes (nuevo)

- **API:** `shop.customerAccountsV2` dice si las cuentas son nuevas o clásicas, si se ven los enlaces de login, si el login es obligatorio en el checkout y la URL de las cuentas. Doc: https://shopify.dev/docs/api/admin-graphql/2026-10/objects/CustomerAccountsV2
- **Web:** se visita la página de login (`/account/login`, siguiendo la redirección a la URL de cuentas) y se buscan los proveedores en el HTML: Shop, Google, Apple, Facebook, Amazon… Así se ven las formas de entrar además del correo.
- **Tema:** en `settings_data.json` se buscan app embeds activos de apps de login social.
- **Chrome:** si la página de login se pinta con JavaScript y el HTML no muestra los botones, se confirma ahí (solo mirar, sin iniciar sesión).
- **Resultado:**
  - una sección «Cuentas de cliente» en `RESUMEN.md`;
  - un hallazgo `web.login.metodos` con severidad `info` y `audiencia: ambos`. Ejemplo: «Los clientes pueden entrar con correo, Shop y Google».

  Si el resultado no es seguro (pintado por JS y sin Chrome), el hallazgo queda `pendiente_verificar`. *(Severidad y texto: decisión de Claude.)*

### 7.6 Análisis: las comprobaciones de la auditoría, leyendo de la foto

- Se trasladan a `scripts/diagnostico/`:
  - `analizar-admin`, `analizar-tema`, `analizar-rendimiento`, `revisar-sitemap` y `revisar-urls` (análisis);
  - `unir-hallazgos`;
  - `generar-informes`.
- Lo único que cambia es **de dónde leen**: un adaptador lee `foto/datos/*` (JSON y JSONL de bulk) y devuelve lo que las comprobaciones esperaban de `auditorias/<fecha>/datos/`.
- **Se conservan literales:**
  - los ids de hallazgo;
  - los umbrales (title 25–60, meta 70–160, LCP 2,5/4 s, CLS 0,1/0,25, INP 200/500 ms, TTFB 0,8 s);
  - los textos `titulo`, `detalle`, `recomendacion` y `cliente`;
  - las severidades y las áreas.
- `revisar-urls` y `revisar-sitemap` ya no descargan: analizan lo que guardó la visita de 7.4.
- **Cada comprobación lleva su test** con un dato mínimo de ejemplo: primero en rojo, luego en verde. Al terminar, la lista de ids del inventario (sección 5) se compara con la de los tests. Un id sin test es una comprobación perdida.
- El formato de hallazgo es el de `references/hallazgos.md` de la auditoría, sin cambios. Se copia a la skill `diagnostico`.

### 7.7 Unión, nota e informes

- Se trasladan tal cual:
  - `unir-hallazgos` (pesos 25/12/5/2/0, por % afectado, a la mitad si está pendiente; nota global = media de las áreas evaluadas; máximo 8 prioridades para el cliente);
  - `generar-informes` (el de cliente filtra lo interno *antes* de meterlo en el HTML);
  - `plantillas/informe.html`.
- La publicación como dos artifacts privados y la comparación entre auditorías siguen las instrucciones de la skill `seo-informe`, que se traslada.

### 7.8 Carpetas

```
foto/                         se sobrescribe (como hoy)
  datos/  tema/  html/  web/  RESUMEN.md
seo/encabezados.md            se sobrescribe (como hoy)
diagnosticos/<fecha>/         una carpeta por diagnóstico; se conserva
  partes.json                 lo que se marcó
  foto-meta.json              copia de foto/datos/_meta.json: de qué foto salió
  analisis/*.hallazgos.json   incluido manual.hallazgos.json
  hallazgos.json              unión + notas
  informes/cliente.html  informes/interno.html
```

Las tres van fuera de git (`.gitignore`). Si el mismo día se repite el diagnóstico, se sobrescribe la carpeta de ese día, como hacía la auditoría.

### 7.9 Skills, documentación y protección

- **Skills:**
  - Nueva `diagnostico`: es el mapa. Contiene las preguntas, el orden de los pasos, «¿cómo funciona?» / «¿en qué paso estoy?» explicado para quien no programa, y el formato de hallazgo.
  - Se trasladan, con rutas ajustadas, `seo-admin`, `seo-tema`, `seo-navegador` (revisión en Chrome con sus prohibiciones: no iniciar sesión en el Admin, no formularios, no carrito), `seo-rendimiento` y `seo-informe`.
  - `ficha-tienda` sigue para la foto, `RESUMEN.md` (+ sección cuentas de cliente) y los encabezados.
  - `acceso-tienda` suma los permisos nuevos y la regla «permisos según las casillas».
- **Documentación:**
  - El checklist de auditoría SEO para ecommerce (12 bloques) y el mapa de qué fuente cubre cada bloque se copian a `docs/`.
  - `CLAUDE.md` y `README.md`: una sección «Diagnóstico» y filas nuevas en las tablas.
- **Protección:**
  - El hook de esta plantilla se queda (permite escribir con confirmación) y añade el bloqueo de `shopify store delete`, que solo tenía la auditoría.
  - Los scripts del diagnóstico pasan todos por `cli.mjs`, que rechaza mutations.
  - Las visitas web solo hacen GET, salvo el POST de la contraseña de la tienda.

### 7.10 Estimación de tiempo

- Tras el acceso, una lectura rápida (`tienda`, que ya trae los recuentos) da el tamaño.
- Con eso se dice el tiempo aproximado de cada parte marcada antes de lanzar.
- Si pasa de un umbral (orientativo: más de 10 000 productos o más de 15 minutos estimados), se pregunta si seguir.
- *(Fórmula y umbral: a criterio del constructor; se ajustan con los tiempos reales que ya registra `_meta.json`.)*

## 8. Lo que queda a criterio de quien lo construya

- Cómo se reparten los productos en una o dos bulk operations, y cómo se unen.
- La forma del adaptador foto → comprobaciones y los nombres de ficheros nuevos.
- Cómo declara cada `.graphql` su parte (comentario de cabecera, subcarpeta…), siempre que siga bastando con añadir un fichero.
- La lista exacta de marcas para detectar proveedores de login y apps de login social.
- La fórmula de estimación de tiempo.
- El orden de las tareas del plan. Sugerencia: descarga ampliada → visita web ampliada → comprobaciones con tests → unión e informes → login → preguntas y skills → ejecución real en la tienda de prueba.

## 9. Cómo sabremos que está terminado

1. Cada fila del inventario (`2026-12-15-inventario-fusion.md`, secciones 1–8) se puede señalar en el código o en una skill.
2. Cada id de hallazgo de la auditoría tiene un test que lo produce.
3. Los 71 tests de la foto siguen en verde.
4. Diagnóstico real en la tienda de prueba (tienda con contraseña):
   - con todo marcado termina completo y publica los dos informes;
   - con solo «Resumen» marcado (sin Productos ni Velocidad) no descarga productos, ni visita productos, ni pide `read_reports`.
