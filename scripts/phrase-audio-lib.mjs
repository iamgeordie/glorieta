// Shared by the audio render script and the deploy check: which Spanish lines get a clip, where each clip lives, and
// how its name is derived. A clip's name is a hash of the voice, format and spoken text, so editing a line gives it a
// new file and the check sees the old one no longer matches.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const MEDIA_ORIGIN = 'https://media.glorieta.anaidic.com';
export const BUCKET = 'glorieta-assets';
// A male Castilian voice for the examiner. Glorieta's own choice: Studio's es-ES default is unchanged.
export const VOICE = 'es-ES-AlvaroNeural';
export const FORMAT = 'audio-24khz-96kbitrate-mono-mp3';

const read = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
export const manifestPath = new URL('../src/data/phrase-audio.json', import.meta.url);

// Question terms and the extra list first, as build() in src/data/vocab.ts does, then the lesson terms; the first
// spelling wins per slug.
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-');
function loadTerms() {
  const seen = new Set();
  const out = [];
  const add = ({ es }) => {
    const id = slug(es);
    if (seen.has(id)) return;
    seen.add(id);
    out.push({ id, es });
  };
  for (const q of read('../src/data/questions.json')) for (const t of q.terms ?? []) add(t);
  for (const t of read('../src/data/vocab-extra.json')) add(t);
  // Then every term the course lessons teach, which the vocabulary game plays.
  for (const id of read('../src/data/learn/order.json')) {
    for (const l of read(`../src/data/learn/modules/${id}.json`).lessons) for (const t of l.terms ?? []) add(t);
  }
  return out;
}

/** Every line that gets a clip, by manifest group. */
export function loadLines() {
  return {
    phrases: read('../src/data/phrases.json').map((p) => ({ id: p.id, text: p.say.es })),
    terms: loadTerms().map((t) => ({ id: t.id, text: t.es })),
  };
}

// How Spanish drivers say the abbreviations on the cards.
const SPOKEN = {
  ITV: 'i te uve', SRI: 'ese erre i', V16: 'uve dieciséis', 'V-16': 'uve dieciséis', 'V-20': 'uve veinte', ORA: 'ora',
  VAO: 'vao', VMP: 'uve eme pe', MMA: 'eme eme a', ABS: 'a be ese', ZBE: 'zeta be e', SOS: 'ese o ese', GPS: 'ge pe ese',
  ADAS: 'adas', 112: 'uno uno dos', NO: 'no',
};

const escapeXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The SSML body for one card: alternatives and asides become short pauses, abbreviations are spoken as words. */
export function spoken(text) {
  return escapeXml(text)
    .replace(/\s*\/\s*/g, ', ')
    .replace(/\s*\(([^)]*)\)/g, ', $1')
    .replace(/\b(ITV|SRI|V-?16|V-20|ORA|VAO|VMP|MMA|ABS|ZBE|SOS|GPS|ADAS|112|NO)\b/g, (m) => `<sub alias="${SPOKEN[m]}">${m}</sub>`);
}

export function clipKey(group, text, voice = VOICE) {
  const sha = createHash('sha256').update(`${voice}\n${FORMAT}\n${spoken(text)}`).digest('hex').slice(0, 16);
  return `${group}/v1/${sha}.mp3`;
}
