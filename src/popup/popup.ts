import { GOALS } from '../core/config.js';
import { send } from '../platform/messaging.js';
import type { Snapshot } from '../shared/snapshot.js';
import { namePage, S } from '../shared/strings.js';
import { companionOf } from '../core/board.js';
import { parseSiteList } from '../core/sites.js';
import { dayKey } from '../core/time.js';
import { askAccess, onAccess } from '../platform/blocking.js';
import { artUrl, mountActive } from '../shared/board.js';
import { arrivalPiece, arrivalText, BREAK_PLACE } from '../shared/arrival.js';
import { CLOSE, HEART, LOCK, SCREEN, TUNE } from '../shared/icons.js';
import { showProgress } from '../shared/gift.js';
import { medalNote, medalsTold } from '../shared/medal.js';
import '../shared/palette.js';
import { isPageOpen } from '../platform/presence.js';
import { markSeen } from '../platform/seen.js';
import {
  bindActions,
  brand,
  compass,
  DONATE_URL,
  goText,
  leavingPanel,
  leftLine,
  minutesText,
  musicToggle,
  startLoop,
  startText,
  tickTimers,
} from '../shared/ui.js';

const app = document.getElementById('app')!;
let snap: Snapshot | null = null;
let leaving = false;
/** The list of blocked sites is open in place of the usual view, and what it last answered. */
let sitesOpen = false;
let siteNote = '';
let viewKey = '';
/** The music stays with the pages of Compaz: with none open, its button would do nothing. */
let pageOpen = false;


/** Focusing or waiting: two colours and the compass. The rest of the time: your scene and its characters. */
const isTwoTone = (s: Snapshot) => s.data.state.kind === 'focus' || s.data.state.kind === 'waiting';

/** The sites that rest during a session: each change is saved at once. */
function sitesView(sites: readonly string[], closed: readonly string[]): string {
  const o = S.options;
  const list = sites
    .map((site) => `<li><span class="site">${site}${closed.includes(site) ? `<span class="small muted">${o.closedMark}</span>` : ''}</span>${closed.includes(site) ? `<button type="button" class="chip small" data-action="allow" data-value="${site}" aria-label="${o.allow}: ${site}">${o.allow}</button>` : ''}<button type="button" class="dot" data-action="remove-site" data-value="${site}" aria-label="${o.siteRemove(site)}" title="${o.siteRemove(site)}">${CLOSE}</button></li>`)
    .join('');
  return `<div><h1 class="title">${o.sites}</h1><p class="small muted">${o.sitesIntro}</p></div>
    ${list ? `<ul class="sites">${list}</ul>` : `<p class="small muted">${o.sitesEmpty}</p>`}
    <form id="add-site" novalidate><input id="site" type="text" inputmode="url" autocomplete="off" spellcheck="false" aria-label="${o.siteAdd}" placeholder="${o.siteExample}" /><button class="primary" type="submit">${o.save}</button></form>
    <p class="small muted" id="site-note" role="status">${siteNote}</p>
    <button type="button" class="chip" data-action="sites">${o.back}</button>`;
}

/** Said before starting: a site that will not rest must not come as a surprise. */
function closedNote([first, ...others]: readonly string[]): string {
  if (!first) return '';
  return `<div class="card stack small"><p>${S.options.closed(first, others.length)}</p>
    <button class="chip" data-action="allow">${S.options.allow}</button></div>`;
}

