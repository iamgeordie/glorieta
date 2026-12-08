// Builds src/data/video-scripts.json, the spoken script of every published LinguaMama episode, so search can find a
// word in a video and open it at that moment. The source is the episode's production captions on LinguaMama's CDN:
// the Spanish render's Spanish captions and their English translation, which share the same cues and timings.
//
//   node scripts/build-video-scripts.mjs          write src/data/video-scripts.json
//   node scripts/build-video-scripts.mjs --check  fail if the file differs from the captions in production
//
// A planned episode (not built yet) has no captions and is left out, as everywhere else in the app.
import { readFileSync, writeFileSync } from 'node:fs';

const lm = JSON.parse(readFileSync(new URL('../src/data/linguamama.json', import.meta.url), 'utf8'));
const outPath = new URL('../src/data/video-scripts.json', import.meta.url);
const check = process.argv.includes('--check');

/** "00:01:02.500" or "01:02.500" in seconds. */
function seconds(stamp) {
  return stamp.split(':').reduce((acc, part) => acc * 60 + Number(part), 0);
}

/** The cues of a WebVTT file: start time in seconds and the text, lines joined by spaces. */
export function parseVtt(text) {
  const cues = [];
  for (const block of text.replace(/\r/g, '').split(/\n{2,}/)) {
    const lines = block.split('\n').filter(Boolean);
    const at = lines.findIndex((l) => l.includes('-->'));
    if (at === -1) continue;
    const start = seconds(lines[at].split('-->')[0].trim());
    const said = lines.slice(at + 1).join(' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (said) cues.push({ start: Math.round(start * 10) / 10, said });
  }
  return cues;
}

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

async function build() {
  const out = {};
  // One request at a time: a burst of parallel connections times out on some networks.
  for (const e of lm.episodes.filter((x) => !x.planned)) {
    const base = `${lm.cdn}/episodes/${e.slug}/chapters`;
    const es = parseVtt(await fetchText(`${base}/${lm.level}_es-ES-${e.slug}-captions.vtt`));
    const en = parseVtt(await fetchText(`${base}/${lm.level}_es-ES-en-${e.slug}-captions.vtt`));
    if (es.length !== en.length) throw new Error(`${e.slug}: ${es.length} Spanish cues but ${en.length} English ones`);
    out[e.slug] = es.map((c, i) => {
      if (Math.abs(c.start - en[i].start) > 0.05) throw new Error(`${e.slug}: cue ${i + 1} starts at ${c.start}s in Spanish, ${en[i].start}s in English`);
      return { t: c.start, es: c.said, en: en[i].said };
    });
  }
  return `${JSON.stringify(out, null, 1)}\n`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const fresh = await build();
  const count = Object.keys(JSON.parse(fresh)).length;
  if (check) {
    let current = '';
    try {
      current = readFileSync(outPath, 'utf8');
    } catch {
      // missing: reported below
    }
    if (current !== fresh) {
      console.error('src/data/video-scripts.json does not match the captions in production. Run: node scripts/build-video-scripts.mjs');
      process.exit(1);
    }
    console.log(`Video scripts: ${count} episode(s), up to date`);
  } else {
    writeFileSync(outPath, fresh);
    console.log(`Wrote src/data/video-scripts.json: ${count} episode(s)`);
  }
}
