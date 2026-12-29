import {
  adjustPiece,
  cellsAt,
  firstFit,
  fits,
  floorOf,
  floorsOf,
  holds,
  layoutOf,
  openScenes,
  placementOf,
  placePiece,
  sceneOfPiece,
  shapeSize,
  sizeOf,
  SIZES,
  unplacePiece,
  viewOf,
  withView,
} from '../core/board.js';
import { castName, isObject, layerOf, sceneData } from '../core/scenes.js';
import { isDevBuild } from '../platform/env.js';
import type { Piece, Placed, Placement } from '../core/types.js';
import { send } from '../platform/messaging.js';
import { cellAtPicture, mountBackground, pieceThumb } from './board.js';
import type { Snapshot } from './snapshot.js';
import { S } from './strings.js';
import { BACK, BOOK } from './icons.js';

/**
 * Edit mode for the scenes, the same in settings and in the screen: a page only needs a `.board-bg` and editor.css.
 * When more than one scene is open, tabs switch between them (the album).
 * A piece is dragged from cell to cell. The chosen one has the same white points as the figures of the screen: one
 * beside it, that resizes it and turns it to face the other way, back to its own size, and to the tray.
 * Every piece can stand once in each scene: the tray shows the pieces not placed yet in the scene being edited.
 * Moves are a local draft; only "Guardar" sends the whole board to the background,
 * which validates it, stores it and shares it with other devices.
 */

/** A cell of one floor of the scene being edited (0 = its main ground). */
type CellPos = { floor: number; x: number; y: number };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

document.body.insertAdjacentHTML(
  'beforeend',
  `<div id="piece-points" hidden>
    <button type="button" class="dot" id="piece-grip"></button>
    <button type="button" class="dot" id="piece-home"></button>
    <button type="button" class="dot" id="piece-keep"></button>
  </div>
  <div class="editor" id="editor" hidden>
    <div class="stack" style="gap:6px;flex:1;min-width:220px">
      <div id="scene-tabs" class="scene-tabs" role="tablist" hidden></div>
      <p id="editor-hint" class="small" role="status"></p>
      <span id="tray-label" class="small muted"></span>
      <div id="tray" class="tray"></div>
    </div>
    <div class="editor-actions">
      <button type="button" class="ghost" id="rotate"></button>
      <button type="button" class="ghost" id="cancel-board"></button>
      <button type="button" class="primary" id="save-board"></button>
    </div>
  </div>`,
);

const host = document.querySelector<HTMLElement>('.board-bg')!;
const pointsBox = $<HTMLDivElement>('piece-points');
const grip = $<HTMLButtonElement>('piece-grip');
const homeDot = $<HTMLButtonElement>('piece-home');
const keepDot = $<HTMLButtonElement>('piece-keep');
const editor = $<HTMLDivElement>('editor');
const hint = $<HTMLParagraphElement>('editor-hint');
const tray = $<HTMLDivElement>('tray');
const tabs = $<HTMLDivElement>('scene-tabs');
const rotateBtn = $<HTMLButtonElement>('rotate');
const saveBtn = $<HTMLButtonElement>('save-board');
const cancelBtn = $<HTMLButtonElement>('cancel-board');

/** Working copy while editing: every scene, and the scene being edited as the board sees it. */
let all: Piece[] = [];
let pieces: Placed[] = [];
let dirty = false;
let editing = false;
let selectedId: string | null = null;
/** Whether the chosen piece is being carried (dragged, from the tray, or with the keyboard) or stands in its place. */
let hand = false;
/** How the piece in hand will be put down. */
let flip = false;
let size = 1;
/** A press on a piece that may become a drag, and whether it already did. */
let press: { x: number; y: number; moved: boolean } | null = null;
/** The white point in hand: where it is, and how the piece was when it was taken. */
let turning: { x: number; y: number; from: Placed[]; cx: number; cy: number; far: number; right: boolean } | null = null;
/** On which side of the piece the white point is. */
let right = true;
/** Scene being edited. */
let scene = 0;
let cursor: CellPos = { floor: 0, x: 0, y: 0 };
let pointerInside = false;
/** A character with room on top, under the pointer while holding another one. */
let hoverBase: Placed | null = null;
let keyboard = false;
let message = '';
let onSnapshot: (s: Snapshot) => void = () => undefined;
let onClose: () => void = () => undefined;
let savedPieces: () => Piece[] = () => all;

/** Pixels a press can drift and still be a click, and how far the white point is from the drawing. */
const STILL = 6;
const OFF = 18;