function viewFor(s: Snapshot): string {
  const { state, settings } = s.data;
  if (sitesOpen) return sitesView(settings.blockedSites, s.closed);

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
          <p class="small muted">${reached ? S.idle.goalReached(s.todayMinutes) : S.idle.progress(s.todayMinutes, settings.dailyMinutes)}</p>
        </div>
        ${medalNote(s.data)}
        ${closedNote(s.closed)}
        ${suggestion}
        <button class="primary start" data-action="start"><span class="logo" aria-hidden="true"></span>${goText(s)}</button>
        ${s.resume ? `<button class="chip" data-action="fresh">${startText(s)}</button>` : ''}`;
    }
    case 'focus':
      if (leaving) return `${compass(state, 48)}<p class="small muted center" data-left>${leftLine(state)}</p>${leavingPanel(s)}`;
      return `${compass(state, 156)}
        <div class="center"><p class="time" data-minutes>${minutesText(state)}</p><p>${S.focus.until}</p></div>
        <div class="row"><button class="solid" data-action="leave">${S.focus.leave}</button>${pageOpen ? musicToggle(settings.musicOn) : ''}</div>`;
    case 'break':
      return `<div>${arrivalText(s, state.startedAt)}<p class="small muted" data-left>${leftLine(state)}</p></div>
        ${medalNote(s.data)}
        <button class="primary outline" data-action="refocus">${S.break.back}</button>`;
    case 'waiting':
      return `<h1 class="title center">${S.waiting.title}</h1>
        ${compass(state, 132)}
        <div class="center"><p class="time" data-minutes>${minutesText(state)}</p><p>${S.waiting.until}</p></div>
        <p class="small muted center">${S.waiting.escape}</p>`;
  }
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
  return `<header class="window"><span class="tab">${brand()}${s.data.trial ? ` · ${S.trial.mark}` : ''}</span><span class="tab gifts"></span>${someone}</header>`;
}

function shell(s: Snapshot): string {
  const calm = isTwoTone(s);
  // While focusing nothing invites to look around.
  const donate = DONATE_URL && !calm
    ? `<a href="${DONATE_URL}" target="_blank" rel="noopener"><span class="dot big face">${HEART}</span>${S.donate}</a>`
    : '';
  const item = (action: string, icon: string, text: string, pressed = '') =>
    `<button type="button" data-action="${action}"${pressed}><span class="dot big face">${icon}</span>${text}</button>`;
  return `${calm ? `<header>${brand()}</header>` : windowFor(s)}
    <main class="fade">${viewFor(s)}</main>
    <nav>${item('screen', SCREEN, S.screen.open)}${calm ? '' : item('sites', LOCK, S.options.sitesNav, ` aria-pressed="${sitesOpen}"`)}${s.data.state.kind === 'focus' ? '' : item('options', TUNE, S.settings)}${donate}</nav>`;
}

function keyFor(s: Snapshot): string {
  const { state, settings } = s.data;
  // Stored objects come back with their keys in another order: sort them, or the same view would be drawn twice.
  const flat = (o: object) => Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1));
  return JSON.stringify([flat(state), flat(settings), s.todayMinutes, s.resume, s.suggestion, leaving, sitesOpen, siteNote, pageOpen, s.closed, s.data.pieces.length, Object.keys(s.data.medals).length, s.data.trial]);
}

function render(force = false): void {
  if (!snap) return;
  if (!isTwoTone(snap)) mountActive(snap.data);
  const key = keyFor(snap);
  if (force || key !== viewKey) {
    viewKey = key;
    document.body.classList.toggle('listing', sitesOpen);
    document.body.dataset.state = snap.data.state.kind;
    app.innerHTML = shell(snap);
    if (snap.data.state.kind === 'break') markSeen(BREAK_PLACE, snap.data.state.startedAt);
    app.querySelector<HTMLElement>(sitesOpen ? '#site' : '.primary')?.focus();
  } else {
    tickTimers(app, snap.data.state);
  }
  showProgress(snap, app.querySelector('.gifts'));
}

function accept(next: Snapshot | null): void {
  if (!next) return;
  if (next.data.state.kind !== 'focus') leaving = false;
  else medalsTold();
  snap = next;
  // A session began somewhere else: the list steps aside.
  if (isTwoTone(next)) sitesOpen = false;
  render();
}

async function refresh(): Promise<void> {
  pageOpen = await isPageOpen();
  accept(await send({ type: 'getSnapshot' }));
}

async function saveSites(blockedSites: string[]): Promise<void> {
  accept(await send({ type: 'saveSettings', settings: { blockedSites } }));
}

app.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!snap) return;
  const input = document.getElementById('site') as HTMLInputElement;
  const { blockedSites } = snap.data.settings;
  const typed = parseSiteList(input.value);
  const added = typed.filter((site) => !blockedSites.includes(site));
  if (!added.length) {
    document.getElementById('site-note')!.textContent = typed.length ? S.options.siteKnown : S.options.siteInvalid;
    return;
  }
  // The permission has to be asked within the click, and its dialog may close this popup: the list is saved meanwhile.
  const asked = askAccess(added);
  siteNote = S.options.saved;
  await saveSites([...blockedSites, ...added]);
  if (!(await asked)) {
    siteNote = S.options.permissionDenied;
    render();
  }
});

/** One site, or every one that is missing. The dialog of the browser may close this popup: the background goes on alone. */
async function allow(sites: readonly string[]): Promise<void> {
  siteNote = (await askAccess(sites)) ? '' : S.options.permissionDenied;
  await refresh();
}
onAccess(() => void refresh());

bindActions(app, {
  onSnapshot: accept,
  onLocal: (action, el) => {
    if (action === 'sites') {
      sitesOpen = !sitesOpen;
      siteNote = '';
    }
    if (action === 'remove-site' && snap) {
      siteNote = '';
      void saveSites(snap.data.settings.blockedSites.filter((site) => site !== el.dataset.value));
      return;
    }
    if (action === 'allow' && snap) {
      void allow(el.dataset.value ? [el.dataset.value] : snap.closed);
      return;
    }
    if (action === 'leave') leaving = true;
    if (action === 'stay') leaving = false;
    render();
  },
});

namePage();
startLoop(() => render(), () => void refresh(), () => snap);
void refresh();
