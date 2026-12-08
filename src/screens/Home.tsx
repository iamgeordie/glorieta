import { T } from '../i18n';
import { State } from 'ts-fsrs';
import gameIds from '../data/game-ids.json';
import { lastExam } from '../format';
import { authStatus, notice } from '../lib/auth';
import { authEnabled } from '../lib/supabase';
import { a } from '../authStrings';
import { ui } from '../ui';
import { allQuestions } from '../lib/quiz';
import { exams, progress, resetAll, statsFor } from '../lib/store';
import { learn } from '../lib/learn';
import { courseProgress } from '../lib/learn-core';
import modules from 'virtual:learn-index';
import { L } from '../learnStrings';
import { S } from '../searchStrings';
import { useState } from 'preact/hooks';
import { resetMyProgress } from '../lib/sync';
import type { Bi } from '../i18n';

/**
 * Signed in, "Reset my progress" clears the server's study history too (the same as the Account screen's
 * "Start over"), or the next sync would bring it all back. Signed out, there is only this browser to clear.
 */
async function resetProgress(): Promise<Bi | null> {
  if (authStatus.value !== 'in') {
    if (confirm(`${ui.resetConfirm.es}\n${ui.resetConfirm.en}`)) resetAll();
    return null;
  }
  if (!confirm(`${a.resetProgressConfirm.es}\n\n${a.resetProgressConfirm.en}`)) return null;
  return (await resetMyProgress()) ?? a.progressReset;
}

export function Home() {
  const [resetMsg, setResetMsg] = useState<Bi | null>(null);
  // Reading the signal subscribes the page to progress changes.
  progress.value;
  const q = statsFor(allQuestions.map((x) => x.id));
  // Vocabulary game words mastered: graduated to review in the schedule the game keeps.
  const mastered = gameIds.filter((id) => progress.value[`v:${id}`]?.card.state === State.Review).length;
  const last = exams.value[exams.value.length - 1];
  const course = courseProgress(modules, learn.value);

  const tiles = [
    { href: '#/learn', title: L.learn, hint: L.learnHint },
    { href: '#/search', title: S.search, hint: S.searchHint },
    { href: '#/practice', title: ui.practice, hint: ui.practiceHint },
    { href: '#/exam', title: ui.exam, hint: ui.examHint },
    { href: '#/signs', title: ui.signsTile, hint: ui.signsTileHint },
    { href: '#/play', title: ui.play, hint: ui.playHint },
    { href: '#/british', title: ui.british, hint: ui.britishHint },
    { href: '#/phrases', title: ui.phrases, hint: ui.phrasesHint },
    { href: '#/tips', title: ui.tips, hint: ui.tipsHint },
    { href: '#/facts', title: ui.facts, hint: ui.factsHint },
    ...(authEnabled ? [{ href: '#/account', title: authStatus.value === 'in' ? a.accountTile : a.accountTileOut, hint: a.accountTileHint }] : []),
  ];

  return (
    <section>
      {notice.value && (
        <p class="note notice" role="status">
          <T t={notice.value} />
          <button type="button" class="link" onClick={() => (notice.value = null)}><T t={ui.dismiss} /></button>
        </p>
      )}
      <p class="lede"><T t={ui.tagline} /></p>
      <ul class="list">
        {tiles.map((t) => (
          <li key={t.href}>
            <a class="tile" href={t.href}>
              <strong><T t={t.title} /></strong>
              <small><T t={t.hint} /></small>
            </a>
          </li>
        ))}
      </ul>

      <div class="card">
        <h2><T t={ui.progress} /></h2>
        <dl class="stats">
          <div><dt><T t={L.learn} /></dt><dd>{course.done}/{course.lessons}</dd></div>
          <div><dt><T t={ui.practice} /></dt><dd>{q.seen}/{allQuestions.length}</dd></div>
          <div><dt><T t={ui.accuracy} /></dt><dd>{q.accuracy === null ? '–' : `${q.accuracy}%`}</dd></div>
          <div><dt><T t={ui.dueNow} /></dt><dd>{q.due}</dd></div>
          <div><dt><T t={ui.vocab} /></dt><dd>{mastered}/{gameIds.length}</dd></div>
        </dl>
        <p class="muted">
          {last ? <T t={lastExam(last.errors, last.passed)} /> : <><T t={ui.lastExam} />: <T t={ui.noExamYet} /></>}
        </p>
      </div>

      <p class="muted small"><T t={ui.unofficialFull} /></p>
      <p class="muted small"><T t={ui.langHint} /></p>
      <button
        type="button"
        class="link"
        onClick={() => void resetProgress().then(setResetMsg)}
      >
        <T t={ui.resetProgress} />
      </button>
      {resetMsg && <p class="muted small" role="status"><T t={resetMsg} /></p>}
    </section>
  );
}
