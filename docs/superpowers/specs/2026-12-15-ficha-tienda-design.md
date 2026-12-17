# Diseño — Ficha de conocimiento de la tienda + auditoría SEO de encabezados

Fecha: 2026-12-15 · Estado: borrador para aprobar

## 1. Intención y por qué

Esta carpeta es una plantilla que se duplica una vez por tienda Shopify. Hoy está
pensada sobre todo para *escribir* datos (blogs, metacampos…). Queremos que, además,
sirva para **conocer una tienda ya creada de forma rápida**:

1. Se pone el dominio en `.env` y el usuario se autentica una vez con permisos de
   **solo lectura**.
2. Se hace una **foto completa de la tienda** y se guarda en el repo.
3. A partir de ahí, cualquier pregunta («¿cuántas plantillas de producto hay?», «¿qué
   metacampos tienen los artículos?», «¿cómo está montado el menú?») se responde
   **leyendo la foto**, sin volver a consultar la tienda.
4. Con lo mismo que se ha descargado se hace una **auditoría SEO on-page sencilla**:
   los encabezados (H1–H6) de las plantillas y páginas principales.

Lectores: **el equipo, que es técnico**. Puede que se comparta algo con el cliente,
pero el formato se piensa para técnicos: tablas, recuentos, identificadores, sin
redacción de cara al cliente.

Dos prioridades del usuario que mandan sobre todo lo demás:

- **Una sola pasada, definitiva.** Cada página o recurso se visita una vez y de esa
  visita se saca todo (estructura *y* SEO). Que la primera vez tarde más da igual.
- **Ampliable y repetible.** Se volverá a actualizar la foto y se le añadirán campos.
  Añadir un dato nuevo no puede obligar a reescribir el proceso.

## 2. Objetivos

- Foto que cubra, como mínimo, lo que hay en `PREGUNTAS.md` y esto:
  - **Productos:** cuántos; categoría de la taxonomía, tipo, proveedor y etiquetas;
    colecciones de cada producto; plantilla de cada producto (`templateSuffix`);
    metacampos con valor.
  - **Colecciones:** cuántas; manuales o automáticas (con sus reglas); plantilla;
    nº de productos.
  - **Metacampos:** definiciones por tipo de recurso (producto, variante, colección,
    página, blog, artículo, tienda…): namespace.key, tipo, nombre, descripción,
    validaciones, y **cuántos recursos tienen valor**.
  - **Metaobjetos:** definiciones, campos y nº de entradas.
  - **Filtros** de las colecciones (los que ve el cliente final).
  - **Páginas, blogs y artículos:** cuántos, plantilla y metacampos.
  - **Plantillas del tema:** cuántas hay por tipo (producto, colección, página, blog,
    artículo, etc.) y **cuáles se usan de verdad** (cruzando con `templateSuffix`).
  - **Idiomas y mercados.**
  - **Menús:** todos, en árbol, hasta 3 niveles.
  - **Tema:** cuál está publicado, de qué tema de la Theme Store procede
    (`themeStoreId`), versión, y una **estimación** de si está modificado.
- Un **resumen legible** (`foto/RESUMEN.md`) para leer la tienda de un vistazo.
- **Auditoría de encabezados** (`seo/encabezados.md`) de la home, una ficha de producto
  por plantilla de producto en uso, una colección por plantilla de colección en uso, un
  artículo y una página por plantilla en uso, y las páginas enlazadas desde el menú
  principal y el del pie, todo en el idioma principal; de cada idioma adicional, la
  home y un producto.
- Que **funcione con cualquier tamaño de catálogo** (de 10 a decenas de miles de
  productos) sin CSV manuales.

## 3. No-objetivos (de momento)

- Escribir nada en la tienda. Este flujo es 100 % lectura.
- Informe presentable para el cliente.
- Auditoría SEO completa (velocidad, datos estructurados, enlaces rotos,
  contenido…). La traerá el usuario desde otro repo más adelante. **Pero** el HTML se
  guarda entero para que esas comprobaciones futuras no necesiten volver a visitar
  las páginas.
- Historial de fotos o comparación entre una foto y la anterior.
- Pedidos, clientes, descuentos, inventario por localización.

## 4. Anti-objetivos (fallos aunque «funcione»)

- Que la foto **necesite** scopes `write_*` o use `--allow-mutations`. (Si esa copia
  de la plantilla también se usa para escribir y ya tiene scopes de escritura, la foto
  funciona igual y no los usa; ver 7.9.)
- Tocar el tema (CLAUDE.md 2.3). Leerlo sí.
- Una foto **a medias que parece completa**: si una parte falla (scope que falta,
  tienda con contraseña, página que no carga), tiene que quedar registrado y verse en
  el resumen.
- Datos inventados o deducidos presentados como hechos. Lo que sea estimación
  (p. ej. «tema modificado») se marca como tal y se dice en qué se basa.
- Que añadir un campo obligue a tocar el código del script.
- Que falle o se quede corto con catálogos grandes.

## 5. Restricciones

