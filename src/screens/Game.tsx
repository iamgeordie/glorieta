import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import game from '../data/game.json';
import { bi, mode, Peek, T, type Bi } from '../i18n';
import { buildQueue, shuffle } from '../lib/quiz';
import { grade } from '../lib/store';
import { clipUrl, sayTerm, Speak } from '../Speak';

// The vocabulary game. Every word, meaning and explanation comes from the course (built into game.json by
// scripts/build-game-data.mjs, which also guarantees each question has exactly one right answer). A word's review
// schedule is shared with the flashcards: both grade the id `v:<slug>`.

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
  listen: bi('¿Qué significa lo que oyes?', 'What does what you hear mean?'),
  read: bi('¿Qué significa?', 'What does it mean?'),
  reverse: bi('¿Cómo se dice en español?', 'How do you say it in Spanish?'),
  exam: bi('En la versión en inglés del examen, esto se llama:', 'In the English version of the exam, this is called:'),
  type: bi('Escribe lo que oyes.', 'Type what you hear.'),
  pairs: bi('Une cada palabra con su significado.', 'Match each word with its meaning.'),
  slow: bi('Más despacio', 'Slower'),
  check: bi('Comprobar', 'Check'),
  next: bi('Continuar', 'Continue'),
  right: bi('¡Bien!', 'Right!'),
  wrong: bi('No es eso.', 'Not quite.'),
  accents: bi('Bien, pero ojo con las tildes:', 'Right, but mind the accents:'),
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
  placeholder: bi('Escribe en español', 'Type in Spanish'),
};

type Kind = 'listen' | 'read' | 'reverse' | 'exam' | 'type';
type Step = { kind: Kind; word: string } | { kind: 'pairs'; words: string[] };

const lessonHref = (m: string, l: string, step?: number) => `#/learn/${m}/${l}${step === undefined ? '' : `/${step}`}`;
const sayable = (id: string) => clipUrl('terms', id) !== null;
// Typing only for short, single terms: no alternatives, no asides in brackets.
const typable = (w: Word) => !/[\/()]/.test(w.es) && w.es.split(' ').length <= 3;

/** Three wrong options: the word's trap partners first, then others from its pool. */
function wrongOptions(w: Word, pool: string[]): string[] {
  const partners = w.trap ? pool.filter((id) => words[id]?.trap === w.trap) : [];
  const rest = shuffle(pool.filter((id) => !partners.includes(id)));
  return [...partners, ...rest].slice(0, 3);
}

