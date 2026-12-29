import {
  adjustPiece, fits, floorOf, floorsOf, holds, layoutOf, placementOf, placePiece, placesFor, roomFor, sceneOfPiece, shapeSize,
  sizeOf, SIZES, stepPiece, unplacePiece, viewOf,
} from '../core/board.js';
import { castName, homeOf, isObject, layerOf, sceneData } from '../core/scenes.js';
import type { Piece, Placed, Placement } from '../core/types.js';
import { send } from '../platform/messaging.js';
import { loadShelf, saveShelf } from '../platform/shelf.js';
import { mountBackground, pieceThumb } from '../shared/board.js';
import { BACK, BOOK, CLOSE, PLUS } from '../shared/icons.js';
import { projection } from '../shared/scene.js';
import type { Snapshot } from '../shared/snapshot.js';
import { S } from '../shared/strings.js';

/**
 * The pieces of a scene, moved right on the screen like the figures of the designs, but from cell to cell. The chosen
 * one has the same white points: one that resizes it and turns it to face the other way, back to its own size, and
 * put away. What is put away waits at the bottom, in a wheel; its × sends it back to the collection, and + shows the
 * collection in that same wheel. Every change is stored a moment later: there is nothing to confirm.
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

/** Pixels: a press that drifts less is a click; from the drawing to its white point; what the bottom row takes. And how long to wait to store a change: browser sync allows some 120 writes a minute. */
const STILL = 6;
const OFF = 18;
const PILE = 66;
const SAVE_MS = 800;

