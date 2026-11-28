// Every examiner phrase must have a clip rendered from its current Spanish text, and that clip must be live in the
// glorieta-assets bucket. A phrase edited without re-rendering fails here (and so the deploy): run
// `npm run audio:phrases` and commit src/data/phrase-audio.json.
import { readFileSync } from 'node:fs';
import { MEDIA_ORIGIN, clipKey, loadPhrases, manifestPath } from './phrase-audio-lib.mjs';

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const problems = [];
for (const p of loadPhrases()) {
  const want = clipKey(p.say.es);
  if (manifest.clips[p.id] !== want) {
    problems.push(`${p.id}: manifest has ${manifest.clips[p.id] ?? 'no clip'}, text needs ${want}`);
    continue;
  }
  const res = await fetch(`${MEDIA_ORIGIN}/${want}`, { method: 'HEAD' });
  if (!res.ok) problems.push(`${p.id}: ${MEDIA_ORIGIN}/${want} returned ${res.status}`);
}
if (manifest.origin !== MEDIA_ORIGIN) problems.push(`manifest origin ${manifest.origin} is not ${MEDIA_ORIGIN}`);
if (problems.length) {
  console.error(`Phrase audio is out of date. Run \`npm run audio:phrases\`.\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`Phrase audio: ${Object.keys(manifest.clips).length} clips live.`);
