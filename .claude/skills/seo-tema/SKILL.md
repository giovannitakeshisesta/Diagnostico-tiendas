---
name: seo-tema
description: Revisión del código del tema publicado de la tienda Shopify, LEÍDO por la Admin API (read_themes) sin modificarlo nunca. Busca etiquetas del head (title, canonical, meta, viewport), noindex, robots.txt.liquid, JSON-LD duplicado, H1 en la cabecera, lazy-loading en la imagen principal, scripts bloqueantes o de terceros, apps embebidas y fuentes. Úsala para localizar en el código la causa de un problema visto en la web real o en las estadísticas.
---

# Código del tema (solo lectura)

El tema **se lee, no se toca**: ni `shopify theme *`, ni mutations de tema, ni
`write_themes` (lo bloquea el hook; CLAUDE.md 2.3). Las correcciones se apuntan en el informe
interno con el fichero y el cambio propuesto; las hace el equipo en el proyecto del tema.

## Cómo se lee

La parte `tema` de la foto (`node scripts/foto.mjs --partes seo,tema`, o `--solo tema`)
descarga el tema con rol MAIN y sus ficheros con estos patrones: `layout/*`, `templates/*`,
`templates/customers/*`, `sections/*`, `snippets/*`, `blocks/*`, `config/settings_data.json`,
`config/settings_schema.json`. Los assets (CSS/JS) no se bajan. Quedan en `foto/tema/`
(más el listado completo en `foto/tema/_ficheros.json`). `read_themes` es el único permiso.

Al analizar, `scripts/diagnostico.mjs analizar` los reúne en
`diagnosticos/<fecha>/datos/theme-files.json` con la forma que esperan las comprobaciones.

Para leer un fichero concreto que no esté (máx. 50 patrones, admite `*`) hay que ampliar los
patrones de `graphql/foto-tema/` / `scripts/lib/theme.mjs` y relanzar `--solo tema`; no se
lanzan queries sueltas fuera de los scripts.

## Analizar

```bash
node scripts/diagnostico.mjs analizar    # → analisis/tema.hallazgos.json + tema.inventario.json
```

Comprueba: etiquetas básicas del `<head>` (y snippets que renderiza), dónde se aplica
`noindex`, `templates/robots.txt.liquid`, fuentes de JSON-LD (a mano y `| structured_data`),
`<h1>` en la cabecera, `<img>` sin width/height, `loading="lazy"` en secciones hero o de
producto, scripts del `<head>` sin `defer`/`async`, dominios de terceros escritos a mano,
**app embeds activos** en `settings_data.json` y `font_face` sin `font_display`.

Todo sale como `pendiente_verificar`: el código no garantiza lo que se renderiza
(condiciones Liquid, apps, JS). Se confirma con los hallazgos de URLs (`urls.hallazgos.json`)
o en Chrome (`seo-navegador`).

## Buscar la causa de algo visto fuera

Con `foto/tema/` se puede buscar cualquier cosa sin descargar nada más, por ejemplo para el
selector que da `rendimiento-elementos-lcp`:

```bash
grep -rl "product__media" foto/tema/ diagnosticos/<fecha>/datos/theme-files.json
```

En el informe interno, cada hallazgo de tema lleva el fichero en `recursos` y la
recomendación concreta (qué cambiar y dónde).
