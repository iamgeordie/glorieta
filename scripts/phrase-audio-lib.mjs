// Shared by the phrase audio render script and the deploy check: where each clip lives and how its name is derived.
// A clip's name is a hash of the voice and the exact Spanish text, so editing a phrase gives it a new file and the
// check sees the old one no longer matches.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const MEDIA_ORIGIN = 'https://media.glorieta.anaidic.com';
export const BUCKET = 'glorieta-assets';
// The es-ES default voice in LinguaMama Studio (list_locales), so Glorieta sounds like the Guiri al Volante episodes.
export const VOICE = 'es-ES-Ximena:DragonHDLatestNeural';
export const FORMAT = 'audio-24khz-96kbitrate-mono-mp3';

export const phrasesPath = new URL('../src/data/phrases.json', import.meta.url);
export const manifestPath = new URL('../src/data/phrase-audio.json', import.meta.url);

export const loadPhrases = () => JSON.parse(readFileSync(phrasesPath, 'utf8'));

export function clipKey(text, voice = VOICE) {
  const sha = createHash('sha256').update(`${voice}\n${FORMAT}\n${text}`).digest('hex').slice(0, 16);
  return `phrases/v1/${sha}.mp3`;
}
