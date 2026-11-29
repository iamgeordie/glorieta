// Builds src/data/game.json, the data behind the vocabulary game, from the course's own lesson terms and the reviewed
// trap sets (src/data/traps.json). The game writes no English of its own: every meaning is a gloss the course gives.
//
//   node scripts/build-game-data.mjs          write src/data/game.json
//   node scripts/build-game-data.mjs --check  fail if game.json is stale or any question could have two right answers
//
// What it guarantees, and --check enforces:
// - Every trap quote still matches, word for word, the lesson block it was copied from.
// - Every trap member is a term the course teaches.
// - No word's list of wrong options holds a term that means the same thing as it, or as another option, so every
//   question the game can build from it has exactly one right answer.
import { readFileSync, writeFileSync } from 'node:fs';

const read = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const outPath = new URL('../src/data/game.json', import.meta.url);
const check = process.argv.includes('--check');
const problems = [];

// Must match slug() in src/data/vocab.ts, so a game word and a flashcard share one review schedule.
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-');

const order = read('../src/data/learn/order.json');
const modules = order.map((id) => read(`../src/data/learn/modules/${id}.json`));
const traps = read('../src/data/traps.json');

// A lesson gloss is either plain ("solid line") or "exam wording (exam) / plain wording".
function splitGloss(en) {
  const m = /^(.+?) \(exam\) \/ (.+)$/.exec(en);
  return m ? { en: m[2], exam: m[1] } : { en };
}

// The senses a term can be read as, for spotting two terms that mean the same: Spanish alternatives ("glorieta /
// rotonda") and English glosses split on "/" and ",", without asides in brackets, articles or a leading "to".
// Plurals fold to the singular ("luces de posición" is "luz de posición", "beams" is "beam").
const singular = (w) => (w === 'luces' ? 'luz' : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const clean = (s) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\([^)]*\)/g, ' ')
    .replace(/^\s*(el|la|los|las|the|a|an|to)\s+/, '').replace(/[^a-z0-9]+/g, ' ').trim()
    .split(' ').map(singular).join(' ');
const parts = (s) => s.split(/\s*[\/,]\s*/).map(clean).filter(Boolean);
const sensesOf = (w) => ({ es: new Set(parts(w.es)), en: new Set([...parts(w.en), ...(w.exam ? parts(w.exam) : [])]) });
const overlap = (a, b) => [...a].some((x) => b.has(x));
// Terms the course glosses differently that still mean the same, or where one is a kind of the other: reviewed by
// hand, and never offered side by side.
const exclusions = read('../src/data/game-exclusions.json');
const group = new Map();
exclusions.forEach((g, i) => g.forEach((es) => group.set(slug(es), i)));
const sameMeaning = (a, b) =>
  a.id === b.id || overlap(a.s.es, b.s.es) || overlap(a.s.en, b.s.en) || (group.has(a.id) && group.get(a.id) === group.get(b.id));

// Trap members and where each trap is taught.
const trapOf = new Map();
const pinned = new Map();
const trapsOut = [];
for (const t of traps) {
  const quotes = t.quotes.map((q) => {
    const [ml, sb] = q.at.split('#');
    const [moduleId, lessonId] = ml.split('/');
    const [step, block] = sb.split('.').map(Number);
    const text = modules.find((m) => m.id === moduleId)?.lessons.find((l) => l.id === lessonId)?.steps[step]?.blocks[block]?.text;
    if (!text || text.es !== q.es || text.en !== q.en) problems.push(`trap ${t.id}: quote at ${q.at} no longer matches the lesson`);
    return { es: q.es, en: q.en, moduleId, lessonId, step };
  });
  for (const m of t.members) {
    trapOf.set(slug(m.es), t.id);
    pinned.set(slug(m.es), m.en);
  }
  trapsOut.push({ id: t.id, title: t.title, members: t.members.map((m) => slug(m.es)), quotes });
}

