import { GIFT, giftOf, pointsOf, type Gift } from '../core/gifts.js';
import { castName, sceneData } from '../core/scenes.js';
import { markSeen, seenUpTo } from '../platform/seen.js';
import { dropPiece } from './drop.js';
import { BRIGHT, giftBox, isCalm, sparks } from './pixels.js';
import type { Snapshot } from './snapshot.js';
import { S } from './strings.js';

/**
 * The bar and the gift it brings, drawn in pixels. What was added since the last time it was seen here fills it little
 * by little, with sparks; when it is full the gift opens, once, and it starts again. Never during a session.
 */

/** Pixels of the bar, and how long each one takes. */
const LONG = 40;
const STEP_MS = 70;
/** In the break, whoever just arrived goes first. */
const AFTER_ARRIVAL = 1300;

const COLUMNS = Array.from({ length: LONG }, (_, i) => {
  const colour = BRIGHT[Math.floor((i * BRIGHT.length) / LONG)];
  return `<g class="px" display="none"><rect x="${i + 1}" y="4" width="1" height="6" fill="${colour}"/><rect x="${i + 1}" y="4" width="1" height="1" fill="#fff" opacity=".5"/><rect x="${i + 1}" y="9" width="1" height="1" opacity=".18"/></g>`;
}).join('');
const DRAWING = `<svg width="114" height="26" viewBox="0 0 57 13" shape-rendering="crispEdges" aria-hidden="true">
  <path d="M1 3h40v1h1v6h-1v1H1v-1H0V4h1z" fill="var(--night)"/><path d="M1 4h40v6H1z" fill="var(--surface)"/>
  ${COLUMNS}<g class="box">${giftBox(44, 0)}</g></svg>`;

let bar: HTMLElement | null = null;
let host: Element | null = null;
let snap: Snapshot | null = null;
/** Points as they are drawn now (-1: nothing drawn yet). */
let at = -1;
let timer = 0;
let dialog: HTMLDialogElement | null = null;
let toCollection: () => void = () => void chrome.tabs.create({ url: chrome.runtime.getURL('screen/screen.html#coleccion') });

/** The screen opens its own collection. */
export const onCollection = (open: () => void): void => void (toCollection = open);

/** What was seen of the test collection is apart, and starts again with it. */
const place = (what: string) => (snap?.data.trial ? `${what}:prueba:${snap.data.trial}` : what);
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
  bar.setAttribute('aria-valuenow', String(Math.round((inside / GIFT.size) * 100)));
}

function run(): void {
  if (!snap || timer || dialog || document.hidden) return;
  const { given } = snap.data.progress;
  if (!host) return void (resting() && openGift(given, () => undefined));
  const target = Math.max(pointsOf(snap.data), given * GIFT.size);
  if (at < 0 || at > target) at = Math.min(seenUpTo(place('barra')), target);
  // Away for long: only the last gift is told, the others wait in the collection.
  at = Math.max(at, (given - 1) * GIFT.size);
  const end = (Math.floor(at / GIFT.size) + 1) * GIFT.size;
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

const fig = (gift: Gift) =>
  gift.kinds
    .map((kind, i) => `<span class="fig">${dropPiece(kind, { falls: true, order: i, wait: 700, gap: 420 })}<span class="small">${castName(kind)}</span></span>`)
    .join('');

/** Opens a gift that was not seen here yet, and goes on when it is closed. */
function openGift(n: number, then: () => void): void {
  if (!snap) return;
  const { data } = snap;
  const gift = giftOf(data, n);
  const when = Math.max(0, ...data.pieces.filter((p) => p.id.startsWith(`g${n}-`)).map((p) => p.earnedAt));
  if (when <= seenUpTo(place('regalo'))) return then();
  timer = window.setTimeout(
    () => {
      timer = 0;
      if (!resting() || document.hidden) return;
      markSeen(place('regalo'), when);
      present(gift, then);
    },
    data.state.kind === 'break' ? AFTER_ARRIVAL : 350,
  );
}

function present(gift: Gift, then: () => void): void {
  const el = document.createElement('dialog');
  dialog = el;
  el.className = 'gift';
  el.setAttribute('aria-labelledby', 'gift-title');
  const scene = gift.scene >= 0 ? sceneData(gift.scene) : null;
  el.innerHTML = `<svg class="present" width="48" height="48" viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true">${giftBox()}</svg>
    <h2 class="title" id="gift-title">${S.gift.title}</h2>
    ${scene ? `<div class="new-scene"><img src="../escenas/${scene.id}/fondo.webp" alt="" draggable="false"><p class="small"><strong>${S.gift.scene(scene.name)}</strong> ${S.gift.sceneHint}</p></div>` : ''}
    <div class="figs">${fig(gift)}</div>
    ${gift.tracks.map((t) => `<p class="small opened">${S.music.opened(S.music.tracks[t].name)}</p>`).join('')}
    <div class="row"><button type="button" class="primary" data-close>${S.gift.thanks}</button><button type="button" class="chip" data-see>${S.gift.see}</button></div>`;
  el.addEventListener('click', (event) => {
    const on = event.target as HTMLElement;
    if (on.closest('[data-see]')) toCollection();
    if (on === el || on.closest('[data-close], [data-see]')) el.close();
  });
  el.addEventListener('close', () => {
    el.remove();
    dialog = null;
    document.documentElement.classList.remove('has-gift');
    then();
  });
  document.documentElement.classList.add('has-gift');
  document.body.append(el);
  el.showModal();
  if (isCalm()) return;
  // Sparks when the lid flies, and one little burst as each one lands.
  setTimeout(() => sparks(el, el.clientWidth / 2, 50, 16, 60), 420);
  el.querySelectorAll<HTMLElement>('.fig').forEach((f, i) => setTimeout(() => sparks(f, f.clientWidth / 2, 62, 8, 26), 700 + i * 420 + 370));
}

document.addEventListener('visibilitychange', run);
