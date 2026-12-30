import { sessionOf } from '../core/config.js';
import { minutesLeft, needleAngle } from '../core/time.js';
import type { PaletteId, Tone } from '../core/palette.js';
import type { State } from '../core/types.js';
import { send } from '../platform/messaging.js';
import { ownDesigns } from '../platform/poster.js';
import { NOTE } from './icons.js';
import type { Snapshot } from './snapshot.js';
import { S } from './strings.js';

export const POSTPONE_MINUTES = 10;
/** The page for donations, outside the extension. Empty, the link hides itself. */
export const DONATE_URL = 'https://ko-fi.com/compaz';
/** Where people write to us, from their own mail. */
export const CONTACT_MAIL = 'compaz.apps@gmail.com';

/** The name, small, with its compass: it takes the color of the text around it. */
export const brand = () => `<span class="brand"><span class="logo" aria-hidden="true"></span>${S.appName}</span>`;

export type Timed = Extract<State, { endsAt: number }>;

export function isTimed(state: State): state is Timed {
  return 'endsAt' in state;
}

export function remaining(state: Timed): number {
  return state.endsAt - Date.now();
}

/** "18 min": minutes, never seconds. */
export function minutesText(state: Timed): string {
  return S.focus.minutes(minutesLeft(remaining(state)));
}

/** What the time that is left means, in one sentence. */
export function leftLine(state: Timed): string {
  return S[state.kind].left(minutesLeft(remaining(state)));
}

const turn = (state: Timed) => `rotate(${needleAngle(state.startedAt, state.endsAt, Date.now()).toFixed(2)} 64 64)`;

/** The logo telling the time: its needle turns towards the opening and gets there when the time is over. */
export function compass(state: Timed, size: number): string {
  return `<svg class="compass" width="${size}" height="${size}" viewBox="0 0 128 128" aria-hidden="true">
    <path d="M75.9 19.6A46 46 0 1 0 108.4 52.1" fill="none" stroke="currentColor" stroke-width="13" stroke-linecap="round"></path>
    <g class="needle" transform="${turn(state)}">
      <path d="M91 37 73.5 73.5 54.5 54.5Z" fill="currentColor"></path>
      <path d="M41 87 54.5 54.5 73.5 73.5Z" fill="currentColor" fill-opacity="0.5"></path>
    </g>
  </svg>`;
}

/** The kind panel shown when someone wants to leave a focus session. */
export function leavingPanel(snap: Snapshot): string {
  const { settings } = snap.data;
  const strict = settings.strictMode ? ` ${S.leaving.strictNote(settings.strictWaitMinutes)}` : '';
  return `<div class="card stack fade" role="dialog" aria-label="${S.leaving.title}">
    <h2 style="font-size:15px">${S.leaving.title}</h2>
    <p>${S.advice[snap.leavingAdvice]}</p>
    <p class="small muted">${S.leaving.counts}${strict}</p>
    <button class="primary" data-action="stay">${S.leaving.stay}</button>
    <div class="row">
      <button class="chip" data-action="postpone">${S.leaving.postpone(POSTPONE_MINUTES)}</button>
      <button class="chip" data-action="cancel">${S.leaving.cancel}</button>
    </div>
  </div>`;
}

/** Turns the music of the sessions on or off. */
export function musicToggle(on: boolean): string {
  const text = on ? S.music.off : S.music.on;
  return `<button type="button" class="dot big" data-action="music" aria-pressed="${on}" aria-label="${text}" title="${text}">${NOTE}</button>`;
}

/** A whole session, as chosen. */
export const startText = (snap: Snapshot): string => S.idle.start(sessionOf(snap.data.settings).focusMinutes);
/** What the main button does: go on with the one left today, or start. */
export const goText = (snap: Snapshot): string => (snap.resume ? S.idle.resume(snap.resume) : startText(snap));

/**
 * Wires the shared actions. Returns the snapshot after each action
 * through `onSnapshot` so the page can re-render.
 */
export function bindActions(
  root: HTMLElement,
  handlers: {
    onSnapshot: (s: Snapshot) => void;
    onLocal: (action: string, el: HTMLElement) => void;
    /** Touching who just arrived, where they can be shown right there. Elsewhere it opens the screen. */
    onArrival?: () => void;
    /** The same with the medals. */
    onMedals?: () => void;
  },
): void {
  root.addEventListener('click', async (event) => {
    const el = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!el) return;
    const action = el.dataset.action!;
    let snap: Snapshot | null = null;
    switch (action) {
      case 'start':
        snap = await send({ type: 'start', own: ownDesigns() });
        break;
      case 'fresh':
        snap = await send({ type: 'start', fresh: true, own: ownDesigns() });
        break;
      case 'cancel':
        snap = await send({ type: 'cancel' });
        break;
      case 'postpone':
        snap = await send({ type: 'postpone', minutes: POSTPONE_MINUTES });
        break;
      case 'refocus':
        await send({ type: 'endBreak' });
        snap = await send({ type: 'start', own: ownDesigns() });
        break;
      case 'goal':
        snap = await send({ type: 'saveSettings', settings: { dailyMinutes: Number(el.dataset.value) } });
        break;
      case 'profile':
        snap = await send({
          type: 'saveSettings',
          settings: { profile: el.dataset.value as Snapshot['data']['settings']['profile'] },
        });
        break;
      case 'music':
        snap = await send({ type: 'saveSettings', settings: { musicOn: el.getAttribute('aria-pressed') !== 'true' } });
        break;
      case 'palette':
        snap = await send({
          type: 'saveSettings',
          settings: { palette: el.dataset.value as PaletteId, ...(el.dataset.tone && { tone: el.dataset.tone as Tone }) },
        });
        break;
      case 'collection':
        if (handlers.onArrival) handlers.onArrival();
        else await chrome.tabs.create({ url: chrome.runtime.getURL('screen/screen.html#llegada') });
        break;
      case 'medals':
        if (handlers.onMedals) handlers.onMedals();
        else await chrome.tabs.create({ url: chrome.runtime.getURL('screen/screen.html#medallas') });
        break;
      case 'screen':
        await chrome.tabs.create({ url: chrome.runtime.getURL('screen/screen.html') });
        break;
      case 'options':
        await chrome.runtime.openOptionsPage();
        break;
      default:
        handlers.onLocal(action, el);
    }
    if (snap) handlers.onSnapshot(snap);
  });
}

/** Updates only the time in place, so buttons keep focus; text is touched only when its minute changes. */
export function tickTimers(root: HTMLElement, state: State): void {
  if (!isTimed(state)) return;
  const write = (selector: string, text: string) =>
    root.querySelectorAll<HTMLElement>(selector).forEach((el) => {
      if (el.textContent !== text) el.textContent = text;
    });
  write('[data-minutes]', minutesText(state));
  write('[data-left]', leftLine(state));
  root.querySelector('.needle')?.setAttribute('transform', turn(state));
}

/** Ticks every second and refetches when a timer runs out or storage changes. */
export function startLoop(render: () => void, refresh: () => void, current: () => Snapshot | null): void {
  setInterval(() => {
    const snap = current();
    if (snap && isTimed(snap.data.state) && remaining(snap.data.state) <= 0) refresh();
    else render();
  }, 1000);
  chrome.storage.onChanged.addListener(() => refresh());
}
