# Evidencia de las reglas de la skill `metacampos`

Cada afirmación de `SKILL.md` con su fuente. Comprobado el **2026-08-27** contra la API
version **2026-07**. Si cambias `SHOPIFY_API_VERSION`, vuelve a comprobarlo.

## Reemplazo total vs. patch

**`MetaobjectUpdateInput.values`** — reemplazo total:

> `values` JSON — The field values for the metaobject as a JSON object, keyed by field
> definition key. **This is a full replacement — omitted keys are cleared on an existing
> record.** Cannot be used in conjunction with `fields`.

https://shopify.dev/docs/api/admin-graphql/2026-07/input-objects/MetaobjectUpdateInput

**`MetaobjectUpdateInput.fields`** — patch parcial:

> Use the `fields` input to patch a single field. **Fields you don't list keep their
> existing values** — in this example the author metaobject's `first_published` survives
> the update of `full_name`.

https://shopify.dev/docs/api/admin-graphql/2026-07/mutations/metaobjectUpdate

**`productSet`** — borra los metacampos omitidos:

> The behavior of productSet depends on the type of field it's modifying: **For list
> fields:** Creates new entries, updates existing entries, and **deletes existing entries
> that aren't included in the mutation's input. Common examples of list fields include
> collections, metafields, and variants.** For all other field types: Updates only the
> included fields.

https://shopify.dev/docs/api/admin-graphql/2026-07/payloads/ProductSetPayload

## `metafieldsSet` no borra lo que no listas

La documentación no lo dice de forma explícita, así que se comprobó **empíricamente sobre
una tienda real de un proyecto anterior**: se escribió `custom.autor` en los 68 artículos del blog
`news` con `metafieldsSet` y después se releyeron todos los metacampos de cada artículo.
Los demás conservaron su `updatedAt` original:

    un-articulo-del-blog
        custom.faq_pregunta_1     2026-08-26T10:10:40Z   <- intacto
        custom.faq_respuesta_1    2026-08-26T10:10:40Z   <- intacto
        global.title_tag          2026-08-26T10:12:14Z   <- intacto
        custom.autor              2026-08-27T15:01:52Z   <- la escritura

13 metacampos en ese artículo, solo se movió el escrito. `metafieldsSet` es un upsert por
`(ownerId, namespace, key)`.

Query usada: `graphql/articles-metafields-all.graphql`.

## Límites, atomicidad y compare-and-set

> Requires the same access level needed to mutate the owner resource. (…) **Allows a
> maximum of 25 metafields to be set at a time, with a maximum total request payload size
> of 10MB. This operation is atomic, meaning no changes are persisted if an error is
> encountered.** As of 2024-07, this operation supports compare-and-set functionality (…)
> If `compareDigest` is set for any metafield, the mutation will only set that metafield
> if the persisted metafield value matches the digest used on `compareDigest`. If the
> metafield doesn't exist yet, but you want to guarantee that the operation will run in a
> safe manner, **set `compareDigest` to null**. (…) You can opt out of write guarantees by
> not sending `compareDigest`.

https://shopify.dev/docs/api/admin-graphql/2026-07/mutations/metafieldsSet

## Ficheros de referencia en este repo

Salieron del trabajo real que originó esta skill (rellenar `custom.autor` en 68 artículos
y regenerar los `listado_de_articulos` de los dos autores):

| Fichero | Para qué |
|---|---|
| `graphql/metafield-definitions-article.graphql` | definiciones de metacampo de un owner: tipo y `validations` |
| `graphql/metaobject-definitions-list.graphql` | tipos de metaobjeto y sus campos |
| `graphql/metaobjects-autores.graphql` | entradas de un tipo de metaobjeto con todos sus campos |
| `graphql/articles-autor-audit.graphql` | auditoría: campo nativo vs. metacampo, para cruzar antes de escribir |
| `graphql/articles-metafields-all.graphql` | todos los metacampos de un recurso — comprobar qué sobrevive a una escritura |
| `graphql/metafields-set-autor.graphql` | patrón de `metafieldsSet` en lotes de 25 |
| `graphql/metaobject-update-listado.graphql` | patrón de `metaobjectUpdate` con `fields` (nunca `values`) |

## El caso real que originó la skill

Tres fuentes decían cosas distintas sobre el mismo dato (el autor de cada artículo):
el campo nativo `article.author.name`, el metacampo `custom.autor` y el campo
`listado_de_articulos` de cada metaobjeto de autor. De los 9 artículos listados en los
metaobjetos, **5 contradecían** al campo `author`, y 2 artículos tenían el metacampo
apuntando al autor equivocado.

Se paró, se le presentaron las discrepancias al usuario y **él decidió** que `author`
mandaba. Esa decisión no era de Claude.
