// PASO 3a: rastreo e indexación en la web real: robots.txt, sitemap, https,
// www/sin www, y cruce del sitemap con lo publicado en el Admin.
//
// Uso: node scripts/revisar-sitemap.mjs [auditorias/<fecha>] [--muestra 40]
// Salida: analisis/sitemap.hallazgos.json  +  datos/sitemap-urls.json

import { join } from 'node:path';
import { argumentos, carpetaAuditoria, guardarJSON, hallazgo, leerJSON, nodosDe, salir } from './lib.mjs';
import { leerSitemap, obtener } from './web.mjs';

const { pos, opt } = argumentos();
const dir = carpetaAuditoria(pos[0]);
const shop = leerJSON(join(dir, 'datos', 'shop.json'))?.data?.shop;
if (!shop?.primaryDomain?.url) salir('Falta datos/shop.json: ejecuta antes node scripts/exportar-todo.mjs');
const base = shop.primaryDomain.url.replace(/\/$/, '');
const host = new URL(base).host;
const H = [];
console.log(`Web pública: ${base}`);

// --- tienda cerrada con contraseña -------------------------------------------
const home = await obtener(base + '/');
if (/\/password/.test(home.final)) {
  H.push(hallazgo({
    id: 'web.tienda-con-password', area: 'rastreo', fuente: 'navegador', arreglo: 'configuracion',
    titulo: 'La tienda está protegida con contraseña', severidad: 'critica', impacto: 'alto', esfuerzo: 'bajo',
    detalle: `${base}/ redirige a /password: Google no puede ver nada.`, recomendacion: 'Quitar la contraseña en Tienda online → Preferencias cuando se lance.',
    afectados: 1, total: 1, cliente: { titulo: 'La tienda no es visible para Google', texto: 'La web está cerrada con contraseña.' },
  }));
}

// --- https y www ---------------------------------------------------------------
const variantes = [`http://${host}/`, `https://${host.startsWith('www.') ? host.slice(4) : 'www.' + host}/`, `http://${host.startsWith('www.') ? host.slice(4) : 'www.' + host}/`];
const malas = [];
for (const v of variantes) {
  const r = await obtener(v, { cuerpo: false });
  const ok = r.cadena.length >= 1 && r.final.replace(/\/$/, '') === base && r.cadena.every((c) => c.estado === 301 || c.estado === 308);
  if (!ok && !(r.estado === 0 && /ENOTFOUND|getaddrinfo/i.test(r.error || ''))) malas.push({ tipo: 'url', titulo: v, final: r.final, cadena: r.cadena.map((c) => c.estado).join(' → ') || r.estado });
}
if (malas.length) H.push(hallazgo({
  id: 'web.versiones-dominio', area: 'rastreo', fuente: 'navegador', arreglo: 'configuracion', audiencia: 'interno',
  titulo: 'Versiones del dominio que no redirigen con 301 al dominio principal', severidad: 'alta', impacto: 'alto', esfuerzo: 'bajo',
  detalle: 'http / www / sin www deberían llevar con una sola 301 al dominio principal.', recomendacion: 'Revisar Configuración → Dominios (dominio principal y redirección del resto).',
  afectados: malas.length, total: variantes.length, recursos: malas,
}));

