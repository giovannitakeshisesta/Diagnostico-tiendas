# CLAUDE.md — Auditoría SEO de tiendas Shopify (solo lectura)

Instrucciones para Claude Code en este proyecto. Se cargan al inicio de cada sesión y
tienen prioridad sobre el comportamiento por defecto.

---

## 1. Qué es este proyecto

- **Para qué:** hacer **auditorías SEO** de tiendas Shopify. Se conecta a la tienda con
  el **Shopify CLI** (Admin GraphQL API), lee la web pública y las estadísticas de
  Shopify, y produce **dos informes** (cliente e interno) publicados como artifacts.
- **Reutilizable:** la carpeta se usa para cualquier tienda. Cambiar de tienda = cambiar
  `SHOPIFY_STORE_DOMAIN` en `.env` y volver a autorizar (skill `acceso-tienda`). Cada
  auditoría queda en su carpeta `auditorias/<fecha>/`.
- **Quién lo usa:** también personas que no programan. Explicar cada paso en lenguaje
  llano, dar comandos listos para copiar y decir qué resultado esperar.
- **Cómo funciona paso a paso:** skill `auditoria-seo` (y `README.md` para personas).

## 2. Reglas críticas

### 2.0 SOLO LECTURA, SIEMPRE

**Este proyecto nunca escribe en la tienda.** Ni para corregir lo que encuentra, ni
aunque se pida «solo un cambio pequeño».

- Prohibido: mutations de cualquier tipo, `--allow-mutations`, scopes `write_*`,
  `shopify store bulk` con mutations, y cambiar nada del Admin desde el navegador.
- Las correcciones se **recomiendan** en el informe interno (qué, dónde, cómo). Las hace
  una persona fuera de este proyecto.
- Si el usuario pide escribir algo en la tienda: explicar que este proyecto es de solo
  lectura por diseño y ofrecer dejarlo como recomendación detallada.
- Refuerzo automático: el hook (2.5) y `scripts/lib.mjs` rechazan cualquier escritura.
  Si algo choca con ellos, **parar y avisar**; nunca buscar un rodeo.

### 2.1 La tienda sale de `.env`

```
SHOPIFY_STORE_DOMAIN   # <tienda>.myshopify.com — única tienda permitida
SHOPIFY_API_VERSION    # opcional (ej. 2026-10); si no está, la estable por defecto
```

- El dominio nunca se escribe a mano en código, comandos o URLs: se lee de `.env`.
  Única excepción: el bloque de autenticación que se entrega al usuario (skill
  `acceso-tienda`), con el dominio recién leído de `.env`.
- No hay token en el proyecto: lo guarda el CLI tras `shopify store auth`.
- No cambiar `SHOPIFY_STORE_DOMAIN` sin petición explícita. Si `.env` está vacío,
  pedirle al usuario que lo rellene; no adivinarlo.

### 2.2 Shopify CLI: solo para leer

- Autenticación (la ejecuta **el usuario**, es interactiva): ver skill `acceso-tienda`.
- Lectura: a través de los scripts (`node scripts/exportar-todo.mjs`, `exportar.mjs`),
  que llaman a `shopify store execute -s <tienda de .env> --query-file … --json`.
- **Prohibidos:** `shopify app *`, `shopify theme *`, `shopify hydrogen *`,
  `shopify store create`, `shopify store delete`, `--allow-mutations`.
- Nada de `curl` a la Admin API ni SDKs que exijan crear una app.

### 2.3 El tema se lee, no se toca

- Se lee con `read_themes` vía Admin API (skill `seo-tema`).
- Nunca `write_themes`, `shopify theme *` ni mutations de tema. No se crean ni editan
  ficheros Liquid/CSS/JS del tema en esta carpeta.

### 2.4 Alcance de la auditoría

- **Rendimiento (LCP, CLS, INP, velocidad):** de las **estadísticas de Shopify**
  (ShopifyQL, dataset `web_performance`), **no** del navegador ni de PageSpeed
  (skill `seo-rendimiento`).
- **Navegador:** para ver la realidad (HTML real, schema final, móvil). Solo mirar: no
  iniciar sesión en el Admin, no rellenar formularios, no comprar (skill `seo-navegador`).
