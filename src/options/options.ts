import { breakFor, GOALS, OWN, PROFILE_ORDER, PROFILES } from '../core/config.js';
import { PIECE_KINDS, viewOf } from '../core/board.js';
import { openBackgrounds } from '../core/backgrounds.js';
import { DESIGNS } from '../core/poster.js';
import { SCENES } from '../core/scenes.js';
import { isDevBuild, opensAll } from '../platform/env.js';
import { mergeSites, parseSiteList } from '../core/sites.js';
import type { Command, ProfileId, Settings } from '../core/types.js';
import { chosenTrack, trackSlots } from '../core/music.js';
import { hasHiddenPage } from '../platform/music.js';
import { keepCompany } from '../platform/presence.js';
import { askAccess, onAccess } from '../platform/blocking.js';
import { send } from '../platform/messaging.js';
import { backgroundToShow, designSvg } from '../shared/board.js';
import { newBackgrounds, onFresh, touchedBackground } from '../shared/fresh.js';
import { showProgress } from '../shared/gift.js';
import '../shared/palette.js';
import { nextPalette } from '../core/palette.js';
import { CLOCK, HALVES, HEART, LOCK, MAIL, NOTE, PAUSE, RING, SCREEN, SYNC, TRACK_ICONS } from '../shared/icons.js';
import type { Snapshot } from '../shared/snapshot.js';
import { namePage, S, sceneTitle } from '../shared/strings.js';
import { CONTACT_MAIL, DONATE_URL } from '../shared/ui.js';
import { wheelOf } from '../shared/wheel.js';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const form = $<HTMLFormElement>('form');
const daily = $<HTMLInputElement>('daily');
const ownFocus = $<HTMLInputElement>('own-focus');
const ownBreak = $<HTMLInputElement>('own-break');
const pick = $('scene-pick');
const sites = $<HTMLTextAreaElement>('sites');
const strict = $<HTMLInputElement>('strict');
const wait = $<HTMLInputElement>('wait');
const waitRow = $<HTMLDivElement>('wait-row');
const sync = $<HTMLInputElement>('sync');
const music = $<HTMLInputElement>('music');
const volume = $<HTMLInputElement>('volume');
const musicRow = $<HTMLDivElement>('music-row');
const status = $<HTMLSpanElement>('status');

/** A session as an open ring, bigger the longer it is, with its break waiting in the opening. */
function sessionArc(focusMinutes: number, breakMinutes: number): string {
  const r = Math.max(10, 26 * Math.sqrt(focusMinutes / PROFILES.deep.focusMinutes));
  const at = r * Math.SQRT1_2;
  return `<svg class="arc" width="68" height="68" viewBox="-34 -34 68 68" aria-hidden="true">
    <circle r="${r.toFixed(1)}" pathLength="360" stroke-dasharray="284 76" transform="rotate(-7)"></circle>
    <circle class="rest" cx="${at.toFixed(1)}" cy="${(-at).toFixed(1)}" r="${(1.2 * Math.sqrt(breakMinutes)).toFixed(1)}"></circle>
  </svg>`;
}

const turnBackgrounds = wheelOf(pick, { zone: 110, least: 0.4, inPage: true });
let drawnScenes = '';
/** The background chosen here and not saved yet. */
let picked: string | null = null;
let statusTimer = 0;
/** The one in use. */
let active = '';

/** Every background as a small picture, first the designs that come with Compaz; the closed scenes say how they open. */
function showBackgrounds(open: readonly string[], shown: string): void {
  active = shown;
  if (picked === active || (picked && !open.includes(picked))) picked = null;
  if (drawnScenes !== open.join()) {
    drawnScenes = open.join();
    const designs = DESIGNS.map(
      (id) => `<label class="choice scene"><input type="radio" name="scene" value="${id}" />${designSvg(id)}<span><strong>${S.screen.designs[id]}</strong></span></label>`,
    );
    // The ones still to arrive are not mentioned.
    const scenes = SCENES.filter((s) => open.includes(s.id)).map(
      ({ id }) => `<label class="choice scene"><input type="radio" name="scene" value="${id}" />
        <img src="../escenas/${id}/fondo.webp" alt="" draggable="false" />
        <span><strong>${sceneTitle(id)}</strong></span></label>`,
    );
    pick.innerHTML = [...designs, ...scenes].join('');
  }
  const input = pick.querySelector<HTMLInputElement>(`input[value="${picked ?? active}"]`)!;
  if (input.checked) return;
  input.checked = true;
  toMiddle(input, 'instant');
}

