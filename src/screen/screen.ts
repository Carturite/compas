import {
  clusterOf, contains, detach, goHome, gripAt, holdAt, homeOf, isHome, isSeen, keep, lean, loopsOf, move, isDesign, pivotOf,
  reshape, toCentre, toFront, type Item, type Point, type Shape,
} from '../core/poster.js';
import { musicFor } from '../core/music.js';
import { nextPalette } from '../core/palette.js';
import { minutesLeft } from '../core/time.js';
import { openBackgrounds } from '../core/backgrounds.js';
import { viewOf } from '../core/board.js';
import { sceneData, sceneIndex } from '../core/scenes.js';
import { isDevBuild } from '../platform/env.js';
import { canFill, enterFull, isFull, leaveFull } from '../platform/fullscreen.js';
import { send } from '../platform/messaging.js';
import { hasHiddenPage } from '../platform/music.js';
import { setMusic } from '../platform/player.js';
import { loadItems, savePoster } from '../platform/poster.js';
import { markSeen } from '../platform/seen.js';
import { arrival, BREAK_PLACE } from '../shared/arrival.js';
import { backgroundToShow, mountBackground } from '../shared/board.js';
import { isEditing, open as openEditor, setupEditor, updateEditor } from '../shared/editor.js';
import { ARRANGE, BACK, BACKGROUND_ICONS, BOOK, HALVES, icon, NOTE } from '../shared/icons.js';
import { colour, onPalette } from '../shared/palette.js';
import type { Snapshot } from '../shared/snapshot.js';
import { S } from '../shared/strings.js';
import { bindActions, focusMinutes, isTimed, leavingPanel, leftLine, remaining, tickTimers } from '../shared/ui.js';

/**
 * The full screen: the background in use, with the clock and the compass wherever each person puts them. Over a scene
 * (a garden, a circus) they have the same two colours, one as an edge; the two-colour designs are drawn here. Figures are painted with "xor": where two cross, the paper shows again. Every
 * control is a white point: one beside the figure in hand (turns and resizes it) with its two companions (back home,
 * put away), and two piles at the bottom. While a session is on nothing can be moved: it only accompanies, with its
 * edges faded and the way out always in sight. When it ends, the piece it brought arrives right here.
 */

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('canvas');
const ctx = canvas.getContext('2d')!;
const around = $('around');
const grip = $<HTMLButtonElement>('grip');
const homeDot = $<HTMLButtonElement>('home');
const keepDot = $<HTMLButtonElement>('keep');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Pixels: how far the white point is from the figure, and how much of a hold still counts as still. */
const OFF = 22;
const PILE = 48;
const STILL = 6;
const HOLD_MS = 500;
const QUIET_MS = 4000;

/** The background on the screen, by id, and the one just chosen here while the background worker stores it. */
let ground = '';
let choosing: string | null = null;
const board = document.querySelector<HTMLElement>('.board-bg')!;
let items: Item[] = [];
let home: Item[] = [];
let snap: Snapshot | null = null;
let selected: string | null = null;
/** Where the white point should stay close to: where the figure was last touched. */
let touched: Point = [0, 0];
let locked = false;

const GROW = icon('<path d="M3 8V3h5M12 3h5v5M17 12v5h-5M8 17H3v-5"/>');
const SHRINK = icon('<path d="M8 3v5H3M17 8h-5V3M12 17v-5h5M3 12h5v5"/>');
const figureIcon = (shape: Shape): string =>
  shape === 'band' ? BACKGROUND_ICONS.franjas!
  : shape === 'disc' ? icon('<circle cx="10" cy="10" r="6"/>')
  : shape === 'ray' ? BACKGROUND_ICONS.rayos!
  : shape === 'clock' ? icon('<circle cx="10" cy="10" r="7"/><path d="M10 6v4l3 2"/>')
  : shape === 'aro' ? icon('<path d="M11.500 3.500a6.700 6.700 0 1 0 5 5"/>')
  : shape === 'norte' ? icon('<path d="M16 4l-5 8-3-3z"/>')
  : shape === 'sur' ? icon('<path d="M4 16l5-8 3 3z"/>')
  : icon('<circle cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="3.500"/>');

