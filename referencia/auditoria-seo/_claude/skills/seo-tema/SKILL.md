---
name: seo-tema
description: Revisión del código del tema publicado de la tienda Shopify, LEÍDO por la Admin API (read_themes) sin modificarlo nunca. Busca etiquetas del head (title, canonical, meta, viewport), noindex, robots.txt.liquid, JSON-LD duplicado, H1 en la cabecera, lazy-loading en la imagen principal, scripts bloqueantes o de terceros, apps embebidas y fuentes. Úsala para localizar en el código la causa de un problema visto en la web real o en las estadísticas.
---

# Código del tema (solo lectura)

El tema **se lee, no se toca**: ni `shopify theme *`, ni mutations de tema, ni
`write_themes` (lo bloquea el hook). Las correcciones se apuntan en el informe interno
con el fichero y el cambio propuesto; las hace el equipo en el proyecto del tema.

## Cómo se lee

`exportar-todo.mjs` descarga el tema con rol MAIN (`theme-main.graphql`) y sus
ficheros (`theme-files.graphql`) con estos patrones: `layout/*`, `templates/*`,
`templates/customers/*`, `sections/*`, `snippets/*`, `blocks/*`,
`config/settings_data.json`, `config/settings_schema.json`. Los assets (CSS/JS) no se
bajan. Todo queda en `datos/theme-files.json`.

Para leer un fichero concreto que no esté (máx. 50 patrones, admite `*`):

```bash
node scripts/exportar.mjs graphql/auditoria/theme-files.graphql auditorias/<fecha>/datos/tema-extra.json \
  --vars '{"id":"<id de datos/theme-main.json>","filenames":["assets/base.css"]}'
```

## Analizar

```bash
node scripts/analizar-tema.mjs   # → analisis/tema.hallazgos.json + tema.inventario.json
```

Comprueba: etiquetas básicas del `<head>` (y snippets que renderiza), dónde se aplica
`noindex`, `templates/robots.txt.liquid`, fuentes de JSON-LD (a mano y `| structured_data`),
`<h1>` en la cabecera, `<img>` sin width/height, `loading="lazy"` en secciones hero o de
producto, scripts del `<head>` sin `defer`/`async`, dominios de terceros escritos a mano,
**app embeds activos** en `settings_data.json` y `font_face` sin `font_display`.

Todo sale como `pendiente_verificar`: el código no garantiza lo que se renderiza
(condiciones Liquid, apps, JS). Se confirma con `revisar-urls.mjs` o en Chrome.

## Buscar la causa de algo visto fuera

Con `datos/theme-files.json` se puede buscar cualquier cosa sin descargar nada más,
por ejemplo para el selector que da `rendimiento-elementos-lcp`:

```bash
node -e "const t=require('./auditorias/<fecha>/datos/theme-files.json');for(const f of t.data.theme.files.nodes){const c=f.body?.content||'';if(c.includes('product__media'))console.log(f.filename)}"
```

En el informe interno, cada hallazgo de tema lleva el fichero en `recursos` y la
recomendación concreta (qué cambiar y dónde).