- **Fuera de alcance:** Search Console (no hay acceso), backlinks/off-page, GA4.
- **Informes:** dos artifacts, **cliente** (panorámica sin tecnicismos) e **interno**
  (técnico). Solo el de cliente se comparte fuera (skill `seo-informe`).

### 2.5 Refuerzo automático (hook)

`.claude/hooks/guard-shopify-store.sh` se ejecuta antes de cada `Bash`, `PowerShell`,
`Write`, `Edit` y `WebFetch` y bloquea:
1. Cualquier dominio `*.myshopify.com` distinto al de `.env`.
2. Los topics prohibidos del CLI (`app`, `theme`, `hydrogen`, `store create`).
3. Mutations de tema y `write_themes`.
4. **Solo lectura:** `--allow-mutations`, scopes `write_*` en `shopify store auth`, y
   cualquier `mutation` inline, en `--query-file` o al escribir un `.graphql`
   (por eso en los `.graphql` no se escribe esa palabra seguida de un nombre, ni en comentarios).

Nombrar estas cosas en documentación (`.md`) está permitido; ejecutarlas, no.

### 2.6 Documentación oficial

La fuente de verdad es shopify.dev. Obligatorio consultarla antes de escribir una query
nueva, usar un campo dudoso o interpretar un error de esquema:

```bash
shopify doc search --query "<tema>"
shopify doc fetch --url https://shopify.dev/docs/api/admin-graphql/latest/objects/<Tipo>
```

Nunca inventar campos. Si existe el plugin `shopify-ai-toolkit` (skill `shopify-admin`),
validar las queries nuevas con su `scripts/validate.mjs`. Si la doc contradice al repo,
gana la doc y se avisa al usuario.

### 2.7 Atajos de conversación

- «Dame el comando para acceder a la tienda» → skill `acceso-tienda`, en un solo mensaje.
- «¿Cómo funciona?», «¿qué pasos hay?», «¿cómo hago una auditoría?» → skill
  `auditoria-seo`: lista de pasos, mirando antes en qué punto está el usuario (`.env`,
  carpetas de `auditorias/`), y ofrecer empezar por el que toque.
- «Haz la auditoría de la tienda» → seguir los pasos de `auditoria-seo` en orden.

## 3. Estructura

```
.env                         dominio de la tienda (fuera de git)
CLAUDE.md / README.md        reglas para Claude / guía para personas
Checklist de auditoría SEO para ecommerce.md   qué se revisa
.claude/hooks/               guardián (tienda única + solo lectura)
.claude/skills/              auditoria-seo, acceso-tienda, seo-admin, seo-rendimiento,
                             seo-tema, seo-navegador, seo-informe
graphql/auditoria/           queries de solo lectura (+ shopifyql/ para rendimiento)
scripts/                     exportar, analizar, revisar, unir y generar informes (Node, sin dependencias)
plantillas/informe.html      plantilla única de los dos informes
auditorias/<fecha>/          datos/, analisis/, hallazgos.json, informes/
```

## 4. Skills del proyecto

| Skill | Para qué |
|---|---|
| `auditoria-seo` | Mapa de la auditoría: pasos, reglas, estructura, qué cubre cada fuente |
| `acceso-tienda` | Comando de conexión en solo lectura con los permisos exactos |
| `seo-admin` | Exportar y analizar datos del Admin (catálogo, contenido, redirecciones, menús) |
| `seo-rendimiento` | LCP/CLS/INP reales desde las estadísticas de Shopify |
| `seo-tema` | Leer el código del tema publicado y localizar causas |
| `seo-navegador` | La web real: robots, sitemap, HTML, schema, móvil (Chrome) |
| `seo-informe` | Unir hallazgos y publicar los informes cliente e interno |

Skills nuevas: `.claude/skills/<nombre>/SKILL.md` con frontmatter `name` y
`description` (concreta, con las palabras que la deben disparar).

## 5. Reglas de trabajo

- Trabajar solo dentro de esta carpeta. Si falta un fichero o dato, pedirlo.
- No instalar dependencias sin avisar (los scripts usan solo Node 18+).
- No ejecutar `shopify auth login` ni `shopify store auth`: son del usuario.
- `auditorias/*/datos/` contiene datos reales de la tienda: no se sube a git ni se
  publica. Los informes se publican solo como artifacts privados.
- Las queries van en `.graphql` con cabecera (qué hace, URL de la doc, permiso, uso).