// ---- Screen and composition units ----

const scale = () => Math.min(innerWidth / 1400, innerHeight / 1000);
const view = () => ({ w: innerWidth / 2 / scale(), h: innerHeight / 2 / scale() });
const toUnits = (x: number, y: number): Point => [(x - innerWidth / 2) / scale(), (y - innerHeight / 2) / scale()];
const toPixels = ([x, y]: Point): Point => [x * scale() + innerWidth / 2, y * scale() + innerHeight / 2];
const shown = () => items.filter((i) => !i.kept);

// ---- Drawing ----

/** The hint of a figure that can be taken apart: it opens a little, and the piece being pulled a bit more. */
let hint: { id: string; pull: boolean } | null = null;
let opened = 0;
let frame = 0;

function draw(): void {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const [w, h] = [Math.round(innerWidth * dpr), Math.round(innerHeight * dpr)];
  if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
  const k = scale() * dpr;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const open = hint ? new Set(clusterOf(items, hint.id).map((i) => i.id)) : null;
  const each = (paint: (i: Item) => void) => {
    for (const i of shown()) {
      const amount = open?.has(i.id) && open.size > 1 ? opened * (hint?.pull && i.id !== hint.id ? 0 : i.s) : 0;
      const [lx, ly] = amount ? lean(i, amount) : [0, 0];
      ctx.setTransform(k, 0, 0, k, w / 2 + lx * k, h / 2 + ly * k);
      paint(i);
    }
  };
  if (isDesign(ground)) {
    ctx.globalCompositeOperation = 'xor';
    ctx.fillStyle = colour('ink');
    each((i) => trace(i, 'fill'));
    return;
  }
  // Over a picture: ink with an edge of paper, to be read on any scene. All the edges first, so they never cut a piece.
  ctx.globalCompositeOperation = 'source-over';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = colour('paper');
  ctx.fillStyle = colour('ink');
  each((i) => trace(i, 'stroke'));
  each((i) => trace(i, 'fill'));
}

/** Width of the edge around the figures, in units: thick, like a sticker, so the date reads over any drawing. */
const EDGE = 22;

function trace(i: Item, how: 'fill' | 'stroke'): void {
  if (i.shape === 'clock') {
    ctx.translate(i.x, i.y);
    ctx.rotate(i.r);
    ctx.scale(i.s, i.s);
    const [time, line] = clockLines();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = EDGE / i.s;
    const write = (text: string, y: number) => (how === 'fill' ? ctx.fillText(text, 0, y) : ctx.strokeText(text, 0, y));
    ctx.font = '500 72px system-ui, sans-serif';
    write(time, -10);
    ctx.font = '600 15px system-ui, sans-serif';
    write(line, 38);
    return;
  }
  ctx.beginPath();
  for (const loop of loopsOf(i)) {
    loop.forEach(([x, y], n) => (n ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  }
  ctx.lineWidth = EDGE;
  if (how === 'fill') ctx.fill('evenodd');
  else ctx.stroke();
}

/** The hint moves only while it opens or closes; the rest of the time nothing runs. */
function setHint(next: typeof hint, amount: number): void {
  if (next) hint = next;
  goal = next ? amount : 0;
  if (!frame) frame = requestAnimationFrame(ease);
}
let goal = 0;
function ease(): void {
  opened += (goal - opened) * (calm.matches ? 1 : 0.2);
  if (Math.abs(goal - opened) < 0.05) opened = goal;
  if (!opened && !goal) hint = null;
  draw();
  frame = opened === goal ? 0 : requestAnimationFrame(ease);
}

/** Time, and below it the date; during a session or a break, the minutes left. */
function clockLines(): [string, string] {
  const now = new Date();
  const time = now.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit', hour12: false });
  const state = snap?.data.state;
  if (state && isTimed(state)) return [time, S.screen.left(S.state[state.kind], minutesLeft(remaining(state)))];
  return [time, now.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })];
}

// ---- The white points ----

let turning: { x: number; y: number } | null = null;

function place(el: HTMLElement, x: number, y: number): void {
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
}

