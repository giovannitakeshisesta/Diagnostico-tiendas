import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crearDiagnostico, escribirRendimiento } from './diag-helpers.mjs';
import { analizarRendimiento } from '../scripts/diagnostico/analizar-rendimiento.mjs';

const buscar = (H, id) => H.find((h) => h.id === id);
function esperar(H, id, severidad) {
  const h = buscar(H, id);
  assert.ok(h, `falta ${id}; hay: ${H.map((x) => x.id).join(', ')}`);
  if (severidad) assert.equal(h.severidad, severidad, `severidad de ${id}`);
  return h;
}
const leer = (dir, f) => JSON.parse(readFileSync(join(dir, 'analisis', f), 'utf8'));

const COLS_RESUMEN = ['page_loads', 'lcp_p75_ms', 'p75_cls', 'inp_p75_ms', 'fcp_p75_ms', 'ttfb_p75_ms',
  'lcp_good_view_count', 'lcp_okay_view_count', 'lcp_poor_view_count',
  'cls_good_view_count', 'cls_okay_view_count', 'cls_poor_view_count',
  'inp_good_view_count', 'inp_okay_view_count', 'inp_poor_view_count', 'ttfb_poor_view_count'];
const resumenFila = (o = {}) => {
  const base = { page_loads: 1000, lcp_p75_ms: 2000, p75_cls: 0.05, inp_p75_ms: 100, fcp_p75_ms: 1200, ttfb_p75_ms: 400,
    lcp_poor_view_count: 10, cls_poor_view_count: 5, inp_poor_view_count: 2, ttfb_poor_view_count: 7, ...o };
  return COLS_RESUMEN.map((c) => base[c] ?? 0);
};
// Carpeta con resumen y, si se pide, el resto de ficheros que escribe shopifyql.mjs.
function carpeta(resumen, extra = {}) {
  const dir = crearDiagnostico({});
  escribirRendimiento(dir, 'resumen-30d', COLS_RESUMEN, [resumenFila(resumen)]);
  for (const [nombre, [cols, rows]] of Object.entries(extra)) escribirRendimiento(dir, nombre, cols, rows);
  return dir;
}
const COLS_URL = (m) => ['page_path', 'page_type', { lcp: 'lcp_p75_ms', cls: 'p75_cls', inp: 'inp_p75_ms' }[m], 'page_loads'];
const COLS_EL = (m) => [{ lcp: 'largest_contentful_paint_target', cls: 'cumulative_layout_shift_target', inp: 'interaction_to_next_paint_target' }[m],
  'page_type', { lcp: 'lcp_p75_ms', cls: 'p75_cls', inp: 'inp_p75_ms' }[m], `${m}_poor_view_count`, 'page_loads'];

test('rendimiento.sin-datos: sin ficheros devuelve el hallazgo y escribe el fichero (sin resumen)', () => {
  const dir = crearDiagnostico({});
  const H = analizarRendimiento(dir);
  assert.equal(H.length, 1);
  const h = esperar(H, 'rendimiento.sin-datos', 'info');
  assert.equal(h.estado, 'pendiente_verificar');
  assert.equal(leer(dir, 'rendimiento.hallazgos.json').hallazgos[0].id, 'rendimiento.sin-datos');
});

const CASOS = {
  lcp: { campo: 'lcp_p75_ms', malo: 4500, mejorable: 3000, ruta: '/products/lento', elem: 'img.hero' },
  cls: { campo: 'p75_cls', malo: 0.3, mejorable: 0.15, ruta: '/collections/lenta', elem: 'div.banner' },
  inp: { campo: 'inp_p75_ms', malo: 600, mejorable: 300, ruta: '/cart', elem: 'button.filtro' },
};
for (const [m, c] of Object.entries(CASOS)) {
  const extra = () => ({
    [`peores-urls-${m}`]: [COLS_URL(m), [[c.ruta, 'product', c.malo, 50], ['/ok', 'page', c.mejorable, 20]]],
    [`elementos-${m}`]: [COLS_EL(m), [[c.elem, 'product', c.malo, 12, 50], ['', 'page', c.malo, 1, 1]]],
  });

  test(`rendimiento.${m}: valor malo da severidad alta`, () => {
    const H = analizarRendimiento(carpeta({ [c.campo]: c.malo }, extra()));
    const h = esperar(H, `rendimiento.${m}`, 'alta');
    assert.equal(h.evidencia.nota, 'malo');
    assert.equal(h.evidencia.p75, c.malo);
    assert.equal(h.area, 'rendimiento');
    assert.equal(h.fuente, 'estadisticas');
  });

  test(`rendimiento.${m}: valor mejorable da severidad media y bueno da info`, () => {
    esperar(analizarRendimiento(carpeta({ [c.campo]: c.mejorable })), `rendimiento.${m}`, 'media');
    const bueno = esperar(analizarRendimiento(carpeta({})), `rendimiento.${m}`, 'info');
    assert.equal(bueno.evidencia.nota, 'bueno');
  });

  test(`rendimiento.${m}.urls: solo las URLs con valor malo`, () => {
    const H = analizarRendimiento(carpeta({ [c.campo]: c.malo }, extra()));
    const h = esperar(H, `rendimiento.${m}.urls`, 'media');
    assert.equal(h.audiencia, 'interno');
    assert.equal(h.afectados, 1);
    assert.equal(h.total, 2);
    assert.equal(h.recursos[0].titulo, c.ruta);
  });

  test(`rendimiento.${m}.elementos: elementos con target, solo si la métrica no es buena`, () => {
    const H = analizarRendimiento(carpeta({ [c.campo]: c.malo }, extra()));
    const h = esperar(H, `rendimiento.${m}.elementos`, 'info');
    assert.equal(h.estado, 'pendiente_verificar');
    assert.equal(h.afectados, 1);
    assert.equal(h.recursos[0].titulo, c.elem);
    const bueno = analizarRendimiento(carpeta({}, extra()));
    assert.equal(buscar(bueno, `rendimiento.${m}.elementos`), undefined);
  });
}