- Todas las reglas del `CLAUDE.md` del proyecto: dominio solo desde `.env`
  (`SHOPIFY_STORE_DOMAIN`), nada de dominios escritos a mano, comandos prohibidos del
  CLI, hook guardián activo.
- Acceso a Shopify **solo** con `shopify store execute` y `shopify store bulk execute`
  (Shopify CLI 5.2.4 instalado), sin `--allow-mutations`. Nada de tokens a mano ni de
  crear apps.
- Cada `.graphql` nuevo se valida con `validate.mjs` (plugin `shopify-ai-toolkit`)
  antes de lanzarse, y su cabecera cita la URL de shopify.dev.
- Scopes previstos, todos de lectura (confirmar cada uno con la línea
  `Required scopes:` de `validate.mjs`): `read_products`, `read_content`,
  `read_online_store_pages`, `read_online_store_navigation`, `read_themes`,
  `read_metaobject_definitions`, `read_locales`, `read_markets`.
  *(Confirmado con `validate.mjs` al escribir las consultas: `read_metaobjects` no
  hace falta porque solo se leen las definiciones. Para `markets` el validador
  lista también `write_markets`, pero la doc dice que para consultas basta
  `read_markets`; se pide solo ese y, si la tienda lo rechaza, el conjunto queda
  `sin_permiso` en la foto y se decide entonces.)*
- **Sin dependencias nuevas.** El script va en Node (ya instalado, lo usa el CLI) con
  la librería estándar y `fetch` nativo. Windows + Git Bash: rutas y saltos de línea
  tienen que funcionar ahí.
- Las páginas públicas se leen por la **URL pública** de la tienda (dominio principal
  que devuelve la API), sin login.

## 6. Enfoques considerados

1. **Claude lanza las consultas a mano cada vez**, guiado por una skill. Lo más
   rápido de montar, pero cada foto sale distinta, es lenta y cara de repetir, y
   añadir campos depende de acordarse.
2. **Un script lo hace todo**, incluido el resumen. Repetible y rápido, pero no puede
   interpretar: «para qué sirve este metacampo», «el tema está tocado», «estos
   encabezados están mal» son cuestiones de criterio.
3. **Mixto: el script descarga, Claude interpreta.** ← **elegido**

Por qué el 3: es el único que cubre a la vez el volumen (bulk operations), la
repetibilidad (el script descarga siempre lo mismo) y las preguntas de criterio. Y
encaja con «una sola pasada»: el script visita cada página una vez y guarda el HTML.
Estructura y SEO salen del mismo fichero.

Sobre **Claude en Chrome**: no hace falta para leer encabezados ni estructura. Las
tiendas Shopify sirven el HTML ya montado desde el servidor, y un `fetch` lo descarga
igual, más rápido y siempre igual. Chrome queda como plan B (tienda con contraseña,
contenido que solo aparece con JavaScript).

## 7. Lo decidido sobre cómo se hace

### 7.1 Dos fases

```
fase 1 · DESCARGA (script, sin criterio)         fase 2 · INTERPRETACIÓN (Claude)
  consultas Admin API  → foto/datos/*.json          lee foto/  → foto/RESUMEN.md
  bulk de productos    → foto/datos/*.jsonl                    → seo/encabezados.md
  ficheros del tema    → foto/tema/
  HTML público         → foto/html/
  registro             → foto/datos/_meta.json
```

### 7.2 Ampliable: una consulta = un fichero

- Las consultas de la foto viven en `graphql/foto/`, **un `.graphql` por conjunto de
  datos** (p. ej. `tienda.graphql`, `menus.graphql`, `metacampos-definiciones.graphql`,
  `productos.bulk.graphql`).
- El script **ejecuta todo lo que haya en esa carpeta**. Si el nombre acaba en
  `.bulk.graphql`, usa `shopify store bulk execute`. Si no, `shopify store execute`,
  paginando cuando haga falta.
- **Añadir un campo** = editar el `.graphql`. **Añadir un conjunto** = crear un
  `.graphql` nuevo. Ninguno de los dos casos toca el script.
- Lo que no es Admin API (ficheros del tema, HTML público) sí está en el script,
  porque depende de resultados anteriores: qué tema está publicado, qué plantillas se
  usan, qué páginas hay en el menú.

### 7.3 Catálogo grande

Productos (con variantes, metacampos y colecciones) por **bulk operation**: Shopify
genera un JSONL en su servidor y el CLI lo descarga (`--watch --output-file`). Sin
límite práctico de tamaño y sin CSV manuales. El resto de conjuntos son pequeños y van
por `store execute` normal.

### 7.4 Tema (solo lectura)

- Tema publicado (`role: MAIN`), `themeStoreId`, nombre, fechas.
- Lista de **todos los ficheros** con tamaño y checksum.
- Se descargan: `templates/*` (para contar plantillas y ver qué secciones usa cada
  una), `config/settings_schema.json` (nombre y versión del tema original en
  `theme_info`) y `config/settings_data.json`.
- «¿Está modificado?» es una **estimación** con indicios: nombre distinto del
  original, `themeStoreId` vacío (tema a medida o subido a mano), ficheros de
  secciones/snippets que no parecen del tema base, fechas de modificación… Claude la
  razona en el resumen y dice en qué se basa.