function points(): void {
  const cluster = selected ? clusterOf(items, selected).filter((i) => !i.kept) : [];
  around.hidden = !cluster.length || locked || dragging;
  if (!around.hidden) {
    // The piles at the bottom keep their place.
    const free = { ...view(), h: view().h - PILE / scale() };
    const [x, y] = turning ? [turning.x, turning.y] : toPixels(gripAt(cluster, touched, OFF / scale(), free));
    place(grip, x, y);
    // Its companions line up sideways, towards the side with more room.
    const side = x > innerWidth / 2 ? -1 : 1;
    const back = !isHome(items, selected!, home);
    homeDot.hidden = !back || turning !== null;
    keepDot.hidden = turning !== null;
    place(homeDot, x + side * 32, y);
    place(keepDot, x + side * (back ? 64 : 32), y);
  }
  drawLost();
}

/** Arrows at the edge for what is out of sight, so nothing is ever lost. */
function drawLost(): void {
  const seen = new Set<string>();
  const html: string[] = [];
  if (!dragging && !turning) {
    for (const i of shown()) {
      if (seen.has(i.id)) continue;
      const cluster = clusterOf(items, i.id);
      cluster.forEach((c) => seen.add(c.id));
      if (isSeen(cluster, view(), 24 / scale())) continue;
      const [px, py] = toPixels(pivotOf(cluster));
      const x = Math.min(innerWidth - 24, Math.max(24, px));
      const y = Math.min(innerHeight - PILE - 24, Math.max(24, py));
      const angle = Math.round((Math.atan2(py - y, px - x) * 180) / Math.PI);
      html.push(
        `<button type="button" class="dot" data-lost="${i.id}" aria-label="${S.screen.bring(S.screen.names[i.shape])}" style="left:${x}px;top:${y}px"><svg viewBox="0 0 20 20" aria-hidden="true" style="transform:rotate(${angle}deg)"><path d="M4 10h12M11 5l5 5-5 5"/></svg></button>`,
      );
    }
  }
  const next = html.join('');
  if ($('lost').dataset.html !== next) {
    $('lost').dataset.html = next;
    $('lost').innerHTML = next;
  }
}

const groundName = (id: string): string => (isDesign(id) ? S.screen.designs[id] : sceneData(sceneIndex(id)).name);

function piles(): void {
  const open = openBackgrounds(snap?.data.pieces ?? [], isDevBuild());
  const dot = (attr: string, text: string, art: string) =>
    `<button type="button" class="dot" ${attr} aria-label="${text}" title="${text}">${art}</button>`;
  $('designs').innerHTML = open
    .map(
      (id) =>
        dot(`data-ground="${id}" aria-pressed="${id === ground}"`, groundName(id), BACKGROUND_ICONS[id] ?? ''),
    )
    .join('') + (isDesign(ground) ? '' : dot('data-arrange', S.screen.arrange, ARRANGE)) + dot('data-all', S.screen.allHome, BACK);
  const seen = new Set<string>();
  $('shelf').innerHTML = items
    .filter((i) => i.kept)
    .map((i) => {
      if (seen.has(i.id)) return '';
      const cluster = clusterOf(items, i.id).filter((c) => c.kept);
      cluster.forEach((c) => seen.add(c.id));
      const whole = cluster.length > 1 && i.figure === 'brujula';
      const name = S.screen.takeOut(whole ? S.screen.compass : S.screen.names[i.shape]);
      const art = whole ? '<span class="logo" style="position:relative;margin:0;font-size:14px"></span>' : figureIcon(i.shape);
      return `<button type="button" class="dot" data-kept="${i.id}" aria-label="${name}" title="${name}">${art}</button>`;
    })
    .join('');
}

let sayTimer = 0;
function say(text: string): void {
  clearTimeout(sayTimer);
  $('say').textContent = text;
  sayTimer = window.setTimeout(() => ($('say').textContent = ''), 5000);
}

/** After any change that stays: store it and put everything in its place. */
function settle(): void {
  if (ground) savePoster(ground, items);
  draw();
  piles();
  points();
}

// ---- Hands ----

type Turn = { from: Item[]; pivot: Point; distance: number; angle: number; least: number };
let dragging = false;
let last: Point = [0, 0];
let travelled = 0;
let holdTimer = 0;
let turn: Turn | null = null;
const fingers = new Map<number, Point>();

