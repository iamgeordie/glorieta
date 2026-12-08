import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { mode, T, type Bi } from '../i18n';
import { clock, hasHit, highlight, makeIndex, snippet, type Hit, type Index, type Kind, type Piece } from '../lib/search-core';
import { buildDocs } from '../lib/search-docs';
import { kindLabel, kindOne, kindOrder, S } from '../searchStrings';

// Built on first use: the screen itself is loaded only when someone searches.
let index: Index | null = null;
const getIndex = () => (index ??= makeIndex(buildDocs()));

const PAGE = 30;

/** A plain string for an attribute, in the current language. */
const say = (t: Bi) => (mode.value === 'en' ? t.en : mode.value === 'both' ? `${t.es} / ${t.en}` : t.es);

function Pieces({ pieces }: { pieces: Piece[] }) {
  return <>{pieces.map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : p.text))}</>;
}

/**
 * Text of a hit in the reader's language, with the matched words marked. A query in the other language still
 * shows where it matched: in Spanish mode, a hit only in the English shows the English (and the other way round).
 */
function Hl({ t, terms, long }: { t: Bi; terms: string[]; long?: boolean }) {
  const cut = (s: string) => (long ? snippet(s, terms) : highlight(s, terms));
  const m = mode.value;
  const one = (s: string, other?: boolean) => (
    <span class={other ? 'sub' : undefined}>
      <Pieces pieces={cut(s)} />
    </span>
  );
  if (!t.en || t.es === t.en) return one(t.es);
  if (!t.es) return one(t.en);
  if (m === 'both') return <>{one(t.es)}{one(t.en, true)}</>;
  const [mine, theirs] = m === 'en' ? [t.en, t.es] : [t.es, t.en];
  if (!hasHit(mine, terms) && hasHit(theirs, terms)) return one(theirs, true);
  return one(mine);
}

function Result({ hit }: { hit: Hit }) {
  const { doc, terms } = hit;
  const [open, setOpen] = useState(false);
  const label = (
    <span class="chip">
      <T t={kindOne[doc.kind]} />
      {doc.at !== undefined && ` · ${clock(doc.at)}`}
    </span>
  );

  if (doc.kind === 'question') {
    return (
      <li class="search-hit">
        {label}
        <p class="search-title"><Hl t={doc.title} terms={terms} /></p>
        <p class="search-text muted"><Hl t={doc.text} terms={terms} long /></p>
        {open && doc.answer && (
          <div class="search-answer">
            <p><strong><T t={S.rightAnswer} />:</strong> <T t={doc.answer} /></p>
            {doc.why && <p class="muted"><T t={doc.why} /></p>}
          </div>
        )}
        <p class="search-actions">
          {!open && <button type="button" class="link" onClick={() => setOpen(true)}><T t={S.answer} /></button>}
          <a href={doc.href}><T t={S.toLesson} /></a>
        </p>
      </li>
    );
  }

  return (
    <li class="search-hit">
      <a class={`search-link${doc.image ? ' with-image' : ''}`} href={doc.href}>
        {doc.image && <img src={doc.image} alt="" width="56" height="56" loading="lazy" />}
        <span>
          {label}
          <span class="search-title"><Hl t={doc.title} terms={terms} /></span>
          {(doc.text.es || doc.text.en) && (
            <span class="search-text muted">
              {doc.kind === 'video' ? '“' : ''}
              <Hl t={doc.text} terms={terms} long />
              {doc.kind === 'video' ? '”' : ''}
            </span>
          )}
          {doc.kind === 'video' && <span class="search-play"><T t={S.playFrom} /> ▶</span>}
        </span>
      </a>
    </li>
  );
}

/** Search across every piece of content, in both languages. The query lives in the address, so Back returns to it. */
export function Search({ q }: { q: string }) {
  const [text, setText] = useState(q);
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const [shown, setShown] = useState(PAGE);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => input.current?.focus(), []);
  // Coming back through history changes the address under the field.
  useEffect(() => setText(q), [q]);

  const hits = useMemo(() => getIndex().search(text), [text]);
  const counts = useMemo(() => {
    const c = new Map<Kind, number>();
    for (const h of hits) c.set(h.doc.kind, (c.get(h.doc.kind) ?? 0) + 1);
    return c;
  }, [hits]);
  const filtered = kind === 'all' ? hits : hits.filter((h) => h.doc.kind === kind);
  // A filter with nothing left in it falls back to everything.
  useEffect(() => {
    if (kind !== 'all' && !counts.get(kind)) setKind('all');
  }, [counts]);

  const onInput = (v: string) => {
    setText(v);
    setShown(PAGE);
    location.replace(`#/search/${encodeURIComponent(v)}`);
  };

  return (
    <section class="search">
      <h1><T t={S.search} /></h1>
      <p class="muted"><T t={S.searchHint} /></p>
      <form role="search" onSubmit={(e) => { e.preventDefault(); input.current?.blur(); }}>
        <input
          ref={input}
          class="search-input"
          type="search"
          value={text}
          placeholder={say(S.placeholder)}
          aria-label={say(S.label)}
          autoComplete="off"
          spellcheck={false}
          onInput={(e) => onInput((e.target as HTMLInputElement).value)}
        />
      </form>

      {!text.trim() ? (
        <p class="muted small"><T t={S.tip} /></p>
      ) : !hits.length ? (
        <p class="muted"><T t={S.none} /></p>
      ) : (
        <>
          <div class="search-kinds" role="group" aria-label={say(S.search)}>
            <button type="button" class={kind === 'all' ? 'on' : ''} aria-pressed={kind === 'all'} onClick={() => { setKind('all'); setShown(PAGE); }}>
              <T t={S.all} /> <span class="count">{hits.length}</span>
            </button>
            {kindOrder.filter((k) => counts.get(k)).map((k) => (
              <button type="button" key={k} class={kind === k ? 'on' : ''} aria-pressed={kind === k} onClick={() => { setKind(k); setShown(PAGE); }}>
                <T t={kindLabel[k]} /> <span class="count">{counts.get(k)}</span>
              </button>
            ))}
          </div>
          <p class="muted small" role="status"><T t={S.results(filtered.length)} /></p>
          <ul class="search-results">
            {filtered.slice(0, shown).map((h) => <Result key={h.doc.id} hit={h} />)}
          </ul>
          {filtered.length > shown && (
            <button type="button" class="secondary" onClick={() => setShown(shown + PAGE)}><T t={S.more} /></button>
          )}
        </>
      )}
    </section>
  );
}

