// Ejecuta el script de un informe ya generado (HTML con <script id="datos"> y el script de la
// plantilla) sobre un DOM de mentira: sirve para cazar errores de JavaScript que dejarían la página
// en blanco, sin navegador. Cada getElementById devuelve un elemento simple que guarda lo que se le
// escribe (innerHTML, textContent, value) y los listeners.
export function ejecutarInforme(html) {
  const datos = html.match(/<script id="datos" type="application\/json">([\s\S]*?)<\/script>/)[1];
  const script = html.match(/<script>\r?\n([\s\S]*?)<\/script>/)[1];
  const elementos = new Map();
  const elemento = (id) => {
    if (!elementos.has(id)) elementos.set(id, { id, value: '', innerHTML: '', textContent: '', escuchas: {}, dataset: {},
      addEventListener(tipo, fn) { this.escuchas[tipo] = fn; }, setAttribute() {}, append() {} });
    return elementos.get(id);
  };
  elemento('datos').textContent = datos;
  const document = { getElementById: elemento, documentElement: { dataset: {} } };
  new Function('document', script)(document);
  return { app: elemento('app'), elemento, documentElement: document.documentElement };
}
