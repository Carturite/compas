import { giftDate } from '../core/music.js';
import { GIFT, giftOf, pointsOf, type Gift } from '../core/gifts.js';
import { sceneData } from '../core/scenes.js';
import { giftPlace, markSeen, onSeen, seenUpTo } from '../platform/seen.js';
import { drop, dropPiece } from './drop.js';
import { TRACK_ICONS } from './icons.js';
import { BRIGHT, giftBox, isCalm, rays, sparks } from './pixels.js';
import type { Snapshot } from './snapshot.js';
import { castTitle, S, sceneTitle } from './strings.js';

/**
 * The bar and the gift it brings, drawn in pixels. What was added since the last time it was seen here fills it little
 * by little, with sparks; when it is full the gift arrives closed, waits to be touched, opens once, and the bar starts
 * again. Left for later, it waits at the end of the bar, without asking again. Never during a session.
 */

/** Pixels of the bar, and how long each one takes. */
const LONG = 42;
const STEP_MS = 70;
/** In the break, whoever just arrived goes first. */
const AFTER_ARRIVAL = 1300;
/** The lid shakes, flies and lets the light out; then what it brings. The same as in gift.css. */
const OPENING_MS = 1150;

const COLUMNS = Array.from({ length: LONG }, (_, i) => {
  const colour = BRIGHT[Math.floor((i * BRIGHT.length) / LONG)];
  return `<g class="px" display="none"><rect x="${i + 1}" y="4" width="1" height="6" fill="${colour}"/><rect x="${i + 1}" y="4" width="1" height="1" fill="#fff" opacity=".5"/><rect x="${i + 1}" y="9" width="1" height="1" opacity=".18"/></g>`;
}).join('');
const DRAWING = `<svg width="118" height="26" viewBox="0 0 59 13" shape-rendering="crispEdges" aria-hidden="true">
  <path d="M1 3h42v1h1v6h-1v1H1v-1H0V4h1z" fill="var(--night)"/><path d="M1 4h42v6H1z" fill="var(--surface)"/>
  ${COLUMNS}<g class="box">${giftBox(46, 0)}</g></svg>`;

let bar: HTMLElement | null = null;
let host: Element | null = null;
let snap: Snapshot | null = null;
/** Points as they are drawn now (-1: nothing drawn yet). */
let at = -1;
let timer = 0;
let dialog: HTMLDialogElement | null = null;
/** The gift that is closed on the screen now, by its date (0: none). */
let closedNow = 0;
let toCollection: () => void = () => void chrome.tabs.create({ url: chrome.runtime.getURL('screen/screen.html#coleccion') });

/** The screen opens its own collection. */
export const onCollection = (open: () => void): void => void (toCollection = open);

const place = (what: Parameters<typeof giftPlace>[0]) => giftPlace(what, snap?.data.trial);
const resting = () => snap !== null && (snap.data.state.kind === 'idle' || snap.data.state.kind === 'break');

/** Puts the bar in its place, if this view has one, and brings it up to date. Cheap to call often. */
export function showProgress(next: Snapshot, where: Element | null): void {
  snap = next;
  host = where;
  if (!resting()) dialog?.close();
  if (host) {
    bar ??= newBar();
    if (bar.parentElement !== host) host.replaceChildren(bar);
  }
  run();
}

function newBar(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'progress';
  el.title = S.gift.hint;
  el.setAttribute('role', 'progressbar');
  el.setAttribute('aria-label', S.gift.bar);
  el.innerHTML = DRAWING;
  return el;
}

/** `full`: the end of a turn is drawn full, not as the beginning of the next one. */
function drawBar(full = false): void {
  if (!bar) return;
  const inside = full ? GIFT.size : at % GIFT.size;
  const on = Math.round((inside / GIFT.size) * LONG);
  bar.querySelectorAll('.px').forEach((px, i) => (i < on ? px.removeAttribute('display') : px.setAttribute('display', 'none')));
  bar.classList.toggle('full', full);
  if (!full) bar.querySelector('button')?.remove();
  bar.setAttribute('aria-valuenow', String(Math.round((inside / GIFT.size) * 100)));
}

