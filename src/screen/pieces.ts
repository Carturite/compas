import {
  adjustPiece, fits, floorOf, floorsOf, holds, layoutOf, placementOf, placePiece, placesFor, roomFor, sceneOfPiece, shapeSize,
  chapterOf, sizeOf, SIZES, stepPiece, unplacePiece, viewOf,
} from '../core/board.js';
import { isGiftPiece } from '../core/gifts.js';
import { homeOf, isObject, layerOf, sceneData, SCENES } from '../core/scenes.js';
import type { Piece, Placed, Placement } from '../core/types.js';
import { send } from '../platform/messaging.js';
import { markSeen, seenUpTo } from '../platform/seen.js';
import { tried } from '../platform/tried.js';
import { loadShelf, saveShelf } from '../platform/shelf.js';
import { BREAK_PLACE } from '../shared/arrival.js';
import { mountBackground, pieceThumb } from '../shared/board.js';
import { BACK, BACKGROUND_ICONS, BOOK, CLOSE, MEDAL, NOTE, PLUS, TUNE } from '../shared/icons.js';
import { projection } from '../shared/scene.js';
import type { Snapshot } from '../shared/snapshot.js';
import { castTitle, S, sceneTitle } from '../shared/strings.js';
import * as medals from './medals.js';
import * as tracks from './tracks.js';
import { wheelOf } from '../shared/wheel.js';

/**
 * The pieces of a scene, moved right on the screen like the figures of the designs, but from cell to cell. The chosen
 * one has the same white points: one that resizes it and turns it to face the other way, back to its own size, and
 * put away. What is put away waits at the bottom, in a wheel; its × sends it back to the collection, which + opens in
 * a panel on the right: there is everything that is neither in this scene nor at the bottom, what is still to come and
 * the music (tracks.ts). Every change is stored a moment later: there is nothing to confirm.
 * The canvas of the figures is on top, so screen.ts receives the pointer and passes here what is not for a figure.
 */

type Hand = {
  id: string;
  pointer: number;
  /** Where it was taken, and whether it already moved enough to be a drag. */
  x: number;
  y: number;
  moved: boolean;
  /** From the pointer to the middle of its cells, in the picture: it is carried from where it was taken. */
  dx: number;
  dy: number;
  /** Where it would land; the last good one stays while the pointer is over no cell. */
  target: Placement | null;
  /** Whether it was in the scene, at the bottom or in the collection. */
  from: 'scene' | 'wheel' | 'collection';
  /** Over the panel of the collection: letting go there puts it back. */
  back: boolean;
};
type Turning = { x: number; y: number; from: Placed[]; cx: number; cy: number; far: number; right: boolean };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const host = document.querySelector<HTMLElement>('.board-bg')!;
const pointsBox = $('piece-points');
const grip = $<HTMLButtonElement>('piece-grip');
const homeDot = $<HTMLButtonElement>('piece-home');
const keepDot = $<HTMLButtonElement>('piece-keep');
const wheel = $('wheel');
const more = $<HTMLButtonElement>('more');
const drawer = $('drawer');
const turnWheel = wheelOf(wheel);

/** Pixels: a press that drifts less is a click; from the drawing to its white point; what the bottom row takes. And how long to wait to store a change: browser sync allows some 120 writes a minute. */
const STILL = 6;
const OFF = 18;
const PILE = 66;
const SAVE_MS = 800;

/** The scene on the screen (-1: a two-colour design), and its pieces as they are here, maybe not stored yet. */
let scene = -1;
let pieces: Placed[] = [];
/** The whole collection, also while the background is a design. */
let everything: readonly Piece[] = [];
let shelf: string[] = [];
let chosenId: string | null = null;
let hand: Hand | null = null;
let turning: Turning | null = null;
/** On which side of the piece its white point is. */
let right = true;
/** The panel of the collection is open. */
let open = false;
let locked = false;
/** Whether some scene is already open to put them in. */
let anyScene = true;
export const scenesOpen = (yes: boolean): void => void (anyScene = yes);
let timer = 0;
let saving = 0;
/** Something changed elsewhere while a piece was in hand. */
let missed = false;
let on: { snapshot(s: Snapshot): void; say(text: string): void; chosen(): void; refresh(): void };

