# Diagnóstico v2: contraseña, falsos positivos y revisión de traducciones

Fecha: 2026-12-17. Origen: la primera prueba completa contra una tienda real (cerrada con contraseña,
dos idiomas, sin dominio propio) destapó falsos positivos, comprobaciones que no saltaron y una
revisión de idiomas que solo miraba el atributo `lang`.

## Intención

Que el diagnóstico se pueda entregar a un cliente sin repasar a mano cada hallazgo: nada crítico
falso, nada evidente sin detectar, y una lectura de las traducciones proporcionada a su coste.

## Decisiones

### 1. Contraseña de la tienda online
- Nueva pregunta al principio (skill `diagnostico`): «¿La tienda online tiene contraseña?». Si la
  tiene, se pide en el chat: la usa **solo el script** (`SHOPIFY_STOREFRONT_PASSWORD`, en memoria).
  En Chrome la escribe siempre el usuario; Claude no la teclea.
- `--estimar` comprueba la web: si redirige a `/password` y no hay contraseña, o la dada no entra,
  lo dice antes de lanzar.
- Si la web queda bloqueada (sin contraseña o contraseña incorrecta), `_meta.json` lo registra
  (`bloqueada_por_contraseña` / `contraseña_incorrecta`) y el análisis **no** revisa sitemap ni URLs
  (darían resultados falsos): emite `web.tienda-con-password` y el bloque web sale «sin datos».

### 2. Falsos positivos corregidos
- **robots.txt**: no cuentan como bloqueo los `Disallow` que Shopify pone por defecto
  (`/cdn/wpm/*.js`, `/cart.js`, `/*/cart.js`…).
- **Versiones del dominio**: con dominio `*.myshopify.com` no se comprueba `www.` (no existe).
- **Producto publicado**: `onlineStoreUrl` llega vacío con la tienda cerrada; un producto cuenta como
  publicado si es `ACTIVE` y tiene `onlineStoreUrl` **o** `publishedAt`. Afectaba a todas las
  comprobaciones de producto del Admin (se saltaban enteras) y al cruce con el sitemap.
- **Velocidad**: el área de rendimiento solo tiene nota si hay medición real (estadísticas de Shopify
  o captura manual). Los hallazgos del tema siguen en el informe interno, pero no dan nota.

### 3. Comprobaciones nuevas
- **Texto de relleno** (`web.texto-relleno`): «Lorem ipsum» y familia en el texto visible o en el
  JSON-LD de las páginas revisadas.
- **Menús** (`admin.menu.enlace-roto`, `admin.menu.blog-vacio`, `admin.menu.coleccion-vacia`):
  enlaces a páginas, colecciones, productos o blogs que no existen o están vacíos.

### 4. Revisión de traducciones (área nueva «Idiomas»)
Solo aparece si la tienda tiene más de un idioma publicado. Una pregunta con tres niveles: no, básica, intermedia.

| Nivel | Parte | Fuente | Permiso | Qué detecta |
|---|---|---|---|---|
| Básico | `idiomas` | la web: en cada idioma, las mismas páginas que en el principal (home, 1 colección, 2 productos, 1 página, 1 artículo) | ninguno | páginas sin traducir (title, H1 y encabezados iguales al idioma principal), `lang` incorrecto, hreflang ausente o no recíproco, versión que no responde |
| Intermedio | `traducciones` (incluye `idiomas`) | Admin `translatableResources` por idioma | `read_translations` | % traducido por tipo (productos, colecciones, páginas, artículos, blogs, menús, SEO de la tienda, plantillas y grupos de secciones del tema, metaobjetos), qué falta, traducciones desactualizadas, SEO sin traducir y **URLs (handle) sin traducir** |

Criterios (decisión de implementación, se afinan con tiendas reales):

- **Sin traducir (básico):** parecido del texto visible con la página del idioma principal ≥ 70 %
  (Jaccard de palabras de 4+ letras, sin cabecera, pie ni menú), o ≥ 80 % de los encabezados idénticos
  (con 3 o más). Severidad alta si afecta a más de la mitad de las páginas comparadas; si no, media.
- **No responde:** error o 4xx, o redirige a la misma URL final que la del idioma principal.
- **Cobertura (intermedio):** textos con contenido traducidos (no vacíos) sobre el total, por idioma,
  sin contar el handle ni los recursos no publicados. Una traducción idéntica al original cuenta como
  traducida (marcas, nombres propios) y se dice cuántas hay. < 50 % alta, < 90 % media, < 100 % baja.
- **URLs:** handle de productos, colecciones, páginas, artículos y blogs sin traducción o igual al
  original. Media si pasa de la mitad; si no, baja.

Fuera de alcance: la calidad del texto traducido, los metacampos (el tipo `METAFIELD` está obsoleto
en la API), los textos fijos del tema (`ONLINE_STORE_THEME_LOCALE_CONTENT`) y los correos.

## Enfoque

Todo dentro de la arquitectura existente: la foto descarga (`foto.mjs`), el análisis lee sin red
(`diagnostico.mjs`) y se publica en los mismos dos informes. La consulta de traducciones vive en
`graphql/foto-traducciones/` (como `foto-tema/`), porque necesita variables (`locale`,
`resourceType`) y el ejecutor genérico de `graphql/foto/` no las pasa. Descartado: un script de
traducciones aparte, porque duplicaría los permisos, la contraseña y las fechas de la foto.
