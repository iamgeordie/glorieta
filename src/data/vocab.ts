import phraseData from './phrases.json';
import { bi, type Bi } from '../i18n';

export type Phrase = { id: string; say: Bi; do: Bi };

/** What the examiner says in the practical test, and what to do. Kept in JSON so the audio scripts can read it. */
export const phrases: Phrase[] = phraseData;

export const phraseTitle: Bi = bi('Frases del examinador', 'Examiner phrases');
