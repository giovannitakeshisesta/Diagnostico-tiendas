// Parseo puro del HTML público: encabezados, secciones, filtros e idioma. Sin librerías.

const NAMED = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', uuml: 'ü', ntilde: 'ñ', ccedil: 'ç',
  Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Uuml: 'Ü', Ntilde: 'Ñ', Ccedil: 'Ç',
  agrave: 'à', egrave: 'è', ograve: 'ò', Agrave: 'À', Egrave: 'È', Ograve: 'Ò', middot: '·',
  iexcl: '¡', iquest: '¿', ndash: '–', mdash: '—', hellip: '…', laquo: '«', raquo: '»',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', euro: '€', copy: '©', reg: '®', trade: '™', deg: '°',
};

export function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return NAMED[e] ?? NAMED[e.toLowerCase()] ?? m;
  });
}

// Quita comentarios y bloques cuyo contenido no es texto visible de la página.
function stripInvisible(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
}

export function extractHeadings(html) {
  const out = [];
  const re = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi;
  for (const m of stripInvisible(html).matchAll(re)) {
    // El alt de las imágenes cuenta como texto: así un logo dentro del H1 se ve como tal.
    const inner = m[2].replace(/<img\b[^>]*\balt="([^"]*)"[^>]*>/gi, ' $1 ').replace(/<[^>]*>/g, ' ');
    const text = decodeEntities(inner).replace(/\s+/g, ' ').trim();
    out.push({ level: Number(m[1]), text });
  }
  return out;
}

function uniqueMatches(html, re) {
  return [...new Set([...html.matchAll(re)].map((m) => m[1]))];
}

export function extractSections(html) {
  return uniqueMatches(html, /\bid="shopify-section-([^"]+)"/g);
}

export function extractFilters(html) {
  return uniqueMatches(html, /\bname="(filter\.[^"]+)"/g);
}

export function extractLang(html) {
  const m = html.match(/<html\b[^>]*\blang="([^"]+)"/i);
  return m ? m[1] : null;
}
