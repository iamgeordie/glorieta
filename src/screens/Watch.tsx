import { T } from '../i18n';
import { clock } from '../lib/search-core';
import { EpisodePlayer, episodeBySlug } from '../learn/WatchLinks';
import { S } from '../searchStrings';

/** One LinguaMama episode, playing from the moment a searched line is said. */
export function Watch({ slug, at }: { slug: string; at: number }) {
  const e = episodeBySlug(slug);
  const back = (
    <p class="crumbs">
      <a href="#/search" onClick={(ev) => { if (history.length > 1) { ev.preventDefault(); history.back(); } }}><T t={S.watchBack} /></a>
    </p>
  );
  if (!e) return <section>{back}<p><T t={S.watchMissing} /></p></section>;
  return (
    <section>
      {back}
      <div class="card watch">
        <p class="muted"><T t={S.watchFrom(clock(at))} /></p>
        <ul class="watch-list">
          {/* Keyed by the time, so a second search hit in the same episode starts the player again. */}
          <EpisodePlayer key={at} e={e} start={at} />
        </ul>
      </div>
    </section>
  );
}