const chosen = () => pieces.find((p) => p.id === chosenId) ?? null;
const inScene = (p: Placed) => p.placed !== null && sceneOfPiece(pieces, p) === scene;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const carrying = () => (hand?.moved ? hand : null);

export const hasChosen = (): boolean => chosenId !== null;
export const isBusy = (): boolean => hand !== null || turning !== null;
export const isOpen = (): boolean => open;
/** Who is chosen, to say it aloud. */
export function chosenName(): { id: string; name: string } | null {
  const piece = chosen();
  return piece && { id: piece.id, name: castTitle(piece.kind) };
}
/** The pieces standing in the scene, to go through them with the keyboard. */
export const standing = (): string[] => pieces.filter(inScene).map((p) => p.id);

// ---- Drawing ----

const onTopOf = (base: Placed, at: Placement): boolean => at.on === base.id;

function draw(): void {
  host.hidden = scene < 0;
  if (scene < 0) return;
  const held = carrying();
  const piece = held && pieces.find((p) => p.id === held.id);
  document.body.classList.toggle('carrying', Boolean(piece));
  drawer.classList.toggle('receives', Boolean(held?.back));
  if (!held || !piece) mountBackground(pieces, { scene });
  else {
    const at = held.target;
    const ok = at !== null && fits(pieces, piece.kind, at, piece.id);
    const base = at && pieces.find((p) => onTopOf(p, at));
    mountBackground(pieces, {
      scene,
      // Outlined: every piece it could stand on, and more clearly the one under the pointer.
      bases: pieces
        .filter((p) => p.id !== piece.id && holds(p.kind) && inScene(p))
        .filter((p) => fits(pieces, piece.kind, { x: 0, y: 0, flip: false, on: p.id }, piece.id))
        .map((p) => p.id),
      base: base ? { id: base.id, ok } : null,
      liftedId: piece.placed ? piece.id : null,
      ghost: at ? { kind: piece.kind, placement: at, ok } : null,
    });
  }
  drawPoints();
}

const boxOf = (id: string) => host.querySelector(`[data-piece="${id}"]`)?.getBoundingClientRect();

/** The white points, beside the chosen piece while it stands in its place. */
export function drawPoints(): void {
  const piece = locked || carrying() ? null : chosen();
  const box = piece?.placed ? boxOf(piece.id) : undefined;
  pointsBox.hidden = !box;
  if (!box || !piece?.placed) return;
  const own = !piece.placed.flip && sizeOf(piece.placed.size) === 1;
  const x = turning?.x ?? clamp(right ? box.right + OFF : box.left - OFF, 20, innerWidth - 20 - (open ? drawer.offsetWidth : 0));
  // Its companions go below it, so they never cover the piece; all of them above the bottom row.
  const y = turning?.y ?? clamp(box.top + box.height * 0.3, 20, innerHeight - PILE - 20 - (own ? 32 : 64));
  const put = (el: HTMLElement, top: number) => {
    el.style.left = `${x}px`;
    el.style.top = `${top}px`;
  };
  put(grip, y);
  homeDot.hidden = own || turning !== null;
  keepDot.hidden = turning !== null;
  put(homeDot, y + 32);
  put(keepDot, y + (own ? 32 : 64));
}

// ---- What is out of the scene: the wheel and the collection ----

const atBottom = (): Placed[] => shelf.flatMap((id) => pieces.find((p) => p.id === id && !p.placed) ?? []);
/** The last to arrive goes first. In a design nobody is in use: they are all here. */
const inCollection = (): Placed[] =>
  (scene < 0 ? everything.map(({ id, kind, earnedAt }) => ({ id, kind, earnedAt, placed: null })) : pieces)
    .filter((p) => !p.placed && !shelf.includes(p.id))
    .sort((a, b) => b.earnedAt - a.earnedAt);

