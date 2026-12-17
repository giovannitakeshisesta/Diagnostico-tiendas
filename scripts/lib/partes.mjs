// Partes del diagnóstico: qué se descarga y qué se analiza en cada una.
// Cada consulta de graphql/foto/ declara su parte y sus scopes en la cabecera:
//   # Parte: productos
//   # Scopes: read_products
// Sin línea `# Parte:` la consulta es de la parte `base` (siempre incluida).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const PARTES = {
  resumen:     { requiere: [],         web: true,  sitemap: false, tema: false, analisis: [] },
  seo:         { requiere: [],         web: true,  sitemap: true,  tema: false, analisis: ['admin', 'tema', 'rendimiento', 'sitemap', 'urls'] },
  encabezados: { requiere: [],         web: true,  sitemap: false, tema: false, analisis: [] },
  login:       { requiere: ['tema'],   web: true,  sitemap: false, tema: false, analisis: ['login'] },
  productos:   { requiere: [],         web: false, sitemap: false, tema: false, analisis: [] },
  tema:        { requiere: [],         web: false, sitemap: false, tema: true,  analisis: [] },
  velocidad:   { requiere: [],         web: false, sitemap: false, tema: false, analisis: ['rendimiento'] }, // R20: la casilla Velocidad produce su análisis por sí sola
  chrome:      { requiere: [],         web: false, sitemap: false, tema: false, analisis: [] },
  // Revisión de traducciones (spec 2026-12-17): básica = la web en cada idioma; intermedia = el Admin (read_translations).
  idiomas:      { requiere: [],          web: true,  sitemap: false, tema: false, analisis: ['idiomas'] },
  traducciones: { requiere: ['idiomas'], web: false, sitemap: false, tema: false, analisis: ['traducciones'] },
};

// nombres: lista pedida (null = todas). Añade las dependencias y avisa de cuáles.
export function resolverPartes(nombres) {
  const pedidas = nombres == null ? Object.keys(PARTES) : [...nombres];
  for (const n of pedidas) {
    if (!PARTES[n]) throw new Error(`Parte desconocida: ${n}`);
  }
  const set = new Set(pedidas);
  const añadidas = [];
  for (const n of pedidas) {
    for (const req of PARTES[n].requiere) {
      if (!set.has(req)) { set.add(req); añadidas.push(req); }
    }
  }
  const partes = Object.keys(PARTES).filter((n) => set.has(n));
  const algun = (flag) => partes.some((n) => PARTES[n][flag]);
  return { partes, añadidas, web: algun('web'), sitemap: algun('sitemap'), tema: algun('tema') };
}

// Lee `# Parte:` y `# Scopes:` de la cabecera (tolera CRLF).
export function leerCabecera(texto) {
  let parte = 'base';
  let scopes = [];
  for (const linea of String(texto).split(/\r?\n/)) {
    const p = linea.match(/^#\s*Parte:\s*(\S+)\s*$/);
    if (p) parte = p[1];
    const s = linea.match(/^#\s*Scopes:\s*(.*?)\s*$/);
    if (s) scopes = s[1].split(',').map((x) => x.trim()).filter((x) => x && x !== '-'); // `-` = sin scope (R9)
  }
  return { parte, scopes };
}

function listar(dir) {
  return readdirSync(dir).filter((f) => f.endsWith('.graphql')).sort().map((f) => join(dir, f));
}

// Rutas (orden alfabético) de las consultas de queryDir cuya parte está activa.
export function conjuntosDe(queryDir, partes) {
  const activas = new Set([...partes, 'base']);
  return listar(queryDir).filter((ruta) => activas.has(leerCabecera(readFileSync(ruta, 'utf8')).parte));
}

// Scopes de las consultas activas; con la parte `tema`, también los de graphql/foto-tema/; con `traducciones`, los de graphql/foto-traducciones/.
export function scopesDe(rootDir, partes) {
  const rutas = conjuntosDe(join(rootDir, 'graphql', 'foto'), partes);
  if (partes.includes('tema')) rutas.push(...listar(join(rootDir, 'graphql', 'foto-tema')));
  if (partes.includes('traducciones')) rutas.push(...listar(join(rootDir, 'graphql', 'foto-traducciones')));
  const scopes = new Set();
  for (const ruta of rutas) {
    for (const s of leerCabecera(readFileSync(ruta, 'utf8')).scopes) scopes.add(s);
  }
  return [...scopes].sort();
}
