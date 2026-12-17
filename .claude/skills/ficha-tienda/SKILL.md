---
name: ficha-tienda
description: Hace, actualiza e interpreta la «foto» de la tienda Shopify (solo lectura) y responde preguntas desde ella. Úsala cuando el usuario pida hacer/actualizar la foto, la ficha o el resumen de la tienda, una auditoría de encabezados (H1, H2…) o SEO on-page, o pregunte cómo es la tienda: cuántos productos, categorías, colecciones, filtros, metacampos, metaobjetos, plantillas, páginas, blogs, artículos, idiomas, mercados, menús o tema (cuál es, si está modificado).
---

# Ficha de la tienda

La foto es una copia de solo lectura de la tienda guardada en `foto/`. Las preguntas se
responden **desde la foto**, no consultando la tienda cada vez. Diseño completo:
`docs/superpowers/specs/2026-12-15-ficha-tienda-design.md`.

```
foto/datos/     JSON de la Admin API (uno por fichero de graphql/foto/) + productos.jsonl + _meta.json
foto/tema/      ficheros del tema publicado: _ficheros.json (listado), templates/, config/
foto/html/      HTML público de las páginas clave + _indice.json
foto/RESUMEN.md la ficha legible (la escribe Claude)
seo/encabezados.md auditoría de encabezados (la escribe Claude)
```

## 1. Hacer o actualizar la foto

1. Comprobar que `.env` tiene `SHOPIFY_STORE_DOMAIN`. Si está vacío, parar y pedirlo.
2. Si el usuario aún no se ha autenticado, darle el bloque de la skill `acceso-tienda`
   con los scopes que imprime `node scripts/foto.mjs --partes <las marcadas> --scopes`
   (todos de lectura; salen de las cabeceras de `graphql/foto/`, no de una lista fija).
   Si esa copia también se usa para escribir, se pide la **unión** con sus scopes de
   escritura en un solo `shopify store auth` (la autorización reemplaza a la anterior).
3. Decir contra qué tienda se va a leer y lanzar **una vez** (pide permiso una vez por foto):
   `node scripts/foto.mjs [--partes a,b] [--solo x,y] [--productos N] [--muestra N] [--url U]...`
   (`--estimar` da antes el tiempo aproximado; las partes son `resumen, seo, encabezados, login,
   productos, tema, velocidad, chrome, idiomas, traducciones`; el flujo completo con preguntas está en la skill `diagnostico`).
   Sin `--partes`, se hacen todas.
   - Si la tienda online tiene contraseña, pasarla solo por entorno, nunca en un fichero:
     `SHOPIFY_STOREFRONT_PASSWORD=<contraseña> node scripts/foto.mjs`
   - Con todas las partes borra la foto anterior **y** `RESUMEN.md`/`encabezados.md`. Con partes
     sueltas (o `--solo`) solo se borra y se vuelve a descargar lo de esas partes. Tarda: el catálogo va por
     bulk operation y el HTML a 1 página/s. Con catálogos grandes, lanzarlo en segundo plano
     (puede pasar de los 10 minutos de una llamada normal).
4. Leer `foto/datos/_meta.json`. Si `estado` no es `completa`, la foto se cortó: repetirla.
   Todo conjunto que no esté `ok` se explica al usuario:
   - `sin_permiso` → falta un scope: repetir el paso 2 con la lista completa.
   - `truncado` → hay más de lo que trae la consulta (p. ej. >250 definiciones de un tipo).
   - `parcial` → el bulk de productos no terminó bien (`mensaje` dice por qué): repetir.
   - `error` → leer `mensaje`; si no se entiende, consultar la doc antes de reintentar.
   - `html.status: parcial` → alguna página dio error (ver `foto/html/_indice.json`).
   - `html.status` / `web.status: bloqueada_por_contraseña` → la tienda tiene contraseña y no se dio:
     pedírsela al usuario y relanzar con `SHOPIFY_STOREFRONT_PASSWORD` (paso 3).
     `contraseña_incorrecta` → se dio pero no entra: pedirla de nuevo. En Chrome la contraseña
     la escribe el usuario, nunca Claude.
   - `traducciones` (parte `traducciones`): `omitido` con un solo idioma publicado es normal;
     `sin_permiso` → falta `read_translations`.
5. Escribir `foto/RESUMEN.md` (sección 3) y `seo/encabezados.md` (sección 4).
6. Comprobar 3 recuentos del resumen (productos, colecciones, páginas) contra los
   `*Count` de `foto/datos/tienda.json`.

La **ficha visual** (`diagnosticos/<fecha>/informes/ficha.html`, con
`node scripts/diagnostico.mjs ficha`) es la misma tienda en una página de un vistazo, para
publicar como artifact (skill `seo-informe`). `RESUMEN.md` sigue siendo la ficha técnica, más
completa.

## 2. Responder preguntas

- Primero `foto/RESUMEN.md`; si no basta, bajar a `foto/datos/`, `foto/tema/`, `foto/html/` o `foto/web/`.
- Decir siempre **de qué fecha es la foto** (`_meta.json`). Cada conjunto lleva su fecha: si no
  coinciden (p. ej. los productos son de una foto anterior), decir la de cada bloque.
