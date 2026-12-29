import { send } from '../platform/messaging.js';
import type { Snapshot } from '../shared/snapshot.js';
import { S } from '../shared/strings.js';
import { companionOf, nextUnlock } from '../core/board.js';
import { dayKey } from '../core/time.js';
import { artUrl, mountActive } from '../shared/board.js';
import { arrivalPiece, arrivalText, BREAK_PLACE } from '../shared/arrival.js';
import { BANDS, BOOK, TUNE } from '../shared/icons.js';
import { markSeen } from '../platform/seen.js';
import {
  bindActions,
  brand,
  compass,
  DONATE_URL,
  focusMinutes,
  leavingPanel,
  leftLine,
  minutesText,
  musicToggle,
  startLoop,
  tickTimers,
} from '../shared/ui.js';

const app = document.getElementById('app')!;
let snap: Snapshot | null = null;
let leaving = false;
let viewKey = '';

const GOALS = [60, 120, 180, 240];

/** Focusing or waiting: two colours and the compass. The rest of the time: your scene and its characters. */
const isTwoTone = (s: Snapshot) => s.data.state.kind === 'focus' || s.data.state.kind === 'waiting';

function viewFor(s: Snapshot): string {
  const { state, settings } = s.data;

  if (settings.dailyMinutes === 0 && state.kind === 'idle') {
    return `<h1 class="title">${S.setup.question}</h1>
      <div class="row goals">${GOALS.map(
        (g) => `<button class="chip" data-action="goal" data-value="${g}">${g / 60} h</button>`,
      ).join('')}</div>
      <p class="small muted">${S.setup.hint}</p>`;
  }

  switch (state.kind) {
    case 'idle': {
      const reached = s.todayMinutes >= settings.dailyMinutes;
      const suggestion = s.suggestion
        ? `<div class="card stack small">
            <p>${S.suggestion[s.suggestion.direction](S.profiles[s.suggestion.profile].adjective)}</p>
            <button class="chip" data-action="profile" data-value="${s.suggestion.profile}">${S.suggestion.accept}</button>
          </div>`
        : '';
      return `<div>
          <h1 class="title">${state.remindAt ? S.idle.reminder : S.state.idle}</h1>
          <p class="small muted">${reached ? S.idle.goalReached : S.idle.progress(s.todayMinutes)}</p>
        </div>
        ${suggestion}
        <button class="primary start" data-action="start"><span class="logo" aria-hidden="true"></span>${S.idle.start(focusMinutes(s))}</button>`;
    }
    case 'focus':
      if (leaving) return `${compass(state, 72)}<p class="small muted center" data-left>${leftLine(state)}</p>${leavingPanel(s)}`;
      return `${compass(state, 156)}
        <div class="center"><p class="time" data-minutes>${minutesText(state)}</p><p>${S.focus.until}</p></div>
        <div class="row"><button class="solid" data-action="leave">${S.focus.leave}</button>${musicToggle(settings.musicOn)}</div>`;
    case 'break':
      return `<div>${arrivalText(s, state.startedAt)}<p class="small muted" data-left>${leftLine(state)}</p></div>
        <button class="primary outline" data-action="refocus">${S.break.back}</button>`;
    case 'waiting':
      return `<h1 class="title center">${S.waiting.title}</h1>
        ${compass(state, 132)}
        <div class="center"><p class="time" data-minutes>${minutesText(state)}</p><p>${S.waiting.until}</p></div>
        <p class="small muted center">${S.waiting.escape}</p>`;
  }
}

/** Corner note: how many characters until the next background opens. */
function unlockNote(s: Snapshot): string {
  const next = nextUnlock(s.data.pieces);
  return next ? `<span class="tab unlock" title="${S.pieces.next(next.left)}">${S.pieces.nextShort(next.left)}</span>` : '';
}

/** The window to your scene, with someone standing on its edge: who just arrived, or today's companion. */
function windowFor(s: Snapshot): string {
  const { state, pieces } = s.data;
  const kind = companionOf(pieces, dayKey(Date.now()));
  const someone =
    state.kind === 'break'
      ? arrivalPiece(s, state.startedAt)
      : kind
        ? `<img class="companion" src="${artUrl(kind)}" alt="" draggable="false">`
        : '';
  return `<header class="window"><span class="tab">${brand()}</span>${unlockNote(s)}${someone}</header>`;
}

function shell(s: Snapshot): string {
  const calm = isTwoTone(s);
  const donate = DONATE_URL
    ? `<a class="ghost small" href="${DONATE_URL}" target="_blank" rel="noopener">♥ ${S.donate}</a>`
    : '';
  const item = (action: string, icon: string, text: string) =>
    `<button class="ghost small" data-action="${action}">${icon}${text}</button>`;
  // While focusing nothing invites to look around.
  return `${calm ? `<header>${brand()}</header>` : windowFor(s)}
    <main class="fade">${viewFor(s)}</main>
    <nav>${item('screen', BANDS, S.screen.open)}${calm ? '' : item('collection', BOOK, S.collection.open)}${item('options', TUNE, S.settings)}${donate}</nav>`;
}

function keyFor(s: Snapshot): string {
  const { state, settings } = s.data;
  // Stored objects come back with their keys in another order: sort them, or the same view would be drawn twice.
  const flat = (o: object) => Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1));
  return JSON.stringify([flat(state), flat(settings), s.todayMinutes, s.suggestion, leaving, s.data.pieces.length]);
}

function render(force = false): void {
  if (!snap) return;
  if (!isTwoTone(snap)) mountActive(snap.data);
  const key = keyFor(snap);
  if (force || key !== viewKey) {
    viewKey = key;
    document.body.dataset.state = snap.data.state.kind;
    app.innerHTML = shell(snap);
    if (snap.data.state.kind === 'break') markSeen(BREAK_PLACE, snap.data.state.startedAt);
    app.querySelector<HTMLElement>('.primary')?.focus();
  } else {
    tickTimers(app, snap.data.state);
  }
}

function accept(next: Snapshot | null): void {
  if (!next) return;
  if (next.data.state.kind !== 'focus') leaving = false;
  snap = next;
  render();
}

async function refresh(): Promise<void> {
  accept(await send({ type: 'getSnapshot' }));
}

bindActions(app, {
  onSnapshot: accept,
  onLocal: (action) => {
    if (action === 'leave') leaving = true;
    if (action === 'stay') leaving = false;
    render();
  },
});

startLoop(() => render(), () => void refresh(), () => snap);
void refresh();