const arrivedAt = (n: number) => giftDate(snap!.data.pieces, n);
/** Whether the bar can go on past a gift: it was opened here, or a newer one came after it. */
const passed = (n: number) => n < snap!.data.progress.given || (n === snap!.data.progress.given && arrivedAt(n) <= seenUpTo(place('regalo')));

function run(): void {
  if (!snap || timer || dialog || document.hidden) return;
  const { given } = snap.data.progress;
  if (!host) return void (resting() && openGift(given, () => undefined));
  const target = Math.max(pointsOf(snap.data), given * GIFT.size);
  if (at < 0 || at > target) at = Math.min(seenUpTo(place('barra')), target);
  // Away for long: only the last gift is told, the others wait in the collection.
  at = Math.max(at, (given - 1) * GIFT.size);
  const turn = Math.floor(at / GIFT.size);
  const waiting = turn > 0 && at === turn * GIFT.size && !passed(turn);
  const end = waiting ? at : (turn + 1) * GIFT.size;
  if (isCalm()) at = Math.min(target, end);
  if (at < Math.min(target, end)) {
    drawBar();
    timer = window.setInterval(() => step(Math.min(target, end), end), STEP_MS);
  } else arrived(end);
}

function step(target: number, end: number): void {
  at = Math.min(target, at + GIFT.size / LONG);
  drawBar(at === end);
  const x = 2 * (1 + (at === end ? LONG : ((at % GIFT.size) / GIFT.size) * LONG));
  sparks(bar!, x, 12, 2);
  if (at < target) return;
  clearInterval(timer);
  timer = 0;
  sparks(bar!, x, 12, 6, 20);
  arrived(end);
}

/** It got where it had to: if that is the end, with its gift. While a session lasts, it waits there, full. */
function arrived(end: number): void {
  drawBar(at === end);
  if (at !== end || !snap) {
    markSeen(place('barra'), at);
    return;
  }
  const n = end / GIFT.size;
  if (snap.data.progress.given < n || !resting()) return;
  openGift(n, () => {
    markSeen(place('barra'), at);
    drawBar();
    run();
  });
}

/** When the first figure starts to fall. */
const LANDS = 200;
const FALL = { falls: true, wait: LANDS, gap: 420 };
const fig = (art: string, name: string) => `<span class="fig">${art}<span class="small">${name}</span></span>`;
const figs = (gift: Gift) =>
  [
    ...gift.kinds.map((kind, i) => fig(dropPiece(kind, { ...FALL, order: i }), castTitle(kind))),
    ...gift.tracks.map((t, i) => fig(drop(`<span class="disc">${TRACK_ICONS[t]}</span>`, { ...FALL, order: gift.kinds.length + i }), S.gift.track(S.music.tracks[t].name))),
  ].join('');

/** Opens a gift that was not seen here yet, and goes on when it is closed. */
function openGift(n: number, then: () => void): void {
  if (!snap) return;
  const { data } = snap;
  const gift = giftOf(data, n);
  const when = arrivedAt(n);
  if (when <= seenUpTo(place('regalo'))) return then();
  const show = () => present(gift, when, then);
  if (when <= seenUpTo(place('despues'))) return waits(show);
  timer = window.setTimeout(
    () => {
      timer = 0;
      // Meanwhile, another page may have shown it.
      if (!resting() || document.hidden || Math.max(seenUpTo(place('regalo')), seenUpTo(place('despues'))) >= when) return run();
      show();
    },
    data.state.kind === 'break' ? AFTER_ARRIVAL : 350,
  );
}

/** Left for later: it stays at the end of the bar, and touching it there brings it back. */
function waits(show: () => void): void {
  if (!bar || bar.querySelector('button')) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.title = S.gift.open;
  button.setAttribute('aria-label', S.gift.open);
  button.addEventListener('click', () => !dialog && resting() && show());
  bar.append(button);
}

let tellOpened: () => void = () => undefined;
/** Called when a gift has shown what it brings: only then its things are news. */
export const onGift = (then: () => void): void => void (tellOpened = then);

