import questions from './questions.json';
import phraseData from './phrases.json';
import extraData from './vocab-extra.json';
import { bi, type Bi } from '../i18n';

export type Term = { id: string; es: string; en: string };

/** Extra road vocabulary that the questions do not already teach. */
const extra: Array<{ es: string; en: string }> = extraData;

const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-');

function build(): Term[] {
  const seen = new Set<string>();
  const out: Term[] = [];
  const add = (es: string, en: string) => {
    const id = slug(es);
    if (seen.has(id)) return;
    seen.add(id);
    out.push({ id, es, en });
  };
  for (const q of questions) for (const t of q.terms ?? []) add(t.es, t.en);
  for (const { es, en } of extra) add(es, en);
  return out;
}

export const terms: Term[] = build();

export type Phrase = { id: string; say: Bi; do: Bi };

/** What the examiner says in the practical test, and what to do. Kept in JSON so the audio scripts can read it. */
export const phrases: Phrase[] = phraseData;

export const phraseTitle: Bi = bi('Frases del examinador', 'Examiner phrases');
