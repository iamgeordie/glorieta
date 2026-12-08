import MiniSearch, { type SearchResult } from 'minisearch';

type Bi = { es: string; en: string };

/** What a search result is, which sets how it is shown and where it leads. */
export type Kind = 'lesson' | 'question' | 'sign' | 'word' | 'video' | 'phrase' | 'term' | 'fact';

/** One searchable thing. Every one carries both languages, and a query matches either. */
export type Doc = {
  id: string;
  kind: Kind;
  title: Bi;
  text: Bi;
  href: string;
  /** A sign's picture. */
  image?: string;
  /** A question's right answer and explanation, shown under the hit. */
  answer?: Bi;
  why?: Bi;
  /** Where in a video the line is said, in seconds. */
  at?: number;
};

/** Lowercase, without accents or ñ's tilde, so "senal", "señal" and "SEÑAL" are one word. */
export const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const FIELDS = ['titleEs', 'titleEn', 'textEs', 'textEn'] as const;

export type Index = { search: (q: string) => Hit[]; size: number };
export type Hit = { doc: Doc; score: number; terms: string[] };

/**
 * A full-text index over both languages. Words match by prefix ("adelant" finds "adelantar") and, from five letters,
 * with one or two typos. Every word of the query must match; if no document has them all, any word will do.
 */
export function makeIndex(docs: Doc[]): Index {
  const byId = new Map(docs.map((d) => [d.id, d]));
  const ms = new MiniSearch<Doc>({
    fields: [...FIELDS],
    extractField: (doc, field) => {
      if (field === 'id') return doc.id;
      const bi = field.startsWith('title') ? doc.title : doc.text;
      return field.endsWith('Es') ? bi.es : bi.en;
    },
    processTerm: (term) => {
      const t = fold(term);
      return t.length ? t : null;
    },
    searchOptions: {
      boost: { titleEs: 3, titleEn: 3 },
      prefix: true,
      fuzzy: (term) => (term.length >= 5 ? 0.2 : false),
    },
  });
  ms.addAll(docs);
  const run = (q: string, combineWith: 'AND' | 'OR') => ms.search(q, { combineWith });
  return {
    size: docs.length,
    search(q: string): Hit[] {
      if (!q.trim()) return [];
      let found: SearchResult[] = run(q, 'AND');
      if (!found.length) found = run(q, 'OR');
      return found.flatMap((r) => {
        const doc = byId.get(r.id as string);
        return doc ? [{ doc, score: r.score, terms: r.terms }] : [];
      });
    },
  };
}

/** A piece of shown text, and whether it is a word the query matched. */
export type Piece = { text: string; hit: boolean };

const WORD = /[\p{L}\p{N}]+/gu;

/** Splits text into pieces, marking every word that one of the matched terms is (or begins). */
export function highlight(text: string, terms: string[]): Piece[] {
  const want = terms.map(fold);
  const out: Piece[] = [];
  let last = 0;
  for (const m of text.matchAll(WORD)) {
    const w = fold(m[0]);
    if (!want.some((t) => w === t || w.startsWith(t))) continue;
    if (m.index > last) out.push({ text: text.slice(last, m.index), hit: false });
    out.push({ text: m[0], hit: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), hit: false });
  return out;
}

/** Does this text contain one of the matched terms? */
export const hasHit = (text: string, terms: string[]): boolean => highlight(text, terms).some((p) => p.hit);

/**
 * The part of a long text around its first matched word, about `size` characters, cut at word boundaries and
 * marked with an ellipsis where it was cut. Text without a match gives its beginning.
 */
export function snippet(text: string, terms: string[], size = 180): Piece[] {
  const clean = text.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
  if (clean.length <= size) return highlight(clean, terms);
  const pieces = highlight(clean, terms);
  let first = 0;
  let pos = 0;
  for (const p of pieces) {
    if (p.hit) {
      first = pos;
      break;
    }
    pos += p.text.length;
  }
  let start = Math.max(0, first - Math.round(size / 3));
  let end = Math.min(clean.length, start + size);
  start = Math.max(0, end - size);
  if (start > 0) start = clean.indexOf(' ', start) + 1 || start;
  if (end < clean.length) end = clean.lastIndexOf(' ', end) > start ? clean.lastIndexOf(' ', end) : end;
  const body = highlight(clean.slice(start, end), terms);
  return [...(start > 0 ? [{ text: '… ', hit: false }] : []), ...body, ...(end < clean.length ? [{ text: ' …', hit: false }] : [])];
}

/** "1:05" for 65 seconds. */
export const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
