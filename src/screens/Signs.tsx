import { useEffect } from 'preact/hooks';
import { T } from '../i18n';
import { commonsPage, groupOrder, groupTitles, needsCredit, signFile, signs } from '../data/signs';
import { Uk } from '../Uk';
import { ui } from '../ui';

/** The gallery. With `focus` (a sign id, from a search result) that sign's group and card open and scroll into view. */
export function Signs({ focus = '' }: { focus?: string }) {
  const credited = signs.filter(needsCredit);
  const focused = signs.find((s) => s.id === focus);
  useEffect(() => {
    if (focused) document.getElementById(`sign-${focused.id}`)?.scrollIntoView({ block: 'center' });
  }, [focused?.id]);
  return (
    <section>
      <h1><T t={ui.signs} /></h1>
      <p class="muted"><T t={ui.signsHint} /></p>
      <a class="primary cta" href="#/practice/signs"><T t={ui.practiceSigns} /></a>

      <div class="group-grid">
      {groupOrder.map((group, i) => {
        const inGroup = signs.filter((s) => s.group === group);
        return (
          <details class="group-box" key={group} open={focused ? focused.group === group : i === 0}>
            <summary class="group">
              <T t={groupTitles[group]} /> <span class="count">{inGroup.length}</span>
            </summary>
            <ul class="sign-grid">
              {inGroup.map((s) => (
                <li key={s.id} id={`sign-${s.id}`}>
                  <details class="sign-card" open={s.id === focused?.id}>
                    <summary>
                      <img src={signFile(s)} alt="" width="88" height="88" loading="lazy" />
                      <span class="sign-name"><T t={s.name} /></span>
                      <span class="sign-code">{s.code}</span>
                    </summary>
                    <p><T t={s.why} /></p>
                    <p><Uk en={s.name.en} /></p>
                  </details>
                </li>
              ))}
            </ul>
          </details>
        );
      })}
      </div>

      <details class="credits">
        <summary><T t={ui.signCredits} /> ({credited.length})</summary>
        <p class="muted small"><T t={ui.signCreditsIntro} /></p>
        <ul class="facts small">
          {credited.map((s) => (
            <li key={s.id}>
              <a href={commonsPage(s)} target="_blank" rel="noreferrer noopener">{s.code}</a>: {s.author},{' '}
              <a href={s.licenseUrl} target="_blank" rel="noreferrer noopener">{s.license}</a>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
