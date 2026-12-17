---
name: seo-informe
description: Paso 5-6 de la auditoría SEO. Une los hallazgos, los revisa y genera los DOS informes como artifacts: uno para el CLIENTE (panorámica, sin tecnicismos) y otro INTERNO (técnico, para el equipo que corrige). Úsala cuando haya que sacar, generar, publicar, revisar o explicar el informe o el resultado de la auditoría.
---

# Los informes: cliente e interno

Un solo origen (`hallazgos.json`) y dos lecturas:

| | Informe cliente | Informe interno |
|---|---|---|
| Para | El dueño de la tienda | El equipo que hará las correcciones |
| Tono | Negocio: qué pasa y por qué importa | Técnico: qué, dónde, cómo |
| Contiene | Nota global, «Lo más importante» (máx. 8), nota por área, velocidad con semáforo, lo que está bien, alcance | Todo lo anterior + victorias rápidas, rendimiento por tipo de página, **todos** los hallazgos filtrables con URLs, ficheros, evidencias y recomendaciones |
| No contiene | URLs, ficheros, selectores, cifras técnicas, recomendaciones de código | — |
| Se comparte | Sí, con el cliente | **No** sale del equipo |

El HTML de cliente se genera con un subconjunto de datos: lo interno **no está
dentro**, ni oculto. Por eso son dos artifacts distintos y nunca uno con pestañas.

## Pasos

```bash
node scripts/unir-hallazgos.mjs      # → hallazgos.json (notas por área, prioridades cliente)
node scripts/generar-informes.mjs    # → informes/cliente.html e informes/interno.html
```

Antes de publicar, **revisar** `hallazgos.json` (esto lo hace Claude, no un script):
1. Las prioridades de cliente (`cliente.prioridades`) tienen sentido para el negocio y
   no hay dos que digan lo mismo. Si no, ajustar el `cliente` de los hallazgos en el
   script o en `manual.hallazgos.json` y regenerar.
2. Ningún texto de cliente lleva jerga (LCP, canonical, schema, p75, handle…).
3. Lo `pendiente_verificar` importante se ha intentado verificar (skill `seo-navegador`).
4. Si faltan bloques (`meta.sinDatos`), el informe interno lo dice; decidir si merece
   repetir el export antes de publicar.

## Publicar como artifacts

Usar la herramienta Artifact (`publish`) con cada fichero, en este orden:

- `auditorias/<fecha>/informes/interno.html` → descripción: «Informe técnico interno de
  la auditoría SEO de <tienda>».
- `auditorias/<fecha>/informes/cliente.html` → descripción: «Resumen de la auditoría SEO
  de <tienda> para el cliente».

Los artifacts nacen **privados**. Recordar al usuario que el de cliente hay que
compartirlo desde el menú Compartir del propio artifact, y que el interno no se comparte
fuera. Para actualizar tras regenerar: volver a publicar **el mismo fichero** (mantiene
la URL). Si es otra sesión, pasar la URL del artifact como `url`.

Al entregar, dar las dos URLs y un resumen en 3-5 líneas: nota global, las 3
prioridades principales y qué quedó sin datos.

## Diseño

La plantilla es `plantillas/informe.html` (una sola para los dos modos; el script
rellena `__TITULO__` y `__DATOS__`). Cambios de diseño se hacen ahí, una vez, y valen
para todas las auditorías futuras. Comparar dos auditorías de la misma tienda: abrir
los dos `hallazgos.json` (nota global y por área) y comentarlo en la entrega.
