import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clock, fold, highlight, makeIndex, snippet, type Doc } from './search-core.ts';

const doc = (id: string, es: string, en: string, kind: Doc['kind'] = 'lesson'): Doc => ({
  id,
  kind,
  title: { es: id, en: id },
  text: { es, en },
  href: `#/${id}`,
});

const docs = [
  doc('glorieta', 'En una glorieta tiene prioridad quien ya circula por ella.', 'In a roundabout, whoever is already on it has priority.'),
  doc('senal', 'La señal de ceda el paso obliga a ceder.', 'The yield sign means you must give way.', 'sign'),
  doc('adelantar', 'Para adelantar, señalice y compruebe el espejo.', 'To overtake, signal and check the mirror.'),
  doc('video', 'Una intersección es un cruce de vías.', 'An intersection is a road crossing.', 'video'),
];
const index = makeIndex(docs);
const ids = (q: string) => index.search(q).map((h) => h.doc.id);

test('fold drops accents, the tilde and case', () => {
  assert.equal(fold('SEÑAL Intersección'), 'senal interseccion');
});

test('a query matches Spanish or English, with or without accents', () => {
  assert.deepEqual(ids('roundabout'), ['glorieta']);
  assert.deepEqual(ids('glorieta'), ['glorieta']);
  assert.ok(ids('senal').includes('senal'));
  assert.ok(ids('interseccion').includes('video'));
});

test('words match by prefix and tolerate a typo in longer words', () => {
  assert.ok(ids('adelan').includes('adelantar'));
  assert.ok(ids('intersecion').includes('video'));
});

test('every word must match, unless no document has them all', () => {
  assert.deepEqual(ids('glorieta prioridad'), ['glorieta']);
  assert.deepEqual(new Set(ids('glorieta espejo')), new Set(['glorieta', 'adelantar']));
});

test('an empty query finds nothing', () => {
  assert.deepEqual(ids('   '), []);
});

test('highlight marks matched words in their original spelling', () => {
  const hit = highlight('La señal de ceda el paso', ['senal']).filter((p) => p.hit).map((p) => p.text);
  assert.deepEqual(hit, ['señal']);
});

test('snippet centres a long text on its first match and marks the cuts', () => {
  const long = `${'palabra '.repeat(60)}glorieta ${'otra '.repeat(60)}`;
  const pieces = snippet(long, ['glorieta'], 100);
  const text = pieces.map((p) => p.text).join('');
  assert.ok(text.startsWith('… ') && text.endsWith(' …'));
  assert.ok(pieces.some((p) => p.hit && p.text === 'glorieta'));
  assert.ok(text.length <= 110);
});

test('clock writes minutes and seconds', () => {
  assert.equal(clock(65.4), '1:05');
  assert.equal(clock(9), '0:09');
});