/** The figure under a point: the last touched first. The hollow of the whole compass also takes it. */
function under(p: Point): Item | null {
  const list = shown().reverse();
  const exact = list.find((i) => contains(i, p));
  if (exact) return exact;
  return (
    list.find((i) => i.shape === 'aro' && i.tied && Math.hypot(p[0] - i.x, p[1] - i.y) < 52 * i.s) ?? null
  );
}

function beginTurn(a: Point, b: Point): void {
  const cluster = clusterOf(items, selected!);
  const size = Math.max(...cluster.map((i) => i.s));
  const distance = Math.hypot(b[0] - a[0], b[1] - a[1]);
  turn = { from: items, pivot: a, distance, angle: Math.atan2(b[1] - a[1], b[0] - a[0]), least: 40 * size };
}

function turnTo(a: Point, b: Point): void {
  if (!turn || !selected) return;
  const distance = Math.hypot(b[0] - a[0], b[1] - a[1]);
  // Very close to the centre a small gesture would be a huge change: there it counts as if it were further away.
  const factor = Math.max(0.05, 1 + (distance - turn.distance) / Math.max(turn.distance, turn.least));
  items = reshape(turn.from, selected, factor, Math.atan2(b[1] - a[1], b[0] - a[0]) - turn.angle);
}

canvas.addEventListener('pointerdown', (event) => {
  wake();
  if (locked) return;
  if (!greeted) {
    // Back to playing: the card of the break steps aside.
    greeted = true;
    session();
  }
  const p = toUnits(event.clientX, event.clientY);
  canvas.setPointerCapture(event.pointerId);
  fingers.set(event.pointerId, p);
  clearTimeout(holdTimer);
  if (fingers.size === 2 && selected) {
    const [a, b] = [...fingers.values()] as [Point, Point];
    beginTurn(a, b);
    setHint(null, 0);
    return;
  }
  const found = under(p);
  selected = found?.id ?? null;
  if (found) {
    items = toFront(holdAt(items, found.id, p), found.id);
    touched = last = p;
    travelled = 0;
    dragging = true;
    if (contains(found, p) && clusterOf(items, found.id).length > 1) {
      setHint({ id: found.id, pull: true }, 9);
      holdTimer = window.setTimeout(() => {
        items = toFront(detach(items, found.id), found.id);
        const [dx, dy] = lean(found, 9 * found.s);
        items = move(items, found.id, dx, dy);
        touched = [touched[0] + dx, touched[1] + dy];
        opened = goal = 0;
        hint = null;
        travelled = STILL + 1; // Already in hand: it follows without letting go.
        say(S.screen.apart);
        draw();
      }, HOLD_MS);
    }
  }
  draw();
  points();
});

canvas.addEventListener('pointermove', (event) => {
  wake();
  if (locked) return;
  const p = toUnits(event.clientX, event.clientY);
  if (!fingers.has(event.pointerId)) {
    const found = under(p);
    canvas.style.cursor = found ? 'grab' : 'default';
    const opens = found && clusterOf(items, found.id).length > 1;
    if (opens) setHint({ id: found.id, pull: false }, 2.5);
    else if (goal) setHint(null, 0);
    return;
  }
  fingers.set(event.pointerId, p);
  if (turn && fingers.size === 2) {
    const [a, b] = [...fingers.values()] as [Point, Point];
    turnTo(a, b);
  } else if (dragging && selected) {
    const [dx, dy] = [p[0] - last[0], p[1] - last[1]];
    travelled += Math.hypot(dx, dy) * scale();
    if (travelled <= STILL) return;
    clearTimeout(holdTimer);
    if (goal) setHint(null, 0);
    items = move(items, selected, dx, dy);
    touched = [touched[0] + dx, touched[1] + dy];
    last = p;
  }
  draw();
});

function release(event: PointerEvent): void {
  if (!fingers.delete(event.pointerId)) return;
  clearTimeout(holdTimer);
  if (goal) setHint(null, 0);
  turn = null;
  // One finger of two: the other one does not drag what is left.
  dragging = false;
  settle();
}
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('pointerleave', () => {
  if (!dragging && goal) setHint(null, 0);
});