/** The scene on the screen (-1: a two-colour design), and its pieces as they are here, maybe not stored yet. */
let scene = -1;
let pieces: Placed[] = [];
let shelf: string[] = [];
let chosenId: string | null = null;
let hand: Hand | null = null;
let turning: Turning | null = null;
/** On which side of the piece its white point is. */
let right = true;
/** The wheel shows the collection instead of what was put away. */
let browsing = false;
let locked = false;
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
/** Who is chosen, to say it aloud. */
export function chosenName(): { id: string; name: string } | null {
  const piece = chosen();
  return piece && { id: piece.id, name: castName(piece.kind) };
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
  const x = turning?.x ?? clamp(right ? box.right + OFF : box.left - OFF, 20, innerWidth - 20);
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

// ---- The wheel ----

/** What the wheel holds: what was put away, or the collection, with the pieces drawn for this scene first. */
function held(): Placed[] {
  if (!browsing) return shelf.flatMap((id) => pieces.find((p) => p.id === id && !p.placed) ?? []);
  const own = (p: Placed) => (homeOf(p.kind) === scene ? 0 : 1);
  return pieces.filter((p) => !p.placed && !shelf.includes(p.id)).sort((a, b) => own(a) - own(b));
}

let wheelKey = '';
function drawWheel(): void {
  more.hidden = scene < 0;
  wheel.hidden = scene < 0;
  if (scene < 0) return;
  more.setAttribute('aria-pressed', String(browsing));
  const list = held();
  const key = `${scene}|${browsing}|${list.map((p) => p.id).join()}`;
  if (key === wheelKey) return;
  // Another list starts at its beginning; the same one stays where it was.
  const same = wheelKey.startsWith(`${scene}|${browsing}|`);
  const at = same ? wheel.scrollLeft : 0;
  const focus = [...wheel.children].indexOf(document.activeElement?.closest('.held') as Element);
  wheelKey = key;
  wheel.innerHTML = list
    .map(({ id, kind }, i) => {
      const name = castName(kind);
      const shut = `<button type="button" class="shut" data-shut="${id}" tabindex="-1" aria-label="${S.pieces.giveBack(name)}" title="${S.pieces.giveBack(name)}">${CLOSE}</button>`;
      return `<span class="held"><button type="button" class="dot" data-held="${id}" tabindex="${i ? -1 : 0}" aria-label="${S.pieces.putIn(name)}" title="${name}">${pieceThumb(kind)}</button>${browsing ? '' : shut}</span>`;
    })
    .join('');
  wheel.scrollLeft = at;
  if (focus >= 0) (focusItem(Math.min(focus, list.length - 1)) ?? more).focus();
  turnWheel();
}

const focusItem = (i: number) => wheel.children[i]?.querySelector<HTMLElement>('.dot') ?? null;

/** With more than fit, it looks like a wheel: smaller and lower towards its sides. */
function turnWheel(): void {
  const turns = wheel.scrollWidth > wheel.clientWidth + 1;
  wheel.classList.toggle('turns', turns);
  const half = wheel.clientWidth / 2;
  const middle = wheel.scrollLeft + half;
  const items = [...wheel.children] as HTMLElement[];
  const far = items.map((el) => (turns ? clamp((el.offsetLeft + el.offsetWidth / 2 - middle) / half, -1, 1) ** 2 : 0));
  items.forEach((el, i) => (el.style.transform = far[i] ? `translateY(${(far[i]! * 8).toFixed(1)}px) scale(${(1 - far[i]! * 0.4).toFixed(3)})` : ''));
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
  drawWheel();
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
function takeAway(id: string, toShelf: boolean): void {
  const next = unplacePiece(pieces, id);
  const gone = pieces.filter((p, i) => p.placed && !next[i]!.placed).map((p) => p.id);
  if (!gone.length) return;
  if (toShelf) {
    setShelf([...gone, ...shelf]);
    browsing = false;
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

function take(event: PointerEvent, id: string): Hand {
  const at = pieces.find((p) => p.id === id)?.placed;
  const p = toPicture(event.clientX, event.clientY);
  let [dx, dy] = [0, 0];
  if (at && at.on === undefined && p) {
    // The middle of the cell the pointer will stand for (`targetOf` puts the others around it).
    const w = shapeSize(pieces.find((q) => q.id === id)!.kind, at.size).w;
    const [x, y] = projection(scene).floors[floorOf(at)]!.toPicture(at.x + Math.floor((w - 1) / 2) + 0.5, at.y + 0.5);
    [dx, dy] = [x - p.x, y - p.y];
  }
  return { id, pointer: event.pointerId, x: event.clientX, y: event.clientY, moved: false, dx, dy, target: null };
}

/** Takes the piece under the pointer. False when there is none. */
export function down(event: PointerEvent): boolean {
  if (hand) return true;
  if (event.button !== 0) return false;
  const id = pieceUnder(event);
  if (!id) return false;
  hand = take(event, id);
  choose(id);
  return true;
}

export function moveHand(event: PointerEvent): void {
  if (!hand || event.pointerId !== hand.pointer) return;
  if (!hand.moved && Math.hypot(event.clientX - hand.x, event.clientY - hand.y) <= STILL) return;
  const piece = pieces.find((p) => p.id === hand!.id);
  if (!piece) return;
  hand.moved = true;
  hand.target = targetOf(event, piece, hand);
  draw();
}

/** Lets it go where it is shown. Without a place for it, it stays where it was. */
export function up(event: PointerEvent): void {
  if (!hand || event.pointerId !== hand.pointer) return;
  const { id, moved, target } = hand;
  hand = null;
  if (moved && target && event.type !== 'pointercancel') put(id, target, S.pieces.noFit);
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

// ---- From the wheel to the scene, and back to the collection ----

/** A click right after a drag is the end of that drag. */
let dragged = false;
wheel.addEventListener('pointerdown', (event) => {
  const el = (event.target as HTMLElement).closest<HTMLElement>('[data-held]');
  dragged = false;
  if (!el || event.button !== 0 || hand) return;
  hand = take(event, el.dataset.held!);
});
wheel.addEventListener('pointermove', (event) => {
  if (!hand || event.pointerId !== hand.pointer) return;
  if (!hand.moved) {
    // With a finger, sideways turns the wheel and upwards takes the piece out.
    const [dx, dy] = [event.clientX - hand.x, event.clientY - hand.y];
    if (event.pointerType === 'touch' && (dy > -STILL || Math.abs(dx) > Math.abs(dy))) return;
    if (Math.hypot(dx, dy) <= STILL) return;
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
    dragged = true;
    choose(null);
  }
  moveHand(event);
  // Back over the bottom row: let go there and it stays there.
  if (hand && event.clientY > wheel.getBoundingClientRect().top) {
    hand.target = null;
    draw();
  }
});
wheel.addEventListener('pointerup', up);
wheel.addEventListener('pointercancel', up);
// A press that leaves without dragging is nothing.
addEventListener('pointerup', (event: PointerEvent) => {
  if (hand && !hand.moved && event.pointerId === hand.pointer) hand = null;
});

wheel.addEventListener('click', (event) => {
  if (dragged) return;
  const el = (event.target as HTMLElement).closest<HTMLElement>('[data-held], [data-shut]');
  if (!el) return;
  const { held: id, shut } = el.dataset;
  if (shut) giveBack(shut);
  else if (id) {
    const piece = pieces.find((p) => p.id === id);
    if (piece && put(id, roomFor(pieces, piece.kind, scene), S.pieces.full)) on.say(S.pieces.placed);
  }
});

function giveBack(id: string): void {
  setShelf(shelf.filter((other) => other !== id));
  drawWheel();
  on.say(S.pieces.returned);
}

wheel.addEventListener('keydown', (event) => {
  const items = [...wheel.children];
  const at = items.indexOf((event.target as HTMLElement).closest('.held')!);
  const way = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
  if (way) {
    const next = focusItem(clamp(at + way, 0, items.length - 1));
    items.forEach((_, i) => (focusItem(i)!.tabIndex = -1));
    if (next) next.tabIndex = 0;
    next?.focus();
  } else if ((event.key === 'Delete' || event.key === 'Backspace') && !browsing) {
    const id = focusItem(at)?.dataset.held;
    if (id) giveBack(id);
  } else return;
  event.preventDefault();
});
wheel.addEventListener('scroll', turnWheel, { passive: true });
wheel.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault();
    wheel.scrollLeft += Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
  },
  { passive: false },
);
more.addEventListener('click', () => {
  browsing = !browsing;
  drawWheel();
  if (browsing) on.say(held().length ? S.pieces.browse : S.pieces.allOut);
});
addEventListener('resize', () => {
  drawPoints();
  turnWheel();
});

// ---- Life ----

export function setup(handlers: typeof on): void {
  on = handlers;
  for (const [dot, art, text] of [
    [grip, '', S.pieces.grip],
    [homeDot, BACK, S.pieces.ownSize],
    [keepDot, BOOK, S.screen.keep],
    [more, PLUS, S.pieces.more],
  ] as const) {
    dot.innerHTML = art;
    dot.title = text;
    dot.setAttribute('aria-label', text);
  }
}

/** Another background: a scene, or -1 for a two-colour design. What was moved in the last one is stored first. */
export function show(next: number, all: readonly Piece[]): void {
  void flush();
  hand = turning = null;
  chosenId = null;
  browsing = false;
  scene = next;
  pieces = scene < 0 ? [] : viewOf(all, scene);
  shelf = scene < 0 ? [] : loadShelf(sceneData(scene).id);
  draw();
  drawPoints();
  drawWheel();
}

/** News from the background. What is being moved here goes first: its answer will bring the rest. */
export function update(all: readonly Piece[], lock: boolean): void {
  if (lock && !locked) {
    hand = turning = null;
    chosenId = null;
    void flush();
  }
  locked = lock;
  if (isBusy() || timer || saving) {
    missed = true;
    return draw();
  }
  if (scene >= 0) pieces = viewOf(all, scene);
  if (chosenId && !chosen()?.placed) chosenId = null;
  draw();
  drawWheel();
}
