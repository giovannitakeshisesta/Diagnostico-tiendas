# Checklist de auditoría SEO para ecommerce

## 1. Rastreo e indexación

- robots.txt (bloqueos indebidos, referencia al sitemap)
- Sitemap XML: completo, sin URLs 404/redirigidas/noindex, enviado a Search Console
- Cobertura de indexación en GSC (excluidas, descubiertas sin indexar, errores)
- Etiquetas noindex/nofollow mal aplicadas
- Canonicals (autorreferenciales, variantes de producto, paginación, filtros)
- Códigos de respuesta: 404, 302 que deberían ser 301, 5xx
- Cadenas y bucles de redirecciones
- Crawl budget: URLs de filtros, parámetros, búsquedas internas, carritos
- Páginas huérfanas
- Versión www/non-www, http/https unificadas
- Hreflang (si es multi-idioma/multi-país)

## 2. Arquitectura y URLs

- Profundidad de clics (producto a ≤3 clics de la home)
- Estructura categorías → subcategorías → productos
- URLs limpias, cortas, sin parámetros innecesarios
- Consistencia de URLs (minúsculas, guiones, sin duplicados con/sin barra final)
- Migas de pan (breadcrumbs) con marcado
- Menú y navegación: enlaces a categorías clave
- Paginación y navegación facetada (qué se indexa y qué no)

## 3. SEO on-page

- Title y meta description: únicos, longitud, keyword, CTR
- H1 único y coherente con la intención
- Jerarquía de encabezados (H2/H3)
- Keyword mapping: una keyword principal por URL, sin canibalización
- Contenido de categorías (texto útil, no relleno al pie)
- Fichas de producto: descripciones únicas (no copiadas del proveedor)
- Contenido duplicado o thin content
- Imágenes: alt, nombres de archivo, peso, formato (WebP/AVIF), lazy loading
- Enlazado interno: anchors descriptivos, enlaces entre categorías, productos relacionados

## 4. Datos estructurados

- Product (precio, disponibilidad, SKU/GTIN, marca)
- Offer, AggregateRating y Review
- BreadcrumbList
- Organization y WebSite (con SearchAction)
- FAQPage, si aplica
- Validación en Rich Results Test y errores en GSC
- Coherencia entre schema y datos visibles (precio, stock)
- Feed de Merchant Center alineado con el schema

## 5. Rendimiento y Core Web Vitals

- LCP, INP y CLS (datos de campo en CrUX/GSC, no solo laboratorio)
- Móvil primero: PageSpeed Insights en home, categoría, producto y carrito
- Peso de JS/CSS, apps y scripts de terceros (en Shopify, apps instaladas)
- Tipografías, carga diferida, imágenes hero
- Caché, CDN, compresión
- Render y JavaScript: que el contenido clave esté en el HTML

## 6. Móvil y UX

- Responsive correcto, viewport
- Tamaño de botones, legibilidad
- Pop-ups intrusivos
- Buscador interno funcional
- Filtros usables y que no generen basura indexable
- Checkout sin fricciones

## 7. Fichas de producto (casos especiales)

- Productos agotados: qué pasa con la URL (mantener, 301, 404)
- Productos descontinuados
- Variantes: URL propia vs. parámetro, canonical a la principal
- Reseñas visibles y con marcado
- Información de envío y devoluciones
- Productos sin descripción o con solo la del fabricante

## 8. SEO off-page

- Perfil de backlinks (cantidad, calidad, diversidad de dominios)
- Enlaces tóxicos o spam
- Anchors (sobreoptimización)
- Comparación con competidores
- Menciones sin enlace
- Presencia en Google Business Profile (si hay tienda física)

## 9. Contenido y estrategia

- Análisis de keywords: transaccionales, informacionales, long tail
- Gap de keywords vs. competencia
- Blog/guías de compra enlazando a categorías y productos
- Páginas de marca y de categorías sin contenido
- Contenido estacional (Black Friday, rebajas)
- Intención de búsqueda vs. tipo de página que posiciona

## 10. Seguridad y técnica general

- HTTPS en todo el sitio, certificado válido, sin contenido mixto
- Página 404 personalizada
- Errores de consola y recursos bloqueados
- Compatibilidad con navegadores
- Páginas legales y de confianza (políticas, contacto)

## 11. Analítica y datos

- GA4 bien configurado (ecommerce, eventos, conversiones)
- Search Console verificado (todas las propiedades)
- Tráfico orgánico por tipo de página (home, categoría, producto, blog)
- Páginas con más impresiones y bajo CTR
- Queries en posición 4-15 (oportunidades rápidas)
- Seguimiento de tráfico de IA/LLMs

## 12. SEO para IA (GEO)

- Acceso de bots de IA en robots.txt (GPTBot, ClaudeBot, PerplexityBot, etc.)
- llms.txt / agents.md
- Datos estructurados completos y contenido claro y citable
- Feed de producto actualizado

## Extra para Shopify

- Duplicados `/collections/x/products/y` (canonical)
- Tags generando páginas indexables
- URLs `/collections/all`
- Redirecciones 301 gestionadas desde Navegación
- Theme con JSON-LD duplicado (tema + apps)
- Apps que inyectan JS pesado
- Metacampos/metaobjetos para contenido SEO
