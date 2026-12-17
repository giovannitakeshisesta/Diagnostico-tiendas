// Ver los informes del diagnóstico en el navegador, en local y sin publicar nada.
// Chrome no abre ficheros locales (file://) desde la extensión, y su ventana no siempre se deja
// estrechar: este servidor sirve los .html de diagnosticos/<fecha>/informes/ en 127.0.0.1 y ofrece
// una vista de móvil (un marco de 390 px) para cada uno.
//
// Uso: node scripts/ver.mjs [--fecha AAAA-MM-DD] [--puerto 8765]
//   /                  índice con los informes
//   /<informe>.html    el informe tal cual
//   /movil/<informe>   el informe dentro de un marco de 390 × 844 px
// Ctrl+C para parar (si lo lanza Claude en segundo plano, lo para él al terminar).
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Carpeta de informes de esa fecha, o de la más reciente que tenga informes. */
export function carpetaInformes(rootDir, fecha = null) {
  const base = join(rootDir, 'diagnosticos');
  const fechas = existsSync(base)
    ? readdirSync(base).filter((f) => /^\d{4}-\d{2}-\d{2}$/.test(f) && existsSync(join(base, f, 'informes'))).sort()
    : [];
  const elegida = fecha ?? fechas.at(-1);
  if (!elegida || !fechas.includes(elegida)) {
    throw new Error(`No hay informes${fecha ? ` del ${fecha}` : ''}: genera antes con node scripts/diagnostico.mjs (fechas con informes: ${fechas.join(', ') || 'ninguna'})`);
  }
  return join(base, elegida, 'informes');
}

const html = (cuerpo) => `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Informes</title>
<style>body{font:15px/1.5 system-ui,sans-serif;margin:24px;background:#eef1f4;color:#141a21}a{color:#1d6b58}li{margin:6px 0}
.marco{border:1px solid #c9d0d8;border-radius:12px;background:#fff;box-shadow:0 4px 20px #0002}</style></head><body>${cuerpo}</body></html>`;

export function crearServidor(dir) {
  const informes = () => readdirSync(dir).filter((f) => /^[\w.-]+\.html$/.test(f)).sort();
  return createServer((req, res) => {
    const enviar = (estado, cuerpo) => {
      res.writeHead(estado, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(cuerpo);
    };
    let ruta;
    try { ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return enviar(404, 'No encontrado'); }
    if (req.method !== 'GET') return enviar(405, 'Solo lectura');
    const lista = informes();
    if (ruta === '/') {
      return enviar(200, html(`<h1>Informes</h1><p>${dir}</p><ul>${lista.map((f) =>
        `<li><a href="/${f}">${f}</a> · <a href="/movil/${f}">móvil (390 px)</a></li>`).join('')}</ul>`));
    }
    const movil = ruta.match(/^\/movil\/([^/]+)$/);
    const nombre = movil ? movil[1] : ruta.slice(1);
    if (!lista.includes(nombre)) return enviar(404, 'No encontrado');
    if (movil) {
      return enviar(200, html(`<p><a href="/">← informes</a> · ${nombre} a 390 px</p>
<iframe class="marco" src="/${nombre}" width="390" height="844" title="${nombre} en móvil"></iframe>`));
    }
    return enviar(200, readFileSync(join(dir, nombre)));
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const args = process.argv.slice(2);
  const valor = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
  const dir = carpetaInformes(RAIZ, valor('--fecha'));
  const puerto = Number(valor('--puerto') || 8765);
  crearServidor(dir).listen(puerto, '127.0.0.1', () => {
    console.log(`Informes de ${dir}`);
    console.log(`  Índice:  http://127.0.0.1:${puerto}/`);
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.html')).sort()) {
      console.log(`  ${f}: http://127.0.0.1:${puerto}/${f}  ·  móvil: http://127.0.0.1:${puerto}/movil/${f}`);
    }
    console.log('Ctrl+C para parar.');
  });
}
