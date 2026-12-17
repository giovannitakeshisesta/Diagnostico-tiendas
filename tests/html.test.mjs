import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractHeadings, extractSections, extractFilters, extractLang } from '../scripts/lib/html.mjs';

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'pagina-ruido.html'), 'utf8');

test('extractHeadings: limpia etiquetas, entidades y espacios; ignora script/style/template/noscript', () => {
  assert.deepEqual(extractHeadings(html), [
    { level: 1, text: 'Camisa & Lino' },
    { level: 2, text: '' },
    { level: 3, text: 'El lino de L’Empordà' },
  ]);
});

test('extractSections: ids en orden y sin duplicados', () => {
  assert.deepEqual(extractSections(html), ['sections--1__header', 'template--2__main']);
});

test('extractFilters: nombres filter.* únicos y en orden', () => {
  assert.deepEqual(extractFilters(html), ['filter.p.m.custom.color', 'filter.v.price.gte']);
});

test('extractLang: atributo lang de <html>', () => {
  assert.equal(extractLang(html), 'es');
  assert.equal(extractLang('<html><body></body></html>'), null);
});

test('extractHeadings ignora encabezados dentro de comentarios HTML', () => {
  assert.deepEqual(extractHeadings('<!-- <h1>Viejo</h1> --><h1>Nuevo</h1>'), [{ level: 1, text: 'Nuevo' }]);
});

test('extractHeadings usa el alt de las imágenes (logo como H1)', () => {
  assert.deepEqual(extractHeadings('<h1><a href="/"><img src="l.png" alt="Mi Tienda"></a></h1>'), [{ level: 1, text: 'Mi Tienda' }]);
});

test('extractHeadings decodifica entidades con nombre habituales en español', () => {
  assert.deepEqual(extractHeadings('<h2>Env&iacute;o &ndash; Espa&ntilde;a &rsquo;24 &iquest;s&iacute;?</h2>'), [{ level: 2, text: 'Envío – España ’24 ¿sí?' }]);
});
