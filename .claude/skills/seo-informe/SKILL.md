---
name: seo-informe
description: Paso 8 del diagnóstico. Une los hallazgos, los revisa y genera los DOS informes como artifacts: uno para el CLIENTE (panorámica, sin tecnicismos) y otro INTERNO (técnico, para el equipo que corrige). Úsala cuando haya que sacar, generar, publicar, revisar o explicar el informe o el resultado del diagnóstico o de la auditoría SEO.
---

# Los informes: cliente e interno

Un solo origen (`hallazgos.json`) y dos lecturas:

| | Informe cliente | Informe interno |
|---|---|---|
| Para | El dueño de la tienda | El equipo que hará las correcciones |
| Tono | Negocio: qué pasa y por qué importa | Técnico: qué, dónde, cómo |
| Contiene | Nota global, «Lo más importante» (máx. 8), respuestas a preguntas expresas del cliente, nota por área, velocidad con semáforo, lo que está bien, alcance | Todo lo anterior + victorias rápidas, rendimiento por tipo de página, **todos** los hallazgos filtrables con URLs, ficheros, evidencias y recomendaciones |
| No contiene | URLs, ficheros, selectores, cifras técnicas, recomendaciones de código | — |
| Se comparte | Sí, con el cliente | **No** sale del equipo |

El HTML de cliente se genera con un subconjunto de datos: lo interno **no está
dentro**, ni oculto. Por eso son dos artifacts distintos y nunca uno con pestañas.

## Pasos

```bash
node scripts/diagnostico.mjs unir [--fecha AAAA-MM-DD]       # → hallazgos.json (notas por área, prioridades cliente)
node scripts/diagnostico.mjs informes [--fecha AAAA-MM-DD]   # → informes/cliente.html e informes/interno.html
node scripts/diagnostico.mjs ficha [--fecha AAAA-MM-DD]      # → informes/ficha.html (solo con la parte resumen)
```

(`node scripts/diagnostico.mjs todo` hace analizar + unir + informes + ficha; **cuidado**: `analizar`
borra `hallazgos.json` e `informes/` de esa fecha y los rehace.) La carpeta es
`diagnosticos/<fecha>/` (hoy por defecto).

**Respuestas expresas del cliente (R19).** Los hallazgos `info` no entran en las 8
prioridades, pero los de la lista `RESPUESTAS_CLIENTE` (en
`scripts/diagnostico/unir-hallazgos.mjs`; hoy solo `web.login.metodos`) salen en el informe de
cliente después de ellas. Se amplía añadiendo una línea a esa lista.

Antes de publicar, **revisar** `hallazgos.json` (esto lo hace Claude, no un script):
1. Las prioridades de cliente (`cliente.prioridades`) tienen sentido para el negocio y
   no hay dos que digan lo mismo. Si no, ajustar el `cliente` de los hallazgos en el
   script o en `manual.hallazgos.json` y regenerar.
2. Ningún texto de cliente lleva jerga (LCP, canonical, schema, p75, handle…).
3. Lo `pendiente_verificar` importante se ha intentado verificar (skill `seo-navegador`).
4. Si faltan bloques (`meta.sinDatos`), el informe interno lo dice; decidir si merece
   repetir la descarga (`node scripts/foto.mjs --solo <conjunto>`) antes de publicar.
5. **Mirarlos pintados**, también en móvil. Los tests ejecutan el JavaScript de las plantillas,
   pero no ven el diseño. Lanzar en segundo plano `node scripts/ver.mjs` (sirve
   `diagnosticos/<fecha>/informes/` en `http://127.0.0.1:8765/`, solo lectura), abrir en Chrome el
   índice y `/movil/<informe>.html` (marco de 390 px: no hace falta estrechar la ventana, que a
   menudo no se deja), mirar la consola y **parar el servidor** al terminar. Chrome no abre
   ficheros `file://` desde la extensión: no intentarlo.

## Publicar como artifacts

Publicar cada fichero HTML como un artifact **con la herramienta de artifacts de Claude que
haya disponible** (publicar un fichero o una página HTML; antes, leer su guía de uso si la
herramienta la tiene). No depende de un nombre de herramienta concreto. Si en esta sesión no hay
ninguna, decirlo y entregar las rutas de los ficheros.

Orden y descripciones:

- `diagnosticos/<fecha>/informes/interno.html` → descripción: «Informe técnico interno del
  diagnóstico SEO de <tienda>».
- `diagnosticos/<fecha>/informes/ficha.html` (si existe) → título «<tienda> · Ficha de la tienda»,
  descripción: «La tienda <tienda> de un vistazo: tema, apps, mercados, cifras y menús». Es
  **interna**, como el informe técnico.
- `diagnosticos/<fecha>/informes/cliente.html` → descripción: «Resumen del diagnóstico SEO
  de <tienda> para el cliente».

Los artifacts nacen **privados**. Recordar al usuario que el de cliente hay que
compartirlo desde el menú Compartir del propio artifact, y que el interno no se comparte
fuera. Para actualizar tras regenerar: volver a publicar **el mismo fichero** como nueva versión
del mismo artifact (mantiene la URL). Si es otra sesión, partir de la URL o el identificador del
artifact existente.

Al entregar, dar las URLs (dos, o tres con la ficha) y un resumen en 3-5 líneas: nota global, las 3
prioridades principales y qué quedó sin datos.

## Diseño

La plantilla es `plantillas/informe.html` (una sola para los dos modos; el script
rellena `__TITULO__` y `__DATOS__`). Cambios de diseño se hacen ahí, una vez, y valen
para todos los diagnósticos futuros. **No hay botón móvil/escritorio**: se descartó.
La ficha tiene su propia plantilla, `plantillas/ficha.html`, con la misma línea visual.

## Comparar dos diagnósticos

Abrir los dos `hallazgos.json` de la misma tienda (`diagnosticos/<fecha-a>/` y
`diagnosticos/<fecha-b>/`), comparar la nota global y la de cada área y los ids que aparecen o
desaparecen, y comentarlo en la entrega.