// --- robots.txt ------------------------------------------------------------------
const robots = await obtener(base + '/robots.txt');
const txt = robots.estado === 200 ? robots.html : '';
const sitemapsDeclarados = [...txt.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1]);
const grupos = [];
let actual = null;
for (const l of txt.split(/\r?\n/)) {
  const ua = l.match(/^\s*user-agent:\s*(.+)/i);
  const reg = l.match(/^\s*(allow|disallow):\s*(.*)/i);
  if (ua) { if (!actual || actual.reglas.length) { actual = { agentes: [], reglas: [] }; grupos.push(actual); } actual.agentes.push(ua[1].trim()); }
  else if (reg && actual) actual.reglas.push({ tipo: reg[1].toLowerCase(), ruta: reg[2].trim() });
}
const disallowGeneral = grupos.filter((g) => g.agentes.includes('*')).flatMap((g) => g.reglas.filter((r) => r.tipo === 'disallow').map((r) => r.ruta));
const peligrosas = disallowGeneral.filter((r) => r === '/' || /^\/(products|collections|blogs|pages)\/?$/.test(r) || /\.(css|js)\b|\/cdn\//.test(r));
if (robots.estado !== 200) H.push(hallazgo({
  id: 'web.robots-no-responde', area: 'rastreo', fuente: 'navegador', arreglo: 'tema', titulo: '/robots.txt no responde con 200',
  detalle: `Estado: ${robots.estado} ${robots.error || ''}`, recomendacion: 'Revisar templates/robots.txt.liquid.', severidad: 'alta', impacto: 'alto', esfuerzo: 'bajo', afectados: 1, total: 1, audiencia: 'interno',
}));
if (peligrosas.length) H.push(hallazgo({
  id: 'web.robots-bloqueos', area: 'rastreo', fuente: 'navegador', arreglo: 'tema',
  titulo: 'robots.txt bloquea secciones importantes', detalle: `Disallow para todos los bots: ${peligrosas.join(', ')}.`,
  recomendacion: 'Quitar esos bloqueos en templates/robots.txt.liquid.', severidad: 'critica', impacto: 'alto', esfuerzo: 'bajo', afectados: peligrosas.length, total: disallowGeneral.length,
  evidencia: txt.slice(0, 3000), cliente: { titulo: 'Se está impidiendo a Google entrar en partes clave de la web', texto: 'El fichero que da instrucciones a los buscadores les prohíbe ver secciones importantes.' },
}));
if (!sitemapsDeclarados.length && robots.estado === 200) H.push(hallazgo({
  id: 'web.robots-sin-sitemap', area: 'rastreo', fuente: 'navegador', arreglo: 'tema', audiencia: 'interno', titulo: 'robots.txt no declara el sitemap',
  detalle: 'Falta la línea Sitemap:.', recomendacion: 'Restaurar la línea por defecto de Shopify.', severidad: 'baja', impacto: 'bajo', esfuerzo: 'bajo', afectados: 1, total: 1,
}));
const BOTS_IA = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended', 'CCBot', 'Applebot-Extended', 'Bytespider'];
const estadoIA = BOTS_IA.map((b) => {
  const g = grupos.find((x) => x.agentes.some((a) => a.toLowerCase() === b.toLowerCase()));
  const bloqueado = g ? g.reglas.some((r) => r.tipo === 'disallow' && r.ruta === '/') : disallowGeneral.includes('/');
  return { tipo: 'bot', titulo: b, regla: g ? 'específica' : 'general (*)', bloqueado };
});
H.push(hallazgo({
  id: 'web.bots-ia', area: 'geo', fuente: 'navegador', arreglo: 'tema', audiencia: 'interno',
  titulo: `Acceso de bots de IA: ${estadoIA.filter((b) => b.bloqueado).length} bloqueados de ${BOTS_IA.length}`,
  detalle: estadoIA.map((b) => `${b.titulo}: ${b.bloqueado ? 'BLOQUEADO' : 'permitido'}`).join(' · '),
  recomendacion: 'Decisión de negocio: bloquear bots de IA reduce la presencia en ChatGPT/Perplexity/AI Overviews. Confirmar con el cliente que es intencionado.',
  severidad: 'info', impacto: 'medio', esfuerzo: 'bajo', afectados: estadoIA.filter((b) => b.bloqueado).length, total: BOTS_IA.length, recursos: estadoIA,
}));
const llms = await obtener(base + '/llms.txt', { cuerpo: false });
H.push(hallazgo({
  id: 'web.llms-txt', area: 'geo', fuente: 'navegador', arreglo: 'tema', audiencia: 'interno', severidad: 'info', impacto: 'bajo', esfuerzo: 'bajo',
  titulo: llms.estado === 200 ? 'La tienda sirve /llms.txt' : 'La tienda no tiene /llms.txt',
  detalle: `Estado de /llms.txt: ${llms.estado}.`, recomendacion: 'Opcional: un llms.txt con lo esencial de la marca y enlaces a colecciones clave.', afectados: llms.estado === 200 ? 0 : 1, total: 1,
}));

// --- sitemap ----------------------------------------------------------------------
const sm = await leerSitemap(sitemapsDeclarados[0] || base + '/sitemap.xml');
guardarJSON(join(dir, 'datos', 'sitemap-urls.json'), { base, sitemaps: sm.sitemaps, urls: sm.urls });
console.log(`Sitemap: ${sm.urls.length} URLs en ${sm.sitemaps.length} ficheros`);
const rotos = sm.sitemaps.filter((s) => s.estado !== 200);
if (rotos.length) H.push(hallazgo({
  id: 'web.sitemap-roto', area: 'rastreo', fuente: 'navegador', arreglo: 'tema', audiencia: 'interno', titulo: 'Sitemaps que no responden',
  detalle: `${rotos.length} ficheros de sitemap con error.`, recomendacion: 'Revisar (Shopify los genera solo; suele ser un dominio o idioma mal configurado).',
  severidad: 'alta', impacto: 'alto', esfuerzo: 'bajo', afectados: rotos.length, total: sm.sitemaps.length, recursos: rotos.map((s) => ({ tipo: 'sitemap', titulo: s.url, estado: s.estado })),
}));

// Cruce con el Admin: productos publicados vs. productos en el sitemap
const handleDe = (u, tipo) => { try { const m = new URL(u).pathname.match(new RegExp(`/${tipo}/([^/?#]+)`)); return m ? decodeURIComponent(m[1]).toLowerCase() : null; } catch { return null; } };
const enSitemap = new Set(sm.urls.map((u) => handleDe(u, 'products')).filter(Boolean));
const productos = nodosDe(dir, 'products');
if (productos.length && sm.urls.length) {
  const publicados = productos.filter((p) => p.status === 'ACTIVE' && p.onlineStoreUrl);
  const fuera = publicados.filter((p) => !enSitemap.has(p.handle.toLowerCase()));
  const sobran = [...enSitemap].filter((h) => !publicados.some((p) => p.handle.toLowerCase() === h));
  if (fuera.length) H.push(hallazgo({
    id: 'web.sitemap-faltan-productos', area: 'rastreo', fuente: 'navegador', arreglo: 'admin', audiencia: 'interno', estado: 'pendiente_verificar',
    titulo: 'Productos publicados que no están en el sitemap', detalle: `${fuera.length} de ${publicados.length}. Puede ser que tengan seo.hidden o que el sitemap tarde en actualizarse.`,
    recomendacion: 'Revisar si están ocultos a buscadores a propósito.', severidad: 'media', impacto: 'medio', esfuerzo: 'bajo',
    afectados: fuera.length, total: publicados.length, recursos: fuera.map((p) => ({ tipo: 'producto', titulo: p.title, handle: p.handle })),
  }));
  if (sobran.length) H.push(hallazgo({
    id: 'web.sitemap-sobran-productos', area: 'rastreo', fuente: 'navegador', arreglo: 'admin', audiencia: 'interno', estado: 'pendiente_verificar',
    titulo: 'URLs de producto en el sitemap que no están activas en el Admin', detalle: `${sobran.length} handles.`,
    recomendacion: 'Comprobar el estado HTTP de esas URLs.', severidad: 'baja', impacto: 'bajo', esfuerzo: 'bajo', afectados: sobran.length, total: enSitemap.size,
    recursos: sobran.map((h) => ({ tipo: 'handle', titulo: h })),
  }));
}

// Muestra de URLs del sitemap: ¿responden 200 sin redirigir?
const n = Number(opt.muestra || 40);
const paso = Math.max(1, Math.floor(sm.urls.length / n));
const muestra = sm.urls.filter((_, i) => i % paso === 0).slice(0, n);
const malasSm = [];
for (const u of muestra) {
  const r = await obtener(u, { cuerpo: false, pausa: 400 });
  if (r.estado !== 200 || r.cadena.length) malasSm.push({ tipo: 'url', titulo: u, estado: r.estado, redirige: r.cadena.map((c) => `${c.estado}→${c.hacia}`).join(' ') || null });
}
if (malasSm.length) H.push(hallazgo({
  id: 'web.sitemap-urls-malas', area: 'rastreo', fuente: 'navegador', arreglo: 'admin', titulo: 'URLs del sitemap que no responden 200',
  detalle: `${malasSm.length} de ${muestra.length} URLs revisadas (muestra) redirigen o dan error. El sitemap solo debe tener URLs finales que funcionan.`,
  recomendacion: 'Corregir el origen (producto borrado, handle cambiado, redirección).', severidad: malasSm.length / muestra.length > 0.1 ? 'alta' : 'media', impacto: 'alto', esfuerzo: 'medio',
  afectados: malasSm.length, total: muestra.length, recursos: malasSm,
  cliente: malasSm.length / muestra.length > 0.1 ? { titulo: 'Enlaces rotos en el mapa de la web', texto: 'Parte de las páginas que se le indican a Google no funcionan o redirigen.' } : null,
}));

const salida = join(dir, 'analisis', 'sitemap.hallazgos.json');
guardarJSON(salida, { fuente: 'navegador', generado: new Date().toISOString(), robots: { estado: robots.estado, sitemaps: sitemapsDeclarados, grupos }, hallazgos: H });
console.log(`${H.length} hallazgos → ${salida}`);
