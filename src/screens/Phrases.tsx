import { Peek, T } from '../i18n';
import { phrases } from '../data/vocab';
import { Speak } from '../Speak';
import { ui } from '../ui';

export function Phrases() {
  return (
    <section>
      <h1><T t={ui.phrases} /></h1>
      <p class="muted"><T t={ui.phrasesHint} /></p>
      <ul class="list stack">
        {phrases.map((p) => (
          <li class="card phrase" key={p.id}>
            <p class="label"><T t={ui.say} /></p>
            <p class="say"><Speak group="phrases" id={p.id} /><Peek t={p.say} /></p>
            <p class="label"><T t={ui.doThis} /></p>
            <p><Peek t={p.do} /></p>
          </li>
        ))}
      </ul>
    </section>
  );
}
