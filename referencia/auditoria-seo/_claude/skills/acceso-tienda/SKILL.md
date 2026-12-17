---
name: acceso-tienda
description: Da en un solo mensaje el comando listo para conectar la tienda Shopify del proyecto en modo SOLO LECTURA para la auditoría SEO, con el dominio de .env y los permisos (scopes read_*) necesarios. Úsala cuando el usuario pida "el comando para entrar/acceder/conectarme a la tienda", hable de autenticación, login, auth, permisos o scopes, o cuando el export diga "SIN PERMISO".
---

# Conectar la tienda (solo lectura)

Objetivo: responder **en un solo mensaje**, sin ir a la documentación, con el bloque
exacto que el usuario pega en su terminal. Quien lo use puede no saber programar:
explicar qué hace cada paso y qué va a ver.

## 1. El dominio sale de `.env`

```bash
grep -E '^SHOPIFY_STORE_DOMAIN=' .env
```

- **Con valor** → ese dominio va literal en el bloque que se entrega (acaba de leerse de
  `.env`). En ficheros y scripts se sigue usando la variable, nunca el literal.
- **Vacío** → parar. Decirle que abra `.env` y escriba (el dominio `.myshopify.com`,
  no el dominio propio de la tienda; está en el Admin → Configuración → Dominios):

  ```
  SHOPIFY_STORE_DOMAIN=<tienda>.myshopify.com
  ```

  No adivinarlo ni sacarlo de otra fuente. Nunca imprimir el `.env` entero.

## 2. Permisos: solo `read_*`, nunca `write_*`

El proyecto es de **solo lectura**. El hook bloquea cualquier `write_*` en
`shopify store auth`. Lista para la auditoría completa:

```
read_products,read_content,read_online_store_navigation,read_themes,read_locales,read_reports
```

| Permiso | Para qué en la auditoría |
|---|---|
| `read_products` | productos, variantes, imágenes, colecciones |
| `read_content` | páginas, blogs y artículos |
| `read_online_store_navigation` | redirecciones de URL y menús |
| `read_themes` | leer el código del tema publicado (sin tocarlo) |
| `read_locales` | idiomas de la tienda (hreflang) |
| `read_reports` | estadísticas de rendimiento real (LCP, CLS, INP) con ShopifyQL |

Si más adelante hace falta otro recurso, añadir solo su `read_*` (fuente:
https://shopify.dev/docs/api/usage/access-scopes) y actualizar esta tabla. La
autorización **sustituye** a la anterior: repetir siempre la lista completa.

## 3. El bloque que se entrega

```bash
# 1) iniciar sesión en Shopify (solo la primera vez en este ordenador; abre el navegador)
shopify auth login

# 2) dar acceso de SOLO LECTURA a esta tienda (abre el navegador para aceptar)
shopify store auth --store <dominio de .env> --scopes read_products,read_content,read_online_store_navigation,read_themes,read_locales,read_reports

# 3) comprobar que responde
shopify store info -s <dominio de .env>
```

Los pasos 1 y 2 son interactivos: **los ejecuta el usuario**. El 3 lo puede lanzar
Claude para confirmar. Si el CLI dice que falta un permiso o que el acceso caducó,
repetir el paso 2. Nunca pegar tokens a mano ni crear apps.

## 4. Después

Seguir con la skill `auditoria-seo` (paso 2: `node scripts/exportar-todo.mjs`).
