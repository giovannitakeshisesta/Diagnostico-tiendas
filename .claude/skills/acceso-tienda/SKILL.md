---
name: acceso-tienda
description: Da en un solo mensaje el comando listo para autenticarse contra la tienda Shopify del proyecto, con el dominio de .env y los scopes que hacen falta para lo que el usuario quiera tocar (contenido, productos, pedidos, clientes, descuentos, metacampos, metaobjetos, traducciones…). Úsala cuando el usuario pida "el comando para entrar/acceder/conectarme a la tienda", hable de autenticación, login, auth, permisos o scopes, o describa qué recurso quiere leer o modificar y necesite el acceso antes.
---

# Acceso a la tienda

Objetivo: responder **en un solo mensaje y sin buscar en la documentación**, con el
comando exacto que el usuario tiene que pegar en su terminal. Esta plantilla se duplica
para cada tienda, así que el arranque tiene que ser inmediato.

La tabla de la sección 3 cubre **todos** los scopes de la Admin API: el flujo es el mismo
tanto si la tarea son blogs como si son productos, pedidos o traducciones.

## 1. El dominio sale de `.env`, nunca de la memoria

```bash
grep -E '^SHOPIFY_STORE_DOMAIN=' .env
```

- **Con valor** → ese dominio va **literal** en el comando que se le entrega al usuario
  (acaba de leerse de `.env`, es el único permitido). En ficheros y scripts del repo se
  sigue usando `$SHOPIFY_STORE_DOMAIN`, nunca el literal.
- **Vacío** (caso normal en una copia recién hecha de la plantilla) → **parar y pedirlo**.
  Decirle que lo rellene él a mano y darle la línea exacta a escribir en `.env`:

  ```
  SHOPIFY_STORE_DOMAIN=<tienda>.myshopify.com
  ```

  No adivinar el dominio, no sacarlo de la lista de tiendas del CLI, no continuar con un
  placeholder: mientras `.env` esté vacío el hook bloquea todo igualmente.

Nunca imprimir el `.env` entero en pantalla.

## 2. Cómo se eligen los scopes

Cuatro reglas, en este orden:

1. **Solo cuentan los scopes «authenticated»** (Admin API). Las otras dos familias de la
   documentación —`unauthenticated_*` (Storefront API) y `customer_*` (Customer Account
   API)— **no valen aquí**: `shopify store auth` y `shopify store execute` hablan con la
   Admin API. Si la tarea necesita una de esas otras APIs, **parar y preguntar**.
2. **Un scope por recurso, no por tarea.** Se listan los recursos que la tarea va a tocar
   y se traduce cada uno con la tabla de la sección 3.
3. **Leer → `read_x`. Escribir → `read_x,write_x`.** Según la documentación `write_x` ya
   incluye la lectura, pero se entregan los dos porque deja explícito lo que se está
   pidiendo y es lo que usan los ejemplos oficiales. Nunca pedir `write_*` para una tarea
   que solo lee.
4. **Mínimo imprescindible.** Nada de scopes «por si acaso». Si más adelante hace falta
   otro, se repite el paso 2 de la sección 4 con la lista ampliada: es idempotente y no
   rompe nada.

## 3. Tabla de scopes de la Admin API

Fuente: [access scopes](https://shopify.dev/docs/api/usage/access-scopes) (sección
*Authenticated access scopes*). Lo marcado con 🔒 necesita **aprobación previa de Shopify**
además del scope: si el usuario lo pide, avisar antes de entregar el comando.

**Contenido y tienda online**