const selected = () => pieces.find((p) => p.id === selectedId) ?? null;
const inScene = (p: Placed) => p.placed !== null && sceneOfPiece(pieces, p) === scene;

function centerOf(floor: number): CellPos {
  const { cols, rows } = floorsOf(scene)[floor]!;
  return { floor, x: Math.floor(cols / 2), y: Math.floor(rows / 2) };
}
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** The piece in hand, roughly centered on the cell under the pointer, kept inside its floor. */
function placementAt(cell: CellPos, piece: Placed): Placement {
  const { w, h } = shapeSize(piece.kind, size);
  const { cols, rows } = floorsOf(scene)[cell.floor]!;
  return {
    ...placementOf(
      clamp(cell.x - Math.floor((w - 1) / 2), 0, cols - w),
      clamp(cell.y - Math.floor((h - 1) / 2), 0, rows - h),
      flip,
      cell.floor,
      scene,
    ),
    size,
  };
}

const onTopOf = (base: Placed): Placement => ({ x: 0, y: 0, flip, on: base.id, size });

function pieceAt(cell: CellPos): Placed | null {
  return (
    pieces.find(
      (p) =>
        inScene(p) &&
        p.placed &&
        p.placed.on === undefined &&
        floorOf(p.placed) === cell.floor &&
        cellsAt(p.kind, p.placed).some(([x, y]) => x === cell.x && y === cell.y),
    ) ?? null
  );
}

/** The kitten drawn under the pointer: its head can stick out over cells further back. */
function pieceFromEvent(event: MouseEvent): Placed | null {
  // While dragging, the pointer belongs to the board: look at what is really under it.
  const id = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-piece]')?.getAttribute('data-piece');
  return pieces.find((p) => p.id === id) ?? null;
}

function cellFromEvent(event: MouseEvent): CellPos | null {
  const svg = host.querySelector<SVGSVGElement>('svg.board');
  const ctm = svg?.getScreenCTM();
  if (!svg || !ctm) return null;
  // Screen → picture pixels (the CTM includes the fit), then picture → board cell through the perspective.
  const pt = new DOMPoint(event.clientX, event.clientY).matrixTransform(ctm.inverse());
  return cellAtPicture(scene, pt.x, pt.y);
}

function draw(): void {
  if (!editing) return;
  const sel = hand ? selected() : null;
  const onTop = sel && hoverBase ? onTopOf(hoverBase) : null;
  const showGhost = sel && (pointerInside || keyboard || onTop);
  const placement = sel ? (onTop ?? placementAt(cursor, sel)) : null;
  // While holding a piece: outline every piece in this scene it could stand on, and the one under the pointer.
  const bases = sel
    ? pieces
        .filter((p) => p.id !== sel.id && holds(p.kind) && inScene(p))
        .filter((p) => fits(pieces, sel.kind, onTopOf(p), sel.id))
        .map((p) => p.id)
    : [];
  mountBackground(pieces, {
    bases,
    base: sel && hoverBase ? { id: hoverBase.id, ok: bases.includes(hoverBase.id) } : null,
    scene,
    liftedId: sel?.placed ? sel.id : null,
    ghost:
      showGhost && placement
        ? { kind: sel.kind, placement, ok: fits(pieces, sel.kind, placement, sel.id) }
        : null,
    cursor: keyboard ? cursor : null,
    fit: 'contain',
  });
  hint.textContent =
    message || (sel ? S.pieces.hintSelected : selectedId ? S.pieces.hintChosen : dirty ? S.pieces.unsaved : S.pieces.hint);
  rotateBtn.disabled = !selected();
  drawPoints();
}

/** The white points, beside the chosen piece while it stands in its place. */
function drawPoints(): void {
  const sel = editing && !hand ? selected() : null;
  const box = sel?.placed ? host.querySelector(`[data-piece="${sel.id}"]`)?.getBoundingClientRect() : undefined;
  pointsBox.hidden = !box;
  if (!box || !sel?.placed) return;
  const side = right ? 1 : -1;
  const inside = (x: number) => clamp(x, 20, innerWidth - 20);
  const x = turning?.x ?? inside((right ? box.right : box.left) + side * OFF);
  const y = turning?.y ?? Math.max(20, box.top + box.height * 0.3);
  const put = (el: HTMLElement, left: number, top: number) => {
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  };
  put(grip, x, y);
  // Its companions go below it, so they never cover the piece.
  const own = !sel.placed.flip && sizeOf(sel.placed.size) === 1;
  homeDot.hidden = own || turning !== null;
  keepDot.hidden = turning !== null;
  put(homeDot, x, y + 32);
  put(keepDot, x, y + (own ? 32 : 64));
}