canvas.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault();
    wake();
    if (locked || !selected) return;
    const amount = event.deltaY || event.deltaX;
    items = event.shiftKey ? reshape(items, selected, 1, amount * 0.002) : reshape(items, selected, Math.exp(-amount * 0.002), 0);
    settle();
  },
  { passive: false },
);

grip.addEventListener('pointerdown', (event) => {
  if (!selected) return;
  grip.setPointerCapture(event.pointerId);
  beginTurn(pivotOf(clusterOf(items, selected)), toUnits(event.clientX, event.clientY));
  turning = { x: event.clientX, y: event.clientY };
  points();
});
grip.addEventListener('pointermove', (event) => {
  if (!turning || !turn) return;
  wake();
  turning = { x: event.clientX, y: event.clientY };
  turnTo(turn.pivot, toUnits(event.clientX, event.clientY));
  draw();
  points();
});
const letGo = (event: PointerEvent) => {
  if (!turning) return;
  touched = toUnits(event.clientX, event.clientY);
  turning = null;
  turn = null;
  settle();
};
grip.addEventListener('pointerup', letGo);
grip.addEventListener('pointercancel', letGo);

homeDot.addEventListener('click', () => {
  if (!selected) return;
  items = goHome(items, selected, home);
  touched = pivotOf(clusterOf(items, selected));
  settle();
});
keepDot.addEventListener('click', () => {
  if (!selected) return;
  items = keep(items, selected, true);
  selected = null;
  say(S.screen.kept);
  settle();
});

$('lost').addEventListener('click', (event) => {
  const id = (event.target as HTMLElement).closest<HTMLElement>('[data-lost]')?.dataset.lost;
  if (!id) return;
  items = toFront(toCentre(items, id), id);
  selected = id;
  touched = [0, 0];
  settle();
});
$('designs').addEventListener('click', (event) => {
  const dot = (event.target as HTMLElement).closest<HTMLElement>('.dot');
  if (!dot) return;
  if (dot.dataset.ground) void choose(dot.dataset.ground);
  else if (dot.hasAttribute('data-arrange')) openEditor(snap?.data.pieces ?? [], sceneIndex(ground));
  else {
    items = home.map((i) => ({ ...i }));
    selected = null;
    settle();
  }
});
$('shelf').addEventListener('click', (event) => {
  const id = (event.target as HTMLElement).closest<HTMLElement>('[data-kept]')?.dataset.kept;
  if (!id) return;
  items = toFront(keep(items, id, false), id);
  selected = id;
  touched = pivotOf(clusterOf(items, id));
  settle();
});

/** The same with the keyboard: Enter chooses, arrows move, + and - resize, comma and period turn, S separates. */
canvas.addEventListener('keydown', (event) => {
  wake();
  if (locked) return;
  const list = shown();
  if (event.key === 'Enter') {
    // Always in the same order, whatever is on top.
    const ids = home.map((h) => h.id).filter((id) => list.some((i) => i.id === id));
    selected = ids[(ids.indexOf(selected ?? '') + 1) % ids.length] ?? null;
    if (!selected) return;
    const one = items.find((i) => i.id === selected)!;
    touched = [one.x, one.y];
    say(S.screen.names[one.shape]);
  } else if (event.key === 'Escape') selected = null;
  else if (!selected) return;
  else {
    const step = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[event.key];
    if (step) {
      items = move(items, selected, step[0]!, step[1]!);
      touched = [touched[0] + step[0]!, touched[1] + step[1]!];
    } else if (event.key === '+' || event.key === '-') items = reshape(items, selected, event.key === '+' ? 1.08 : 1 / 1.08, 0);
    else if (event.key === ',' || event.key === '.') items = reshape(items, selected, 1, event.key === '.' ? 0.08 : -0.08);
    else if (event.key.toLowerCase() === 's') items = detach(items, selected);
    else return;
  }
  event.preventDefault();
  settle();
});

// ---- The session ----

let leaving = false;
/** Whether the card of this break was already put aside. */
let greeted = true;
let sessionKey = '';

const pill = (action: string, text: string) => `<button type="button" class="pill" data-action="${action}">${text}</button>`;

