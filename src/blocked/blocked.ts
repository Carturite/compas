import { send } from '../platform/messaging.js';
import { SCREEN } from '../shared/icons.js';
import type { Snapshot } from '../shared/snapshot.js';
import '../shared/palette.js';
import { namePage, S } from '../shared/strings.js';
import { bindActions, brand, compass, leavingPanel, leftLine, startLoop, tickTimers } from '../shared/ui.js';

const app = document.getElementById('app')!;
let snap: Snapshot | null = null;
let leaving = false;
let viewKey = '';
const originalUrl = readOriginalUrl();

function readOriginalUrl(): string | null {
  const raw = location.hash.slice(1);
  return /^https?:\/\//.test(raw) ? raw : null;
}

function view(s: Snapshot): string {
  const { state } = s.data;
  if (state.kind !== 'focus' && state.kind !== 'waiting') {
    // Session is over: nothing to block. Go back to where the person came from.
    return `<section class="stack center fade"><p class="muted">${S.state[state.kind]}</p></section>`;
  }
  // A calmer place to be meanwhile. It opens in another tab: this one goes back by itself to its page at the end.
  const screen = `<button class="solid" data-action="screen">${SCREEN}${S.screen.open}</button>`;
  const extra =
    state.kind === 'focus'
      ? leaving
        ? leavingPanel(s)
        : `<div class="ways">${screen}<button class="solid" data-action="leave">${S.focus.leave}</button></div>`
      : `<p class="small muted">${S.waiting.escape}</p><div class="ways">${screen}<button class="solid" data-action="options">${S.settings}</button></div>`;
  return `<section class="pause fade">
    ${compass(state, 200)}
    <div class="stack">
      <div><h1>${S.blocked.title}</h1><p data-left>${leftLine(state)}</p></div>
      ${extra}
    </div>
  </section>`;
}

function render(): void {
  if (!snap) return;
  const key = JSON.stringify([snap.data.state, snap.data.settings.strictMode, leaving]);
  if (key !== viewKey) {
    viewKey = key;
    document.body.dataset.state = snap.data.state.kind;
    app.innerHTML = view(snap) + brand();
  } else {
    tickTimers(app, snap.data.state);
  }
}

function accept(next: Snapshot | null): void {
  if (!next) return;
  snap = next;
  const kind = next.data.state.kind;
  if (kind !== 'focus') leaving = false;
  if (kind === 'idle' || kind === 'break') {
    // Unblocked: return to the page the person was trying to open, if any.
    if (originalUrl) {
      location.replace(originalUrl);
      return;
    }
  }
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

namePage(S.blocked.title);
startLoop(render, () => void refresh(), () => snap);
void refresh();