| Lo que quiere hacer el usuario | Scopes |
|---|---|
| Blogs, artículos, comentarios, páginas | `read_content`, `write_content` |
| Solo leer páginas de la tienda | `read_online_store_pages` |
| Redirecciones y navegación (`UrlRedirect`) | `read_online_store_navigation`, `write_online_store_navigation` |
| Temas (`OnlineStoreTheme`) | `read_themes` (solo lectura: **`write_themes` prohibido**, CLAUDE.md 2.3) |
| Script tags | `read_script_tags`, `write_script_tags` |
| Ficheros e imágenes (`GenericFile`) | `read_files`, `write_files` |
| Políticas legales (`ShopPolicy`) | `read_legal_policies` |
| App proxies | `write_app_proxy` |

**Catálogo e inventario**

| Lo que quiere hacer el usuario | Scopes |
|---|---|
| Productos, variantes, colecciones | `read_products`, `write_products` |
| Planes de venta / suscripción dentro de productos | además `read_purchase_options` / `write_purchase_options` |
| Niveles y artículos de inventario | `read_inventory`, `write_inventory` |
| Envíos de inventario | `read_inventory_shipments`, `write_inventory_shipments` |
| Recepción de envíos de inventario | `read_inventory_shipments_received_items`, `write_inventory_shipments_received_items` |
| Traslados de inventario | `read_inventory_transfers`, `write_inventory_transfers` |
| Localizaciones | `read_locations`, `write_locations` |

**Pedidos**

| Lo que quiere hacer el usuario | Scopes |
|---|---|
| Pedidos, transacciones, checkouts abandonados, fulfillments | `read_orders`, `write_orders` |
| Pedidos de más de 60 días de antigüedad | 🔒 `read_all_orders` (además de `read_orders`/`write_orders`) |
| Borradores de pedido | `read_draft_orders`, `write_draft_orders` |
| Ediciones de pedido | `read_order_edits`, `write_order_edits` |
| Devoluciones | `read_returns`, `write_returns` |
| Servicios de fulfillment | `read_fulfillments`, `write_fulfillments` |
| Fulfillment orders (según quién las gestione) | `read_assigned_fulfillment_orders`, `write_assigned_fulfillment_orders`, `read_merchant_managed_fulfillment_orders`, `write_merchant_managed_fulfillment_orders`, `read_third_party_fulfillment_orders`, `write_third_party_fulfillment_orders`, `read_marketplace_fulfillment_orders` |
| Transportistas y tarifas de envío | `read_shipping`, `write_shipping` |

**Clientes**

| Lo que quiere hacer el usuario | Scopes |
|---|---|
| Clientes, segmentos, empresas y sus sedes | `read_customers`, `write_customers` (datos protegidos, ver notas) |
| Fusionar clientes | `read_customer_merge`, `write_customer_merge` |
| Métodos de pago del cliente | 🔒 `read_customer_payment_methods` |
| Crédito en tienda | `read_store_credit_accounts`, `read_store_credit_account_transactions`, `write_store_credit_account_transactions` |
| Contratos de suscripción propios | 🔒 `read_own_subscription_contracts`, `write_own_subscription_contracts` |
| Condiciones y calendarios de pago | `read_payment_terms`, `write_payment_terms` |

**Precios y promociones**

| Lo que quiere hacer el usuario | Scopes |
|---|---|
| Descuentos | `read_discounts`, `write_discounts` |
| Reglas de precio (legacy) | `read_price_rules`, `write_price_rules` |
| Tarjetas regalo | `read_gift_cards`, `write_gift_cards` |

**Metacampos y metaobjetos**

| Lo que quiere hacer el usuario | Scopes |
|---|---|
| **Valores** de metacampos (cualquier owner) | ninguno propio: hereda el del recurso propietario (`ARTICLE`/`BLOG` → `read_content`,`write_content`; `PRODUCT` → `read_products`,`write_products`; etc.) |
| **Definiciones** de metacampos (`metafieldDefinition*`) | el del recurso propietario; confirmarlo con `validate.mjs` (skill `shopify-admin`) y su línea `Required scopes:` |
| Metaobjetos | `read_metaobjects`, `write_metaobjects` |
| Definiciones de metaobjetos | `read_metaobject_definitions`, `write_metaobject_definitions` |

