# Ficha visual de la tienda (artifact «de un vistazo»)

## Para qué

Quien abre el diagnóstico de una tienda que no conoce quiere saber **de un vistazo** qué es y cómo
está montada, sin leer `foto/RESUMEN.md` (técnico y largo). La ficha es una página: identidad,
cifras del catálogo y del contenido, mercados y el mapa de menús. Es para el equipo (no es el
informe de cliente).

- **Objetivos:** cifras correctas y siempre iguales entre tiendas; se rehace sola al repetir la foto.
- **No objetivos (de momento):** detalle por producto, valoraciones, identidad visual (colores,
  tipografías), experiencia de compra, salud SEO, ventas/pedidos/clientes/tráfico.
- **Anti-objetivo:** que muestre una cifra que no sale de la foto o que invente un dato que falta.
  Si un dato no está, se dice «sin datos» y por qué (parte no marcada, permiso, error).

## Enfoque (decidido)

| Enfoque | Qué es | Por qué sí / no |
|---|---|---|
| **A. Script + plantilla** (elegido) | `node scripts/diagnostico.mjs ficha` lee la foto, calcula y rellena `plantillas/ficha.html` → artifact | Igual en todas las tiendas, reproducible, con tests, sin coste de Claude |
| B. Claude la escribe a mano | Como `RESUMEN.md` | Varía entre tiendas, riesgo de cifras mal copiadas, coste cada vez |
| C. Sección del informe interno | Dentro del informe SEO | Mezcla «qué es» con la auditoría; solo con la parte SEO |

## Contenido (decidido con el usuario)

**1. Identidad**
- Nombre, plan, dominio principal.
- **Contraseña:** solo si la tienda la tiene (`meta.web.conContraseña` o estado de la web bloqueada);
  si no, la línea no aparece.
- Idiomas: principal y publicados (`idiomas.json`).
- Tema publicado: nombre, tema base y versión (`theme_info` de `config/settings_schema.json`) y
  **original / modificado**, con los motivos. Regla *(decisión de diseño)*: «modificado» si
  `themeStoreId` está vacío (no viene directamente de la Theme Store: subido, copiado o conectado a
  GitHub); si tiene `themeStoreId`, «original (sin indicios de cambios)». El nombre solo se informa:
  renombrar el tema («Dawn - live») es habitual y no cuenta como modificación. Shopify no expone si se
  editó el código, así que es una estimación y se dice.
- **Apps detectadas:** las que se ven, no las instaladas (no hay permiso para listarlas). Fuentes:
  bloques `shopify://apps/<handle>/…` en `config/settings_data.json` (app embeds) y en
  `templates/*.json` y `sections/*-group.json`; namespaces de metacampos de apps conocidas
  (`judgeme` → Judge.me…) en el JSONL de productos. Se muestra el handle legible
  (`judge-me-reviews` → «Judge.me reviews») y la fuente. Aviso fijo: «puede haber más».

**2. Mercados y moneda**
- Cada mercado: nombre, estado, moneda base y URL raíz. Moneda de la tienda (`shop.currencyCode`).
- Requiere añadir a `graphql/foto/mercados.graphql`:
  `currencySettings { baseCurrency { currencyCode currencyName } localCurrencies }`
  (doc: https://shopify.dev/docs/api/admin-graphql/latest/objects/MarketCurrencySettings; mismo
  scope `read_markets`). Validarlo antes de usarlo.

**3. Catálogo (cifras)**
- Productos: total, activos y no activos (borrador / archivado). Con la parte `productos`, del JSONL;
  sin ella, solo el total de `tienda.json` y «estados sin datos».
- Metacampos de producto: definidos y con algún valor (`metafieldsCount > 0`).
- Plantillas de producto: «N plantillas, M en uso» (ver regla de plantillas).

