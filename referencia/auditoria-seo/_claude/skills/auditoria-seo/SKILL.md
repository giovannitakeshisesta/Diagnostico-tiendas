---
name: auditoria-seo
description: Guía y dirige una auditoría SEO completa de una tienda Shopify en modo SOLO LECTURA. Explica los pasos (conectar, exportar, analizar Admin/tema/rendimiento/web real, unir hallazgos, generar los informes cliente e interno) y decide qué sub-skill usar en cada momento. Úsala cuando el usuario pida una auditoría SEO, pregunte "¿cómo funciona?", "¿qué pasos hay?", "¿cómo hago una auditoría?", "empecemos con la tienda X", o quiera revisar SEO, indexación, títulos, metas, datos estructurados, velocidad, LCP, CLS o INP de una tienda.
---

# Auditoría SEO de una tienda Shopify

Esta skill es el **mapa**. Cada paso tiene su propia skill con el detalle. La lista
de **qué** se revisa está en `Checklist de auditoría SEO para ecommerce.md` (raíz).

## Reglas que no se negocian

1. **SOLO LECTURA, SIEMPRE.** Nunca se escribe en la tienda: ni mutations, ni
   `--allow-mutations`, ni scopes `write_*`, ni cambios en el Admin desde el navegador.
   Lo que haya que corregir se **recomienda** en el informe interno; lo corrige una
   persona fuera de este proyecto. El hook `.claude/hooks/guard-shopify-store.sh` y
   `scripts/lib.mjs` lo bloquean; si algo choca con eso, **parar y avisar**, nunca rodearlo.
2. **Una tienda por carpeta**, la de `SHOPIFY_STORE_DOMAIN` en `.env`.
3. **El rendimiento (LCP, CLS, INP) sale de las estadísticas de Shopify**, no del
   navegador ni de PageSpeed (skill `seo-rendimiento`).
4. **Search Console queda fuera** (no hay acceso). Tampoco backlinks ni GA4.
5. **Lo que dice el código no está confirmado hasta verlo en la web real.** Los
   hallazgos del tema salen como `pendiente_verificar` hasta cruzarlos con el HTML.
6. **Dos informes**: cliente (panorámica, sin tecnicismos) e interno (técnico).
   Solo el de cliente se comparte fuera.
7. Quien use el repo puede no saber programar: explicar cada paso en lenguaje llano,
   dar los comandos listos para copiar y decir qué esperar.

## Los pasos

Cuando pregunten «¿cómo funciona?» o «¿qué pasos hay?», responder con esta lista
(resumida) y ofrecer empezar por el paso que toque. Antes, mirar el estado real:
¿`.env` tiene dominio? ¿hay ya alguna carpeta en `auditorias/`?

| Paso | Qué se hace | Quién | Skill / comando |
|---|---|---|---|
| 0 | Poner el dominio `.myshopify.com` en `.env` | Usuario | — |
| 1 | Autorizar el acceso de **solo lectura** (abre el navegador) | Usuario | `acceso-tienda` |
| 2 | Descargar todos los datos de la tienda | Claude | `node scripts/exportar-todo.mjs` |
| 3 | Analizar Admin, rendimiento y tema | Claude | `seo-admin`, `seo-rendimiento`, `seo-tema` |
| 4 | Revisar la web real (HTML, robots, sitemap) y Chrome | Claude | `seo-navegador` |
| 5 | Unir hallazgos y revisarlos | Claude | `node scripts/unir-hallazgos.mjs` |
| 6 | Generar y publicar los informes cliente e interno | Claude | `seo-informe` |

Secuencia de comandos de los pasos 2-6 (la carpeta es la de hoy si no se indica):

```bash
node scripts/exportar-todo.mjs                 # 2 · datos → auditorias/<fecha>/datos/
node scripts/analizar-admin.mjs                # 3 · productos, colecciones, páginas, blog, redirecciones, menús
node scripts/analizar-rendimiento.mjs          # 3 · LCP / CLS / INP reales (ShopifyQL)
node scripts/analizar-tema.mjs                 # 3 · código del tema publicado (leído, no tocado)
node scripts/revisar-sitemap.mjs               # 4 · robots.txt, sitemap, https/www, bots de IA
node scripts/revisar-urls.mjs                  # 4 · HTML real de una muestra de URLs
#   + revisión en Chrome (skill seo-navegador) → analisis/manual.hallazgos.json
node scripts/unir-hallazgos.mjs                # 5 · hallazgos.json + notas por área
node scripts/generar-informes.mjs              # 6 · informes/cliente.html e interno.html
```

Sin argumento, cada script usa la carpeta más reciente de `auditorias/`. Para otra:
`node scripts/analizar-admin.mjs auditorias/2026-11-27`.

`shopify store execute` lo lanzan los scripts por dentro: cada ejecución de
`exportar-todo.mjs` pide permiso una vez. Es de solo lectura por construcción.

## Estructura de una auditoría

```
auditorias/<AAAA-MM-DD>/
  datos/          exports crudos de la tienda (fuera de git: datos reales)
    _export.json  qué bloques se leyeron y cuáles fallaron (y por qué permiso)
  analisis/       <fuente>.hallazgos.json de cada script + manual.hallazgos.json
  hallazgos.json  fuente única de los dos informes
  informes/       cliente.html e interno.html (los que se publican)
```

Formato de un hallazgo y cómo escribir los manuales: `references/hallazgos.md`.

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

## Cuando algo falla

- **«Falta la tienda»** → paso 0: el usuario escribe el dominio en `.env`.
- **«SIN PERMISO (necesita read_x)»** en el export → repetir el paso 1 con la lista
  completa de scopes (skill `acceso-tienda`) y relanzar solo ese bloque:
  `node scripts/exportar-todo.mjs --solo products,collections`.
- **El hook bloquea algo** → no rodearlo. Explicar al usuario qué se intentaba.
- **ShopifyQL devuelve error de sintaxis** → la consulta está en
  `graphql/auditoria/shopifyql/`; consultar la doc del dataset antes de tocarla.
- **La tienda tiene contraseña** → `revisar-sitemap.mjs` lo detecta; sin web pública
  solo se puede hacer la parte de Admin y tema.