function plan(moduleId: string): { steps: Step[]; ids: string[] } {
  const m = mods.find((x) => x.id === moduleId);
  if (!m) return { steps: [], ids: [] };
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
  // First pass: alternately hear the word and read it, and pick its meaning.
  const first: Step[] = ids.map((id, i) => ({ kind: sayable(id) && i % 2 === 0 ? 'listen' : 'read', word: id }));
  const later: Kind[] = ['reverse', 'type', 'exam'];
  const second: Step[] = ids.map((id, i) => {
    const w = word(id);
    const options = later.filter((k) => (k === 'exam' ? !!w.exam : k === 'type' ? typable(w) && sayable(id) : true));
    const kind: Kind = w.exam ? 'exam' : (options[i % options.length] ?? 'reverse');
    return { kind, word: id };
  });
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

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const plainLower = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

export function Game({ moduleId }: { moduleId: string }) {
  if (!moduleId || !mods.some((m) => m.id === moduleId)) return <Topics />;
  return <Round key={moduleId} moduleId={moduleId} />;
}

function Topics() {
  return (
    <section>
      <h1><T t={G.title} /></h1>
      <p class="muted"><T t={G.pick} /></p>
      <ul class="list">
        {mods.map((m) => (
          <li key={m.id}>
            <a class="tile" href={`#/play/${m.id}`}>
              <strong><T t={m.title} /></strong>
              <small><T t={G.words(m.words.length)} /></small>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Outcome = { ok: boolean; picked?: string; typedAccent?: boolean };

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

  useEffect(() => {
    setSteps(initial);
    setIndex(0);
    setOutcome(null);
    missed.current = new Set();
    requeued.current = new Set();
    setStreak(0);
    setBest(0);
    setGraded(false);
  }, [initial]);

  const step = steps[index];
  const module = mods.find((m) => m.id === moduleId)!;

  // At the end of the round each word is graded once: right only if it was never missed.
  useEffect(() => {
    if (step || graded || ids.length === 0) return;
    for (const id of ids) grade(`v:${id}`, !missed.current.has(id), 'vocab');
    setGraded(true);
  }, [step, graded, ids]);

  if (!step) {
    const right = ids.filter((id) => !missed.current.has(id)).length;
    return (
      <section class="center">
        <h1><T t={G.done} /></h1>
        <p class="bignum">{right} / {ids.length}</p>
        <p><T t={G.score(right, ids.length)} /></p>
        <p class="muted"><T t={G.streak(best)} /></p>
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
    } else {
      setStreak(0);
      for (const id of wordIds) missed.current.add(id);
      // A missed question comes back once at the end of the round.
      if (!requeued.current.has(index)) {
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
        <span class="muted"><T t={module.title} /></span>
      </div>
      <div class="game-bar" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={index}>
        <span style={{ width: `${(index / steps.length) * 100}%` }} />
      </div>
      <article class="card game-card" key={index}>
        {step.kind === 'pairs' ? (
          <Pairs ids={step.words} onDone={(ok, wrongIds) => finish({ ok }, wrongIds)} done={!!outcome} />
        ) : step.kind === 'type' ? (
          <Typing id={step.word} outcome={outcome} onAnswer={(o) => finish(o, [step.word])} />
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
    if (kind === 'listen' || kind === 'type') sayTerm(w.id);
  }, [w.id, kind]);
  const q = { listen: G.listen, read: G.read, reverse: G.reverse, exam: G.exam, type: G.type }[kind];
  return (
    <>
      <p class="chip"><T t={q} /></p>
      {kind === 'listen' || kind === 'type' ? (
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

function Typing({ id, outcome, onAnswer }: { id: string; outcome: Outcome | null; onAnswer: (o: Outcome) => void }) {
  const w = word(id);
  const [text, setText] = useState('');
  const submit = (e: Event) => {
    e.preventDefault();
    if (outcome || !text.trim()) return;
    const exact = plainLower(text) === plainLower(w.es);
    const close = !exact && fold(text) === fold(w.es);
    onAnswer({ ok: exact || close, typedAccent: close });
  };
  return (
    <form onSubmit={submit}>
      <Prompt kind="type" w={w} />
      <input
        class="game-input"
        lang="es"
        autocomplete="off"
        autocapitalize="off"
        spellcheck={false}
        value={text}
        disabled={!!outcome}
        placeholder={mode.value === 'en' ? G.placeholder.en : G.placeholder.es}
        onInput={(e) => setText((e.target as HTMLInputElement).value)}
      />
      {!outcome && <button type="submit" class="primary" disabled={!text.trim()}><T t={G.check} /></button>}
    </form>
  );
}

function Pairs({ ids, onDone, done }: { ids: string[]; onDone: (ok: boolean, wrong: string[]) => void; done: boolean }) {
  const right = useMemo(() => shuffle(ids), [ids]);
  const [left, setLeft] = useState<string | null>(null);
  const [matched, setMatched] = useState<string[]>([]);
  const [wrong, setWrong] = useState<string[]>([]);
  const [flash, setFlash] = useState<string | null>(null);
  const tap = (side: 'es' | 'en', id: string) => {
    if (done || matched.includes(id)) return;
    if (side === 'es') {
      setLeft(id);
      sayTerm(id);
      return;
    }
    if (!left) return;
    if (left === id) {
      const m = [...matched, id];
      setMatched(m);
      setLeft(null);
      if (m.length === ids.length) onDone(wrong.length === 0, wrong);
    } else {
      tone(false);
      setFlash(id);
      setTimeout(() => setFlash(null), 400);
      if (!wrong.includes(left)) setWrong([...wrong, left]);
    }
  };
  return (
    <>
      <p class="chip"><T t={G.pairs} /></p>
      <div class="pairs">
        <div class="options">
          {ids.map((id) => (
            <button type="button" key={id} lang="es" class={`option ${matched.includes(id) ? 'right' : left === id ? 'picked' : ''}`} disabled={matched.includes(id)} onClick={() => tap('es', id)}>
              <span>{word(id).es}</span>
            </button>
          ))}
        </div>
        <div class="options">
          {right.map((id) => (
            <button type="button" key={id} lang="en" class={`option ${matched.includes(id) ? 'right' : flash === id ? 'wrong' : ''}`} disabled={matched.includes(id)} onClick={() => tap('en', id)}>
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
  return (
    <div class="feedback" role="status">
      <p class={`verdict ${outcome.ok ? 'right' : 'wrong'}`}>
        <T t={outcome.typedAccent ? G.accents : outcome.ok ? G.right : G.wrong} />
      </p>
      {w && (!outcome.ok || outcome.typedAccent) && (
        <p>
          {!outcome.typedAccent && <><T t={G.answer} />{' '}</>}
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