/** The card, when there is something to say, and the one button. */
function sessionView(s: Snapshot): [string, string] {
  const { state } = s.data;
  switch (state.kind) {
    case 'idle':
      return ['', pill('start', S.idle.start(focusMinutes(s)))];
    case 'focus':
      return leaving ? [leavingPanel(s), ''] : ['', pill('leave', S.focus.leave)];
    case 'waiting':
      return [
        `<div class="card stack fade"><p style="font-weight:600">${S.waiting.title}</p><p class="small" data-left>${leftLine(state)}</p>
          <p class="small muted">${S.waiting.escape}</p></div>`,
        pill('options', S.settings),
      ];
    case 'break':
      if (greeted) return ['', pill('refocus', S.break.back)];
      return [
        `<div class="card stack fade">${arrival(s, state.startedAt)}
          <p class="small muted"><span data-left>${leftLine(state)}</span></p></div>`,
        pill('refocus', S.break.back),
      ];
  }
}

/** Draws the session only when it changes. A hidden page waits, so nobody misses the piece arriving. */
function session(): void {
  if (!snap || document.hidden) return;
  const { state } = snap.data;
  const key = [state.kind, isTimed(state) ? state.startedAt : 0, leaving, greeted, focusMinutes(snap)].join();
  if (key === sessionKey) return;
  sessionKey = key;
  const box = $('session');
  const hadFocus = box.contains(document.activeElement) && !(document.activeElement as HTMLElement).closest('#sound, #palette, #full');
  box.dataset.state = state.kind;
  [$('panel').innerHTML, $('main').innerHTML] = sessionView(snap);
  if (state.kind === 'break') markSeen(BREAK_PLACE, state.startedAt);
  if (hadFocus || leaving) box.querySelector<HTMLElement>('.primary, .pill')?.focus();
}

function accept(next: Snapshot | null): void {
  if (!next) return;
  const before = snap?.data;
  const { state } = next.data;
  snap = next;
  if (state.kind !== 'focus') leaving = false;
  if (state.kind !== 'break') greeted = true;
  else if (before?.state.kind !== 'break' || before.state.startedAt !== state.startedAt) greeted = false;
  const lock = state.kind === 'focus' || state.kind === 'waiting';
  if (lock && !locked) {
    // Whatever was in hand stays where it was.
    clearTimeout(holdTimer);
    fingers.clear();
    dragging = false;
    turning = turn = null;
    selected = null;
    opened = goal = 0;
    hint = null;
    canvas.style.cursor = '';
    $('say').textContent = '';
    if (ground) savePoster(ground, items);
  }
  locked = lock;
  const active = backgroundToShow(next.data).id;
  if (active !== ground && !choosing) show(active);
  updateEditor(next.data.pieces);
  drawBoard();
  document.body.classList.toggle('locked', locked);
  draw();
  piles();
  points();
  session();
  sound(next);
  paletteDot(next);
  if (before && before.settings.palette !== next.data.settings.palette) say(S.palette.chosen(S.palette.names[next.data.settings.palette]));
}

bindActions($('session'), {
  onSnapshot: accept,
  onLocal: (action) => {
    if (action === 'leave') leaving = true;
    if (action === 'stay') leaving = false;
    session();
  },
});
// Starting from here is the focus mode: it fills the screen. It must be asked within the click itself.
$('session').addEventListener('click', (event) => {
  if ((event.target as HTMLElement).closest('[data-action="start"], [data-action="refocus"]')) void enterFull();
});

const soundDot = $<HTMLButtonElement>('sound');
soundDot.innerHTML = NOTE;
function sound(s: Snapshot): void {
  const text = S.music.switch;
  soundDot.setAttribute('aria-pressed', String(s.data.settings.musicOn));
  soundDot.setAttribute('aria-label', text);
  soundDot.title = text;
  if (!hasHiddenPage()) void setMusic(musicFor(s.data, isDevBuild()));
}

const colours = $<HTMLButtonElement>('palette');
colours.innerHTML = HALVES;
function paletteDot({ data: { settings } }: Snapshot): void {
  const text = S.palette.change(S.palette.names[settings.palette]);
  colours.dataset.value = nextPalette(settings.palette);
  colours.setAttribute('aria-label', text);
  colours.title = text;
}

