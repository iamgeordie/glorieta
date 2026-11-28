// Every examiner phrase and vocabulary card must have a clip rendered from its current Spanish text, and that clip
// must be live in the glorieta-assets bucket. A line edited without re-rendering fails here (and so the deploy): run
// `npm run audio:phrases` and commit src/data/phrase-audio.json.
import { readFileSync } from 'node:fs';
import { MEDIA_ORIGIN, clipKey, loadLines, manifestPath } from './phrase-audio-lib.mjs';

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const problems = [];
const live = [];
for (const [group, list] of Object.entries(loadLines())) {
  for (const line of list) {
    const want = clipKey(group, line.text);
    const have = manifest[group]?.[line.id];
    if (have !== want) problems.push(`${group}/${line.id}: manifest has ${have ?? 'no clip'}, text needs ${want}`);
    else live.push(want);
  }
}
if (manifest.origin !== MEDIA_ORIGIN) problems.push(`manifest origin ${manifest.origin} is not ${MEDIA_ORIGIN}`);
// A few requests at a time: hundreds at once time out.
const results = [];
for (let i = 0; i < live.length; i += 8) {
  const batch = live.slice(i, i + 8);
  results.push(...(await Promise.all(batch.map(async (key) => [key, (await fetch(`${MEDIA_ORIGIN}/${key}`, { method: 'HEAD' })).status]))));
}
for (const [key, status] of results) if (status !== 200) problems.push(`${MEDIA_ORIGIN}/${key} returned ${status}`);
if (problems.length) {
  console.error(`Audio is out of date. Run \`npm run audio:phrases\`.\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`Audio: ${live.length} clips live.`);