const placeOf = (world: number) => `coleccion:${sceneData(world).id}`;
/** Up to when each world had been seen before the panel was opened this time. */
let seen: number[] = [];
const isNew = (p: Placed): boolean => {
  const world = homeOf(p.kind);
  return p.earnedAt > (seen[world] ?? seenUpTo(placeOf(world)));
};

function item(piece: Placed, first: boolean, shut: boolean, cls = ''): string {
  const { id, kind } = piece;
  const name = castTitle(kind);
  const back = S.pieces.giveBack(name);
  return `<span class="held${cls}"><button type="button" class="dot" data-held="${id}" tabindex="${first ? 0 : -1}" aria-label="${scene < 0 ? name : S.pieces.putIn(name)}" title="${name}">${pieceThumb(kind)}</button>${
    shut ? `<button type="button" class="shut" data-shut="${id}" tabindex="-1" aria-label="${back}" title="${back}">${CLOSE}</button>` : ''
  }</span>`;
}

const focusIn = (list: Element | null | undefined, i: number) => list?.children[i]?.querySelector<HTMLElement>('.dot') ?? null;

/** Draws again a list whose pieces changed, keeping where it was turned to and where the keyboard was. */
function redraw(box: HTMLElement, scroller: HTMLElement, html: string): void {
  const [x, y] = [scroller.scrollLeft, scroller.scrollTop];
  const held = box.contains(document.activeElement) ? document.activeElement!.closest('.held') : null;
  const list = held?.parentElement;
  const at = held && list ? [...list.children].indexOf(held) : -1;
  const place = list?.id;
  box.innerHTML = html;
  scroller.scrollLeft = x;
  scroller.scrollTop = y;
  if (at < 0) return;
  const now = place ? document.getElementById(place) : null;
  (focusIn(now, Math.min(at, (now?.children.length ?? 0) - 1)) ?? more).focus({ preventScroll: true });
}

let wheelKey = '';
let drawerKey = '';
function drawOut(): void {
  wheel.hidden = scene < 0;
  const opens = open && drawer.hidden;
  drawer.hidden = !open;
  document.body.classList.toggle('collection', open);
  more.setAttribute('aria-pressed', String(open));
  more.setAttribute('aria-expanded', String(open));

  const below = atBottom();
  const key = [scene, ...below.map((p) => p.id)].join();
  if (key !== wheelKey) {
    wheelKey = key;
    redraw(wheel, wheel, below.map((p, i) => item(p, !i, true)).join(''));
    turnWheel();
  }

  // What arrives says so with a small point on +, until the panel is opened.
  if (!open) seen = [];
  if (opens) seen = SCENES.map((_, world) => seenUpTo(placeOf(world)));
  tracks.show(open);
  medals.show(open);
  const rest = inCollection();
  const fresh = rest.filter(isNew);
  const news = !open && (fresh.length > 0 || tracks.hasNew() || medals.hasNew());
  more.classList.toggle('new', news);
  more.title = news ? S.collection.news : S.collection.title;
  more.setAttribute('aria-label', more.title);
  if (!open) return;

  const all = [scene < 0, everything.length, ...rest.map((p) => p.id)].join();
  if (opens || all !== drawerKey) {
    drawerKey = all;
    const worlds = reached().map((world) => worldView(world, rest, fresh, opens));
    redraw($('collection'), drawer, worlds.join('') || `<section><p class="small muted">${S.collection.empty}</p></section>`);
    if (!opens && performance.now() - aim.at < 1000) goTo(aim.world);
  }
  fresh.forEach((p) => markSeen(placeOf(homeOf(p.kind)), p.earnedAt));
  const go = (id: string) => drawer.querySelector<HTMLElement>(`[data-go="${id}"]`);
  const there = reached();
  SCENES.forEach(({ id }, world) => {
    go(id)!.hidden = !there.includes(world);
    go(id)!.classList.toggle('new', fresh.some((p) => homeOf(p.kind) === world));
  });
  go('medallas')!.hidden = !medals.hasAny();
  go('musica')?.classList.toggle('new', tracks.hasNew());
  go('medallas')?.classList.toggle('new', medals.hasNew());
  if (!opens) return;
  // It opens at what just arrived; otherwise, at the pieces drawn for this scene.
  const world = fresh[0] ? homeOf(fresh[0].kind) : scene;
  if (fresh.length || !(tracks.hasNew() || medals.hasNew())) goTo(world < 0 ? '' : sceneData(world).id);
  else goTo(tracks.hasNew() ? 'musica' : 'medallas');
}