/** What CSS cannot reach: the canvas, and the filter that leaves a scene in two colours, from the darkest to the lightest. */
function repaint(): void {
  const pair = [colour('paper'), colour('ink')].map((hex) => [1, 3, 5].map((n) => parseInt(hex.slice(n, n + 2), 16) / 255));
  const [dark, light] = pair.sort((a, b) => a[0]! + a[1]! + a[2]! - b[0]! - b[1]! - b[2]!) as [number[], number[]];
  ['R', 'G', 'B'].forEach((c, n) => {
    const [d, l] = [dark[n]!.toFixed(3), light[n]!.toFixed(3)];
    document.querySelector(`#two-colours feFunc${c}`)!.setAttribute('tableValues', `${d} ${d} ${l} ${l}`);
  });
  draw();
}
onPalette(repaint);

const full = $<HTMLButtonElement>('full');
const toggleFull = () => void (isFull() ? leaveFull() : enterFull());
function fullDot(): void {
  const text = isFull() ? S.screen.window : S.screen.full;
  full.innerHTML = isFull() ? SHRINK : GROW;
  full.title = text;
  full.setAttribute('aria-label', text);
}
full.hidden = !canFill();
full.addEventListener('click', toggleFull);
document.addEventListener('fullscreenchange', fullDot);
document.addEventListener('visibilitychange', session);
document.addEventListener('keydown', (event) => {
  if (isEditing()) return; // There F goes to the next floor.
  if (event.key.toLowerCase() === 'f' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.repeat) toggleFull();
});

// ---- Life of the page ----

let quietTimer = 0;
/** Controls show while someone is here; after a moment only the picture stays. */
function wake(): void {
  document.body.classList.remove('quiet');
  clearTimeout(quietTimer);
  quietTimer = window.setTimeout(() => {
    if (!dragging && !turning) document.body.classList.add('quiet');
  }, QUIET_MS);
}
addEventListener('pointermove', wake);
addEventListener('keydown', wake);

/** The scene, when the background is one, with its characters. While arranging them the editor draws it. */
function drawBoard(): void {
  if (isEditing()) return;
  const scene = sceneIndex(ground);
  board.hidden = scene < 0;
  if (snap && scene >= 0) mountBackground(viewOf(snap.data.pieces, scene), { scene });
}

/** Chosen here: it shows at once, and from now on it is the background everywhere. */
async function choose(id: string): Promise<void> {
  choosing = id;
  show(id);
  const next = await send({ type: 'saveSettings', settings: { background: id } }).catch(() => null);
  if (choosing !== id) return;
  choosing = null;
  accept(next);
}

function show(next: string): void {
  ground = next;
  home = homeOf(ground);
  items = loadItems(ground);
  drawBoard();
  selected = null;
  $('say').textContent = '';
  settle();
}

let lines = '';
function tick(): void {
  const next = clockLines().join();
  if (next !== lines) {
    lines = next;
    draw();
  }
  const state = snap?.data.state;
  if (!state) return;
  tickTimers($('session'), state);
  if (isTimed(state) && remaining(state) <= 0) void refresh();
}

async function refresh(): Promise<void> {
  accept(await send({ type: 'getSnapshot' }));
}

canvas.setAttribute('aria-label', S.screen.label);
grip.setAttribute('aria-label', S.screen.grip);
grip.title = S.screen.grip;
homeDot.innerHTML = BACK;
homeDot.setAttribute('aria-label', S.screen.home);
homeDot.title = S.screen.home;
keepDot.innerHTML = BOOK;
keepDot.setAttribute('aria-label', S.screen.keep);
keepDot.title = S.screen.keep;

addEventListener('resize', () => {
  draw();
  points();
});
chrome.storage.onChanged.addListener(() => void refresh());
setInterval(tick, 1000);
setupEditor({
  onSnapshot: accept,
  onClose: () => {
    drawBoard();
    draw();
    points();
    canvas.focus();
  },
  saved: () => snap?.data.pieces ?? [],
});
repaint();
fullDot();
wake();
void refresh().then(() => {
  if (snap?.data.state.kind === 'idle') say(isDesign(ground) ? S.screen.invite : S.screen.inviteScene);
});
