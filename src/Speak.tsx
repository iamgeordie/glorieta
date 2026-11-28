import { signal } from '@preact/signals';
import audio from './data/phrase-audio.json';
import { mode } from './i18n';
import { ui } from './ui';

// One player for the whole app: starting a phrase stops the one before it.
const playing = signal<string | null>(null);
let player: HTMLAudioElement | null = null;

function play(id: string, src: string) {
  if (!player) {
    player = new Audio();
    player.addEventListener('ended', () => (playing.value = null));
    player.addEventListener('pause', () => (playing.value = null));
    player.addEventListener('error', () => (playing.value = null));
  }
  if (playing.value === id) {
    player.pause();
    return;
  }
  player.pause();
  player.src = src;
  playing.value = id;
  player.play().catch(() => (playing.value = null));
}

/** A speaker button that plays the pre-rendered Spanish clip for one examiner phrase. */
export function Speak({ id }: { id: string }) {
  const key = (audio.clips as Record<string, string>)[id];
  if (!key) return null;
  const on = playing.value === id;
  const label = mode.value === 'en' ? ui.listen.en : ui.listen.es;
  return (
    <button
      type="button"
      class={`speak ${on ? 'on' : ''}`}
      aria-label={label}
      title={label}
      aria-pressed={on}
      onClick={() => play(id, `${audio.origin}/${key}`)}
    >
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" />
        <path d="M16 8.5a4.5 4.5 0 0 1 0 7M18.5 6a8 8 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
    </button>
  );
}