test('rendimiento.ttfb: TTFB > 800 ms media, > 1800 alta, <= 800 no sale', () => {
  const h = esperar(analizarRendimiento(carpeta({ ttfb_p75_ms: 1000 })), 'rendimiento.ttfb', 'media');
  assert.equal(h.afectados, 7);
  assert.equal(h.total, 1000);
  esperar(analizarRendimiento(carpeta({ ttfb_p75_ms: 2000 })), 'rendimiento.ttfb', 'alta');
  esperar(analizarRendimiento(carpeta({ ttfb_p75_ms: 850 })), 'rendimiento.ttfb', 'media');
  assert.equal(buscar(analizarRendimiento(carpeta({ ttfb_p75_ms: 800 })), 'rendimiento.ttfb'), undefined);
});

test('filas como arrays con columnas se convierten a objetos', () => {
  const dir = crearDiagnostico({});
  // Cadenas en las métricas (como las devuelve la API): se convierten a número salvo page_*, *_target, day y type.
  escribirRendimiento(dir, 'resumen-30d', ['page_loads', 'lcp_p75_ms', 'p75_cls', 'inp_p75_ms'], [['500', '4500', '0.3', '600']]);
  escribirRendimiento(dir, 'peores-urls-lcp', ['page_path', 'page_type', 'lcp_p75_ms', 'page_loads'], [['/a', 'product', '5000', '30']]);
  const H = analizarRendimiento(dir);
  assert.equal(esperar(H, 'rendimiento.lcp', 'alta').evidencia.p75, 4500);
  assert.equal(esperar(H, 'rendimiento.cls', 'alta').evidencia.p75, 0.3);
  assert.equal(esperar(H, 'rendimiento.inp', 'alta').evidencia.p75, 600);
  const u = esperar(H, 'rendimiento.lcp.urls');
  assert.equal(u.recursos[0].titulo, '/a');
  assert.equal(u.recursos[0].tipoPagina, 'product');
  assert.equal(u.recursos[0].valor, '5.00 s');
});

test('rendimiento: también acepta filas como objetos y rows como cadena JSON', () => {
  const dir = crearDiagnostico({});
  escribirRendimiento(dir, 'resumen-30d', ['lcp_p75_ms'], JSON.stringify([{ lcp_p75_ms: 4500 }]));
  esperar(analizarRendimiento(dir), 'rendimiento.lcp', 'alta');
});

test('rendimiento: escribe rendimiento.hallazgos.json y rendimiento.resumen.json con la forma del original', () => {
  const dir = carpeta({ lcp_p75_ms: 4500, ttfb_p75_ms: 900 }, {
    'por-tipo-y-dispositivo': [['page_type', 'device_type', 'lcp_p75_ms', 'page_loads'], [['product', 'mobile', 5000, 100], ['page', 'desktop', 1000, 50]]],
    'tendencia-diaria': [['day', 'lcp_p75_ms'], [['2026-01-01', 2000]]],
  });
  const H = analizarRendimiento(dir);
  const salida = leer(dir, 'rendimiento.hallazgos.json');
  assert.equal(salida.fuente, 'estadisticas');
  assert.equal(salida.hallazgos.length, H.length);
  const r = leer(dir, 'rendimiento.resumen.json');
  assert.equal(r.periodo, 'últimos 30 días completos');
  assert.equal(r.cargas, 1000);
  assert.equal(r.metricas.lcp.nota, 'malo');
  assert.equal(r.metricas.lcp.texto, '4.50 s');
  assert.equal(r.metricas.cls.texto, '0.050');
  assert.equal(r.fcp_p75_ms, 1200);
  assert.equal(r.ttfb_p75_ms, 900);
  assert.equal(r.porTipo.length, 2);
  assert.equal(r.tendencia[0].day, '2026-01-01');
  // el hallazgo lcp cita solo el tipo de página por encima del umbral
  assert.deepEqual(buscar(H, 'rendimiento.lcp').recursos.map((x) => x.titulo), ['product · mobile']);
});