/** Changes how the chosen piece looks: in hand, for when it is put down; in its place, right there if it fits. */
function adjust(nextFlip: boolean, nextSize: number, from = pieces): void {
  const sel = selected();
  if (!sel) return;
  message = '';
  if (hand || !sel.placed) {
    flip = nextFlip;
    size = sizeOf(nextSize);
  } else {
    const next = adjustPiece(from, sel.id, nextFlip, nextSize);
    if (next === from) message = S.pieces.noRoom;
    else {
      pieces = next;
      dirty = true;
    }
  }
  draw();
}
/** How the chosen piece is now. */
const look = () => {
  const at = hand ? null : selected()?.placed;
  return at ? { flip: at.flip, size: sizeOf(at.size) } : { flip, size };
};

function drawTabs(): void {
  const open = openScenes(all, isDevBuild());
  tabs.hidden = open.length < 2;
  tabs.innerHTML = open
    .map(
      (s) =>
        `<button type="button" role="tab" class="chip" data-scene="${s}" aria-selected="${s === scene}">${sceneData(s).name}</button>`,
    )
    .join('');
}

function drawTray(): void {
  const waiting = pieces.filter((p) => !p.placed);
  $('tray-label').textContent = `${S.pieces.tray} · ${waiting.length}`;
  tray.innerHTML = waiting.length
    ? waiting
        .map(
          (p) =>
            `<button type="button" data-id="${p.id}" aria-pressed="${p.id === selectedId}" aria-label="${castName(p.kind)}" title="${castName(p.kind)}">${pieceThumb(p.kind)}</button>`,
        )
        .join('')
    : `<span class="small muted">${S.pieces.trayEmpty}</span>`;
}

function select(piece: Placed | null, carry = false): void {
  if (piece?.id !== selectedId) right = true;
  selectedId = piece?.id ?? null;
  hand = piece !== null && carry;
  flip = piece?.placed?.flip ?? false;
  size = sizeOf(piece?.placed?.size);
  message = '';
  drawTray();
  draw();
}

/** Puts down the piece in hand. It stays chosen, with its white point at hand. */
function drop(sel: Placed, placement: Placement): void {
  hoverBase = null;
  if (!fits(pieces, sel.kind, placement, sel.id)) {
    message = S.pieces.noFit;
    draw();
    return;
  }
  pieces = placePiece(pieces, sel.id, placement);
  hand = false;
  right = true;
  message = '';
  dirty = true;
  drawTray();
  draw();
}

/** Mirrors the chosen piece so it faces the other way. */
function rotate(): void {
  const now = look();
  adjust(!now.flip, now.size);
}

function sendToTray(): void {
  const sel = selected();
  if (!sel?.placed) return;
  pieces = unplacePiece(pieces, sel.id);
  selectedId = null;
  hand = false;
  dirty = true;
  drawTray();
  draw();
}

async function save(): Promise<void> {
  saveBtn.disabled = true;
  all = withView(all, scene, pieces);
  const layouts = Object.fromEntries(
    openScenes(all, isDevBuild()).map((s) => [sceneData(s).id, layoutOf(viewOf(all, s))]),
  );
  const snap = await send({ type: 'saveBoard', layouts });
  saveBtn.disabled = false;
  onSnapshot(snap);
  close();
}

/** Whether the piece in hand can stand on others at all: characters can, things and rugs cannot. */
const climbs = (p: Placed) => !isObject(p.kind) && layerOf(p.kind) === undefined;

/**
 * Around the highlighted piece, how far the pointer can drift and still mean "on top of it": a little to the
 * sides and below, and above it as high as it is tall, where the piece in hand is shown standing.
 */
function nearBase(event: MouseEvent, base: Placed): boolean {
  const box = host.querySelector(`[data-piece="${base.id}"]`)?.getBoundingClientRect();
  if (!box) return false;
  const side = Math.max(12, box.width * 0.25);
  return (
    event.clientX >= box.left - side &&
    event.clientX <= box.right + side &&
    event.clientY >= box.top - Math.max(24, box.height) &&
    event.clientY <= box.bottom + Math.max(8, box.height * 0.1)
  );
}

/**
 * The piece the one in hand would stand on: the one drawn under the pointer if it has room on top, or the one
 * already highlighted while the pointer stays near it, so a click there never falls through to a cell behind it.
 */
