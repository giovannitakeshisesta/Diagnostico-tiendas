// Diagnóstico: formas de iniciar sesión de los clientes (informativo).
// Lee <dir>/datos/login.json (resultado de detectarLogin) y escribe
// <dir>/analisis/login.hallazgos.json.
//
// Uso suelto: node scripts/diagnostico/analizar-login.mjs <carpeta del diagnóstico>

import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { argumentos, guardarJSON, hallazgo, leerJSON } from './lib/comun.mjs';

export function analizarLogin(dir) {
  const login = leerJSON(join(dir, 'datos', 'login.json'));
  if (!login) return [];

  // El correo cuenta siempre como forma de entrar.
  const formas = ['correo', ...(login.proveedores || []).map((p) => p.nombre)];
  const lista = formas.length > 1 ? `${formas.slice(0, -1).join(', ')} y ${formas.at(-1)}` : formas[0];

  const H = [hallazgo({
    id: 'web.login.metodos', area: 'seguridad', fuente: 'navegador', arreglo: 'configuracion',
    titulo: 'Formas de iniciar sesión de los clientes',
    detalle: `Cuentas: ${login.version || 'no consultadas'}. Formas detectadas: ${formas.join(', ')}.`
      + (login.seguro ? '' : ' La página de login se pinta con JavaScript y no se pudo comprobar del todo.'),
    recomendacion: 'Revisar que las formas de entrar son las que se quieren ofrecer (Configuración → Cuentas de cliente).',
    severidad: 'info', impacto: 'bajo', esfuerzo: 'bajo', audiencia: 'ambos',
    estado: login.seguro ? 'confirmado' : 'pendiente_verificar',
    afectados: 1, total: 1,
    evidencia: { version: login.version ?? null, proveedores: login.proveedores || [], url: login.url ?? null },
    // Sin comprobar, el cliente no debe leer como hecho una lista que puede estar incompleta.
    cliente: { titulo: 'Formas de iniciar sesión', texto: login.seguro ? `Los clientes pueden entrar con ${lista}.` : `Los clientes pueden entrar al menos con ${lista}. Falta comprobar si la tienda ofrece además otras formas (Shop, Google, Apple…).` },
  })];

  guardarJSON(join(dir, 'analisis', 'login.hallazgos.json'), { fuente: 'navegador', generado: new Date().toISOString(), hallazgos: H });
  return H;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { pos } = argumentos();
  if (!pos[0]) throw new Error('Uso: node scripts/diagnostico/analizar-login.mjs <carpeta del diagnóstico>');
  const dir = resolve(pos[0]);
  const H = analizarLogin(dir);
  console.log(`${H.length} hallazgos → ${join(dir, 'analisis', 'login.hallazgos.json')}`);
}
