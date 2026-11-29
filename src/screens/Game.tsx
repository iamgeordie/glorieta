import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import game from '../data/game.json';
import { bi, Peek, T, type Bi } from '../i18n';
import { buildQueue, shuffle } from '../lib/quiz';
import { State } from 'ts-fsrs';
import { grade, progress } from '../lib/store';
import { clipUrl, sayTerm, Speak } from '../Speak';

// The vocabulary game. Every word, meaning and explanation comes from the course (built into game.json by
// scripts/build-game-data.mjs, which also guarantees each question has exactly one right answer). Each word's review
// schedule is kept under the id `v:<slug>`, the id the old flashcards used, so their history carries over.

type Word = { id: string; es: string; en: string; exam?: string; module: string; lesson: string; trap?: string; pool: string[]; examPool?: string[] };
type Quote = Bi & { moduleId: string; lessonId: string; step: number };
type Trap = { id: string; title: Bi; members: string[]; quotes: Quote[] };
type Mod = { id: string; title: Bi; words: string[] };

const words = game.words as Record<string, Word>;
const traps = game.traps as Trap[];
const mods = game.modules as Mod[];

/** A word by id; game.json is checked at deploy, so an unknown id is a bug worth seeing. */
function word(id: string): Word {
  const w = words[id];
  if (!w) throw new Error(`game.json has no word "${id}"`);
  return w;
}

const G = {
  title: bi('Juego de vocabulario', 'Vocabulary game'),
  pick: bi('Elige un tema. Cada ronda tiene seis palabras del curso, con audio y con las trampas típicas del examen.', 'Pick a topic. Each round has six words from the course, with audio and the usual exam traps.'),
  words: (n: number) => bi(`${n} palabras`, `${n} words`),
  read: bi('¿Qué significa?', 'What does it mean?'),
  reverse: bi('¿Cómo se dice en español?', 'How do you say it in Spanish?'),
  exam: bi('En la versión en inglés del examen, esto se llama:', 'In the English version of the exam, this is called:'),
  pairs: bi('Une cada palabra con su significado.', 'Match each word with its meaning.'),
  mixups: bi('Lo que confundiste', 'What you mixed up'),
  mixup: (a: Word, b: Word) =>
    bi(
      `**${a.es}** no es «${b.en}»: eso es **${b.es}**. **${a.es}** es «${a.en}».`,
      `**${a.es}** is not “${b.en}”: that is **${b.es}**. **${a.es}** means “${a.en}”.`,
    ),
  slow: bi('Más despacio', 'Slower'),
  next: bi('Continuar', 'Continue'),
  right: bi('¡Bien!', 'Right!'),
  wrong: bi('No es eso.', 'Not quite.'),
  answer: bi('La respuesta:', 'The answer:'),
  trap: bi('Trampa del examen', 'Exam trap'),
  seeLesson: bi('Verlo en la lección', 'See it in the lesson'),
  done: bi('Ronda terminada', 'Round complete'),
  score: (r: number, n: number) => bi(`${r} de ${n} a la primera`, `${r} of ${n} right first time`),
  streak: (n: number) => bi(`Mejor racha: ${n} seguidas`, `Best streak: ${n} in a row`),
  missed: bi('Para repasar', 'To review'),
  again: bi('Otra ronda', 'Another round'),
  topics: bi('Otros temas', 'Other topics'),
  quit: bi('Salir', 'Quit'),
  known: (n: number, of: number) => bi(`${n} de ${of} dominadas`, `${n} of ${of} mastered`),
  work: (n: number) => bi(`${n} por reforzar`, `${n} to work on`),
  standingHint: bi(
    'Una palabra queda dominada cuando la aciertas en dos rondas. Si la fallas, vuelve a «por reforzar».',
    'A word is mastered once you get it right in two rounds. Miss it and it goes back to “to work on”.',
  ),
  review: bi('Repasar lo que falla', 'Work on my weak words'),
  reviewTitle: bi('Lo que falla', 'Weak words'),
  reviewEmpty: bi('No tienes palabras por reforzar. Juega un tema para empezar.', 'You have no words to work on. Play a topic to start.'),
  points: bi('puntos', 'points'),
  streakNow: (n: number) => bi(`Racha ${n}`, `Streak ${n}`),
  gained: (n: number) => bi(`+${n} palabras dominadas`, `+${n} words mastered`),
  lost: (n: number) => bi(`${n} vuelven a «por reforzar»`, `${n} back to “to work on”`),
  perfect: bi('¡Ronda perfecta!', 'Perfect round!'),
  scoring: bi('10 puntos por acierto, 5 más con racha de 3 o más, 5 por acertar al repetir.', '10 points a right answer, 5 more on a streak of 3 or more, 5 for a retry you get right.'),
};