/** First it arrives closed; whoever it is for opens it. It counts as opened when what it brings is shown, not before. */
function present(gift: Gift, when: number, then: () => void): void {
  const el = document.createElement('dialog');
  let phase: 'closed' | 'opening' | 'open' = 'closed';
  closedNow = when;
  let opening = 0;
  dialog = el;
  el.className = 'gift closed';
  el.tabIndex = -1;
  el.setAttribute('aria-labelledby', 'gift-title');
  el.innerHTML = `<button type="button" class="present" data-open aria-label="${S.gift.open}"><svg width="160" height="160" viewBox="0 0 32 32" shape-rendering="crispEdges" aria-hidden="true"><g class="rays">${rays()}</g><g class="box">${giftBox(10, 10)}</g></svg></button>
    <h2 class="title" id="gift-title">${S.gift.arrived}</h2><p class="small muted">${S.gift.touch}</p>
    <button type="button" class="chip" data-close>${S.gift.later}</button>`;
  const show = () => {
    clearTimeout(opening);
    phase = 'open';
    markSeen(place('regalo'), when);
    reveal(el, gift);
    tellOpened();
  };
  const open = () => {
    if (phase !== 'closed') return;
    phase = 'opening';
    closedNow = 0;
    // Another page that has it closed steps aside.
    markSeen(place('abre'), Date.now());
    if (isCalm()) return show();
    el.classList.add('opening');
    setTimeout(() => sparks(el, el.clientWidth / 2, 80, 24, 90), 450);
    opening = window.setTimeout(show, OPENING_MS);
  };
  el.addEventListener('click', (event) => {
    const on = event.target as HTMLElement;
    if (on.closest('[data-open]')) return open();
    // The second touch of a double click falls on what is below: it must not close a gift that is opening.
    if (phase === 'opening' || (phase === 'open' && event.detail > 1)) return;
    if (on.closest('[data-see]')) toCollection();
    const box = el.getBoundingClientRect();
    const outside = on === el && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom);
    if (outside || on.closest('[data-close], [data-see]')) el.close();
  });
  // Esc while it opens only hurries it.
  el.addEventListener('cancel', (event) => {
    if (phase !== 'opening') return;
    event.preventDefault();
    show();
  });
  el.addEventListener('close', () => {
    clearTimeout(opening);
    el.remove();
    dialog = null;
    closedNow = 0;
    document.documentElement.classList.remove('has-gift');
    if (phase === 'open') return then();
    // A session that starts closes it too, and that is not leaving it for later.
    if (phase === 'closed' && resting()) {
      markSeen(place('despues'), when);
      // Next time the bar only takes its last step, not the whole way again.
      if (host) markSeen(place('barra'), at - GIFT.size / LONG);
    }
    run();
  });
  document.documentElement.classList.add('has-gift');
  document.body.append(el);
  el.showModal();
  // The dialog itself takes the focus, so the gift arrives without a frame around it.
  el.focus();
  // It lands with a little dust.
  setTimeout(() => phase === 'closed' && sparks(el, el.clientWidth / 2, 130, 10, 50), 480);
}

/** What it brings: the background, if any, and the figures falling one by one. */
function reveal(el: HTMLDialogElement, gift: Gift): void {
  const scene = gift.scene >= 0 ? sceneData(gift.scene) : null;
  el.className = 'gift';
  el.innerHTML = `<svg class="present" width="48" height="48" viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true">${giftBox()}</svg>
    <h2 class="title" id="gift-title">${S.gift.title}</h2>
    ${scene ? `<div class="new-scene"><img src="../escenas/${scene.id}/fondo.webp" alt="" draggable="false"><p class="small"><strong>${S.gift.scene(sceneTitle(scene.id))}</strong> ${S.gift.sceneHint}</p></div>` : ''}
    <div class="figs">${figs(gift)}</div>
    <div class="row"><button type="button" class="primary" data-close>${S.gift.thanks}</button><button type="button" class="chip" data-see>${S.gift.see}</button></div>`;
  el.querySelector<HTMLElement>('.primary')!.focus();
  if (isCalm()) return;
  // One little burst as each one lands.
  el.querySelectorAll<HTMLElement>('.fig').forEach((f, i) => setTimeout(() => sparks(f, f.clientWidth / 2, 62, 8, 26), LANDS + i * 420 + 370));
}

document.addEventListener('visibilitychange', run);
// The popup and the screen can be open together: it is one gift, so opening it (or leaving it) in one closes it in the other.
onSeen((what) => {
  if (closedNow && [place('abre'), place('regalo'), place('despues')].includes(what)) dialog?.close();
  else run();
});
