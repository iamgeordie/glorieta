// Renders the examiner phrases to speech with Azure TTS, uploads each clip to the glorieta-assets R2 bucket, and writes
// src/data/phrase-audio.json for the app. Run it after changing src/data/phrases.json, then commit the manifest.
//
//   npm run audio:phrases            render only phrases whose clip is missing or whose text changed
//   npm run audio:phrases -- --force render every phrase again
//
// Credentials come from the environment, else from 1Password (the shared Applied Relevance TTS resource and the AR
// Cloudflare token). They are used on this machine only: the site serves finished mp3 files and holds no key.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BUCKET, FORMAT, MEDIA_ORIGIN, VOICE, clipKey, loadPhrases, manifestPath } from './phrase-audio-lib.mjs';

const CF_ACCOUNT = 'b874dcd2a5021696567c4cf127e875b3';
const force = process.argv.includes('--force');

const secret = (envName, ref) => process.env[envName]?.trim() || execFileSync('op', ['read', ref], { encoding: 'utf8' }).trim();

const escapeXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ssml = (text) =>
  `<speak version="1.0" xml:lang="es-ES"><voice name="${VOICE}">${escapeXml(text)}</voice></speak>`;

async function synthesize(key, region, text) {
  const res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': FORMAT,
      'User-Agent': 'glorieta-phrase-audio',
    },
    body: ssml(text),
  });
  if (!res.ok) throw new Error(`Azure TTS ${res.status} for "${text}": ${await res.text()}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1000) throw new Error(`Azure TTS returned ${buf.length} bytes for "${text}"`);
  return buf;
}

const exists = async (url) => (await fetch(url, { method: 'HEAD' })).ok;

const phrases = loadPhrases();
const todo = [];
for (const p of phrases) {
  const key = clipKey(p.say.es);
  if (force || !(await exists(`${MEDIA_ORIGIN}/${key}`))) todo.push({ p, key });
}
console.log(`${phrases.length} phrases, ${todo.length} to render.`);

if (todo.length) {
  const azureKey = secret('AZURE_SPEECH_KEY', 'op://AppliedRelevance/Azure TTS - applied-relevance-tts/key1');
  const region = secret('AZURE_SPEECH_REGION', 'op://AppliedRelevance/Azure TTS - applied-relevance-tts/region');
  const env = {
    ...process.env,
    CLOUDFLARE_ACCOUNT_ID: CF_ACCOUNT,
    CLOUDFLARE_API_TOKEN: secret('CLOUDFLARE_API_TOKEN', 'op://AppliedRelevance/AR Cloudflare Master Token/token'),
  };
  const dir = mkdtempSync(join(tmpdir(), 'glorieta-audio-'));
  try {
    for (const { p, key } of todo) {
      const file = join(dir, `${p.id}.mp3`);
      writeFileSync(file, await synthesize(azureKey, region, p.say.es));
      execFileSync(
        'npx',
        ['wrangler', 'r2', 'object', 'put', `${BUCKET}/${key}`, '--file', file, '--remote',
          '--content-type', 'audio/mpeg', '--cache-control', 'public, max-age=31536000, immutable'],
        { env, stdio: ['ignore', 'ignore', 'inherit'] },
      );
      console.log(`${p.id}  ${key}  ${p.say.es}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const clips = Object.fromEntries(phrases.map((p) => [p.id, clipKey(p.say.es)]));
writeFileSync(manifestPath, `${JSON.stringify({ origin: MEDIA_ORIGIN, voice: VOICE, clips }, null, 2)}\n`);
console.log(`Wrote ${manifestPath.pathname}`);
