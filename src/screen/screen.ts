import { CLOCK as WHOLE, DATE, holderOf, isWithin, lettersOf, pieceAt, TIME, type Letter } from '../core/clock.js';
import { newBackgrounds, onFresh, touchedBackground } from '../shared/fresh.js';
import { FACE_FONTS, nextFace, type FaceId } from '../core/face.js';
import {
  brought, carrierOf, clusterOf, contains, designOf, detach, goHome, gripAt, holdAt, homeOf, isHome, isSeen, keep, lean, loopsOf, move, isDesign, pivotOf,
  refit, reshape, takeOff, toCentre, toFront, type Item, type Point, type Shape, type View,
} from '../core/poster.js';
import { nextColour, nextPalette } from '../core/palette.js';
import { minutesLeft } from '../core/time.js';
import { openBackgrounds } from '../core/backgrounds.js';
import { sceneIndex } from '../core/scenes.js';
import { opensAll } from '../platform/env.js';
import { canFill, enterFull, isFull, leaveFull } from '../platform/fullscreen.js';
import { send } from '../platform/messaging.js';
import { loadItems, loadOthers, loadView, savePoster, sendHome } from '../platform/poster.js';
import { keepCompany } from '../platform/presence.js';
import { markSeen } from '../platform/seen.js';
import { shelfOfTrial } from '../platform/shelf.js';
import { tried } from '../platform/tried.js';
import { arrival, BREAK_PLACE } from '../shared/arrival.js';
import { backgroundToShow } from '../shared/board.js';
import { BACK, BACKGROUND_ICONS, BOOK, HALVES, icon, NOTE, ONE } from '../shared/icons.js';
import { onCollection, showProgress } from '../shared/gift.js';
import { colour, onPalette } from '../shared/palette.js';
import type { Snapshot } from '../shared/snapshot.js';
import { namePage, S, sceneTitle } from '../shared/strings.js';
import { bindActions, goText, isTimed, leavingPanel, leftLine, remaining, tickTimers } from '../shared/ui.js';
import { medalNote, medalsTold, medalWords } from '../shared/medal.js';
import * as medals from './medals.js';
import * as stage from './pieces.js';
import * as tracks from './tracks.js';
import { wheelOf } from '../shared/wheel.js';

/**
 * The full screen: the background in use, with the clock and the compass wherever each person puts them. Over a scene
 * (a garden, a circus) they wear one flat colour, either of the two in use. Figures are painted with "xor": where two
 * cross, the paper shows again. Every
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
const faceDot = $<HTMLButtonElement>('face');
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
let items: Item[] = [];
let home: Item[] = [];
/** The other backgrounds: what was put away in them can be taken out here too. */
let others: Item[][] = [];
/** As they were left, and on a screen of which shape: another one (full screen) shows them adapted, without changing them. */
let left: { items: Item[]; view: View } | null = null;
let snap: Snapshot | null = null;
let selected: string | null = null;
/** Where the white point should stay close to: where the figure was last touched. */
let touched: Point = [0, 0];
let locked = false;

const LETTER = icon('<path d="M4.500 16L10 4l5.500 12M6.800 11.500h6.400"/>');
const GROW = icon('<path d="M3 8V3h5M12 3h5v5M17 12v5h-5M8 17H3v-5"/>');
const SHRINK = icon('<path d="M8 3v5H3M17 8h-5V3M12 17v-5h5M3 12h5v5"/>');
const figureIcon = (shape: Shape): string =>
  shape === 'band' ? BACKGROUND_ICONS.franjas!
  : shape === 'disc' ? icon('<circle cx="10" cy="10" r="6"/>')
  : shape === 'ray' ? BACKGROUND_ICONS.rayos!
  : shape === 'letra' ? LETTER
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
let hint: { id: string; pull: boolean; piece?: string } | null = null;
let opened = 0;
let frame = 0;