// Where a word stands, from its review schedule: mastered once it has graduated to
// review (two right rounds), back to "work on" after any miss.
type Standing = 'new' | 'work' | 'known';
function standing(id: string): Standing {
  const e = progress.value[`v:${id}`];
  return !e ? 'new' : e.card.state === State.Review ? 'known' : 'work';
}
function tally(ids: string[]) {
  let known = 0;
  let work = 0;
  for (const id of ids) {
    const s = standing(id);
    if (s === 'known') known++;
    else if (s === 'work') work++;
  }
  return { known, work, total: ids.length };
}
const allIds = Object.keys(words);
const REVIEW = 'review';

// Points: a first-try answer is worth 10, with 5 more on a streak of three or more; a missed question answered right
// when it comes back is worth 5.
const pointsFor = (retry: boolean, streak: number) => (retry ? 5 : 10 + (streak >= 3 ? 5 : 0));

type Kind = 'listen' | 'read' | 'reverse' | 'exam';
type Step = { kind: Kind; word: string } | { kind: 'pairs'; words: string[] };

const lessonHref = (m: string, l: string, step?: number) => `#/learn/${m}/${l}${step === undefined ? '' : `/${step}`}`;
const sayable = (id: string) => clipUrl('terms', id) !== null;

/** Three wrong options: the word's trap partners first, then others from its pool. */
function wrongOptions(w: Word, pool: string[]): string[] {
  const partners = w.trap ? pool.filter((id) => words[id]?.trap === w.trap) : [];
  const rest = shuffle(pool.filter((id) => !partners.includes(id)));
  return [...partners, ...rest].slice(0, 3);
}

/** The words a round draws from: a module's, or every word that needs work. */
const poolOf = (moduleId: string) => (moduleId === REVIEW ? allIds.filter((id) => standing(id) === 'work') : mods.find((x) => x.id === moduleId)?.words ?? []);

function plan(moduleId: string): { steps: Step[]; ids: string[] } {
  const m = { words: poolOf(moduleId) };
  if (m.words.length === 0) return { steps: [], ids: [] };
  const { queue } = buildQueue(m.words.map((id) => ({ id: `v:${id}`, word: id })), 6);
  // Words due for review and new words first; once a module has neither, the round still plays, with words picked at
  // random from it.
  const ids = queue.map((q) => q.word);
  for (const id of shuffle(m.words)) if (ids.length < 6 && !ids.includes(id)) ids.push(id);
  // The exam's English wording matters to anyone taking the test in English: when the module has terms with one,
  // every round includes at least one of them.
  const withExam = shuffle(m.words.filter((id) => word(id).exam));
  const examPick = withExam[0];
  if (examPick && !ids.some((id) => word(id).exam)) ids[ids.length - 1] = examPick;
  // First pass: see and hear the word, and pick its meaning.
  const first: Step[] = ids.map((id) => ({ kind: sayable(id) ? 'listen' : 'read', word: id }));
  // Second pass: the exam's English wording where the course gives one, otherwise say it in Spanish.
  const second: Step[] = ids.map((id) => ({ kind: word(id).exam ? 'exam' : 'reverse', word: id }));
  // Match the first word with four words from its pool: the pool is built so no two of them mean the same.
  const lead = ids[0];
  const pairs: Step[] = lead ? [{ kind: 'pairs', words: shuffle([lead, ...word(lead).pool.slice(0, 4)]) }] : [];
  return { steps: [...first, ...pairs, ...shuffle(second)], ids };
}

