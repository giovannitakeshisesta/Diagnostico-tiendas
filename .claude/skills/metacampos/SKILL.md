---
name: metacampos
description: Reglas de seguridad para leer y escribir metacampos (metafields) y metaobjetos (metaobjects) en la Admin API. Evita el fallo más caro de esta API — que ciertas mutations BORRAN lo que no listas — y fija el procedimiento de leer-respaldar-validar-escribir-verificar. Úsala siempre que se vaya a crear, rellenar, actualizar, sobrescribir o borrar un metacampo o un metaobjeto, o cuando aparezcan metafieldsSet, metaobjectUpdate, metaobjectUpsert, productSet, listados list.*, definiciones de metacampo, namespaces o compareDigest.
---

# Metacampos y metaobjetos: escribir sin destruir

Escribir un metacampo parece inocuo y no lo es. Varias mutations de la Admin API tratan
los campos que **no** mencionas como «hay que borrarlos». Esta skill existe para que eso
no vuelva a pasar.

## 1. Cuándo usar esta skill

Siempre que la tarea toque metacampos o metaobjetos: rellenarlos en lote, corregirlos,
migrarlos, sincronizarlos con otra fuente, añadir un elemento a un listado, o limpiarlos.
También al elegir qué mutation usar, aunque el cambio parezca de un solo campo.

## 2. La regla que más daño hace: reemplazo total vs. patch

Dos mutations con nombre parecido hacen cosas opuestas con lo que **no** aparece en tu
input. Comprobar SIEMPRE en qué columna cae la que vas a usar:

| Mutation / input | Lo que NO listas |
|---|---|
| `metafieldsSet` | **intacto** ✅ — upsert por `(ownerId, namespace, key)` |
| `metaobjectUpdate` con `fields: [{key, value}]` | **intacto** ✅ — patch parcial |
| `productUpdate`, `articleUpdate` y demás `*Update` | **intacto** ✅ |
| `metaobjectUpdate` con `values: {…}` | **BORRADO** ⚠️ «omitted keys are cleared» |
| `productSet` | **metacampos BORRADOS** ⚠️ los trata como *list field* |

`values` y `fields` son mutuamente excluyentes en `MetaobjectUpdateInput`. **En este
proyecto se usa `fields`.** `values` solo si el objetivo explícito es dejar el metaobjeto
exactamente con las claves que mandas, y avisando antes al usuario.

De la doc de `productSet`: *«For list fields: creates new entries, updates existing
entries, and **deletes existing entries that aren't included** in the mutation's input.
Common examples of list fields include collections, **metafields**, and variants.»*
Traducido: mandar un solo metacampo a `productSet` borra todos los demás del producto.

## 3. La regla universal: no existe «añadir»

Un metacampo guarda **un único `value` escalar**. Toda escritura reemplaza el valor
entero — y en los tipos `list.*` (`list.article_reference`, `list.single_line_text_field`…)
eso significa **la lista completa**. No hay operación de append.

Por tanto, para tocar un `list.*`:

1. **Leer** el valor actual.
2. Reconstruir la lista entera en local (los que había + los cambios).
3. Escribir la lista completa.

Saltarse el paso 1 y mandar solo los elementos nuevos **borra todos los anteriores**.

## 4. Procedimiento obligatorio para cualquier escritura

1. **Leer el estado actual** de lo que vas a tocar, incluidos los campos que NO vas a
   modificar. Sin esto no sabes qué estás a punto de perder.
2. **Backup a `backups/`** con fecha (`<recurso>-antes-<fecha>.json`). Es lo que permite
   revertir. Guarda la lectura completa, no solo el campo objetivo.
3. **Auditar antes de un lote**: contar cuántos se van a tocar, cuántos ya tienen valor y
   si alguno discrepa. **Sobrescribir un valor existente se confirma con el usuario**
   (CLAUDE.md 2.4) — no se decide por cuenta propia.
4. **Validar la mutation** con `scripts/validate.mjs` de la skill `shopify-admin` del plugin. Además de cazar
   campos inventados, devuelve la línea `Required scopes:` de esa operación.
5. **Escribir** con `--allow-mutations`, en lotes, diciendo antes contra qué tienda.
6. **Revisar `userErrors` en cada lote.** HTTP 200 no significa que se haya escrito nada.
7. **Verificar releyendo desde la tienda**, no fiándose de la respuesta de la mutation:
   que el objetivo esté bien **y que los campos vecinos sigan intactos**.

## 5. Detalles operativos verificados

- **`metafieldsSet`: máximo 25 metacampos por llamada**, payload ≤ 10MB. Partir en lotes.
- **Es atómica**: si un elemento del lote falla, no se persiste ninguno. Un lote fallido
  no deja escrituras a medias.
- **Scopes**: los *valores* de metacampo no tienen scope propio, heredan el del recurso
  propietario (`ARTICLE`/`BLOG` → `read_content,write_content`; `PRODUCT` →
  `read_products,write_products`). Los **metaobjetos** sí tienen el suyo:
  `read_metaobjects` / `write_metaobjects`. Ver la skill `acceso-tienda`.
- **`compareDigest` (compare-and-set)**: lee `compareDigest` del metacampo y mándalo al
  escribir; si alguien lo cambió entre medias, la mutation falla en vez de pisarlo. Con
  `compareDigest: null` exiges que el metacampo aún no exista. Recomendable en lotes
  largos sobre contenido que también editan personas en el admin.
- **`type` debe coincidir con la definición** (`namespace` + `key` + `type`). Si no
  coincide, la escritura falla o crea algo incoherente.
- **Referencias**: en `metaobject_reference` y `list.*_reference` el `value` es el GID (o
  un JSON array de GIDs). La definición puede restringir el tipo destino — mirar
  `validations` (p. ej. `metaobject_definition_id`) antes de escribir.
- **Borrar** un metacampo es `metafieldsDelete`. No asumas que escribir un valor vacío lo
  elimina: si hace falta borrar, confírmalo y compruébalo releyendo.

## 6. Trampas parecidas que ya han mordido

- **Varias fuentes de verdad que se contradicen.** Un mismo dato puede vivir en un campo
  nativo, en un metacampo y en un listado de un metaobjeto, y no coincidir. Antes de
  rellenar en lote: cruzarlas, contar las discrepancias y **preguntar al usuario cuál
  manda**. No elegir por cuenta propia.
- **Relaciones que no son bidireccionales.** Poner `custom.autor` en un artículo no
  actualiza el `list.article_reference` del autor, ni al revés. Si el modelo tiene los dos
  lados, hay que escribir los dos, y decírselo al usuario.
- **El orden de un `list.*` se conserva y se ve en la tienda.** Al reconstruir una lista,
  elegir el orden a conciencia y decir cuál se ha usado.
- **`namespace` equivocado** (`custom` vs `$app` vs otro) crea un metacampo paralelo que
  no aparece donde el usuario lo busca. Confirmar el namespace de la definición leyendo,
  no de memoria.

## 7. Qué no hacer

- No usar `values` en `metaobjectUpdate` ni `productSet` con metacampos sin haber
  avisado de que borran lo omitido y sin backup previo.
- No mandar solo los elementos nuevos de un `list.*`.
- No escribir sin haber leído antes el estado actual.
- No inventar nombres de campos, tipos o enums: validar con `validate.mjs` (skill `shopify-admin`)
  y citar la URL de shopify.dev en la que te basas (CLAUDE.md 2.5).

Evidencia y URLs de la documentación: [references/verificado.md](references/verificado.md).