function baseFromEvent(event: MouseEvent, sel: Placed | null): Placed | null {
  if (!sel || !climbs(sel)) return null;
  const drawn = pieceFromEvent(event);
  if (drawn && drawn.id !== sel.id && holds(drawn.kind)) return drawn;
  const still = hoverBase && pieces.find((p) => p.id === hoverBase!.id && inScene(p));
  return still && nearBase(event, still) ? still : null;
}

host.addEventListener('pointermove', (event) => {
  if (!editing) return;
  const cell = cellFromEvent(event);
  pointerInside = cell !== null;
  keyboard = false;
  if (cell) cursor = cell;
  if (press && !press.moved && Math.hypot(event.clientX - press.x, event.clientY - press.y) > STILL) press.moved = hand = true;
  // Nothing in hand: nothing changes under the pointer.
  if (!hand) return;
  hoverBase = baseFromEvent(event, selected());
  draw();
});

host.addEventListener('pointerleave', () => {
  if (!editing || press) return;
  pointerInside = false;
  hoverBase = null;
  draw();
});

host.addEventListener('pointerdown', (event) => {
  if (!editing || event.button !== 0 || !event.isPrimary) return;
  host.setPointerCapture(event.pointerId);
  const cell = cellFromEvent(event);
  if (cell) cursor = cell;
  if (hand) return;
  const drawn = pieceFromEvent(event) ?? (cell && pieceAt(cell));
  select(drawn);
  if (drawn) press = { x: event.clientX, y: event.clientY, moved: false };
});

host.addEventListener('pointerup', (event) => {
  if (!editing || event.button !== 0 || !event.isPrimary) return;
  const dragged = press?.moved ?? false;
  const chosen = press !== null && !dragged;
  press = null;
  const sel = selected();
  if (chosen || !hand || !sel) return;
  const base = baseFromEvent(event, sel);
  const cell = cellFromEvent(event);
  if (base) drop(sel, onTopOf(base));
  else if (cell) drop(sel, placementAt(cell, sel));
  // A drag that found no place leaves the piece where it was.
  if (dragged && hand) {
    hand = false;
    hoverBase = null;
    draw();
  }
});

host.addEventListener('pointercancel', () => {
  if (press?.moved) hand = false;
  press = null;
  hoverBase = null;
  draw();
});

// ---- The white points ----

grip.addEventListener('pointerdown', (event) => {
  const sel = selected();
  const box = sel && host.querySelector(`[data-piece="${sel.id}"]`)?.getBoundingClientRect();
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
  const at = from.find((p) => p.id === selectedId)?.placed;
  if (!at) return;
  turning.x = event.clientX;
  turning.y = event.clientY;
  // To the other side of the piece: it turns to face the other way. Right in the middle it does not hesitate.
  if (Math.abs(event.clientX - cx) > 8) right = event.clientX > cx;
  const factor = Math.hypot(event.clientX - cx, event.clientY - cy) / far;
  adjust(right === turning.right ? at.flip : !at.flip, sizeOf(at.size) * factor, from);
});
const letGo = () => {
  if (!turning) return;
  turning = null;
  draw();
};
grip.addEventListener('pointerup', letGo);
grip.addEventListener('pointercancel', letGo);
homeDot.addEventListener('click', () => {
  right = true;
  adjust(false, 1);
});
keepDot.addEventListener('click', sendToTray);
addEventListener('resize', drawPoints);

host.addEventListener('contextmenu', (event) => {
  if (!editing) return;
  event.preventDefault();
  rotate();
});

host.addEventListener('keydown', (event) => {
  if (!editing) return;
  const moves: Record<string, { x: number; y: number }> = {
    ArrowLeft: { x: -1, y: 0 },
    ArrowRight: { x: 1, y: 0 },
    ArrowUp: { x: 0, y: -1 },
    ArrowDown: { x: 0, y: 1 },
  };
  const move = moves[event.key];
  if (move) {
    keyboard = true;
    const { cols, rows } = floorsOf(scene)[cursor.floor]!;
    cursor = {
      floor: cursor.floor,
      x: clamp(cursor.x + move.x, 0, cols - 1),
      y: clamp(cursor.y + move.y, 0, rows - 1),
    };
    draw();
  } else if (event.key === 'f' || event.key === 'F') {
    // Next floor: ground, stage, platform, benches…
    keyboard = true;
    cursor = centerOf((cursor.floor + 1) % floorsOf(scene).length);
    draw();
  } else if (event.key === 'Enter' || event.key === ' ') {
    keyboard = true;
    const sel = selected();
    if (sel && hand) drop(sel, placementAt(cursor, sel));
    else select(pieceAt(cursor), true);
  } else if (event.key === '+' || event.key === '-') {
    const now = look();
    adjust(now.flip, now.size + (event.key === '+' ? SIZES.step : -SIZES.step));
  } else if (event.key === '0') {
    adjust(false, 1);
  } else if (event.key === 'r' || event.key === 'R') {
    rotate();
  } else if (event.key === 'Delete' || event.key === 'Backspace') {
    sendToTray();
  } else if (event.key === 'Escape') {
    if (selectedId) select(null);
  } else {
    return;
  }
  event.preventDefault();
});

