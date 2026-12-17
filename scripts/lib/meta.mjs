// Registro de la foto: qué se descargó, qué falló y por qué (spec 7.6).
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

export function writeMeta(datosDir, meta) {
  mkdirSync(datosDir, { recursive: true });
  writeFileSync(join(datosDir, '_meta.json'), JSON.stringify(meta, null, 2));
}

// Una línea por conjunto, más tema y HTML, para la consola.
export function summarize(meta) {
  const lines = [`Foto de ${meta.tienda} · ${meta.fecha} · ${meta.estado}`];
  for (const c of meta.conjuntos) {
    const n = c.count == null ? '' : ` (${c.count})`;
    lines.push(`  ${c.status === 'ok' ? 'OK ' : '!! '} ${c.nombre}: ${c.status}${n}${c.mensaje ? ' — ' + c.mensaje : ''}`);
  }
  lines.push(`  tema: ${meta.tema.status}${meta.tema.files != null ? ` (${meta.tema.files} ficheros, ${meta.tema.downloaded} descargados)` : ''}`);
  lines.push(`  html: ${meta.html.status}${meta.html.paginas != null ? ` (${meta.html.paginas} páginas, ${meta.html.errores} con error)` : ''}`);
  if (meta.web?.status === 'bloqueada_por_contraseña') lines.push('  !!  web: la tienda tiene contraseña y no se dio: la web queda sin auditar (SHOPIFY_STOREFRONT_PASSWORD).');
  else if (meta.web?.status === 'contraseña_incorrecta') lines.push('  !!  web: la contraseña de la tienda online no entra: la web queda sin auditar.');
  // Solo si se pidió la parte (omitido sin mensaje = no se pidió).
  if (meta.traducciones?.status && (meta.traducciones.status !== 'omitido' || meta.traducciones.mensaje)) lines.push(`  traducciones: ${meta.traducciones.status}${meta.traducciones.recursos != null ? ` (${meta.traducciones.recursos} recursos, idiomas ${meta.traducciones.locales.join(', ')})` : ''}${meta.traducciones.mensaje ? ' — ' + meta.traducciones.mensaje : ''}`);
  return lines.join('\n');
}