function draw(): void {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const [w, h] = [Math.round(innerWidth * dpr), Math.round(innerHeight * dpr)];
  if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
  const k = scale() * dpr;
  dress();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const open = hint ? new Set(clusterOf(items, hint.id).map((i) => i.id)) : null;
  ctx.globalCompositeOperation = 'xor';
  ctx.fillStyle = colour(isDesign(ground) ? 'ink' : (snap?.data.settings.tone ?? 'ink'));
  for (const i of shown()) {
    const amount = open?.has(i.id) && open.size > 1 ? opened * (hint?.pull && i.id !== hint.id ? 0 : i.s) : 0;
    const [lx, ly] = amount ? lean(i, amount) : [0, 0];
    ctx.setTransform(k, 0, 0, k, w / 2 + lx * k, h / 2 + ly * k);
    fill(i);
  }
}

function fill(i: Item): void {
  if (i.shape === 'clock' || i.shape === 'letra') return writeClock(i);
  ctx.beginPath();
  for (const loop of loopsOf(i)) {
    loop.forEach(([x, y], n) => (n ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  }
  ctx.fill('evenodd');
}

/** The figure of the clock keeps its size with any typeface: a wide one is written a bit smaller. */
const CLOCK_WIDTH = 212;
interface Line {
  text: string;
  font: string;
  y: number;
  top: number;
  bottom: number;
  /** Where each character starts, and the end of the last one, from the middle. */
  starts: number[];
}
function lineOf(text: string, y: number, weight: number, size: number, family: string): Line {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  let font = `${weight} ${size}px ${family}`;
  ctx.font = font;
  const wide = ctx.measureText(text).width;
  if (wide > CLOCK_WIDTH) ctx.font = font = `${weight} ${(size * CLOCK_WIDTH) / wide}px ${family}`;
  const all = ctx.measureText(text);
  const starts = Array.from({ length: text.length + 1 }, (_, n) => ctx.measureText(text.slice(0, n)).width - all.width / 2);
  return { text, font, y, top: y - all.actualBoundingBoxAscent, bottom: y + all.actualBoundingBoxDescent, starts };
}

/** The clock as it is this minute: its lines, its letters, and in a session the minutes left, below the date. */
interface Clock { key: string; time: Line; date: Line; left: Line | null; letters: Letter[] }
let clock: Clock | null = null;
function readClock(): Clock | null {
  if (!face) return null;
  const [time, date, left] = clockTexts();
  const key = [face, time, date, left].join('|');
  if (clock?.key === key) return clock;
  const f = FACE_FONTS[face];
  const below = (text: string, y = 38) => lineOf(text, y, f.line, 15, f.family);
  clock = { key, time: lineOf(time, -10, f.time, 72, f.family), date: below(date), left: left ? below(left, 61) : null, letters: lettersOf(time, date) };
  return clock;
}
const lineFor = (c: Clock, path: string) => (isWithin(path, TIME) ? c.time : c.date);
const looseNow = () => new Set(items.map((i) => i.id));
/** The one that carries the date: the minutes left go below it. */
const tellsLeft = (id: string, loose: ReadonlySet<string>) => id === (loose.has(DATE) ? DATE : WHOLE);

/** Where the centre of a part is, seen from the centre of the whole clock. */
function centreOf(c: Clock, unit: string): Point {
  if (unit === WHOLE) return [0, 0];
  const line = lineFor(c, unit);
  const mine = c.letters.filter((l) => isWithin(l.path, unit));
  if (unit === DATE || !mine.length) return [0, line.y];
  return [(line.starts[mine[0]!.at]! + line.starts[mine.at(-1)!.at + 1]!) / 2, line.y];
}

/** What a part holds: pieces of a line, each going together. While there is a hint, each piece it would come apart into goes on its own. */
interface Run { line: Line; from: number; to: number; piece: string | null }
function runsOf(c: Clock, id: string, apart: boolean): Run[] {
  const loose = looseNow();
  const runs: Run[] = [];
  const told = c.left && tellsLeft(id, loose) ? c.left : null;
  for (const l of c.letters) {
    if (holderOf(l.path, loose) !== id) continue;
    const line = lineFor(c, l.path);
    const piece = apart ? pieceAt(id, l.path, c.letters, loose) : null;
    const last = runs.at(-1);
    // A space in between does not break it.
    const next = last && last.line === line && last.piece === piece && !line.text.slice(last.to, l.at).trim();
    if (next) last.to = l.at + 1;
    else runs.push({ line, from: l.at, to: l.at + 1, piece });
  }
  if (told) runs.push({ line: told, from: 0, to: told.text.length, piece: apart && id === WHOLE && runs.some((r) => r.piece === DATE) ? DATE : null });
  return runs;
}

/** How far a piece leans out while it invites to be taken: the lines up and down, the rest sideways; the one in hand, upwards. */
function leanOf(piece: string | null, all: (string | null)[]): Point {
  if (!hint || !piece) return [0, 0];
  const way = piece === DATE ? 0.5 : -0.5;
  if (hint.pull) return piece === hint.piece ? [0, opened * way] : [0, 0];
  if (piece === DATE || piece === TIME) return [0, opened * way];
  const pieces = [...new Set(all)];
  return [(pieces.indexOf(piece) - (pieces.length - 1) / 2) * opened * 0.35, 0];
}

function writeClock(i: Item): void {
  const c = readClock();
  if (!c) return;
  ctx.translate(i.x, i.y);
  ctx.rotate(i.r);
  ctx.scale(i.s, i.s);
  const [cx, cy] = centreOf(c, i.id);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const runs = runsOf(c, i.id, hint?.id === i.id);
  for (const { line, from, to, piece } of runs) {
    const [lx, ly] = leanOf(piece, runs.map((r) => r.piece));
    ctx.font = line.font;
    ctx.fillText(line.text.slice(from, to), line.starts[from]! - cx + lx, line.y - cy + ly);
  }
}

/** Gives each part of the clock the boxes it is taken by. Whole, it has its own outline. */
function dress(): void {
  const c = readClock();
  if (!c) return;
  const whole = !c.left && !items.some((i) => i.shape === 'letra');
  if (whole && !items.some((i) => i.boxes)) return;
  items = items.map((i) => {
    if (i.shape !== 'clock' && i.shape !== 'letra') return i;
    if (whole) return { ...i, boxes: undefined };
    const [cx, cy] = centreOf(c, i.id);
    const lines = new Map<Line, [number, number]>();
    for (const { line, from, to } of runsOf(c, i.id, false)) {
      const [low, high] = lines.get(line) ?? [Infinity, -Infinity];
      lines.set(line, [Math.min(low, line.starts[from]!), Math.max(high, line.starts[to]!)]);
    }
    // A bit wider than what is drawn: a comma has to be easy to take too.
    const boxes = [...lines].map(([line, [low, high]]) => [low - 3 - cx, line.top - 3 - cy, high + 3 - cx, line.bottom + 3 - cy] as const);
    return { ...i, boxes };
  });
}

/** What would come off the clock if it were taken by this point. */
function pieceUnder(i: Item, [px, py]: Point): string | null {
  const c = i.shape === 'clock' || i.shape === 'letra' ? readClock() : null;
  if (!c) return null;
  const loose = looseNow();
  const [cx, cy] = centreOf(c, i.id);
  const [dx, dy] = [(px - i.x) / i.s, (py - i.y) / i.s];
  const x = dx * Math.cos(i.r) + dy * Math.sin(i.r) + cx;
  const y = dy * Math.cos(i.r) - dx * Math.sin(i.r) + cy;
  const mine = c.letters.filter((l) => holderOf(l.path, loose) === i.id);
  const far = (l: Letter) => {
    const line = lineFor(c, l.path);
    const down = Math.max(line.top - y, y - line.bottom, 0);
    return down * 1000 + Math.abs((line.starts[l.at]! + line.starts[l.at + 1]!) / 2 - x);
  };
  const [near] = mine.sort((a, b) => far(a) - far(b));
  return near ? pieceAt(i.id, near.path, c.letters, loose) : null;
}
/** Takes that piece off, and tells which one is in hand now. */
function takePiece(id: string, piece: string): void {
  const c = readClock();
  if (!c) return;
  const [ax, ay] = centreOf(c, id);
  const [bx, by] = centreOf(c, piece);
  items = takeOff(items, id, piece, [bx - ax, by - ay]);
  selected = piece;
  tried('reloj');
  dress();
}

/** Takes a piece off its figure: the compass or a set of arcs. */
function pullOff(id: string): void {
  if (clusterOf(items, id).length < 2) return;
  items = toFront(detach(items, id), id);
  tried('piezas');
}

/** The typeface on the screen: the one before stays until the chosen one is ready, so the time never jumps. */
let face: FaceId | null = null;
let faceAsked: FaceId | null = null;
async function wear(next: FaceId): Promise<void> {
  if (next === faceAsked) return;
  faceAsked = next;
  const { family, time } = FACE_FONTS[next];
  const ready = next === 'sistema' || (await document.fonts.load(`${time} 72px ${family}`).then((f) => f.length > 0, () => false));
  if (faceAsked !== next) return;
  face = ready ? next : 'sistema';
  draw();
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

/** The time, the date and, during a session or a break, the minutes left, which go below. */
function clockTexts(): [string, string, string | null] {
  const now = new Date();
  const time = now.toLocaleTimeString(S.lang, { hour: '2-digit', minute: '2-digit', hour12: false });
  const state = snap?.data.state;
  const date = now.toLocaleDateString(S.lang, { weekday: 'long', day: 'numeric', month: 'long' });
  return [time, date, state && isTimed(state) ? S.screen.left(S.state[state.kind], minutesLeft(remaining(state))) : null];
}

// ---- The white points ----

let turning: { x: number; y: number } | null = null;

function place(el: HTMLElement, x: number, y: number): void {
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
}

const hasPlace = (id: string) => isWithin(id, WHOLE) || home.some((h) => h.id === id);

function points(): void {
  const cluster = selected ? clusterOf(items, selected).filter((i) => !i.kept) : [];
  around.hidden = !cluster.length || locked || dragging;
  if (!around.hidden) {
    // The piles at the bottom keep their place.
    const free = { ...view(), h: view().h - PILE / scale() };
    const [x, y] = turning ? [turning.x, turning.y] : toPixels(gripAt(cluster, touched, OFF / scale(), free));
    place(grip, x, y);
    // Its companions line up sideways, towards the side with more room.
    // Beside a letter, away from it: they would cover it.
    const away = x < toPixels(pivotOf(cluster))[0] ? -1 : 1;
    const fits = cluster[0]!.shape === 'letra' && x + away * 120 > 0 && x + away * 120 < innerWidth;
    const side = fits ? away : x > innerWidth / 2 ? -1 : 1;
    // One brought from another design has its place there: going back takes it away from here.
    const from = hasPlace(selected!) ? null : designOf(selected!);
    const back = from !== null || !isHome(items, selected!, home);
    const title = from ? S.screen.homeIn(groundName(from)) : S.screen.home;
    if (homeDot.title !== title) {
      homeDot.title = title;
      homeDot.setAttribute('aria-label', title);
    }
    homeDot.hidden = !back || turning !== null;
    keepDot.hidden = turning !== null;
    place(homeDot, x + side * 32, y);
    place(keepDot, x + side * (back ? 64 : 32), y);
    // Only the clock has letters.
    faceDot.hidden = turning !== null || !cluster.some((i) => i.shape === 'clock' || i.shape === 'letra');
    place(faceDot, x + side * (back ? 96 : 64), y);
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

const groundName = (id: string): string => (isDesign(id) ? S.screen.designs[id] : sceneTitle(id));

const turnDesigns = wheelOf($('designs'));
const turnShelf = wheelOf($('shelf'));
const allHome = $('all');
let pilesKey = '';
/** A small point on each background that just arrived, until it is touched. The first time, the wheel turns to it. */
let shownFresh = '';
function freshDots(): void {
  if (!snap) return;
  if (ground) touchedBackground(ground, snap.data);
  const fresh = newBackgrounds(snap.data);
  $('designs').querySelectorAll<HTMLElement>('[data-ground]').forEach((dot) => {
    const id = dot.dataset.ground!;
    const isNew = fresh.includes(id);
    dot.classList.toggle('new', isNew);
    dot.title = isNew ? S.gift.fresh(groundName(id)) : groundName(id);
    dot.setAttribute('aria-label', dot.title);
  });
  if (shownFresh !== fresh.join() && fresh.length) {
    $('designs').querySelector('.new')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    turnDesigns();
    // The controls may be asleep: news would pass unseen.
    wake();
  }
  shownFresh = fresh.join();
}
onFresh(freshDots);
function piles(): void {
  const open = snap ? openBackgrounds(snap.data, opensAll(snap.data)) : [];
  stage.scenesOpen(open.some((id) => !isDesign(id)));
  const dot = (attr: string, text: string, art: string) =>
    `<button type="button" class="dot" ${attr} aria-label="${text}" title="${text}">${art}</button>`;
  // Drawn only when they change, so the wheel stays where it was turned to.
  if (pilesKey !== `${ground}|${open.join()}`) {
    pilesKey = `${ground}|${open.join()}`;
    const at = $('designs').scrollLeft;
    $('designs').innerHTML = open
      .map((id) => dot(`data-ground="${id}" aria-pressed="${id === ground}"`, groundName(id), BACKGROUND_ICONS[id] ?? ''))
      .join('');
    // It turns with them, at the end.
    $('designs').append(allHome);
    $('designs').scrollLeft = at;
    $('designs').querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    turnDesigns();
  }
  freshDots();
  const seen = new Set<string>();
  const waiting = [...items.filter((i) => i.kept), ...brought(others, items)];
  $('shelf').innerHTML = waiting
    .map((i) => {
      if (seen.has(i.id)) return '';
      const cluster = clusterOf(waiting, i.id);
      cluster.forEach((c) => seen.add(c.id));
      const whole = cluster.length > 1 && i.figure === 'brujula';
      const name = S.screen.takeOut(whole ? S.screen.compass : S.screen.names[i.shape]);
      const art = whole ? '<span class="logo" style="position:relative;margin:0;font-size:14px"></span>' : figureIcon(i.shape);
      return `<button type="button" class="dot" data-kept="${i.id}" aria-label="${name}" title="${name}">${art}</button>`;
    })
    .join('');
  turnShelf();
}

let sayTimer = 0;
function say(text: string): void {
  clearTimeout(sayTimer);
  $('say').textContent = text;
  sayTimer = window.setTimeout(() => ($('say').textContent = ''), 5000);
}

/** What a person arranged, as it is now on this screen. */
function store(): void {
  if (!ground) return;
  left = { items, view: view() };
  savePoster(ground, items, left.view);
  tried('acomodar');
}

/** The figures as they go on a screen of this shape. */
function refitted(): void {
  if (left && !dragging && !turning) items = refit(left.items, home, left.view, view(), !isDesign(ground));
}

/** After any change that stays: store it and put everything in its place. */
function settle(): void {
  store();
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

/** The figure right under a point: the last touched first. */
const exactly = (p: Point): Item | null => shown().reverse().find((i) => contains(i, p)) ?? null;

/** The same, but the hollow of the whole compass also takes it. */
function under(p: Point): Item | null {
  const list = shown().reverse();
  const exact = exactly(p);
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
  // What is not a figure may be a piece of the scene.
  if (!fingers.size && !exactly(p) && stage.down(event)) return;
  if (stage.hasChosen()) stage.choose(null);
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
    const piece = pieceUnder(found, p);
    if (piece || (contains(found, p) && clusterOf(items, found.id).length > 1)) {
      setHint({ id: found.id, pull: true, ...(piece && { piece }) }, 9);
      holdTimer = window.setTimeout(() => {
        if (piece) takePiece(found.id, piece);
        else pullOff(found.id);
        const up = (piece === DATE ? 4.5 : -4.5) * found.s;
        const [dx, dy] = piece ? [-up * Math.sin(found.r), up * Math.cos(found.r)] : lean(found, 9 * found.s);
        items = move(items, selected!, dx, dy);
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
  if (stage.isBusy()) return stage.moveHand(event);
  const p = toUnits(event.clientX, event.clientY);
  if (!fingers.has(event.pointerId)) {
    const piece = !exactly(p) && stage.pieceUnder(event);
    const found = piece ? null : under(p);
    canvas.style.cursor = found || piece ? 'grab' : 'default';
    const opens = found && (clusterOf(items, found.id).length > 1 || pieceUnder(found, p) !== null);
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
  stage.up(event);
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

let rolled = 0;
canvas.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault();
    wake();
    const amount = event.deltaY || event.deltaX;
    if (!locked && stage.hasChosen()) {
      // A trackpad sends many small ones: a step every so much.
      rolled += amount;
      if (Math.abs(rolled) >= 40) {
        stage.grow(-Math.sign(rolled));
        rolled = 0;
      }
      return;
    }
    if (locked || !selected) return;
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

/** Takes away from here what was visiting from other designs, and leaves it there again. */
function giveBack(guests: readonly Item[]): void {
  const ids = new Set(guests.map((i) => i.id));
  sendHome([...ids]);
  others = loadOthers(ground);
  items = items.filter((i) => !ids.has(i.id));
}

homeDot.addEventListener('click', () => {
  if (!selected) return;
  const from = hasPlace(selected) ? null : designOf(selected);
  if (from) {
    giveBack(clusterOf(items, selected));
    selected = null;
    say(S.screen.wentHome(groundName(from)));
    return settle();
  }
  items = goHome(items, selected, home);
  // A piece of the clock is again part of what holds it.
  selected = carrierOf(items, selected);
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

faceDot.addEventListener('click', () => {
  if (!snap) return;
  void send({ type: 'saveSettings', settings: { face: nextFace(snap.data.settings.face) } }).then(accept, () => undefined);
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
  if (dot?.dataset.ground) void choose(dot.dataset.ground);
});
allHome.addEventListener('click', () => {
  giveBack(items.filter((i) => !i.kept && !hasPlace(i.id)));
  items = home.map((i) => ({ ...i }));
  selected = null;
  settle();
});
$('shelf').addEventListener('click', (event) => {
  const id = (event.target as HTMLElement).closest<HTMLElement>('[data-kept]')?.dataset.kept;
  if (!id) return;
  if (!items.some((i) => i.id === id)) items = [...items, ...clusterOf(brought(others, items), id)];
  items = toFront(keep(items, id, false), id);
  selected = id;
  touched = pivotOf(clusterOf(items, id));
  settle();
});

/** With the keyboard the clock comes apart from its end. */
function separate(id: string): void {
  const c = readClock();
  const loose = looseNow();
  const piece = c?.letters.reduceRight<string | null>((found, l) => found ?? pieceAt(id, l.path, c.letters, loose), null);
  if (!piece) return pullOff(id);
  takePiece(id, piece);
  const one = items.find((i) => i.id === piece)!;
  items = move(items, piece, 0, (piece === DATE ? 12 : -12) * one.s);
  touched = [one.x, one.y];
  say(S.screen.apart);
}

/** The same with the keyboard: Enter chooses, arrows move, + and - resize, comma and period turn, S separates. Pieces have their own (pieces.ts). */
canvas.addEventListener('keydown', (event) => {
  wake();
  if (locked) return;
  const list = shown();
  if (event.key === 'Enter') {
    // Always in the same order, whatever is on top.
    const parts = list.filter((i) => i.shape === 'letra').map((i) => i.id).sort();
    const guests = list.filter((i) => i.shape !== 'letra' && !hasPlace(i.id)).map((i) => i.id).sort();
    const figures = [...home.map((h) => h.id), ...guests, ...parts].filter((id) => list.some((i) => i.id === id && loopsOf(i).length));
    const ids = [...figures, ...stage.standing()];
    if (!ids.length) return;
    const n = (ids.indexOf(selected ?? stage.chosenName()?.id ?? '') + 1) % ids.length;
    selected = figures[n] ?? null;
    stage.choose(selected ? null : ids[n]!);
    const one = items.find((i) => i.id === selected);
    if (one) touched = [one.x, one.y];
    say(one ? S.screen.names[one.shape] : (stage.chosenName()?.name ?? ''));
  } else if (event.key === 'Escape') {
    selected = null;
    stage.drop();
    stage.choose(null);
  } else if (stage.key(event.key)) {
    event.preventDefault();
    return;
  }
  else if (!selected) return;
  else {
    const step = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[event.key];
    if (step) {
      items = move(items, selected, step[0]!, step[1]!);
      touched = [touched[0] + step[0]!, touched[1] + step[1]!];
    } else if (event.key === '+' || event.key === '-') items = reshape(items, selected, event.key === '+' ? 1.08 : 1 / 1.08, 0);
    else if (event.key === ',' || event.key === '.') items = reshape(items, selected, 1, event.key === '.' ? 0.08 : -0.08);
    else if (event.key.toLowerCase() === 's') separate(selected);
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
      return ['', pill('start', goText(s))];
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
        `<div class="card stack fade">${arrival(s, state.startedAt)}${medalNote(s.data)}
          <p class="small muted"><span data-left>${leftLine(state)}</span></p></div>`,
        pill('refocus', S.break.back),
      ];
  }
}

/** Draws the session only when it changes. A hidden page waits, so nobody misses the piece arriving. */
function session(): void {
  if (!snap || document.hidden) return;
  const { state } = snap.data;
  const key = [state.kind, isTimed(state) ? state.startedAt : 0, leaving, greeted, goText(snap), Object.keys(snap.data.medals).length].join();
  if (key === sessionKey) return;
  sessionKey = key;
  const box = $('session');
  const hadFocus = box.contains(document.activeElement) && !(document.activeElement as HTMLElement).closest('#sound, #palette, #full, #settings');
  box.dataset.state = state.kind;
  // Focusing, only what accompanies: the way out is right beside.
  $('settings').hidden = state.kind === 'focus';
  [$('panel').innerHTML, $('main').innerHTML] = sessionView(snap);
  if (state.kind === 'break') markSeen(BREAK_PLACE, state.startedAt);
  if (hadFocus || leaving) box.querySelector<HTMLElement>('.primary, .pill')?.focus();
}

function accept(next: Snapshot | null): void {
  if (!next) return;
  const before = snap?.data;
  // Another collection altogether (development): the page begins again with it.
  if (before && before.trial !== next.data.trial) return location.reload();
  if (next.data.trial) shelfOfTrial(next.data.trial);
  const { state } = next.data;
  snap = next;
  // The session ended, however it did: the browser comes back.
  if (before?.state.kind === 'focus' && state.kind !== 'focus') void leaveFull();
  if (state.kind !== 'focus') leaving = false;
  else medalsTold();
  if (state.kind !== 'break') greeted = true;
  else if (before?.state.kind !== 'break' || before.state.startedAt !== state.startedAt) greeted = false;
  const lock = state.kind === 'focus' || state.kind === 'waiting';
  if (lock && !locked) {
    // Whatever was in hand stays where it was.
    if (dragging || turning) store();
    clearTimeout(holdTimer);
    fingers.clear();
    dragging = false;
    turning = turn = null;
    selected = null;
    opened = goal = 0;
    hint = null;
    canvas.style.cursor = '';
    $('say').textContent = '';
  }
  locked = lock;
  const active = backgroundToShow(next.data).id;
  if (active !== ground && !choosing) show(active);
  tracks.update(next);
  medals.update(next.data.medals);
  stage.update(next.data.pieces, locked);
  document.body.classList.toggle('locked', locked);
  draw();
  piles();
  points();
  session();
  progress();
  // Outside the break there is no card: it is only said.
  if (before && state.kind === 'idle' && !document.hidden) {
    const news = medalWords(next.data);
    if (news) say(news);
  }
  sound(next);
  paletteDot(next);
  const { palette, tone, face: letter } = next.data.settings;
  void wear(letter);
  const letters = S.face.change(S.face.names[letter]);
  faceDot.title = letters;
  faceDot.setAttribute('aria-label', letters);
  if (!before) return;
  if (before.settings.face !== letter) return say(S.face.chosen(S.face.names[letter]));
  if (isDesign(ground)) {
    if (before.settings.palette !== palette) say(S.palette.chosen(S.palette.names[palette]));
  } else if (before.settings.palette !== palette || before.settings.tone !== tone) say(S.palette.chosenOne(S.palette.tones[palette][tone]));
}

/** The bar lives in the collection. A gift is shown over whatever there is, but never takes something out of the hand. */
function progress(): void {
  if (snap && !dragging && !turning && !stage.isBusy()) showProgress(snap, stage.isOpen() ? $('gift-bar') : null);
}
onCollection(() => stage.openCollection());

bindActions($('session'), {
  onSnapshot: accept,
  onLocal: (action) => {
    if (action === 'leave') leaving = true;
    if (action === 'stay') leaving = false;
    session();
  },
  onArrival: () => stage.meet(),
  onMedals: () => stage.openCollection('medallas'),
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
}

const colours = $<HTMLButtonElement>('palette');
/** Over a design it goes pair by pair; over a scene, colour by colour. */
function paletteDot({ data: { settings } }: Snapshot): void {
  const { palette, tone } = settings;
  const pairs = isDesign(ground);
  const text = pairs ? S.palette.change(S.palette.names[palette]) : S.palette.changeOne(S.palette.tones[palette][tone]);
  const next = pairs ? { palette: nextPalette(palette), tone: '' } : nextColour(palette, tone);
  colours.innerHTML = pairs ? HALVES : ONE(tone);
  colours.dataset.value = next.palette;
  colours.dataset.tone = next.tone;
  colours.setAttribute('aria-label', text);
  colours.title = text;
}

// CSS does not reach the canvas.
onPalette(draw);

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
document.addEventListener('fullscreenchange', () => {
  fullDot();
  if (isFull()) tried('completa');
});
document.addEventListener('visibilitychange', session);
document.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() === 'f' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.repeat) toggleFull();
});

// ---- Life of the page ----

let quietTimer = 0;
/** Controls show while someone is here; after a moment only the picture stays. */
function wake(): void {
  document.body.classList.remove('quiet');
  clearTimeout(quietTimer);
  quietTimer = window.setTimeout(() => {
    if (!dragging && !turning && !stage.isBusy() && !stage.isOpen()) document.body.classList.add('quiet');
  }, QUIET_MS);
}
addEventListener('pointermove', wake);
addEventListener('keydown', wake);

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
  others = loadOthers(ground);
  left = { items, view: loadView(ground) ?? view() };
  refitted();
  stage.show(sceneIndex(ground), snap?.data.pieces ?? []);
  canvas.setAttribute('aria-label', isDesign(ground) ? S.screen.label : S.screen.labelScene);
  selected = null;
  $('say').textContent = '';
  if (snap) paletteDot(snap);
  draw();
  piles();
  points();
}

let lines = '';
function tick(): void {
  const next = clockTexts().join();
  if (next !== lines) {
    lines = next;
    draw();
  }
  const state = snap?.data.state;
  if (!state) return;
  tickTimers($('session'), state);
  progress();
  if (isTimed(state) && remaining(state) <= 0) void refresh();
}

async function refresh(): Promise<void> {
  accept(await send({ type: 'getSnapshot' }));
}

grip.setAttribute('aria-label', S.screen.grip);
namePage(S.screen.open);
grip.title = S.screen.grip;
homeDot.innerHTML = BACK;
homeDot.setAttribute('aria-label', S.screen.home);
homeDot.title = S.screen.home;
allHome.innerHTML = BACK;
allHome.title = S.screen.allHome;
allHome.setAttribute('aria-label', S.screen.allHome);
faceDot.innerHTML = LETTER;
keepDot.innerHTML = BOOK;
keepDot.setAttribute('aria-label', S.screen.keep);
keepDot.title = S.screen.keep;

addEventListener('resize', () => {
  refitted();
  if (selected) touched = pivotOf(clusterOf(items, selected));
  draw();
  points();
});
chrome.storage.onChanged.addListener(() => void refresh());
setInterval(tick, 1000);
tracks.setup({ snapshot: accept, say });
stage.setup({
  snapshot: accept,
  say,
  refresh: () => void refresh(),
  // One thing in hand at a time: a piece of the scene or a figure.
  chosen: () => {
    selected = null;
    draw();
    points();
  },
});
fullDot();
wake();
keepCompany();
void refresh().then(() => {
  tried('pantalla');
  // Settings and the popup lead here: to the collection, or to who just arrived. Only the first time, not on reload.
  const to = location.hash;
  if (to) history.replaceState(null, '', location.pathname);
  if (to === '#coleccion') stage.openCollection();
  else if (to === '#medallas') stage.openCollection('medallas');
  else if (to === '#llegada') stage.meet();
  else if (snap?.data.state.kind === 'idle') say(stage.arrivedHere() || medalWords(snap.data) || (isDesign(ground) ? S.screen.invite : S.screen.inviteScene));
});