/** The worlds someone has arrived from. The others are not mentioned until then. */
const reached = (): number[] => SCENES.map((_, world) => world).filter((world) => everything.some((p) => homeOf(p.kind) === world));

/** One world of the collection: who is here. */
function worldView(world: number, rest: readonly Placed[], fresh: readonly Placed[], opens: boolean): string {
  const { id } = sceneData(world);
  const name = sceneTitle(id);
  const cast = chapterOf(everything, world);
  const have = S.collection.count(cast.filter((s) => s.count).length, cast.length);
  const own = rest.filter((p) => homeOf(p.kind) === world);
  // New ones fall into place once, when the panel opens.
  const cls = (p: Placed) => (fresh.includes(p) ? ` new${opens ? ' falls' : ''}` : '');
  const list = own.length
    ? `<div class="pieces" id="de-${id}" role="group" aria-label="${name}">${own.map((p, i) => item(p, !i, false, cls(p))).join('')}</div>`
    : `<p class="small muted">${S.pieces.noneLeft}</p>`;
  return `<section data-world="${id}"><h3><span class="dot face" aria-hidden="true">${BACKGROUND_ICONS[id] ?? ''}</span>${name}<span class="small muted">${have}</span></h3>
    <p class="small muted">${S.collection.story[id] ?? ''}</p>${list}</section>`;
}

/** Where the panel was just sent. What arrives a moment later makes the list longer, and would leave that place out of sight. */
let aim = { world: '', at: -Infinity };
function goTo(world: string, behavior: ScrollBehavior = 'auto'): void {
  aim = { world, at: performance.now() };
  const section = drawer.querySelector(`[data-world="${world}"]`);
  if (section) section.scrollIntoView({ block: 'start', behavior });
  else drawer.scrollTop = 0;
}

export function openCollection(world?: string): void {
  if (locked) return;
  setOpen(true);
  if (world) goTo(world);
}

/** Meets the last one a session brought: chosen, if it is standing in this scene; otherwise, in the collection. */
export function meet(): void {
  const last = everything.reduce<Piece | null>((a, p) => (!isGiftPiece(p) && p.earnedAt > (a?.earnedAt ?? 0) ? p : a), null);
  if (locked) return;
  if (!last || !standing().includes(last.id)) return setOpen(true);
  choose(last.id);
  on.say(S.pieces.here(castTitle(last.kind)));
}

/** Who is standing here since a session whose break nobody saw. It is said once. */
export function arrivedHere(): string {
  const [last] = pieces.filter((p) => inScene(p) && p.earnedAt > seenUpTo(BREAK_PLACE)).sort((a, b) => b.earnedAt - a.earnedAt);
  if (!last) return '';
  markSeen(BREAK_PLACE, last.earnedAt);
  return S.pieces.here(castTitle(last.kind));
}

function setOpen(next: boolean): void {
  open = next;
  if (open) tried('coleccion');
  drawOut();
  drawPoints();
}

// ---- Changes ----

function change(next: Placed[]): void {
  pieces = next;
  // Whatever stands in the scene is no longer at the bottom.
  const away = shelf.filter((id) => pieces.some((p) => p.id === id && !p.placed));
  if (away.length !== shelf.length) setShelf(away);
  clearTimeout(timer);
  timer = window.setTimeout(() => void flush(), SAVE_MS);
  draw();
  drawOut();
}

function setShelf(ids: string[]): void {
  shelf = ids;
  saveShelf(sceneData(scene).id, shelf);
}