**Internacional**

| Lo que quiere hacer el usuario | Scopes |
|---|---|
| Mercados | `read_markets`, `write_markets` |
| Idiomas de la tienda | `read_locales`, `write_locales` |
| Mercados de inicio / presencias web (lo piden las consultas de idiomas y mercados de la foto) | `read_markets_home` |
| Traducciones de contenido | `read_translations`, `write_translations` |

**Checkout, funciones y privacidad**

| Lo que quiere hacer el usuario | Scopes |
|---|---|
| Branding del checkout | `read_checkout_branding_settings`, `write_checkout_branding_settings` |
| Configuración de checkout y cuentas | `read_checkout_and_accounts_configurations`, `write_checkout_and_accounts_configurations` |
| Personalizaciones de entrega | `read_delivery_customizations`, `write_delivery_customizations` |
| Personalizaciones de pago | `read_payment_customizations`, `write_payment_customizations` |
| Transformaciones de carrito | `read_cart_transforms`, `write_cart_transforms` |
| Validaciones | `read_validations`, `write_validations` |
| Banner de cookies y ajustes de privacidad | `read_privacy_settings`, `write_privacy_settings` |

**Analítica y marketing**

| Lo que quiere hacer el usuario | Scopes |
|---|---|
| Informes y consultas ShopifyQL (velocidad real del diagnóstico) | `read_reports`, `write_reports` |
| Anotaciones de analítica (API `2026-10`+) | `read_analytics_annotations`, `write_analytics_annotations` |
| Eventos y actividades de marketing | `read_marketing_events`, `write_marketing_events` |
| Señales de aprobación del comerciante | `read_merchant_approval_signals` |
| Web pixels / eventos de cliente | `read_customer_events`, `write_pixels` |

**Pagos**

| Lo que quiere hacer el usuario | Scopes |
|---|---|
| Payouts y movimientos de saldo | `read_shopify_payments_payouts` |
| Disputas | `read_shopify_payments_disputes` |
| Evidencias y ficheros de disputa | 🔒 `read_shopify_payments_dispute_evidences`, `write_shopify_payments_dispute_evidences`, `read_shopify_payments_dispute_file_uploads`, `write_shopify_payments_dispute_file_uploads` |
| Payments Apps API (pasarelas, sesiones, mandatos) | `read_payment_gateways`, `write_payment_gateways`, `write_payment_sessions`, `read_payment_mandate`, `write_payment_mandate` |

**Personal de la tienda**

| Lo que quiere hacer el usuario | Scopes |
|---|---|
| Miembros del staff (`StaffMember`, solo Shopify Plus) | `read_users` |

Notas:

