# README — Plantilla Shopify: Admin API vía CLI

Plantilla de Claude Code para **leer y escribir datos de una tienda Shopify** (blogs,
artículos, productos, metacampos, metaobjetos, traducciones…) con el Shopify CLI y la
Admin GraphQL API. **No toca el tema**: para eso está el proyecto del tema.

---

## Qué archivos forman la plantilla

| Archivo/carpeta | Para qué sirve |
|---|---|
| `CLAUDE.md` | Reglas del proyecto: tienda única, cómo leer/escribir, tema intocable, docs |
| `.env` | **La tienda del proyecto** (`SHOPIFY_STORE_DOMAIN`). Fuera de git |
| `.claude/settings.json` | Permisos, hook guardián, plugin de Shopify y `OPT_OUT_INSTRUMENTATION` |
| `.claude/hooks/guard-shopify-store.sh` | Bloquea otras tiendas, `shopify app/theme/hydrogen` y cualquier escritura en el tema |
| `.claude/skills/` | `acceso-tienda` (comando de auth + scopes), `metacampos` (escribir sin borrar), `ficha-tienda` (la foto), `diagnostico` (el mapa del diagnóstico) con `seo-admin`, `seo-tema`, `seo-navegador`, `seo-rendimiento` y `seo-informe`, y `ejemplo` |
| `graphql/` + `graphql/vars/` | Queries/mutations de ejemplo y sus variables |
| `graphql/foto/`, `graphql/foto-tema/` | Consultas de la foto de la tienda (solo lectura). Cada una declara su `# Parte:` y sus `# Scopes:` |
| `scripts/foto.mjs` + `scripts/lib/` | Script que hace la foto (`node scripts/foto.mjs`); tests en `tests/` |
| `scripts/diagnostico.mjs` + `scripts/diagnostico/` | Análisis, unión de hallazgos e informes (`node scripts/diagnostico.mjs todo`) |
| `scripts/ver.mjs` | Ver los informes en el navegador, en local y con vista de móvil (`node scripts/ver.mjs`) |
| `plantillas/informe.html` | Plantilla única de los informes de cliente e interno |
| `plantillas/ficha.html` | Plantilla de la ficha de la tienda (la tienda de un vistazo) |
| `docs/checklist-auditoria-seo.md` | Qué se revisa en una auditoría SEO de ecommerce (12 bloques + extra Shopify) |
| `foto/`, `seo/`, `diagnosticos/` | La foto, la auditoría de encabezados y cada diagnóstico (por fecha). Fuera de git |
| `backups/` | Copias antes de sobrescribir. Fuera de git |
| `.gitignore` | Ignora `.env`, `backups/`, `.shopify/`, archivos de sistema/editor |

---

## Paso 1 — Duplicar la carpeta

```bash
# una carpeta por tienda: copia del repositorio de la plantilla
git clone <url-del-repositorio> "tienda-<nombre>"
cd "tienda-<nombre>"
cp .env.example .env
```

## Paso 2 — Poner la tienda en `.env`

```
SHOPIFY_STORE_DOMAIN=handle-de-la-tienda.myshopify.com
```

El **handle** `.myshopify.com`, nunca el dominio custom. Mientras esté vacío, el hook
bloquea cualquier operación con tiendas — es lo que se busca.

## Paso 3 — Shopify CLI (una vez por máquina)

```bash
npm install -g @shopify/cli
shopify version
```

## Paso 4 — Plugin de Shopify (una vez por máquina)

Aporta la búsqueda en la documentación y la validación de GraphQL:

```bash
claude plugin install shopify-ai-toolkit@claude-plugins-official
```

`.claude/settings.json` lo activa para este proyecto. Comprueba con `claude plugin list`
que sale **enabled** al abrir la carpeta. La telemetría queda desactivada por
`OPT_OUT_INSTRUMENTATION=true`.

## Paso 5 — Autenticarse contra la tienda

Pídele a Claude «dame el comando para acceder a la tienda» y dile qué vas a tocar: te
devuelve el bloque con el dominio y los scopes justos (skill `acceso-tienda`). Lo
ejecutas tú, porque abre el navegador:

```bash
shopify auth login
shopify store auth --store <tienda>.myshopify.com --scopes <scopes>
shopify store info -s <tienda>.myshopify.com
```

## Paso 6 — Hacer el diagnóstico de la tienda (solo lectura)

Pídele a Claude «haz el diagnóstico de la tienda». Usa la skill `diagnostico`:

1. Te hace dos preguntas con casillas: qué quieres obtener (resumen, auditoría SEO, encabezados,
   login de clientes) y qué incluimos (productos, tema, velocidad real, revisión en Chrome).
   Solo se descarga, se visita y se pide en permisos lo marcado.
2. Te da el bloque del paso 5 con los scopes justos (los que imprime
   `node scripts/foto.mjs --partes … --scopes`) y, con `--estimar`, el tiempo aproximado.
3. Descarga a `foto/` los datos de la Admin API, el tema publicado (sin tocarlo) y la web
   pública. Si la tienda online tiene contraseña, se pasa solo en el comando:
   `SHOPIFY_STOREFRONT_PASSWORD=… node scripts/foto.mjs --partes …` (nunca en un fichero).
   Con catálogos grandes tarda más: los productos van por bulk operation.
4. `node scripts/diagnostico.mjs todo` analiza sin usar la red, une los hallazgos, calcula la
   nota por área y genera `diagnosticos/<fecha>/informes/cliente.html` e `interno.html` y, si
   marcaste Resumen, `ficha.html` (la tienda de un vistazo), que Claude publica como artifacts.
5. Escribe `foto/RESUMEN.md` (la ficha de la tienda) y `seo/encabezados.md`, si los marcaste.

Solo para la foto, sin auditoría, usa la skill `ficha-tienda` (`node scripts/foto.mjs`). Las
preguntas sobre la tienda se responden desde la foto; para actualizarla se vuelve a pedir, y para
añadir datos se añade un `.graphql` a `graphql/foto/`. `foto/`, `seo/` y `diagnosticos/` quedan
fuera de git. Fuera de alcance: Search Console, backlinks y GA4.

## Paso 7 — Git (opcional)

```bash
git init && git add . && git commit -m "Initial commit"
gh repo create nombre-proyecto --private --source=. --remote=origin --push
```

---

## Lo que bloquea el hook

| Intento | Resultado |
|---|---|
| Cualquier `*.myshopify.com` distinto al de `.env` | Bloqueado |
| `shopify theme …`, `shopify app …`, `shopify hydrogen …`, `shopify store create`, `shopify store delete` | Bloqueado |
| `themeFilesUpsert`, `themePublish`, `themeDelete`… (inline, en `--query-file` o al escribir un `.graphql`) | Bloqueado |
| `shopify store auth … write_themes` | Bloqueado |
| `shopify store execute` de lectura / escritura confirmada | Permitido (Claude pide permiso cada vez) |

Solo cubre los comandos que lanza Claude, no los que escribas tú a mano.