**4. Colecciones, páginas y blog (cifras)**
- Colecciones: total; metacampos de colección (definidos / con valor); plantillas «N, M en uso».
- Páginas: total; plantillas de página «N, M en uso».
- Blog *(decisión de diseño)*: «no» si no hay ningún blog. Si hay, cada blog con sus artículos
  **publicados y borradores**, y los que no tienen ninguno marcados «vacío» (casi todas las tiendas
  traen un «News» vacío de serie; así se ve sin que «Blog: sí» engañe).

**Regla de plantillas:** se cuentan los ficheros `templates/<tipo>.json|liquid` y
`templates/<tipo>.<sufijo>.json|liquid` del tema publicado. «En uso» = alguna entidad publicada o no
con ese `templateSuffix` (la de por defecto, si alguna tiene sufijo vacío). Lista desplegable con
cuáles no usa nadie.

**5. Mapa de la web**
- Menús de **cabecera** y **pie**: los `link_list` configurados en `sections/header-group.json` y
  `sections/footer-group.json` (en secciones y bloques). Se identifican leyendo el `{% schema %}` de
  cada sección/bloque (ajustes de tipo `link_list`), no por el nombre del ajuste: el pie propio de
  esta tienda usa `menu_1`, `menu_2`. Cada menú en árbol (3 niveles) con sus enlaces.
- Enlaces rotos / vacíos marcados con lo que ya calcula `destinosDeMenu` (analizar-admin).
- **¿Menú móvil = escritorio?** 1) Si la cabecera tiene un `link_list` distinto para móvil/drawer
  (por id o etiqueta del schema) → «distinto: <menú>». 2) Si no, en el HTML de la home: comparar
  los enlaces del menú de escritorio y del cajón móvil (`menu-drawer`); iguales → «el mismo».
  3) Si no se puede saber → «no determinado». Se dice el método usado.

## Encaje en el flujo

- Se genera cuando está marcada la parte **`resumen`**. Paso nuevo `ficha` de `diagnostico.mjs`.
  *(Decisión de diseño:)* lee la foto directamente, así que **no necesita `analizar`** y se puede lanzar
  sola. En `todo` va la última (después de `informes`), porque `analizar` borra `informes/`. «Se rehace
  sola» = repetir la foto y volver a lanzar `ficha` (o `todo`); `foto.mjs` no la genera. Salida:
  `diagnosticos/<fecha>/informes/ficha.html`, con la fecha de la foto visible en la página.
- Datos que dependen de otras partes *(decisión de diseño)*:
  - Sin `tema`: apps, tema, plantillas y menú móvil salen «sin datos: marcar Tema». El mapa enseña
    **todos los menús** en árbol (`menus.json` se baja siempre) sin decir cuál es cabecera y cuál pie,
    con la nota «marcar Tema para saber cuál va en cabecera y pie». `resumen` no arrastra `tema`.
  - Sin `productos`: total de productos de `tienda.json`, estados «sin datos»; plantillas de producto
    «N plantillas» con «en uso: sin datos (marcar Productos)».
  - El método HTML del menú móvil necesita la web grabada; si no está, solo el método del tema.
- Se crea como **tercer artifact** («<tienda> · Ficha de la tienda»), skill `seo-informe` ampliada.
  Es interno.

## Diseño de la página

Una pantalla: cabecera con identidad, fila de cifras grandes (productos, colecciones, páginas,
blog), mercados, y debajo los dos árboles de menú lado a lado (uno bajo otro en móvil). Misma línea
visual que `plantillas/informe.html`. Sin imágenes remotas (el artifact no las carga).

## Lo que queda para quien lo construya

- Estructura interna del script (un módulo `scripts/diagnostico/ficha.mjs` con funciones puras por
  bloque, testeables, y el paso en `diagnostico.mjs`).
- Lista de namespaces de apps conocidas: empezar corta (judgeme, reviews de Shopify no cuenta como
  app) y ampliable.
- Tests con fotos falsas (sin dominios `.myshopify.com` reales, el hook los bloquea).
- Actualizar skills `diagnostico`, `seo-informe` y `ficha-tienda`, y CLAUDE.md 2.9.
