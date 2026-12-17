---
name: seo-rendimiento
description: Rendimiento real de la tienda (LCP, CLS, INP, FCP, TTFB, velocidad de carga, Core Web Vitals) sacado de las ESTADÍSTICAS DE SHOPIFY con ShopifyQL (dataset web_performance, visitas reales), no del navegador ni de PageSpeed. Úsala cuando se hable de velocidad, carga, LCP, CLS, INP, Core Web Vitals o rendimiento web de la tienda.
---

# Rendimiento desde las estadísticas de Shopify

**Regla del usuario:** el rendimiento se mide con las estadísticas de Shopify, **no**
en el navegador (ni PageSpeed, ni Lighthouse, ni DevTools). Son datos de visitas
reales, que es lo que usa Google.

## De dónde salen

Query `shopifyqlQuery` de la Admin API (permiso `read_reports`) sobre el dataset
`web_performance`:
https://shopify.dev/docs/api/shopifyql/latest/schemas/sessions_and_behavior/web_performance

Es la parte `velocidad` de la foto: `node scripts/foto.mjs --partes velocidad` (o
`--solo rendimiento` para repetir solo este conjunto). La casilla Velocidad produce su análisis
(`rendimiento.hallazgos.json`) por sí sola, sin marcar SEO; con SEO pero sin Velocidad, el área de
rendimiento sale como «sin datos» (parte no marcada). Las consultas están en
`graphql/foto/shopifyql/` (una por fichero; las líneas con `#` se quitan antes de enviarlas) y
se lanzan con `graphql/foto/rendimiento.shopifyql.graphql`. La salida queda en
`foto/datos/rendimiento/rendimiento-<nombre>.json`.

| Fichero | Qué responde |
|---|---|
| `01-resumen-30d` | p75 de LCP, CLS, INP, FCP, TTFB y visitas buenas/mejorables/malas |
| `02-por-tipo-y-dispositivo` | lo mismo por tipo de página (Product, Collection…) y Mobile/Desktop |
| `03/04/05-peores-urls-*` | las 25 URLs con peor LCP, CLS o INP (> 10 cargas) |
| `06/07/08-elementos-*` | **qué elemento** causa el LCP, el CLS o el INP lento (selector) |
| `09-tendencia-diaria` | evolución diaria de 30 días |

Métricas útiles del dataset: `lcp_p75_ms`, `p75_cls`, `inp_p75_ms`, `fcp_p75_ms`,
`ttfb_p75_ms`, `*_good_view_count` / `*_okay_view_count` / `*_poor_view_count`,
`page_loads`. Dimensiones: `page_type`, `page_path`, `device_type`, `browser_family`,
`largest_contentful_paint_target`, `cumulative_layout_shift_target`,
`interaction_to_next_paint_target`, `day`.

Orden de cláusulas que funciona (sacado de los ejemplos oficiales):
`FROM … SHOW … GROUP BY … HAVING … SINCE … UNTIL … ORDER BY … LIMIT …`
(o `TIMESERIES day` en lugar de `GROUP BY`).

## Analizar

```bash
node scripts/diagnostico.mjs analizar   # → analisis/rendimiento.hallazgos.json + rendimiento.resumen.json
```

Umbrales de Google (p75): LCP ≤ 2,5 s bueno / > 4 s malo · CLS ≤ 0,1 / > 0,25 ·
INP ≤ 200 ms / > 500 ms · TTFB > 0,8 s se marca.

Al interpretar, cruzar con el tema (skill `seo-tema`): el selector de
`elementos-lcp` suele señalar una imagen con `loading="lazy"` o sin
`fetchpriority="high"`; el de `elementos-cls`, imágenes sin dimensiones o bloques
de apps; el de `elementos-inp`, scripts de apps.

## Si no hay datos

- `sin_permiso (read_reports)` en `foto/datos/_meta.json`: repetir la autorización incluyendo
  `read_reports` (`node scripts/foto.mjs --partes … --scopes`) y relanzar `--solo rendimiento`.
- La doc indica que `shopifyqlQuery` exige además acceso de nivel 2 a datos protegidos
  de clientes. Si la API lo rechaza aunque el permiso esté concedido, no hay forma de
  forzarlo desde aquí: anotarlo en el informe interno y **pedir al usuario una captura de
  Admin → Analíticas → Informes → Rendimiento web** (o exportar ese informe) para
  completar la sección a mano en `diagnosticos/<fecha>/analisis/manual.hallazgos.json`
  (formato en `../diagnostico/references/hallazgos.md`, `"fuente": "manual"`,
  `"area": "rendimiento"`, y **id que empiece por `rendimiento.`**, p. ej. `rendimiento.lcp`: solo esos
  cuentan como medición para dar nota a la velocidad). `analizar` conserva ese fichero al rehacerse.
- Tienda con poco tráfico: las consultas filtran `page_loads > 10`; si sale vacío,
  decirlo en el informe en vez de inventar conclusiones.
- Si tampoco hay captura, el bloque sale como «sin datos» y el diagnóstico cuenta como completo.