/** The chosen one goes to the middle; its neighbours wait, smaller, at each side. */
function toMiddle(input: HTMLInputElement, behavior: ScrollBehavior): void {
  const card = input.parentElement!;
  pick.scrollTo({ left: card.offsetLeft + card.offsetWidth / 2 - pick.clientWidth / 2, behavior });
  turnBackgrounds();
}

/** A small point on each one that just arrived, until it is touched. */
let latest: Snapshot | null = null;
function freshDots(): void {
  if (!latest) return;
  touchedBackground(active, latest.data);
  const fresh = newBackgrounds(latest.data);
  pick.querySelectorAll('input').forEach((i) => {
    const isNew = fresh.includes(i.value);
    i.parentElement!.classList.toggle('new', isNew);
    i.parentElement!.title = isNew ? S.gift.fresh(i.parentElement!.textContent!.trim()) : '';
  });
}
onFresh(freshDots);
pick.addEventListener('click', (event) => {
  const id = (event.target as HTMLElement).closest('.scene')?.querySelector<HTMLInputElement>('input:enabled')?.value;
  if (!id || !latest) return;
  touchedBackground(id, latest.data);
  freshDots();
});

function choose(input: HTMLInputElement): void {
  if (latest) {
    touchedBackground(input.value, latest.data);
    freshDots();
  }
  input.checked = true;
  picked = input.value === active ? null : input.value;
  clearTimeout(statusTimer);
  status.textContent = picked ? S.pieces.pickHint : '';
  toMiddle(input, smoothly());
}
const smoothly = (): ScrollBehavior => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth');

/** Moved sideways, the row rests on the nearest one, and that is the chosen one, if it is open. */
function settle(): void {
  if (dragging) return;
  const middle = pick.scrollLeft + pick.clientWidth / 2;
  const far = (i: HTMLInputElement) => Math.abs(i.parentElement!.offsetLeft + i.parentElement!.offsetWidth / 2 - middle);
  const [near] = [...pick.querySelectorAll('input')].sort((a, b) => far(a) - far(b));
  if (!near) return;
  if (!near.disabled && !near.checked) choose(near);
  else if (far(near) > 1) toMiddle(near, smoothly());
}
pick.addEventListener('scrollend', settle);
pick.addEventListener('change', (event) => choose(event.target as HTMLInputElement));

// The mouse drags the row, like a finger does by itself. A press that hardly moves is still a click.
let dragging = false;
let from: { x: number; left: number } | null = null;
pick.addEventListener('pointerdown', (event) => {
  dragging = false;
  if (event.pointerType === 'mouse' && event.button === 0) from = { x: event.clientX, left: pick.scrollLeft };
});
pick.addEventListener('pointermove', (event) => {
  if (!from) return;
  if (!dragging && Math.abs(event.clientX - from.x) > 6) {
    dragging = true;
    pick.setPointerCapture(event.pointerId);
  }
  if (dragging) pick.scrollLeft = from.left - (event.clientX - from.x);
});
addEventListener('pointerup', () => {
  from = null;
  if (!dragging) return;
  // After the click that ends the drag, which chooses nothing by itself.
  setTimeout(() => {
    dragging = false;
    settle();
  });
});
pick.addEventListener('pointercancel', () => {
  from = null;
  dragging = false;
});
pick.addEventListener('click', (event) => dragging && event.preventDefault(), true);

// ---- The time of the day, and a session of one's own ----

