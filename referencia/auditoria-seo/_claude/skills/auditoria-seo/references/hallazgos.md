# Formato de un hallazgo

Todos los scripts escriben `analisis/<fuente>.hallazgos.json` con esta forma:

```json
{ "fuente": "admin", "generado": "2026-11-27T10:00:00Z", "hallazgos": [ { ... } ] }
```

Cada hallazgo **agrupa un mismo problema** (no uno por producto: «32 productos sin meta
description», con los 32 en `recursos`).

| Campo | Valores | Para qué |
|---|---|---|
| `id` | `fuente.tipo.problema` | Único. Si el manual repite un id, gana el manual |
| `area` | `rastreo`, `arquitectura`, `on-page`, `datos-estructurados`, `rendimiento`, `movil-ux`, `fichas-producto`, `contenido`, `seguridad`, `geo` | Bloque del checklist; da la nota por área |
| `fuente` | `admin`, `tema`, `navegador`, `estadisticas`, `manual` | De dónde sale |
| `titulo` | texto técnico corto | Informe interno |
| `detalle` | texto técnico | Informe interno |
| `recomendacion` | qué hacer, concreto | Informe interno |
| `severidad` | `critica`, `alta`, `media`, `baja`, `info` | Orden y nota. `info` no resta |
| `impacto` / `esfuerzo` | `alto`, `medio`, `bajo` | Prioridad y «victorias rápidas» (impacto alto + esfuerzo bajo) |
| `arreglo` | `admin`, `tema`, `app`, `configuracion`, `externo` | Quién/dónde se corrige (fuera de este proyecto) |
| `estado` | `confirmado`, `pendiente_verificar` | Pendiente resta la mitad en la nota |
| `afectados` / `total` | números | «32 de 120» |
| `recursos` | lista de objetos `{tipo, titulo, url, ...}` | Tabla de detalle del informe interno |
| `evidencia` | texto o JSON | Fragmento de HTML, robots.txt… |
| `audiencia` | `ambos`, `interno` | `interno` = nunca sale en el informe de cliente |
| `cliente` | `{ "titulo": "...", "texto": "..." }` o `null` | Lo que lee el cliente. Sin esto el hallazgo es solo interno |

## Cómo escribir `cliente`

- Lenguaje de negocio, sin siglas ni jerga: «Categorías sin texto», no «Colecciones con
  description < 30 palabras».
- Qué pasa y por qué le importa (visibilidad, clics, ventas), en una o dos frases.
- Sin URLs, sin nombres de ficheros, sin cifras técnicas (ms, p75, selectores).
- Solo para lo que el cliente debe conocer o decidir. Lo puramente técnico va con
  `audiencia: "interno"` y `cliente: null`.

## Hallazgos manuales (revisión en Chrome)

Lo que se compruebe a mano (skill `seo-navegador`) se escribe en
`analisis/manual.hallazgos.json` con el mismo formato y `"fuente": "manual"`.
También sirve para **confirmar** un hallazgo `pendiente_verificar` de un script:
repetir su `id` con `"estado": "confirmado"` (o borrarlo del manual si resultó falso
y anotarlo con `"severidad": "info"` y el motivo en `detalle`).

## La nota

`unir-hallazgos.mjs` calcula una nota 0-100 por área: parte de 100 y resta por
hallazgo (crítica 25, alta 12, media 5, baja 2, info 0), ponderado por el % afectado
y a la mitad si está pendiente de verificar. La nota global es la media de las áreas
evaluadas. Es orientativa: sirve para comparar áreas y auditorías, no es una métrica
de Google.