tabs.addEventListener('click', (event) => {
  const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-scene]');
  if (!btn) return;
  showScene(Number(btn.dataset.scene));
});

/** Switches the album to another scene. Moves made in the draft are kept. */
function showScene(next: number): void {
  all = withView(all, scene, pieces);
  scene = next;
  pieces = viewOf(all, scene);
  selectedId = null;
  hand = false;
  message = '';
  cursor = centerOf(0);
  drawTabs();
  drawTray();
  draw();
}

tray.addEventListener('click', (event) => {
  const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-id]');
  if (!btn) return;
  const piece = pieces.find((p) => p.id === btn.dataset.id) ?? null;
  select(piece && piece.id !== selectedId ? piece : null, true);
});

document.addEventListener('keydown', (event) => {
  // R flips from anywhere in edit mode, e.g. right after picking from the tray.
  if (editing && (event.key === 'r' || event.key === 'R') && event.target !== host) rotate();
});

rotateBtn.addEventListener('click', rotate);
saveBtn.addEventListener('click', () => void save());
cancelBtn.addEventListener('click', () => close());

export function isEditing(): boolean {
  return editing;
}

export function setupEditor(handlers: {
  onSnapshot: (s: Snapshot) => void;
  onClose: () => void;
  saved: () => Piece[];
}): void {
  onSnapshot = handlers.onSnapshot;
  onClose = handlers.onClose;
  savedPieces = handlers.saved;
  rotateBtn.textContent = `${S.pieces.rotate} (R)`;
  for (const [dot, art, text] of [[grip, '', S.pieces.grip], [homeDot, BACK, S.pieces.ownSize], [keepDot, BOOK, S.pieces.toTray]] as const) {
    dot.innerHTML = art;
    dot.title = text;
    dot.setAttribute('aria-label', text);
  }
  saveBtn.textContent = S.pieces.save;
  cancelBtn.textContent = S.pieces.cancel;
}

export function updateEditor(next: Piece[]): void {
  if (!editing) {
    all = next;
    return;
  }
  // A piece earned meanwhile (another tab or device) joins the draft without undoing its moves.
  all = withView(all, scene, pieces);
  const known = new Set(all.map((p) => p.id));
  for (const p of next) {
    if (known.has(p.id)) continue;
    all = [...all, { ...p, spots: [] }];
    for (const s of openScenes(all, isDevBuild())) {
      const view = viewOf(all, s);
      const wanted = viewOf([p], s)[0]!.placed;
      if (!wanted) continue;
      const placed = fits(view, p.kind, wanted) ? wanted : firstFit(view, p.kind, s);
      all = withView(all, s, [{ id: p.id, kind: p.kind, earnedAt: p.earnedAt, placed }]);
    }
  }
  pieces = viewOf(all, scene);
  if (selectedId && !selected()) selectedId = null;
  if (!selectedId) hand = false;
  drawTabs();
  drawTray();
  draw();
}

/** Opens edit mode on a scene (the one in the background). */
export function open(current: Piece[], startScene: number): void {
  editing = true;
  all = current;
  scene = startScene;
  pieces = viewOf(all, scene);
  selectedId = null;
  message = '';
  dirty = false;
  document.body.classList.add('editing');
  editor.hidden = false;
  host.removeAttribute('aria-hidden');
  host.tabIndex = 0;
  host.setAttribute('role', 'application');
  host.setAttribute('aria-label', S.pieces.boardLabel);
  showScene(startScene);
  host.focus();
}

/** Leaves edit mode. Unsaved moves are dropped; the page draws its background scene again (onClose). */
export function close(saved: Piece[] = savedPieces()): void {
  editing = false;
  dirty = false;
  all = saved;
  pieces = viewOf(all, scene);
  selectedId = null;
  hand = false;
  press = turning = null;
  keyboard = false;
  drawPoints();
  document.body.classList.remove('editing');
  editor.hidden = true;
  host.setAttribute('aria-hidden', 'true');
  host.removeAttribute('tabindex');
  host.removeAttribute('role');
  host.removeAttribute('aria-label');
  onClose();
}