// One record per Spanish term for the whole course, from the first lesson that teaches it, so a term has one gloss
// everywhere (its exam wording comes from whichever lesson gives one). Each module lists the terms its lessons teach, including ones first taught elsewhere.
const examOf = new Map();
for (const m of modules) for (const l of m.lessons) for (const t of l.terms ?? []) {
  const g = splitGloss(t.en);
  if (g.exam && !examOf.has(slug(t.es))) examOf.set(slug(t.es), g.exam);
}
const words = new Map();
const lessonTerms = new Map();
const modulesOut = [];
for (const m of modules) {
  const ids = [];
  for (const l of m.lessons) {
    const inLesson = [];
    for (const t of l.terms ?? []) {
      const id = slug(t.es);
      inLesson.push(id);
      if (!ids.includes(id)) ids.push(id);
      if (words.has(id)) continue;
      const g = splitGloss(pinned.get(id) ?? t.en);
      // Exam wording only where it differs from the plain gloss: otherwise there is nothing to learn.
      const examRaw = g.exam ?? examOf.get(id);
      const exam = examRaw && !parts(examRaw).some((x) => parts(g.en).includes(x)) ? examRaw : undefined;
      words.set(id, { id, es: t.es, en: g.en, ...(exam ? { exam } : {}), module: m.id, lesson: l.id, ...(trapOf.has(id) ? { trap: trapOf.get(id) } : {}) });
    }
    lessonTerms.set(`${m.id}/${l.id}`, inLesson);
  }
  modulesOut.push({ id: m.id, title: m.title, words: ids });
}
// Road vocabulary the lessons use but do not list among their key terms (each lesson lists at most eight). Each entry
// names the lesson that uses it, which is where the game links to and draws its wrong options from.
for (const x of read('../src/data/game-extra.json')) {
  const id = slug(x.es);
  const [moduleId, lessonId] = x.at.split('/');
  const mod = modulesOut.find((m) => m.id === moduleId);
  const inLesson = lessonTerms.get(x.at);
  if (!mod || !inLesson) {
    problems.push(`game-extra.json: ${x.es}: no lesson ${x.at}`);
    continue;
  }
  if (words.has(id)) {
    problems.push(`game-extra.json: ${x.es} is already a lesson term`);
    continue;
  }
  const g = splitGloss(x.en);
  const exam = g.exam && !parts(g.exam).some((p) => parts(g.en).includes(p)) ? g.exam : undefined;
  words.set(id, { id, es: x.es, en: g.en, ...(exam ? { exam } : {}), module: moduleId, lesson: lessonId });
  inLesson.push(id);
  mod.words.push(id);
}
for (const t of trapsOut) for (const id of t.members) if (!words.has(id)) problems.push(`trap ${t.id}: member ${id} is not a lesson term`);
for (const es of exclusions.flat()) if (!words.has(slug(es))) problems.push(`game-exclusions.json: ${es} is not a lesson term`);

const senses = new Map([...words.values()].map((w) => [w.id, sensesOf(w)]));
const same = (a, b) => sameMeaning({ id: a, s: senses.get(a) }, { id: b, s: senses.get(b) });

// Take up to POOL candidates in order, leaving out any that means the same as the word or as one already taken.
const POOL = 10;
function pick(id, candidates) {
  const pool = [];
  for (const c of candidates) {
    if (pool.length >= POOL || pool.includes(c) || same(id, c) || pool.some((p) => same(p, c))) continue;
    pool.push(c);
  }
  return pool;
}

// Wrong options for each word: its trap partners first (wherever they are taught), then the rest of the lesson that
// first teaches it, then the rest of that module.
const examIds = [...words.values()].filter((w) => w.exam).map((w) => w.id);
for (const w of words.values()) {
  const partners = w.trap ? trapsOut.find((t) => t.id === w.trap).members : [];
  const lesson = lessonTerms.get(`${w.module}/${w.lesson}`);
  const module = modulesOut.find((m) => m.id === w.module).words;
  w.pool = pick(w.id, [...partners, ...lesson, ...module]);
  if (w.pool.length < 3) problems.push(`${w.id}: only ${w.pool.length} safe wrong options`);
  // The exam's English wording: wrong options are other exam wordings from anywhere in the course.
  if (w.exam) {
    w.examPool = pick(w.id, [...partners.filter((p) => words.get(p)?.exam), ...examIds]);
    if (w.examPool.length < 3) problems.push(`exam wording for ${w.id}: only ${w.examPool.length} safe wrong options`);
  }
}

const out = `${JSON.stringify({ words: Object.fromEntries(words), modules: modulesOut, traps: trapsOut })}\n`;
// The word ids alone, for the home page's progress line without loading the whole game.
const idsPath = new URL('../src/data/game-ids.json', import.meta.url);
const idsOut = `${JSON.stringify([...words.keys()])}\n`;
if (check) {
  if (readFileSync(outPath, 'utf8') !== out) problems.push('src/data/game.json is stale: run `npm run game:data`');
  if (readFileSync(idsPath, 'utf8') !== idsOut) problems.push('src/data/game-ids.json is stale: run `npm run game:data`');
} else {
  writeFileSync(outPath, out);
  writeFileSync(idsPath, idsOut);
}
if (problems.length) {
  console.error(`Vocabulary game data:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`Vocabulary game: ${words.size} words in ${modulesOut.length} modules, ${trapsOut.length} trap sets, ${examIds.length} exam wordings${check ? ', OK' : ', written'}.`);
