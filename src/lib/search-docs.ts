import { modules, whereTaught, type Where } from '../data/learn';
import type { Block, CheckQuestion } from '../data/learn/types';
import bank from '../data/questions.json';
import game from '../data/game.json';
import linguamama from '../data/linguamama.json';
import scripts from '../data/video-scripts.json';
import { signFile, signs } from '../data/signs';
import { phrases } from '../data/vocab';
import { glossary } from '../data/british';
import { factGroups } from '../data/facts';
import type { Doc } from './search-core';

type Bi = { es: string; en: string };

const join = (parts: Bi[]): Bi => ({ es: parts.map((p) => p.es).join(' '), en: parts.map((p) => p.en).join(' ') });
const plain = (s: string) => s.replace(/\*\*/g, '');
const signById = new Map(signs.map((s) => [s.id, s]));

/** The words of one lesson block, in both languages. A check is its own result, so it adds nothing here. */
function blockText(b: Block): Bi[] {
  switch (b.t) {
    case 'p':
    case 'rule':
    case 'us':
    case 'tip':
      return [b.text];
    case 'list':
      return b.items;
    case 'table':
      return [...b.head, ...b.rows.flat()];
    case 'figure':
      return [b.caption, b.alt, ...(b.legend ?? []).map((l) => l.text)];
    case 'signs':
      return [...(b.caption ? [b.caption] : []), ...b.ids.flatMap((id) => (signById.get(id) ? [signById.get(id)!.name] : []))];
    case 'new':
    case 'trap':
      return [b.was, b.now];
    case 'example':
      return [...(b.title ? [b.title] : []), b.situation, b.action, b.why];
    case 'check':
      return [];
  }
}

const lessonHref = (w: Where) => `#/learn/${w.moduleId}/${w.lessonId}/${w.step}`;

function questionDoc(id: string, q: Pick<CheckQuestion, 'answer' | 'es' | 'en'>, href: string): Doc {
  return {
    id: `q:${id}`,
    kind: 'question',
    title: { es: plain(q.es.q), en: plain(q.en.q) },
    text: { es: q.es.options.join(' · '), en: q.en.options.join(' · ') },
    answer: { es: q.es.options[q.answer] ?? '', en: q.en.options[q.answer] ?? '' },
    why: { es: plain(q.es.why), en: plain(q.en.why) },
    href,
  };
}

/** Everything in Glorieta that has words, as search documents. */
export function buildDocs(): Doc[] {
  const docs: Doc[] = [];

  for (const m of modules) {
    for (const l of m.lessons) {
      const at = (step: number) => `#/learn/${m.id}/${l.id}/${step}`;
      const lessonTitle = (sub: Bi): Bi => ({ es: `${l.title.es} · ${sub.es}`, en: `${l.title.en} · ${sub.en}` });
      docs.push({
        id: `l:${m.id}/${l.id}/0`,
        kind: 'lesson',
        title: l.title,
        text: join([m.title, ...l.goals]),
        href: at(0),
      });
      l.steps.forEach((s, i) => {
        const text = join(s.blocks.flatMap(blockText));
        docs.push({ id: `l:${m.id}/${l.id}/${i + 1}`, kind: 'lesson', title: lessonTitle(s.title), text: { es: plain(text.es), en: plain(text.en) }, href: at(i + 1) });
        for (const b of s.blocks) if (b.t === 'check') docs.push(questionDoc(b.q.id, b.q, at(i + 1)));
      });
      const recap = join(l.recap);
      docs.push({
        id: `l:${m.id}/${l.id}/recap`,
        kind: 'lesson',
        title: lessonTitle({ es: 'Resumen', en: 'Recap' }),
        text: { es: plain(recap.es), en: plain(recap.en) },
        href: at(l.steps.length + 1),
      });
    }
  }

  for (const q of bank) {
    const w = whereTaught.get(q.id);
    docs.push(questionDoc(q.id, q, w ? lessonHref(w) : `#/practice/${q.cat}`));
  }

  for (const s of signs) {
    docs.push({
      id: `s:${s.id}`,
      kind: 'sign',
      title: s.name,
      // "Señal" and "sign" in the text, so "stop sign" or "señal de stop" finds the sign itself.
      text: { es: `Señal ${s.code}. ${s.why.es}`, en: `Sign ${s.code}. ${s.why.en}` },
      href: `#/signs/${s.id}`,
      image: signFile(s),
    });
  }

  for (const w of Object.values(game.words)) {
    docs.push({
      id: `w:${w.id}`,
      kind: 'word',
      title: { es: w.es, en: w.en },
      text: { es: '', en: '' },
      href: `#/learn/${w.module}/${w.lesson}/0`,
    });
  }

  for (const p of phrases) {
    docs.push({ id: `p:${p.id}`, kind: 'phrase', title: p.say, text: p.do, href: '#/phrases' });
  }

  glossary.forEach((g, i) => {
    docs.push({
      id: `g:${i}`,
      kind: 'term',
      title: { es: g.es, en: `${g.us} · UK: ${g.uk}` },
      text: g.note ?? { es: '', en: '' },
      href: '#/british',
    });
  });

  factGroups.forEach((g, gi) =>
    g.facts.forEach((f, fi) => {
      docs.push({ id: `f:${gi}.${fi}`, kind: 'fact', title: g.title, text: f.text, href: '#/facts' });
    }),
  );

  const lines = scripts as Record<string, { t: number; es: string; en: string }[]>;
  for (const e of linguamama.episodes) {
    for (const [i, c] of (lines[e.slug] ?? []).entries()) {
      docs.push({
        id: `v:${e.slug}/${i}`,
        kind: 'video',
        title: e.title,
        text: { es: c.es, en: c.en },
        href: `#/watch/${e.slug}/${Math.floor(c.t)}`,
        at: c.t,
      });
    }
  }

  return docs;
}