### 7.5 HTML público: una visita por página, todo de una vez

- Selección de URLs (la hace el script a partir de los datos ya descargados):
  home; **un producto por cada plantilla de producto en uso**; una colección por
  plantilla de colección en uso (con productos, para que salgan los filtros); una
  página por plantilla de página en uso; un artículo por plantilla de artículo en uso;
  la portada de un blog por plantilla de blog en uso; las páginas enlazadas en el menú
  principal y en el del pie (deduplicadas). *(Decisión de Claude: «una por plantilla
  en uso» en todos los tipos, para poder atribuir los problemas a la plantilla.)*
- **Idiomas (decisión del usuario):** todo lo anterior, en el **idioma principal**.
  En cada uno de los demás idiomas publicados, solo la **home y un producto**, para
  detectar encabezados sin traducir o vacíos. El idioma se fuerza por la URL (rutas
  de idioma que da la API en `shopLocales` / `marketWebPresences`), nunca depende de
  desde dónde se lance el script. Las redirecciones se siguen y se registran, y si la
  página que llega no está en el idioma pedido, se anota.
- Se guarda el **HTML completo** de cada una en `foto/html/` y un índice
  (`foto/html/_indice.json`: URL, tipo, plantilla, estado HTTP).
- Del mismo HTML se sacan: **encabezados**, **secciones en orden** (los ids
  `shopify-section-…` del HTML), **filtros** de colección (parámetros `filter.*`
  del formulario) y, para el futuro, todo lo demás que quiera auditar el SEO.
- Si la tienda tiene contraseña, se detecta, se registra en `_meta.json` y el
  resumen lo dice. Plan B: Claude en Chrome con la sesión del usuario.
- Ritmo prudente (una petición cada poco) para no saturar la tienda.

### 7.6 Registro de la foto

`foto/datos/_meta.json`: fecha, versión de API, versión del CLI, y por cada conjunto:
OK / error / sin permiso, nº de elementos, duración. El resumen empieza con esto, así
nunca parece completa una foto que no lo está.

### 7.7 Interpretación y uso

- Nueva skill del proyecto, `ficha-tienda`, con dos usos:
  1. **Hacer o actualizar la foto:** lanzar el script, revisar `_meta.json`, escribir
     `RESUMEN.md` y `seo/encabezados.md`.
  2. **Responder preguntas:** mirar primero `RESUMEN.md`, bajar a `foto/datos/` si hace
     falta y decir de qué fecha es la foto. Si el dato no está en la foto, decirlo y
     proponer añadir la consulta (7.2), no consultar la tienda por libre.
- **Actualizar** = volver a lanzar todo; la foto anterior se sobrescribe.
- **Auditoría de encabezados**, por página: lista de encabezados en orden con su
  nivel, y avisos (ningún H1 o más de uno; H1 que no describe la página, p. ej. el
  logo como H1; saltos de nivel; encabezados vacíos o repetidos; encabezados usados
  como estilo en bloques de diseño). Al final, qué parte del problema viene **de la
  plantilla** (se repite en todas las páginas del mismo tipo) y qué parte **del
  contenido**.

### 7.8 Ajustes a la plantilla

- `CLAUDE.md`: sección nueva sobre la foto (qué es, cómo se actualiza, que es solo
  lectura y que las preguntas se responden desde ella).
- `acceso-tienda`: añadir el caso «hacer la foto» con su lista de scopes.
- `README.md`: un paso «Hacer la foto».
- `.gitignore`: `foto/` y `seo/` **fuera de git** por defecto en la plantilla, porque
  son datos de un cliente concreto. (Decisión de Claude, se puede cambiar.)

### 7.9 Seguridad del script *(decisión de Claude)*

El hook guardián solo ve los comandos que lanza Claude, no los que el script lanza por
dentro. Por eso el script **repite las mismas barreras** y se niega a seguir si
alguna falla:

- Dominio leído solo de `.env`; si está vacío, no arranca.
- Rechaza cualquier `.graphql` de `graphql/foto/` que contenga una `mutation` y nunca
  pasa `--allow-mutations`.
- No llama a nada del tema que no sea lectura.

`node scripts/foto.mjs` **no** se añade a `allow`: Claude pide permiso una vez por foto
(no una vez por consulta). Así se mantiene el espíritu de CLAUDE.md 2.6, que quiere
aprobar a mano lo que habla con la tienda.

Scopes: la skill `acceso-tienda` da la lista de lectura de la foto (sección 5). Si la
copia también se usa para escribir, se pide la unión de las dos listas en un solo
`shopify store auth`. El script no se niega a arrancar porque haya scopes de
escritura; simplemente no los usa.

## 8. Lo que queda a criterio de quien lo construya

- Campos exactos de cada consulta (siempre validados contra el esquema).
- Formato interno de los JSON y del índice de HTML.
- Cómo se pagina cada consulta y cómo se espera al bulk.
- Detalle del parseo del HTML (sin librerías externas).
- Estructura interna de `RESUMEN.md`, siempre que sea legible de un vistazo y empiece
  por el estado de la foto.