/** Stores what changed. The background validates it, and its answer is what stays. */
async function flush(): Promise<void> {
  if (!timer) return;
  clearTimeout(timer);
  timer = 0;
  saving++;
  const snap = await send({ type: 'saveBoard', layouts: { [sceneData(scene).id]: layoutOf(pieces) } }).catch(() => null);
  saving--;
  if (snap && !timer && !saving) on.snapshot(snap);
}
addEventListener('pagehide', () => void flush());

/** Chooses a piece, or none. */
export function choose(id: string | null): void {
  if (id !== chosenId) right = true;
  chosenId = id;
  draw();
  if (id) on.chosen();
}

/** Puts a piece in one place of the scene. */
function put(id: string, at: Placement | null, refused: string): boolean {
  const next = at ? placePiece(pieces, id, at) : pieces;
  if (next === pieces) {
    on.say(refused);
    draw();
    return false;
  }
  change(next);
  choose(id);
  return true;
}

/** Out of the scene, with whoever stands on it: to the bottom, or to the collection. */
/** Someone the person puts away is not news. */
function known(id: string): void {
  const piece = pieces.find((p) => p.id === id);
  if (piece) markSeen(placeOf(homeOf(piece.kind)), piece.earnedAt);
}
function takeAway(id: string, toShelf: boolean): void {
  const next = unplacePiece(pieces, id);
  const gone = pieces.filter((p, i) => p.placed && !next[i]!.placed).map((p) => p.id);
  if (!gone.length) return;
  gone.forEach(known);
  if (toShelf) {
    setShelf([...gone, ...shelf]);
  }
  chosenId = null;
  change(next);
  if (toShelf) wheel.scrollLeft = 0;
  on.say(toShelf ? S.pieces.kept : S.pieces.returned);
}

function adjust(flip: boolean, size: number, from = pieces): void {
  if (!chosenId) return;
  const next = adjustPiece(from, chosenId, flip, size);
  if (next === from) {
    // The same, or no room: only the second one deserves a word.
    const at = from.find((p) => p.id === chosenId)?.placed;
    if (at && (at.flip !== flip || sizeOf(at.size) !== sizeOf(size))) on.say(S.pieces.noRoom);
    draw();
  } else change(next);
}

/** One step bigger (1) or smaller (-1). */
export function grow(steps: number): void {
  const at = chosen()?.placed;
  if (at) adjust(at.flip, sizeOf(at.size) + steps * SIZES.step);
}

/** A key for the chosen piece; false when it means nothing here. */
export function key(name: string): boolean {
  const piece = chosen();
  const at = piece?.placed;
  if (!piece || !at) return false;
  const way = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as const)[name];
  if (way) {
    const next = stepPiece(pieces, piece.id, way[0], way[1]);
    if (next === pieces) on.say(S.pieces.noFit);
    else change(next);
  } else if (name === '+' || name === '-') grow(name === '+' ? 1 : -1);
  else if (name === '0') adjust(false, 1);
  else if (name.toLowerCase() === 'r') adjust(!at.flip, sizeOf(at.size));
  else if (name.toLowerCase() === 'p') {
    const places = placesFor(pieces, piece.id, scene);
    const here = places.findIndex((p) => (at.on !== undefined ? p.on === at.on : p.on === undefined && floorOf(p) === floorOf(at)));
    const next = places[(here + 1) % places.length];
    if (next && places.length > 1) put(piece.id, next, S.pieces.noFit);
  } else if (name.toLowerCase() === 's') takeAway(piece.id, true);
  else if (name === 'Delete' || name === 'Backspace') takeAway(piece.id, false);
  else return false;
  return true;
}

// ---- Hands ----

/** Screen to picture. */
function toPicture(x: number, y: number): DOMPoint | null {
  const ctm = host.querySelector<SVGSVGElement>('svg.board')?.getScreenCTM();
  return ctm ? new DOMPoint(x, y).matrixTransform(ctm.inverse()) : null;
}