const checked = (name: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value;

/** Shows the fields of "other" and of one's own session only while they are chosen. */
function showOwn(): void {
  $('daily-row').hidden = checked('goal') !== 'other';
  $('own').hidden = checked('profile') !== 'own';
  const [focus, rest] = [Number(ownFocus.value), Number(ownBreak.value)];
  $('own-focus-value').textContent = S.options.min(focus);
  $('own-break-value').textContent = S.options.min(rest);
  $('own-note').textContent = focus < OWN.short ? S.options.shortSession : '';
  $('own-arc').innerHTML = sessionArc(focus, rest);
}

/** What the person wants for the day; what cannot be read leaves it as it was. */
function dailyMinutes(before: number): number {
  const goal = checked('goal');
  const minutes = Number(goal === 'other' ? daily.value : goal);
  return minutes > 0 ? minutes : before;
}

$('goals').addEventListener('change', () => {
  showOwn();
  if (checked('goal') === 'other') daily.focus();
});
$('profiles').addEventListener('change', showOwn);
// The break follows the session, in proportion, until it is chosen too.
let restChosen = false;
ownFocus.addEventListener('input', () => {
  if (!restChosen) ownBreak.value = String(breakFor(Number(ownFocus.value)));
  showOwn();
});
ownBreak.addEventListener('input', () => {
  restChosen = true;
  showOwn();
});

/** The pieces card: refreshed on every change, without touching the form. */
function showPieces(snap: Snapshot): void {
  const { pieces } = snap.data;
  const distinct = new Set(pieces.map((p) => p.kind)).size;
  const active = backgroundToShow(snap.data);
  // Pieces not placed yet in the scene in the background.
  const waiting = active.kind === 'scene' ? viewOf(pieces, active.scene).filter((p) => !p.placed).length : 0;
  const lines = pieces.length ? [S.pieces.summary(distinct, PIECE_KINDS.length, waiting)] : [S.pieces.none];
  $('pieces-summary').innerHTML = lines.map((l) => `<span class="block">${l}</span>`).join('');
  showBackgrounds(openBackgrounds(snap.data, opensAll(snap.data)), active.id);
  latest = snap;
  freshDots();
  showPalette(snap);
  showProgress(snap, $('bar'));
  const [first, ...others] = snap.closed;
  $('closed').hidden = !first;
  if (first) $('closed-text').textContent = S.options.closed(first, others.length);
  // As in the popup: never asked for during a session.
  $('support-card').hidden = !DONATE_URL || snap.data.state.kind === 'focus' || snap.data.state.kind === 'waiting';
  showTrial(snap);
}

// ---- A collection from scratch, to try the gifts (development builds) ----

let trial: number | undefined;
function showTrial({ data }: Snapshot): void {
  if (!isDevBuild()) return;
  trial = data.trial;
  $('trial').hidden = false;
  const busy = data.state.kind === 'focus' || data.state.kind === 'waiting';
  const acts = data.trial ? (['step', 'fill', 'session', 'rest', 'medals', 'start', 'stop'] as const) : (['start'] as const);
  $('trial-hint').textContent = data.trial ? S.trial.on : busy ? S.trial.busy : S.trial.hint;
  const html = acts
    .map((act) => `<button type="button" class="chip" data-act="${act}"${busy ? ' disabled' : ''}>${act === 'start' && data.trial ? S.trial.again : S.trial[act]}</button>`)
    .join('');
  if ($('trial-acts').dataset.html === html) return;
  $('trial-acts').dataset.html = html;
  $('trial-acts').innerHTML = html;
}
$('trial-acts').addEventListener('click', async (event) => {
  const act = (event.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
  if (!act) return;
  const snap = await send({ type: 'trial', act } as Command);
  // Another collection, with its own settings: the page begins again.
  if (snap.data.trial !== trial) location.reload();
  else showPieces(snap);
});

/** The name of a section, with its icon. */
function head(id: string, art: string, text: string): void {
  const el = $(id);
  el.classList.add('head');
  el.innerHTML = `<span class="dot face" aria-hidden="true">${art}</span>${text}`;
}

function setText(): void {
  const o = S.options;
  namePage(o.title);
  $('title').textContent = o.title;
  head('daily-label', CLOCK, o.daily);
  $('minutes').textContent = o.minutes;
  head('profile-label', RING, o.profile);
  head('sites-label', LOCK, o.sites);
  $('sites-hint').textContent = o.sitesHint;
  $('allow').textContent = o.allow;
  head('trial-label', RING, S.trial.title);
  head('strict-label', PAUSE, o.strict);
  $('strict-hint').textContent = o.strictHint;
  $('wait-label').textContent = o.wait;
  head('sync-label', SYNC, o.sync);
  $('sync-hint').textContent = o.syncHint;
  head('contact-label', MAIL, o.contact);
  $('contact-hint').textContent = o.contactHint;
  $('contact').textContent = o.contactOpen;
  // The version goes in the subject, in sight: the person can delete it.
  const subject = encodeURIComponent(`${S.appName} ${String(chrome.runtime.getManifest().version)}`);
  $<HTMLAnchorElement>('contact').href = `mailto:${CONTACT_MAIL}?subject=${subject}`;
  $('contact-or').textContent = o.contactOr;
  $('contact-mail').textContent = CONTACT_MAIL;
  head('support-label', HEART, o.support);
  $('support-hint').textContent = o.supportHint;
  $('support').textContent = S.donate;
  $<HTMLAnchorElement>('support').href = DONATE_URL;
  head('music-label', NOTE, S.music.switch);
  $('music-hint').textContent = hasHiddenPage() ? S.music.hint : S.music.hintOpen;
  $('tracks').setAttribute('aria-label', S.music.pick);
  $('volume-label').textContent = S.music.volume;
  $('save').textContent = o.save;
  pick.setAttribute('aria-label', S.pieces.background);
  $('goals').innerHTML = [...GOALS.map((g) => [String(g), o.hours(g / 60)]), ['other', o.otherTime]]
    .map(([value, text]) => `<label class="choice goal"><input type="radio" name="goal" value="${value}" /><strong>${text}</strong></label>`)
    .join('');
  daily.setAttribute('aria-label', o.otherLabel);
  $('own-focus-label').textContent = o.focus;
  $('own-break-label').textContent = o.rest;
  [ownFocus.min, ownFocus.max] = [String(OWN.focus.min), String(OWN.focus.max)];
  [ownBreak.min, ownBreak.max] = [String(OWN.rest.min), String(OWN.rest.max)];
  head('pieces-title', SCREEN, S.pieces.title);
  $('edit-board').textContent = S.pieces.edit;
  $('open-collection').textContent = S.collection.title;
  $('profiles').innerHTML = [...PROFILE_ORDER, 'own' as const].map((id) => {
    const art = id === 'own' ? '<span id="own-arc"></span>' : sessionArc(PROFILES[id].focusMinutes, PROFILES[id].breakMinutes);
    return `<label class="choice"><input type="radio" name="profile" value="${id}" />
      ${art}<span><strong>${S.profiles[id].name}</strong><br><span class="small muted">${S.profiles[id].detail}</span></span></label>`;
  }).join('');
}

/** What is stored now. */
let current: Settings | null = null;
/** The list of sites as it was last shown here. */
let shownSites: readonly string[] = [];
/** Something else of the form was changed here and not saved yet. */
let edited = false;
/** These are saved at once, or have their own way: they leave nothing waiting for the button. */
const AT_ONCE = ['sites', 'music', 'volume', 'strict', 'sync'];
form.addEventListener('input', (event) => {
  const { id, name } = event.target as HTMLInputElement;
  if (!AT_ONCE.includes(id) && name !== 'track' && name !== 'scene') edited = true;
});

function fillSites(list: readonly string[]): void {
  shownSites = list;
  sites.value = list.join('\n');
}

/** Another page changed something: it shows here too, except over what the person is writing. */
function follow(snap: Snapshot): void {
  current = snap.data.settings;
  const written = sites.value !== shownSites.join('\n');
  if (!written && current.blockedSites.join() !== shownSites.join()) fillSites(current.blockedSites);
  fillSwitches(current);
  if (!edited) fillChoices(current);
}

function fill(snap: Snapshot): void {
  current = snap.data.settings;
  edited = false;
  fillSites(current.blockedSites);
  fillSwitches(current);
  fillChoices(current);
}

function fillSwitches(s: Settings): void {
  strict.checked = s.strictMode;
  waitRow.hidden = !s.strictMode;
  sync.checked = s.syncEnabled;
}

function fillChoices(s: Settings): void {
  const goal = GOALS.includes(s.dailyMinutes) ? String(s.dailyMinutes) : 'other';
  // Nothing chosen yet: nothing is marked.
  if (s.dailyMinutes) form.querySelector<HTMLInputElement>(`input[name="goal"][value="${goal}"]`)!.checked = true;
  daily.value = s.dailyMinutes ? String(s.dailyMinutes) : '';
  ownFocus.value = String(s.ownFocus);
  ownBreak.value = String(s.ownBreak);
  restChosen = s.ownBreak !== breakFor(s.ownFocus);
  wait.value = String(s.strictWaitMinutes);
  form.querySelector<HTMLInputElement>(`input[name="profile"][value="${s.profile}"]`)!.checked = true;
  showOwn();
}

strict.addEventListener('change', async () => {
  waitRow.hidden = !strict.checked;
  // Applied immediately so turning it off always releases a pending wait.
  await send({ type: 'saveSettings', settings: { strictMode: strict.checked } });
});

sync.addEventListener('change', async () => {
  // Applied at once; turning it on brings in what other devices already shared.
  showPieces(await send({ type: 'saveSettings', settings: { syncEnabled: sync.checked } }));
});

let drawnTracks = '';
/** The volume is being moved and not stored yet. */
let volumeTimer = 0;
/** The music: what is chosen here is heard at once, so nothing waits for the button to save. */
function showMusic({ data }: Snapshot): void {
  const slots = trackSlots(data, opensAll(data)).filter((t) => t.open);
  const key = slots.map((t) => t.id).join();
  if (key !== drawnTracks) {
    drawnTracks = key;
    $('tracks').innerHTML = slots
      .map(({ id }) => `<label class="choice song" title="${S.music.tracks[id].about}"><input type="radio" name="track" value="${id}" />
        <span class="dot face">${TRACK_ICONS[id]}</span><span class="small">${S.music.tracks[id].name}</span></label>`)
      .join('');
  }
  const { musicOn, musicVolume } = data.settings;
  $('tracks').querySelector<HTMLInputElement>(`[value="${chosenTrack(data, opensAll(data))}"]`)!.checked = true;
  music.checked = musicOn;
  musicRow.hidden = !musicOn;
  if (document.activeElement !== volume && !volumeTimer) volume.value = String(musicVolume);
}

$('tracks').addEventListener('change', async (event) => {
  showMusic(await send({ type: 'saveSettings', settings: { music: (event.target as HTMLInputElement).value } }));
});
music.addEventListener('change', async () => {
  showMusic(await send({ type: 'saveSettings', settings: { musicOn: music.checked } }));
});
// It follows the hand, without a write for every pixel.
volume.addEventListener('input', () => {
  clearTimeout(volumeTimer);
  const musicVolume = Number(volume.value);
  volumeTimer = window.setTimeout(() => {
    volumeTimer = 0;
    void send({ type: 'saveSettings', settings: { musicVolume } });
  }, 100);
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const list = mergeSites(shownSites, parseSiteList(sites.value), current?.blockedSites ?? shownSites);
  // Must be requested inside the click, before any other await.
  const granted = await askAccess(list);
  const profile = (checked('profile') ?? 'gentle') as ProfileId;
  const snap = await send({
    type: 'saveSettings',
    settings: {
      dailyMinutes: dailyMinutes(current?.dailyMinutes ?? 0),
      profile,
      ownFocus: Number(ownFocus.value),
      ownBreak: Number(ownBreak.value),
      ...(picked && { background: picked }),
      blockedSites: list,
      strictMode: strict.checked,
      strictWaitMinutes: Number(wait.value),
      syncEnabled: sync.checked,
    },
  });
  fill(snap);
  showPieces(snap);
  status.textContent = granted ? S.options.saved : S.options.permissionDenied;
  clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => (status.textContent = ''), 3000);
});

/** The two colours of everything, as in the screen: each touch goes to the next pair, at once. */
const colours = $<HTMLButtonElement>('palette');
function showPalette({ data: { settings } }: Snapshot): void {
  const text = S.palette.change(S.palette.names[settings.palette]);
  colours.innerHTML = HALVES;
  colours.dataset.next = nextPalette(settings.palette);
  colours.title = text;
  colours.setAttribute('aria-label', text);
}
colours.addEventListener('click', async () => {
  showPieces(await send({ type: 'saveSettings', settings: { palette: colours.dataset.next as Settings['palette'] } }));
});

// Arranging the screen is about the one in the middle: it is saved on the way there.
$('edit-board').addEventListener('click', () => {
  if (picked) void send({ type: 'saveSettings', settings: { background: picked } });
});

// The sites already saved that still need access.
$('allow').addEventListener('click', async () => {
  if (!latest) return;
  await askAccess(latest.closed);
  showPieces(await send({ type: 'getSnapshot' }));
});
onAccess(async () => showPieces(await send({ type: 'getSnapshot' })));

// Another page (popup, background) changed something: keep the card in sync.
chrome.storage.onChanged.addListener(async () => {
  const snap = await send({ type: 'getSnapshot' });
  follow(snap);
  showPieces(snap);
  showMusic(snap);
});

setText();
keepCompany();
void send({ type: 'getSnapshot' }).then((snap) => {
  fill(snap);
  showPieces(snap);
  showMusic(snap);
});
