// PASO 2b (diagnóstico): rendimiento REAL desde las estadísticas de Shopify (ShopifyQL,
// dataset web_performance = visitas reales, no simulaciones de laboratorio).
// Port literal de referencia/auditoria-seo/scripts/analizar-rendimiento.mjs.
//
// Uso suelto: node scripts/diagnostico/analizar-rendimiento.mjs <carpeta del diagnóstico>
// Salida: <dir>/analisis/rendimiento.hallazgos.json  (+ rendimiento.resumen.json para las gráficas)
//
// Umbrales de Google (percentil 75):
//   LCP  bueno ≤ 2500 ms · mejorable ≤ 4000 · malo > 4000
//   CLS  bueno ≤ 0.10    · mejorable ≤ 0.25 · malo > 0.25
//   INP  bueno ≤ 200 ms  · mejorable ≤ 500  · malo > 500

import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { argumentos, guardarJSON, hallazgo, leerJSON } from './lib/comun.mjs';

export function analizarRendimiento(dir) {
  const H = [];

  const UMBRAL = {
    lcp: { campo: 'lcp_p75_ms', bueno: 2500, malo: 4000, unidad: 'ms', nombre: 'LCP (carga del contenido principal)' },
    cls: { campo: 'p75_cls', bueno: 0.1, malo: 0.25, unidad: '', nombre: 'CLS (estabilidad visual)' },
    inp: { campo: 'inp_p75_ms', bueno: 200, malo: 500, unidad: 'ms', nombre: 'INP (respuesta al interactuar)' },
  };
  const nota = (m, v) => (v == null || Number.isNaN(v) ? null : v <= UMBRAL[m].bueno ? 'bueno' : v <= UMBRAL[m].malo ? 'mejorable' : 'malo');
  const fmt = (m, v) => (v == null ? '—' : UMBRAL[m].unidad === 'ms' ? `${(v / 1000).toFixed(2)} s` : Number(v).toFixed(3));

  /** Convierte tableData (filas como objetos o como arrays) en objetos con números. */
  function tabla(nombre) {
    const j = leerJSON(join(dir, 'datos', `rendimiento-${nombre}.json`));
    const t = j?.data?.shopifyqlQuery?.tableData;
    if (!t) return null;
    let rows = t.rows;
    if (typeof rows === 'string') { try { rows = JSON.parse(rows); } catch { rows = []; } }
    const cols = (t.columns || []).map((c) => c.name);
    return (rows || []).map((r) => {
      const o = Array.isArray(r) ? Object.fromEntries(cols.map((c, i) => [c, r[i]])) : { ...r };
      for (const k of Object.keys(o)) {
        if (typeof o[k] === 'string' && o[k] !== '' && !Number.isNaN(Number(o[k])) && !/page_|_target|day|type/.test(k)) o[k] = Number(o[k]);
      }
      return o;
    });
  }

  const resumen = tabla('resumen-30d');
  if (!resumen) {
    H.push(hallazgo({
      id: 'rendimiento.sin-datos', area: 'rendimiento', fuente: 'estadisticas', arreglo: 'externo', estado: 'pendiente_verificar', audiencia: 'interno',
      titulo: 'No hay datos de rendimiento de Shopify', severidad: 'info', impacto: 'bajo', esfuerzo: 'bajo',
      detalle: 'No se pudo leer el dataset web_performance (falta el permiso read_reports, la tienda no tiene acceso o no hay tráfico suficiente). Ver datos/_export.json.',
      recomendacion: 'Repetir la autorización con read_reports. Si sigue sin datos, mirar Admin → Analíticas → Informes → Rendimiento web, o pedir al cliente una captura.',
    }));
  } else {
    const g = resumen[0] || {};
    const tipos = tabla('por-tipo-y-dispositivo') || [];
    const urls = { lcp: tabla('peores-urls-lcp') || [], cls: tabla('peores-urls-cls') || [], inp: tabla('peores-urls-inp') || [] };
    const elems = { lcp: tabla('elementos-lcp') || [], cls: tabla('elementos-cls') || [], inp: tabla('elementos-inp') || [] };
    const tendencia = tabla('tendencia-diaria') || [];

    const resumenOut = {
      periodo: 'últimos 30 días completos', cargas: g.page_loads ?? null,
      metricas: Object.fromEntries(Object.keys(UMBRAL).map((m) => [m, { p75: g[UMBRAL[m].campo] ?? null, nota: nota(m, g[UMBRAL[m].campo]), texto: fmt(m, g[UMBRAL[m].campo]), bueno: g[`${m}_good_view_count`] ?? null, mejorable: g[`${m}_okay_view_count`] ?? null, malo: g[`${m}_poor_view_count`] ?? null }])),
      fcp_p75_ms: g.fcp_p75_ms ?? null, ttfb_p75_ms: g.ttfb_p75_ms ?? null,
      porTipo: tipos, tendencia,
    };
    guardarJSON(join(dir, 'analisis', 'rendimiento.resumen.json'), resumenOut);

    const textosCliente = {
      lcp: 'La página tarda en mostrar su contenido principal (normalmente la imagen grande). Los visitantes esperan y algunos se van.',
      cls: 'Mientras carga, el contenido se mueve de sitio (botones, imágenes). Es molesto y provoca clics equivocados.',
      inp: 'Al tocar botones, menús o filtros, la página tarda en reaccionar.',
    };
    const causas = {
      lcp: 'Imagen hero/producto sin optimizar o con loading="lazy", falta de fetchpriority="high", CSS/JS que bloquea el render, apps que inyectan scripts en el <head>, TTFB alto (Liquid pesado).',
      cls: 'Imágenes sin width/height, banners o pop-ups de apps que se insertan arriba, fuentes que cambian al cargar (sin font-display/preload), carruseles sin altura reservada.',
      inp: 'JavaScript pesado en el hilo principal: apps (reseñas, chat, upsell, píxeles), filtros/menús con mucho JS, scripts de terceros sin defer.',
    };

    for (const m of Object.keys(UMBRAL)) {
      const v = g[UMBRAL[m].campo];
      const n = nota(m, v);
      if (!n) continue;
      const peoresTipos = tipos.filter((t) => nota(m, t[UMBRAL[m].campo]) && nota(m, t[UMBRAL[m].campo]) !== 'bueno')
        .map((t) => ({ tipo: 'tipo-pagina', titulo: `${t.page_type} · ${t.device_type}`, valor: fmt(m, t[UMBRAL[m].campo]), nota: nota(m, t[UMBRAL[m].campo]), cargas: t.page_loads }));
      H.push(hallazgo({
        id: `rendimiento.${m}`, area: 'rendimiento', fuente: 'estadisticas', arreglo: 'tema',
        titulo: `${UMBRAL[m].nombre}: ${n} (p75 ${fmt(m, v)})`,
        detalle: `Percentil 75 de visitas reales de los últimos 30 días. Visitas buenas/mejorables/malas: ${g[`${m}_good_view_count`] ?? '?'} / ${g[`${m}_okay_view_count`] ?? '?'} / ${g[`${m}_poor_view_count`] ?? '?'}.${peoresTipos.length ? ` Tipos de página por encima del umbral: ${peoresTipos.map((t) => `${t.titulo} ${t.valor}`).join(', ')}.` : ''}`,
        recomendacion: n === 'bueno' ? 'Mantener. Vigilar tras instalar apps o cambiar de tema.' : `Causas habituales en Shopify: ${causas[m]} Revisar los elementos señalados en "elementos-${m}".`,
        severidad: n === 'malo' ? 'alta' : n === 'mejorable' ? 'media' : 'info', impacto: n === 'bueno' ? 'bajo' : 'alto', esfuerzo: 'medio',
        afectados: g[`${m}_poor_view_count`] ?? 0, total: g.page_loads ?? null, recursos: peoresTipos,
        evidencia: { metrica: m, p75: v, nota: n },
        cliente: { titulo: `${{ lcp: 'Tiempo de carga', cls: 'Estabilidad al cargar', inp: 'Rapidez al responder' }[m]}: ${n === 'bueno' ? 'bien' : n === 'mejorable' ? 'mejorable' : 'mal'}`, texto: n === 'bueno' ? 'Dentro de lo que Google considera bueno.' : textosCliente[m] },
      }));

      const malasUrls = urls[m].filter((u) => nota(m, u[UMBRAL[m].campo]) === 'malo');
      if (malasUrls.length) H.push(hallazgo({
        id: `rendimiento.${m}.urls`, area: 'rendimiento', fuente: 'estadisticas', arreglo: 'tema', audiencia: 'interno',
        titulo: `URLs con ${m.toUpperCase()} malo`, detalle: `${malasUrls.length} URLs con más de 10 cargas superan el umbral "malo".`,
        recomendacion: 'Empezar por las de más cargas: ahí el arreglo se nota más.', severidad: 'media', impacto: 'alto', esfuerzo: 'medio',
        afectados: malasUrls.length, total: urls[m].length,
        recursos: malasUrls.map((u) => ({ tipo: 'url', titulo: u.page_path, tipoPagina: u.page_type, valor: fmt(m, u[UMBRAL[m].campo]), cargas: u.page_loads })),
      }));
      const campoTarget = { lcp: 'largest_contentful_paint_target', cls: 'cumulative_layout_shift_target', inp: 'interaction_to_next_paint_target' }[m];
      const el = elems[m].filter((e) => e[campoTarget]);
      if (el.length && n !== 'bueno') H.push(hallazgo({
        id: `rendimiento.${m}.elementos`, area: 'rendimiento', fuente: 'estadisticas', arreglo: 'tema', audiencia: 'interno', estado: 'pendiente_verificar',
        titulo: `Elementos que causan el ${m.toUpperCase()}`, detalle: `Shopify registra qué elemento de la página es responsable. Los ${Math.min(el.length, 10)} primeros por visitas malas.`,
        recomendacion: 'Localizar cada selector en el tema (skill seo-tema) y corregirlo en el proyecto del tema.', severidad: 'info', impacto: 'alto', esfuerzo: 'medio',
        afectados: el.length, total: null,
        recursos: el.slice(0, 15).map((e) => ({ tipo: 'elemento', titulo: e[campoTarget], tipoPagina: e.page_type, valor: fmt(m, e[UMBRAL[m].campo]), malas: e[`${m}_poor_view_count`], cargas: e.page_loads })),
      }));
    }
    if (g.ttfb_p75_ms > 800) H.push(hallazgo({
      id: 'rendimiento.ttfb', area: 'rendimiento', fuente: 'estadisticas', arreglo: 'tema', audiencia: 'interno',
      titulo: `Respuesta del servidor lenta (TTFB p75 ${(g.ttfb_p75_ms / 1000).toFixed(2)} s)`,
      detalle: 'Más de 0,8 s hasta el primer byte. En Shopify suele ser Liquid pesado (bucles sobre muchos productos, muchas secciones) o redirecciones previas.',
      recomendacion: 'Revisar bucles y filtros costosos en las plantillas más lentas (por tipo de página).', severidad: g.ttfb_p75_ms > 1800 ? 'alta' : 'media', impacto: 'medio', esfuerzo: 'medio',
      afectados: g.ttfb_poor_view_count ?? 0, total: g.page_loads ?? null,
    }));
  }

  const salida = join(dir, 'analisis', 'rendimiento.hallazgos.json');
  guardarJSON(salida, { fuente: 'estadisticas', generado: new Date().toISOString(), hallazgos: H });
  return H;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { pos } = argumentos();
  // DIAGNÓSTICO: sin carpetaAuditoria (no hay auditorias/<fecha>): la carpeta es obligatoria.
  if (!pos[0]) throw new Error('Uso: node scripts/diagnostico/analizar-rendimiento.mjs <carpeta del diagnóstico>');
  const dir = resolve(pos[0]);
  const H = analizarRendimiento(dir);
  console.log(`${H.length} hallazgos → ${join(dir, 'analisis', 'rendimiento.hallazgos.json')}`);
}
