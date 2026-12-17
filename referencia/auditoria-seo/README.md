# Auditoría SEO de tiendas Shopify

Esta carpeta sirve para hacer una auditoría SEO de cualquier tienda Shopify con Claude
Code. **Solo lee** la tienda: nunca cambia nada. Al final salen dos informes:

- **Informe para el cliente:** una visión general, sin tecnicismos.
- **Informe interno:** todo el detalle técnico para quien vaya a hacer las correcciones.

No hace falta saber programar. Basta con abrir esta carpeta en VS Code con Claude Code
y seguir los pasos. En cualquier momento puedes preguntarle a Claude
**«¿cómo funciona?»** o **«¿en qué paso estoy?»**.

---

## Antes de la primera vez (una vez por ordenador)

1. Instalar [Node.js](https://nodejs.org) (versión 18 o superior).
2. Instalar el Shopify CLI. En una terminal:
   ```bash
   npm install -g @shopify/cli
   shopify version
   ```
3. Tener acceso a la tienda con una cuenta de Shopify (colaborador o personal).

## Paso a paso

### Paso 0 · Decir qué tienda es

Abre el fichero `.env` y escribe el dominio `.myshopify.com` de la tienda (está en el
Admin → Configuración → Dominios):

```
SHOPIFY_STORE_DOMAIN=nombre-de-la-tienda.myshopify.com
```

Para otra tienda más adelante, cambias esta línea y repites desde el paso 1.

### Paso 1 · Dar acceso de solo lectura

Pídele a Claude: **«dame el comando para acceder a la tienda»**. Te dará tres líneas
para pegar en la terminal. Se abrirá el navegador para iniciar sesión y aceptar los
permisos (todos son de lectura).

### Paso 2 · Hacer la auditoría

Pídele a Claude: **«haz la auditoría SEO de la tienda»**. Claude:

1. Descarga los datos de la tienda (productos, colecciones, páginas, blog,
   redirecciones, menús, el código del tema y las estadísticas de velocidad).
2. Los analiza.
3. Revisa la web pública como la ve Google, y algunas páginas en Chrome.
4. Junta todo y pone una nota por área.

Te pedirá permiso para ejecutar algunos comandos: son de lectura.

### Paso 3 · Recibir los informes

Claude publica los dos informes como páginas privadas de claude.ai y te da los enlaces.

- El **informe para el cliente** se comparte desde su botón Compartir.
- El **interno** se queda en el equipo.

---

## Qué revisa y qué no

Revisa lo que aparece en `Checklist de auditoría SEO para ecommerce.md`: indexación,
estructura, títulos y descripciones, datos estructurados, velocidad real (LCP, CLS, INP
desde las estadísticas de Shopify), fichas de producto, contenido, seguridad y
presencia en buscadores con IA.

**No incluye:** Search Console, enlaces externos (backlinks) ni Google Analytics.

## Seguridad

- La carpeta no puede escribir en la tienda: un guardián bloquea cualquier intento.
- Solo trabaja con la tienda que pongas en `.env`.
- Los datos descargados (`auditorias/*/datos/`) se quedan en tu ordenador.

## Para quien mantiene la carpeta

- Reglas para Claude: `CLAUDE.md`. Método detallado: `.claude/skills/`.
- Scripts (Node, sin dependencias): `scripts/`. Queries: `graphql/auditoria/`.
- Diseño de los informes: `plantillas/informe.html` (vale para todas las auditorías).