/** The piece drawn under the pointer. The canvas is above it, so it looks through. */
export function pieceUnder(event: MouseEvent): string | null {
  if (scene < 0) return null;
  for (const el of document.elementsFromPoint(event.clientX, event.clientY)) {
    const id = el.getAttribute('data-piece');
    if (id) return id;
  }
  return null;
}

/** Whether a piece can stand on others at all: characters can, things and rugs cannot. */
const climbs = (p: Placed) => !isObject(p.kind) && layerOf(p.kind) === undefined;

/**
 * Around the piece it would stand on, how far the pointer can drift and still mean "on top of it": a little to the
 * sides and below, and above it as high as it is tall, where the piece in hand is shown standing.
 */
function near(event: MouseEvent, id: string): boolean {
  const box = boxOf(id);
  if (!box) return false;
  const side = Math.max(12, box.width * 0.25);
  return (
    event.clientX >= box.left - side && event.clientX <= box.right + side &&
    event.clientY >= box.top - Math.max(24, box.height) && event.clientY <= box.bottom + Math.max(8, box.height * 0.1)
  );
}

function targetOf(event: MouseEvent, piece: Placed, from: Hand): Placement | null {
  const flip = piece.placed?.flip ?? false;
  const size = sizeOf(piece.placed?.size);
  if (climbs(piece)) {
    const under = pieces.find((p) => p.id === pieceUnder(event));
    const before = from.target?.on;
    const base = under && under.id !== piece.id && holds(under.kind) ? under.id : before && near(event, before) ? before : null;
    if (base) return { x: 0, y: 0, flip, on: base, size };
  }
  const p = toPicture(event.clientX, event.clientY);
  const cell = p && (projection(scene).cellAt(p.x + from.dx, p.y + from.dy) ?? projection(scene).cellAt(p.x, p.y));
  if (!cell) return from.target;
  const { w, h } = shapeSize(piece.kind, size);
  const { cols, rows } = floorsOf(scene)[cell.floor]!;
  const x = clamp(cell.x - Math.floor((w - 1) / 2), 0, cols - w);
  return { ...placementOf(x, clamp(cell.y, 0, rows - h), flip, cell.floor, scene), size };
}

function take(event: PointerEvent, id: string, from: Hand['from']): Hand {
  const at = pieces.find((p) => p.id === id)?.placed;
  const p = toPicture(event.clientX, event.clientY);
  let [dx, dy] = [0, 0];
  if (at && at.on === undefined && p) {
    // The middle of the cell the pointer will stand for (`targetOf` puts the others around it).
    const w = shapeSize(pieces.find((q) => q.id === id)!.kind, at.size).w;
    const [x, y] = projection(scene).floors[floorOf(at)]!.toPicture(at.x + Math.floor((w - 1) / 2) + 0.5, at.y + 0.5);
    [dx, dy] = [x - p.x, y - p.y];
  }
  return { id, pointer: event.pointerId, x: event.clientX, y: event.clientY, moved: false, dx, dy, target: null, from, back: false };
}

/** Takes the piece under the pointer. False when there is none. */
export function down(event: PointerEvent): boolean {
  if (hand) return true;
  if (event.button !== 0) return false;
  const id = pieceUnder(event);
  if (!id) return false;
  hand = take(event, id, 'scene');
  choose(id);
  return true;
}

export function moveHand(event: PointerEvent): void {
  if (!hand || event.pointerId !== hand.pointer) return;
  if (!hand.moved && Math.hypot(event.clientX - hand.x, event.clientY - hand.y) <= STILL) return;
  const piece = pieces.find((p) => p.id === hand!.id);
  if (!piece) return;
  hand.moved = true;
  hand.back = open && event.clientX > drawer.getBoundingClientRect().left;
  // Out of the scene there is no place for it: it stays where it was, or goes back to the collection.
  const out = hand.back || (hand.from !== 'scene' && event.clientY > innerHeight - PILE);
  hand.target = out ? null : targetOf(event, piece, hand);
  draw();
}