// Short tones for right and wrong, made in the browser.
let ctx: AudioContext | null = null;
function tone(ok: boolean) {
  try {
    ctx ??= new AudioContext();
    const t = ctx.currentTime;
    (ok ? [660, 880] : [220]).forEach((f, i) => {
      const o = ctx!.createOscillator();
      const g = ctx!.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.15, t + i * 0.09 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.09 + (ok ? 0.18 : 0.3));
      o.connect(g).connect(ctx!.destination);
      o.start(t + i * 0.09);
      o.stop(t + i * 0.09 + 0.35);
    });
  } catch {
    // no audio context: the game works silently
  }
}


export function Game({ moduleId }: { moduleId: string }) {
  if (moduleId !== REVIEW && !mods.some((m) => m.id === moduleId)) return <Topics />;
  return <Round key={moduleId} moduleId={moduleId} />;
}

/** How much of a set of words is mastered (green) and still to work on (amber). */
function Meter({ known, work, total }: { known: number; work: number; total: number }) {
  return (
    <span class="game-meter" aria-hidden="true">
      <span class="known" style={{ width: `${(known / total) * 100}%` }} />
      <span class="work" style={{ width: `${(work / total) * 100}%` }} />
    </span>
  );
}

function Topics() {
  // Reading the signal subscribes the page to progress changes.
  progress.value;
  const all = tally(allIds);
  return (
    <section>
      <h1><T t={G.title} /></h1>
      <p class="muted"><T t={G.pick} /></p>
      <div class="card game-standing">
        <p><strong><T t={G.known(all.known, all.total)} /></strong> · <T t={G.work(all.work)} /></p>
        <Meter {...all} />
        <p class="muted small"><T t={G.standingHint} /></p>
        {all.work > 0 && (
          <a class="primary" href={`#/play/${REVIEW}`}><span><T t={G.review} />{` (${all.work})`}</span></a>
        )}
      </div>
      <ul class="list">
        {mods.map((m) => {
          const t = tally(m.words);
          return (
            <li key={m.id}>
              <a class="tile" href={`#/play/${m.id}`}>
                <strong><T t={m.title} /></strong>
                <Meter {...t} />
                <small>
                  <T t={t.known || t.work ? G.known(t.known, t.total) : G.words(t.total)} />
                  {t.work > 0 && <> · <T t={G.work(t.work)} /></>}
                </small>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// A mix-up in the matching exercise: the Spanish term `a` was matched with the meaning of `b`.
type Mixup = { a: string; b: string };
type Outcome = { ok: boolean; picked?: string; mixups?: Mixup[] };

function Round({ moduleId }: { moduleId: string }) {
  const [seed, setSeed] = useState(0);
  const { steps: initial, ids } = useMemo(() => plan(moduleId), [moduleId, seed]);
  const [steps, setSteps] = useState(initial);
  const [index, setIndex] = useState(0);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const missed = useRef(new Set<string>());
  const requeued = useRef(new Set<number>());
  const [streak, setStreak] = useState(0);
  const [best, setBest] = useState(0);
  const [graded, setGraded] = useState(false);
  const [score, setScore] = useState(0);
  const [gain, setGain] = useState<{ n: number; at: number } | null>(null);
  // Where the round's words stood before it, to report what the round changed.
  const before = useMemo(() => new Map(allIds.map((id) => [id, standing(id)])), [ids]);
  const [after, setAfter] = useState<Map<string, Standing> | null>(null);

  useEffect(() => {
    setSteps(initial);
    setIndex(0);
    setOutcome(null);
    missed.current = new Set();
    requeued.current = new Set();
    setStreak(0);
    setBest(0);
    setGraded(false);
    setScore(0);
    setGain(null);
    setAfter(null);
  }, [initial]);

  const step = steps[index];
  const title = moduleId === REVIEW ? G.reviewTitle : mods.find((m) => m.id === moduleId)!.title;

  // At the end of the round each word is graded once: right only if it was never missed. Words that only appeared
  // in the matching exercise are graded when they were mixed up: the mix-up is real, a clean match is weak evidence.
  useEffect(() => {
    if (step || graded || ids.length === 0) return;
    const gradedIds = [...new Set([...ids, ...missed.current])];
    for (const id of gradedIds) grade(`v:${id}`, !missed.current.has(id), 'vocab');
    setAfter(new Map(gradedIds.map((id) => [id, standing(id)])));
    setGraded(true);
  }, [step, graded, ids]);

  if (ids.length === 0) {
    return (
      <section class="center">
        <h1><T t={title} /></h1>
        <p><T t={G.reviewEmpty} /></p>
        <div class="actions"><a class="primary" href="#/play"><T t={G.topics} /></a></div>
      </section>
    );
  }

  if (!step) {
    const right = ids.filter((id) => !missed.current.has(id)).length;
    const changed = after ? [...after] : [];
    const gained = changed.filter(([id, s]) => s === 'known' && before.get(id) !== 'known').length;
    const lost = changed.filter(([id, s]) => s !== 'known' && before.get(id) === 'known').length;
    const all = tally(moduleId === REVIEW ? allIds : mods.find((m) => m.id === moduleId)!.words);
    return (
      <section class="center">
        <h1><T t={right === ids.length ? G.perfect : G.done} /></h1>
        <p class="bignum">{score} <small class="muted"><T t={G.points} /></small></p>
        <p><T t={G.score(right, ids.length)} /> · <T t={G.streak(best)} /></p>
        {gained > 0 && <p class="game-gain"><T t={G.gained(gained)} /></p>}
        {lost > 0 && <p class="muted"><T t={G.lost(lost)} /></p>}
        <div class="game-standing">
          <p class="small"><T t={title} />: <T t={G.known(all.known, all.total)} />{all.work > 0 && <> · <T t={G.work(all.work)} /></>}</p>
          <Meter {...all} />
        </div>
        <p class="muted small"><T t={G.scoring} /></p>
        {missed.current.size > 0 && (
          <div class="card game-review">
            <p class="label"><T t={G.missed} /></p>
            <ul class="list">
              {[...missed.current].map((id) => (
                <li key={id}>
                  <Speak group="terms" id={id} /> <strong lang="es">{word(id).es}</strong>: {word(id).en}{' '}
                  <a href={lessonHref(word(id).module, word(id).lesson)}><T t={G.seeLesson} /></a>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div class="actions">
          <button type="button" class="primary" onClick={() => setSeed(seed + 1)}><T t={G.again} /></button>
          <a class="secondary" href="#/play"><T t={G.topics} /></a>
        </div>
      </section>
    );
  }

  const finish = (o: Outcome, wordIds: string[]) => {
    tone(o.ok);
    setOutcome(o);
    if (o.ok) {
      const s = streak + 1;
      setStreak(s);
      setBest(Math.max(best, s));
      const n = pointsFor(index >= initial.length, s);
      setScore(score + n);
      setGain({ n, at: index });
    } else {
      setStreak(0);
      for (const id of wordIds) missed.current.add(id);
      // A missed question comes back once at the end of the round (the matching exercise does not).
      if (step.kind !== 'pairs' && !requeued.current.has(index)) {
        requeued.current.add(steps.length);
        setSteps([...steps, step]);
      }
    }
    if (step.kind !== 'pairs') sayTerm(step.word);
  };

  const advance = () => {
    setOutcome(null);
    setIndex(index + 1);
  };

  return (
    <section class="game">
      <div class="game-top">
        <a class="link" href="#/play"><T t={G.quit} /></a>
        <span class="muted"><T t={title} /></span>
        <span class="game-score" aria-live="polite">
          {streak >= 2 && <span class="game-streak"><T t={G.streakNow(streak)} /></span>}
          <strong>{score}</strong>
          {gain && gain.at === index && <span class="game-pop" key={gain.at}>+{gain.n}</span>}
        </span>
      </div>
      <div class="game-bar" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={index}>
        <span style={{ width: `${(index / steps.length) * 100}%` }} />
      </div>
      <article class="card game-card" key={index}>
        {step.kind === 'pairs' ? (
          <Pairs ids={step.words} onDone={(mixups) => finish({ ok: mixups.length === 0, mixups }, [...new Set(mixups.flatMap((m) => [m.a, m.b]))])} done={!!outcome} />
        ) : (
          <Choice kind={step.kind} id={step.word} outcome={outcome} onAnswer={(o) => finish(o, [step.word])} />
        )}
        {outcome && <Feedback step={step} outcome={outcome} onNext={advance} />}
      </article>
    </section>
  );
}

function Prompt({ kind, w }: { kind: Kind; w: Word }) {
  useEffect(() => {
    if (kind === 'listen') sayTerm(w.id);
  }, [w.id, kind]);
  const q = { listen: G.read, read: G.read, reverse: G.reverse, exam: G.exam }[kind];
  return (
    <>
      <p class="chip"><T t={q} /></p>
      {kind === 'listen' && <p class="game-word" lang="es">{w.es}</p>}
      {kind === 'listen' ? (
        <div class="game-listen">
          <button type="button" class="speak big" aria-label="▶" onClick={() => sayTerm(w.id)}>
            <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">
              <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" />
              <path d="M16 8.5a4.5 4.5 0 0 1 0 7M18.5 6a8 8 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            </svg>
          </button>
          <button type="button" class="secondary small" onClick={() => sayTerm(w.id, true)}><T t={G.slow} /></button>
        </div>
      ) : kind === 'reverse' ? (
        <p class="game-word" lang="en">{w.en}</p>
      ) : (
        <p class="game-word" lang="es">{w.es}{kind === 'read' && <Speak group="terms" id={w.id} />}</p>
      )}
    </>
  );
}

function Choice({ kind, id, outcome, onAnswer }: { kind: Kind; id: string; outcome: Outcome | null; onAnswer: (o: Outcome) => void }) {
  const w = word(id);
  const options = useMemo(() => shuffle([id, ...wrongOptions(w, kind === 'exam' ? w.examPool ?? [] : w.pool)]), [id, kind]);
  const label = (o: string) => (kind === 'reverse' ? word(o).es : kind === 'exam' ? word(o).exam! : word(o).en);
  return (
    <>
      <Prompt kind={kind} w={w} />
      <div class="options" role="group">
        {options.map((o) => {
          const cls = outcome ? (o === id ? 'right' : o === outcome.picked ? 'wrong' : '') : '';
          return (
            <button type="button" key={o} class={`option ${cls}`} disabled={!!outcome} onClick={() => onAnswer({ ok: o === id, picked: o })} lang={kind === 'reverse' ? 'es' : 'en'}>
              <span>{label(o)}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

/**
 * Match pairs, as in most language apps: tap a tile in either column, then its partner in the other. A right pair
 * flashes green and greys out; a wrong pair shakes red and both tiles let go. Spanish tiles say themselves. The
 * exercise ends when every pair is matched, and reports what was mixed up.
 */
function Pairs({ ids, onDone, done }: { ids: string[]; onDone: (mixups: Mixup[]) => void; done: boolean }) {
  const english = useMemo(() => shuffle(ids), [ids]);
  const [sel, setSel] = useState<{ side: 'es' | 'en'; id: string } | null>(null);
  const [matched, setMatched] = useState<string[]>([]);
  const [fresh, setFresh] = useState<string | null>(null);
  const [bad, setBad] = useState<{ es: string; en: string } | null>(null);
  const mixups = useRef<Mixup[]>([]);

  const tap = (side: 'es' | 'en', id: string) => {
    if (done || bad || matched.includes(id)) return;
    if (side === 'es') sayTerm(id);
    if (!sel || sel.side === side) {
      setSel(sel?.side === side && sel.id === id ? null : { side, id });
      return;
    }
    const es = side === 'es' ? id : sel.id;
    const en = side === 'en' ? id : sel.id;
    setSel(null);
    if (es === en) {
      const m = [...matched, es];
      setMatched(m);
      setFresh(es);
      setTimeout(() => setFresh(null), 350);
      if (m.length === ids.length) setTimeout(() => onDone(mixups.current), 400);
    } else {
      tone(false);
      if (!mixups.current.some((x) => x.a === es && x.b === en)) mixups.current.push({ a: es, b: en });
      setBad({ es, en });
      setTimeout(() => setBad(null), 550);
    }
  };

  const cls = (side: 'es' | 'en', id: string) =>
    `option ${matched.includes(id) ? (fresh === id ? 'right' : 'done') : bad && bad[side] === id ? 'wrong shake' : sel?.side === side && sel.id === id ? 'picked' : ''}`;

  return (
    <>
      <p class="chip"><T t={G.pairs} /></p>
      <div class="pairs">
        <div class="options">
          {ids.map((id) => (
            <button type="button" key={id} lang="es" class={cls('es', id)} disabled={matched.includes(id)} aria-pressed={sel?.side === 'es' && sel.id === id} onClick={() => tap('es', id)}>
              <span>{word(id).es}</span>
            </button>
          ))}
        </div>
        <div class="options">
          {english.map((id) => (
            <button type="button" key={id} lang="en" class={cls('en', id)} disabled={matched.includes(id)} aria-pressed={sel?.side === 'en' && sel.id === id} onClick={() => tap('en', id)}>
              <span>{word(id).en}</span>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

function Feedback({ step, outcome, onNext }: { step: Step; outcome: Outcome; onNext: () => void }) {
  const w = step.kind === 'pairs' ? null : word(step.word);
  // A wrong pick inside the word's trap set shows what the course says about telling them apart.
  const picked = outcome.ok ? undefined : outcome.picked;
  const trap = w?.trap && picked && words[picked]?.trap === w.trap ? traps.find((t) => t.id === w.trap) : undefined;
  if (step.kind === 'pairs') return <PairsFeedback mixups={outcome.mixups ?? []} onNext={onNext} />;
  return (
    <div class="feedback" role="status">
      <p class={`verdict ${outcome.ok ? 'right' : 'wrong'}`}>
        <T t={outcome.ok ? G.right : G.wrong} />
      </p>
      {w && !outcome.ok && (
        <p>
          <T t={G.answer} />{' '}
          <strong lang="es">{w.es}</strong>: {step.kind === 'exam' ? w.exam : w.en}
        </p>
      )}
      {trap && (
        <div class="note game-trap">
          <p class="label"><strong><T t={G.trap} />: <T t={trap.title} /></strong></p>
          {trap.quotes.map((q) => (
            <p key={`${q.lessonId}-${q.step}-${q.es.slice(0, 12)}`}>
              <Peek t={q} /> <a href={lessonHref(q.moduleId, q.lessonId, q.step)}><T t={G.seeLesson} /></a>
            </p>
          ))}
        </div>
      )}
      {w && !outcome.ok && !trap && (
        <p><a href={lessonHref(w.module, w.lesson)}><T t={G.seeLesson} /></a></p>
      )}
      <button type="button" class="primary" onClick={onNext} autofocus><T t={G.next} /></button>
    </div>
  );
}

/** After matching: no verdict, just what was mixed up, with the course's own explanation when it was a trap pair. */
function PairsFeedback({ mixups, onNext }: { mixups: Mixup[]; onNext: () => void }) {
  const trapIds = [...new Set(mixups.map((m) => word(m.a).trap).filter((t): t is string => !!t && mixups.some((m) => word(m.a).trap === t && word(m.b).trap === t)))];
  return (
    <div class="feedback" role="status">
      {mixups.length > 0 && (
        <>
          <p class="label"><strong><T t={G.mixups} /></strong></p>
          <ul class="game-mixups">
            {mixups.map((m) => (
              <li key={`${m.a}-${m.b}`}>
                <Speak group="terms" id={m.a} />
                <span>
                  <T t={G.mixup(word(m.a), word(m.b))} />{' '}
                  <a href={lessonHref(word(m.a).module, word(m.a).lesson)}><T t={G.seeLesson} /></a>
                </span>
              </li>
            ))}
          </ul>
          {trapIds.map((id) => {
            const trap = traps.find((t) => t.id === id);
            return trap && (
              <div class="note game-trap" key={id}>
                <p class="label"><strong><T t={G.trap} />: <T t={trap.title} /></strong></p>
                {trap.quotes.map((q) => (
                  <p key={`${q.lessonId}-${q.step}-${q.es.slice(0, 12)}`}>
                    <Peek t={q} /> <a href={lessonHref(q.moduleId, q.lessonId, q.step)}><T t={G.seeLesson} /></a>
                  </p>
                ))}
              </div>
            );
          })}
        </>
      )}
      <button type="button" class="primary" onClick={onNext} autofocus><T t={G.next} /></button>
    </div>
  );
}