- **Solo se responde de conjuntos presentes** en la foto: los que figuran en `_meta.json` con
  `estado: ok` y cuya parte se descargó. Si la pregunta es sobre una parte que no se marcó (por
  ejemplo, productos en una foto sin la parte `productos`), decirlo y proponer hacerla; no
  responder de memoria ni con datos de otro bloque.
- Si el dato no está en la foto: decirlo y proponer añadir la consulta (sección 5).
  No consultar la tienda por libre.

## 3. `foto/RESUMEN.md`

Para técnicos: tablas, recuentos, identificadores. Sin redacción de cara al cliente.

1. **Estado de la foto** — fecha, tienda, versión de API y CLI, y lista de lo que no está `ok`.
   Si los bloques son de fechas distintas (cada conjunto de `_meta.json` lleva la suya), indicar
   **la fecha de cada bloque** cuando no coincidan.
2. **Productos** — total (y por estado), por categoría de taxonomía, tipo, proveedor,
   etiquetas más usadas; productos sin colección.
3. **Colecciones** — total; por fuentes (manual / condiciones, con sus reglas); vacías.
4. **Metacampos** — por tipo de recurso: `namespace.key`, tipo, nombre, cuántos recursos
   tienen valor (`metafieldsCount`). Marcar los definidos y sin uso, y los que tienen
   valor pero no definición (salen en los `metafields` de productos/páginas/artículos).
   «Para qué sirve» es interpretación: deducirlo de nombre, descripción y uso en plantillas
   (`foto/tema/templates/*.json`) y **marcarlo como deducido**.
5. **Metaobjetos** — tipos, campos y nº de entradas.
6. **Filtros** — los `filters` de las colecciones en `foto/html/_indice.json`.
7. **Páginas, blogs y artículos** — recuentos, plantillas y metacampos.
8. **Plantillas** — cuántas hay por tipo (`foto/tema/templates/`), cuáles se usan
   (cruzando con `templateSuffix`) y cuáles no usa nadie; secciones de cada plantilla.
9. **Idiomas y mercados** — idiomas publicados, principal, mercados y sus URLs raíz.
10. **Menús** — en árbol, 3 niveles.
11. **Tema** — publicado, `themeStoreId`, nombre y versión del original (`theme_info` en
    `config/settings_schema.json`) y la **estimación** de si está modificado, diciendo en
    qué se basa (nombre cambiado, `themeStoreId` vacío, secciones/snippets que no parecen
    del tema base en `_ficheros.json`, fechas de modificación…).
12. **Cuentas de cliente** — solo si la foto trae `foto/web/login.json` (parte `login`). Es el objeto
    que devuelve `detectarLogin`: qué sistema de cuentas usa la tienda (nuevas o clásicas, versión
    de `shop.customerAccountsV2`), si los enlaces de login se ven en tienda y checkout, si el login
    es obligatorio en el checkout, la URL de cuentas, y **qué formas de entrar ofrece además del
    correo** (Shop, Google, Apple, Facebook…) según el HTML de la página de login y los app embeds
    de login social del tema. Decir si es seguro o si queda por verificar en Chrome (página pintada
    con JavaScript). Sin la parte `login`, no escribir esta sección: decir que no se hizo.

## 4. `seo/encabezados.md`

Partir de `foto/html/_indice.json`: cada página trae ya `headings` (nivel y texto, sin
los de comentarios, `<script>`, `<style>`, `<template>` y `<noscript>`; el `alt` de una
imagen cuenta como texto), `sections` (secciones en orden) y `filters`. Ir al HTML en
crudo solo para confirmar un caso dudoso (p. ej. si un H1 es el logo).

- **Por página:** URL, tipo y plantilla; los encabezados en orden con su nivel; y avisos:
  ningún H1 o más de uno · H1 que no describe la página (p. ej. el logo o el nombre de la
  tienda como H1) · saltos de nivel (H2 → H4) · encabezados vacíos o repetidos ·
  encabezados usados como estilo (títulos de bloques de diseño, «Suscríbete», el pie).
- **Al final:** qué problemas vienen **de la plantilla** (se repiten en todas las páginas
  del mismo tipo, o en todas: cabecera/pie) y cuáles **del contenido**.
- **Idiomas adicionales**, aparte: encabezados sin traducir o vacíos respecto al idioma
  principal, y páginas con `langMismatch: true`.

## 5. Ampliar la foto

- **Añadir un campo:** editar el `.graphql` de `graphql/foto/` que corresponda.
- **Añadir un conjunto:** crear `graphql/foto/<nombre>.graphql` (o `.bulk.graphql` si
  puede ser enorme). El script ejecuta todo lo que haya en la carpeta: no se toca código.
- Reglas: solo `query` (el script rechaza cualquier `mutation`); si pagina, declarar
  `$cursor: String` y usar `first: 250, after: $cursor` con `pageInfo { hasNextPage endCursor }`
  en una sola conexión; cabecera con qué hace, URL de shopify.dev y uso; validar con
  `validate.mjs` (CLAUDE.md 2.5) y, si pide un scope nuevo, añadirlo a la lista de la
  sección 1 y a `acceso-tienda`.
- Tests del script: `node --test "tests/*.test.mjs"`.
