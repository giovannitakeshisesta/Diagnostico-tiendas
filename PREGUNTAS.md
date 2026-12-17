# Preguntas sobre la tienda (bandeja de entrada)

Lista sin ordenar de lo que queremos saber de una tienda Shopify ya creada.
Se apunta todo aquí tal cual surge; más adelante se agrupa y se convierte en
queries de `graphql/`.

Objetivo de la plantilla: conectarla a cualquier tienda, sacar información
(solo lectura) y poder responder dudas al momento.

---

## Productos
- ¿Cuántos productos hay?
- ¿Cómo están categorizados? (categoría, tipo de producto, etiquetas, proveedor…)
- ¿En qué colecciones está cada producto?

## Metacampos de producto
- ¿Qué metacampos de producto hay?
- ¿Dónde se utilizan?

## Plantillas de producto
- ¿Cuántas plantillas de producto hay?
- ¿Por qué hay tantas plantillas?

## Colecciones
- ¿Cuántas colecciones hay?

---

## Notas técnicas
- Estas preguntas se responden con la **foto de la tienda** (skill `ficha-tienda`,
  `node scripts/foto.mjs`): resumen en `foto/RESUMEN.md`.
- Decidido: la foto **lee el tema** (`read_themes`, solo lectura) para contar
  plantillas y ver dónde se usan los metacampos. Modificarlo sigue prohibido.
- Pregunta nueva sin respuesta en la foto → añadir un `.graphql` en `graphql/foto/`.