- **Datos protegidos de clientes:** `read_customers` / `write_customers` (y los campos de
  cliente dentro de pedidos) están sujetos a los
  [requisitos de datos protegidos](https://shopify.dev/docs/apps/launch/protected-customer-data).
  El scope se concede, pero la API puede devolver esos campos vacíos. Si pasa, avisar al
  usuario: no es un fallo de la query.
- **Si el recurso no está en la tabla** o hay dudas: escribir la query/mutation y pasarla
  por `scripts/validate.mjs` de la skill `shopify-admin` del plugin — su respuesta trae la línea
  `Required scopes:` de esa operación concreta, que es la fuente autoritativa por
  operación. Solo si eso tampoco lo aclara:
  `shopify doc fetch --url https://shopify.dev/docs/api/usage/access-scopes`.
- **Sin valor por defecto:** los scopes salen siempre de lo que el usuario diga que va a tocar. Si no lo dice, preguntar.

### Caso frecuente: diagnóstico y foto de la tienda (skills `diagnostico` y `ficha-tienda`)

Solo lectura. **Los scopes salen de `--scopes`, no de una lista fija**: cada consulta de
`graphql/foto/`, `graphql/foto-tema/` y `graphql/foto-traducciones/` declara su permiso en la cabecera (`# Scopes:`, validado
con `validate.mjs`) y su parte (`# Parte:`), y el script imprime la unión de lo que se va a descargar:

```bash
node scripts/foto.mjs --partes resumen,seo,productos --scopes
```

Imprime la lista separada por comas, lista para `shopify store auth --scopes`. Con otras casillas
sale otra lista: lo no marcado no se pide. Permisos que pueden aparecer, todos de lectura:

| Parte (casilla) | Scopes |
|---|---|
| siempre (tienda, idiomas, menús, mercados, páginas, blogs, artículos, definiciones) | `read_products`, `read_content`, `read_online_store_pages`, `read_online_store_navigation`, `read_themes`, `read_metaobject_definitions`, `read_locales`, `read_markets`, `read_markets_home` |
| `seo` (redirecciones) | `read_online_store_navigation` |
| `productos` | `read_products` |
| `tema` | `read_themes` |
| `velocidad` (ShopifyQL `web_performance`) | `read_reports` (la API puede exigir además acceso de nivel 2 a datos protegidos; si no se consigue, `rendimiento` queda `sin_permiso` y se usa la captura manual, skill `diagnostico` paso 7) |
| `login` (`shop.customerAccountsV2`) | ninguno propio |
| `idiomas` (revisión básica de traducciones, en la web) | ninguno propio |
| `traducciones` (revisión intermedia, `translatableResources`; consulta en `graphql/foto-traducciones/`) | `read_translations` |

Si esa copia también se usa para escribir, se entrega la **unión** con los scopes de
escritura (la autorización reemplaza a la anterior, no se suma). Nunca `write_themes`.

## 4. El bloque que se entrega

```bash
# 1) sesión de Shopify (solo la primera vez en este equipo)
shopify auth login

# 2) autorizar ESTA tienda con los scopes que tocan
shopify store auth --store <dominio leído de .env> --scopes <lista de la sección 3>

# 3) comprobar que responde
shopify store info -s <dominio leído de .env>
```

Los scopes van **separados por comas y sin espacios**:
`read_content,write_content,read_products`.

Los pasos 1 y 2 son interactivos y abren el navegador: **los ejecuta el usuario**.
El 3 sí lo puede ejecutar Claude para confirmar que la conexión funciona.

Si el CLI dice que falta un scope o que el token caducó: repetir el paso 2 con la lista
**completa** (la autorización reemplaza la anterior, no se suma: hay que volver a listar
también los scopes que ya se tenían). Nunca pegar un token a mano ni crear una app.

## 5. Skills necesarias para lo que viene después

Antes de cerrar la respuesta, mirar qué hay en `.claude/skills/` y decir qué skill cubre
la tarea que el usuario quiere hacer una vez dentro (`ejemplo` es plantilla, no cuenta):

- Si hay una que encaja claramente → nombrarla y usarla.
- Si hay varias, o ninguna → **preguntar al usuario** cuál quiere usar antes de seguir.
  No inventarse una skill que no existe ni improvisar el flujo por su cuenta.

## 6. Qué no hacer

- No ejecutar `shopify auth login` ni `shopify store auth` por cuenta propia: son del usuario.
- No usar los topics bloqueados del CLI (apps, temas, hydrogen, creación de tiendas).
  El tema no se toca (CLAUDE.md 2.3): nunca `write_themes`; `read_themes` solo si hay que
  leer algo del tema, y los comandos `shopify theme` siguen prohibidos.
- No cambiar `SHOPIFY_STORE_DOMAIN` sin petición explícita del usuario.
- No abrir la documentación para algo que ya está resuelto en la tabla de la sección 3.
- No pedir scopes 🔒 sin avisar de que requieren aprobación previa de Shopify.
- No usar scopes `unauthenticated_*` ni `customer_*`: no son de la Admin API.