/** Lets it go where it is shown. Without a place for it, it stays where it was. */
export function up(event: PointerEvent): void {
  if (!hand || event.pointerId !== hand.pointer) return;
  const { id, moved, target, from, back } = hand;
  hand = null;
  if (moved && back && event.type !== 'pointercancel') {
    if (from === 'scene') takeAway(id, false);
    else if (from === 'wheel') giveBack(id);
    draw();
  } else if (moved && target && event.type !== 'pointercancel') put(id, target, S.pieces.noFit);
  else draw();
  caughtUp();
}

function caughtUp(): void {
  if (missed && !timer && !saving) on.refresh();
  missed = false;
}

/** Lets go of whatever is in hand, without moving it. */
export function drop(): void {
  hand = turning = null;
  draw();
}

// ---- The white points ----

grip.addEventListener('pointerdown', (event) => {
  const box = chosenId && boxOf(chosenId);
  if (!box) return;
  grip.setPointerCapture(event.pointerId);
  const [cx, cy] = [box.left + box.width / 2, box.top + box.height / 2];
  const far = Math.max(24, Math.hypot(event.clientX - cx, event.clientY - cy));
  turning = { x: event.clientX, y: event.clientY, from: pieces, cx, cy, far, right };
  drawPoints();
});
grip.addEventListener('pointermove', (event) => {
  if (!turning) return;
  const { from, cx, cy, far } = turning;
  const at = from.find((p) => p.id === chosenId)?.placed;
  if (!at) return;
  turning.x = event.clientX;
  turning.y = event.clientY;
  // To the other side of the piece: it turns to face the other way. Right in the middle it does not hesitate.
  if (Math.abs(event.clientX - cx) > 8) right = event.clientX > cx;
  adjust(right === turning.right ? at.flip : !at.flip, sizeOf(at.size) * (Math.hypot(event.clientX - cx, event.clientY - cy) / far), from);
});
const letGo = () => {
  if (!turning) return;
  turning = null;
  draw();
  caughtUp();
};
grip.addEventListener('pointerup', letGo);
grip.addEventListener('pointercancel', letGo);
homeDot.addEventListener('click', () => {
  right = true;
  adjust(false, 1);
});
keepDot.addEventListener('click', () => {
  if (chosenId) takeAway(chosenId, true);
});

// ---- Into the scene, and back to the collection ----

/** A click right after a drag is the end of that drag. */
let dragged = false;

/** Pieces are taken from the wheel upwards, and from the panel sideways: with a finger, the other way scrolls. */
function source(box: HTMLElement, from: 'wheel' | 'collection'): void {
  box.addEventListener('pointerdown', (event) => {
    const el = (event.target as HTMLElement).closest<HTMLElement>('[data-held]');
    dragged = false;
    if (el && event.button === 0 && !hand && scene >= 0) hand = take(event, el.dataset.held!, from);
  });
  box.addEventListener('pointermove', (event) => {
    if (!hand || event.pointerId !== hand.pointer) return;
    if (!hand.moved) {
      const [dx, dy] = [event.clientX - hand.x, event.clientY - hand.y];
      const [out, along] = from === 'wheel' ? [-dy, dx] : [-dx, dy];
      if (event.pointerType === 'touch' && (out < STILL || Math.abs(along) > out)) return;
      if (Math.hypot(dx, dy) <= STILL) return;
      (event.target as HTMLElement).setPointerCapture(event.pointerId);
      dragged = true;
      choose(null);
    }
    moveHand(event);
  });
  box.addEventListener('pointerup', up);
  box.addEventListener('pointercancel', up);
  box.addEventListener('click', (event) => {
    if (dragged) return;
    const el = (event.target as HTMLElement).closest<HTMLElement>('[data-held], [data-shut]');
    if (!el) return;
    if (scene < 0) return on.say(anyScene ? S.pieces.needsScene : S.pieces.noScene);
    const { held: id, shut } = el.dataset;
    if (shut) giveBack(shut);
    const piece = pieces.find((p) => p.id === id);
    if (piece && put(piece.id, roomFor(pieces, piece.kind, scene), S.pieces.full)) on.say(S.pieces.placed);
  });
  box.addEventListener('keydown', (event) => {
    const one = (event.target as HTMLElement).closest('.held');
    const list = one?.parentElement;
    if (!one || !list) return;
    const at = [...list.children].indexOf(one);
    const way = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (way) {
      const next = focusIn(list, clamp(at + way, 0, list.children.length - 1));
      [...list.children].forEach((_, i) => (focusIn(list, i)!.tabIndex = -1));
      if (next) next.tabIndex = 0;
      next?.focus();
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && from === 'wheel') {
      const id = focusIn(list, at)?.dataset.held;
      if (id) giveBack(id);
    } else return;
    event.preventDefault();
  });
}
source(wheel, 'wheel');
source($('collection'), 'collection');
// A press that leaves without dragging is nothing.
addEventListener('pointerup', (event: PointerEvent) => {
  if (hand && !hand.moved && event.pointerId === hand.pointer) hand = null;
});

function giveBack(id: string): void {
  known(id);
  setShelf(shelf.filter((other) => other !== id));
  drawOut();
  on.say(S.pieces.returned);
}

more.addEventListener('click', () => setOpen(!open));
$('worlds').addEventListener('click', (event) => {
  const el = (event.target as HTMLElement).closest<HTMLElement>('[data-go]');
  if (!el) return;
  // Touched: no longer news.
  const world = SCENES.findIndex((s) => s.id === el.dataset.go);
  if (world >= 0) seen[world] = Date.now();
  else if (el.dataset.go === 'musica') tracks.looked();
  else if (el.dataset.go === 'medallas') medals.looked();
  el.classList.remove('new');
  goTo(el.dataset.go!, matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
});
$('shut-drawer').addEventListener('click', () => {
  setOpen(false);
  more.focus();
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !open || isBusy()) return;
  setOpen(false);
  if (!document.activeElement || document.activeElement === document.body) more.focus();
});
addEventListener('resize', drawPoints);

// ---- Life ----

export function setup(handlers: typeof on): void {
  on = handlers;
  for (const [dot, art, text] of [
    [grip, '', S.pieces.grip],
    [homeDot, BACK, S.pieces.ownSize],
    [keepDot, BOOK, S.screen.keep],
    [more, PLUS, S.collection.title],
    [$<HTMLButtonElement>('shut-drawer'), CLOSE, S.pieces.shut],
    [$<HTMLButtonElement>('settings'), TUNE, S.settings],
  ] as const) {
    dot.innerHTML = art;
    dot.title = text;
    dot.setAttribute('aria-label', text);
  }
  $('drawer-title').textContent = S.collection.title;
  $('worlds').innerHTML = [...SCENES.map((s) => [s.id, sceneTitle(s.id), BACKGROUND_ICONS[s.id] ?? ''] as const), ['musica', S.music.title, NOTE] as const, ['medallas', S.medals.title, MEDAL] as const]
    .map(([id, name, art]) => `<button type="button" class="dot big" data-go="${id}" aria-label="${name}" title="${name}">${art}</button>`)
    .join('');
  drawer.setAttribute('aria-labelledby', 'drawer-title');
}

/** Another background: a scene, or -1 for a two-colour design. What was moved in the last one is stored first. */
export function show(next: number, all: readonly Piece[]): void {
  everything = all;
  void flush();
  hand = turning = null;
  chosenId = null;
  scene = next;
  pieces = scene < 0 ? [] : viewOf(all, scene);
  shelf = scene < 0 ? [] : loadShelf(sceneData(scene).id);
  draw();
  drawPoints();
  drawOut();
}

/** News from the background. What is being moved here goes first: its answer will bring the rest. */
export function update(all: readonly Piece[], lock: boolean): void {
  everything = all;
  if (lock && !locked) {
    hand = turning = null;
    chosenId = null;
    open = false;
    void flush();
  }
  locked = lock;
  if (isBusy() || timer || saving) {
    missed = true;
    draw();
    return drawOut();
  }
  if (scene >= 0) pieces = viewOf(all, scene);
  if (chosenId && !chosen()?.placed) chosenId = null;
  draw();
  drawOut();
}
