/**
 * The two-colour screen: a few big figures (bands that never end, discs, arcs, rays), the clock and the compass,
 * which each person moves, turns, resizes and takes apart. Pure geometry and rules; `screen/` draws it.
 * Units: the centre of the screen is (0, 0) and at least 1400 x 1000 are always seen, so a composition fits any screen.
 */

import { CLOCK, holderOf, isPart } from './clock.js';

export type DesignId = 'franjas' | 'circulos' | 'arcos' | 'rayos';
export type Shape = 'band' | 'disc' | 'ring150' | 'ring100' | 'ring50' | 'ray' | 'clock' | 'letra' | 'aro' | 'norte' | 'sur';
export type Point = readonly [number, number];

export interface Item {
  id: string;
  /** Pieces of the same figure (the compass, a set of arcs) share it. */
  figure: string;
  shape: Shape;
  /** Its own centre. */
  x: number;
  y: number;
  /** Turn, in radians. */
  r: number;
  s: number;
  /** Still attached to the other tied pieces of its figure. */
  tied: boolean;
  /** Put away: waits as a small circle at the side. */
  kept: boolean;
  /** Of the clock taken apart: the boxes of what it holds now, around its centre. Measured when drawn, never stored. */
  boxes?: readonly Box[];
}
/** Left, top, right, bottom. */
export type Box = readonly [number, number, number, number];

/** All of them come with Compaz, open from the first day. */
export const DESIGNS: readonly DesignId[] = ['franjas', 'circulos', 'arcos', 'rayos'];
export const isDesign = (id: unknown): id is DesignId => DESIGNS.some((d) => d === id);

/** Longer than any screen, even turned: bands and rays always cross it from side to side. */
const FAR = 20000;
const LIMITS: Record<Shape, readonly [number, number]> = {
  band: [0.4, 14],
  disc: [0.5, 9],
  ring150: [0.6, 9],
  ring100: [0.6, 9],
  ring50: [0.6, 9],
  ray: [0.2, 6],
  clock: [1, 5.5],
  letra: [1, 14],
  aro: [0.8, 12],
  norte: [0.8, 12],
  sur: [0.8, 12],
};
/** Where the centre of each compass piece is, seen from the centre of the whole compass. */
const CENTRE: Partial<Record<Shape, Point>> = { norte: [15.3, -15.3], sur: [-8.7, 8.7] };
/** Which way each piece leans out of its figure when it is inviting to be taken. */
const LEAN: Partial<Record<Shape, Point>> = {
  aro: [-0.6, 0.7],
  norte: [0.8, -0.8],
  sur: [-0.8, 0.8],
  ring150: [0, 0],
  ring100: [0.7, -0.7],
  ring50: [-0.7, -0.7],
};

const turn = (x: number, y: number, r: number): Point => [
  x * Math.cos(r) - y * Math.sin(r),
  x * Math.sin(r) + y * Math.cos(r),
];

function arc(radius: number, from: number, to: number): Point[] {
  const steps = Math.max(2, Math.ceil((Math.abs(to - from) / (Math.PI * 2)) * 180));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / steps;
    return [radius * Math.cos(a), radius * Math.sin(a)] as const;
  });
}
const circle = (radius: number) => arc(radius, 0, Math.PI * 2).slice(0, -1);
const about = (shape: Shape, points: readonly Point[]): Point[] => {
  const [cx, cy] = CENTRE[shape] ?? [0, 0];
  return points.map(([x, y]) => [x - cx, y - cy] as const);
};
const GAP_FROM = -0.255;
const GAP_TO = -1.31 + Math.PI * 2;
const OUTLINES: Record<Exclude<Shape, 'band' | 'ray'>, Point[][]> = {
  disc: [circle(120)],
  ring150: [circle(150), circle(124)],
  ring100: [circle(100), circle(74)],
  ring50: [circle(50), circle(24)],
  letra: [],
  clock: [[[-108, -52], [108, -52], [108, 52], [-108, 52]]],
  aro: [[...arc(52.5, GAP_FROM, GAP_TO), ...arc(39.5, GAP_TO, GAP_FROM)]],
  // A thin gap between the two halves of the needle tells that they are two pieces.
  norte: [about('norte', [[46, -46], [10.7, 8.3], [-8.3, -10.7]])],
  sur: [about('sur', [[-26, 26], [-10.7, -8.3], [8.3, 10.7]])],
};

/** The outline of a figure around its own centre, already at its size but not turned nor moved. */
function localLoops(item: Item): Point[][] {
  if (item.shape === 'band') {
    const h = 45 * item.s;
    return [[[-FAR, -h], [FAR, -h], [FAR, h], [-FAR, h]]];
  }
  if (item.shape === 'ray') {
    // It starts at a point and opens forever: its size is how wide it opens.
    const h = FAR * 0.22 * item.s;
    return [[[0, 0], [FAR, -h], [FAR, h]]];
  }
  const outline = item.boxes?.map(([l, t, r, b]): Point[] => [[l, t], [r, t], [r, b], [l, b]]) ?? OUTLINES[item.shape];
  return outline.map((loop) => loop.map(([x, y]) => [x * item.s, y * item.s] as const));
}

/** The outline of a figure on the screen. */
export function loopsOf(item: Item): Point[][] {
  return localLoops(item).map((loop) =>
    loop.map(([x, y]) => {
      const [tx, ty] = turn(x, y, item.r);
      return [item.x + tx, item.y + ty] as const;
    }),
  );
}

export function contains(item: Item, [px, py]: Point): boolean {
  let inside = false;
  for (const loop of loopsOf(item)) {
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const [ax, ay] = loop[i]!;
      const [bx, by] = loop[j]!;
      if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) inside = !inside;
    }
  }
  return inside;
}

// ---- Compositions ----

const item = (id: string, figure: string, shape: Shape, x: number, y: number, r: number, s: number, tied = false): Item => ({
  id, figure, shape, x, y, r, s, tied, kept: false,
});

function compass(x: number, y: number, r: number, s: number): Item[] {
  return (['aro', 'norte', 'sur'] as const).map((shape) => {
    const [cx, cy] = CENTRE[shape] ?? [0, 0];
    const [dx, dy] = turn(cx * s, cy * s, r);
    return item(shape, 'brujula', shape, x + dx, y + dy, r, s, true);
  });
}
const arcs = (n: number, x: number, y: number, s: number): Item[] =>
  (['ring150', 'ring100', 'ring50'] as const).map((shape) => item(`arco${n}-${shape}`, `arco${n}`, shape, x, y, 0, s, true));

/**
 * How its creator thought each design: where everything starts and where it goes back to. Always the clock on the
 * left, the figures in the middle and the compass on the right, touching in one or two places, only to show the negative.
 * Over a scene (any other id) there are only the clock and a smaller compass, in the sky, off the characters.
 */
export function homeOf(design: string): Item[] {
  const clock = (y: number) => item('hora', 'hora', 'clock', -440, y, 0, 2.1);
  const up = -Math.PI / 2;
  const down = Math.PI / 2;
  switch (design) {
    case 'franjas': // Almost upright, one wide and one thin.
      return [
        item('franja1', 'franja1', 'band', 110, 0, down + 0.14, 2.2),
        item('franja2', 'franja2', 'band', -95, 0, down + 0.14, 0.7),
        clock(-120),
        ...compass(390, -40, 0.35, 5),
      ];
    case 'circulos': // A big one below and a small one above, each touching the compass, which is a circle too.
      return [
        item('circulo1', 'circulo1', 'disc', 60, 270, 0, 2.2),
        item('circulo2', 'circulo2', 'disc', 140, -300, 0, 1.05),
        clock(-120),
        ...compass(390, -40, 0.35, 5),
      ];
    case 'arcos': // The compass between a big group and a small one.
      return [...arcs(1, 660, 450, 2.6), ...arcs(2, -20, -350, 1.5), clock(80), ...compass(230, 20, 0.35, 5)];
    case 'rayos': // One opens downwards and the other upwards, without touching.
      return [
        item('rayo1', 'rayo1', 'ray', -60, -330, down + 0.08, 0.6),
        item('rayo2', 'rayo2', 'ray', 130, 400, up + 0.08, 0.68),
        clock(-120),
        ...compass(390, -40, 0.35, 5),
      ];
    default:
      return [item('hora', 'hora', 'clock', -440, -330, 0, 2.1), ...compass(560, -340, 0.35, 2.2)];
  }
}

/**
 * Only the figures of the designs travel to other backgrounds: the clock, its letters and the compass are already in
 * all of them, and the one that is there stays. Each one can be once in every background, like the pieces of the scenes.
 */
const TRAVELLERS: ReadonlyMap<string, Item> = new Map(
  DESIGNS.flatMap(homeOf).flatMap((i) => (i.shape === 'clock' || i.figure === 'brujula' ? [] : [[i.id, i] as const])),
);
/** What was put away in other backgrounds, to take it out in one that has none of it yet. */
export function brought(others: readonly (readonly Item[])[], here: readonly Item[]): Item[] {
  const taken = new Set(here.map((i) => i.id));
  return others.flat().filter((i) => i.kept && TRAVELLERS.has(i.id) && !taken.has(i.id) && taken.add(i.id));
}

/** The design a figure belongs to; none for the clock and the compass, that are in every background. */
export const designOf = (id: string): string | null =>
  TRAVELLERS.has(id) ? (DESIGNS.find((d) => homeOf(d).some((i) => i.id === id)) ?? null) : null;

// ---- What moves together ----

/** The piece and whatever is still attached to it. */
export function clusterOf(items: readonly Item[], id: string): Item[] {
  const one = items.find((i) => i.id === id);
  if (!one) return [];
  return one.tied ? items.filter((i) => i.figure === one.figure && i.tied) : [one];
}

const update = (items: readonly Item[], ids: ReadonlySet<string>, change: (i: Item) => Item): Item[] =>
  items.map((i) => (ids.has(i.id) ? change(i) : i));
const idsOf = (items: readonly Item[]) => new Set(items.map((i) => i.id));

/** The point a cluster turns around: the centre of its whole figure, or its own when it is alone. */
export function pivotOf(cluster: readonly Item[]): Point {
  const one = cluster[0]!;
  if (cluster.length === 1) return [one.x, one.y];
  const [cx, cy] = CENTRE[one.shape] ?? [0, 0];
  const [dx, dy] = turn(cx * one.s, cy * one.s, one.r);
  return [one.x - dx, one.y - dy];
}

export function move(items: readonly Item[], id: string, dx: number, dy: number): Item[] {
  return update(items, idsOf(clusterOf(items, id)), (i) => ({ ...i, x: i.x + dx, y: i.y + dy }));
}

/** Turns by `angle` and resizes by `factor` (within limits) around the cluster's pivot. */
export function reshape(items: readonly Item[], id: string, factor: number, angle: number): Item[] {
  const cluster = clusterOf(items, id);
  if (!cluster.length) return [...items];
  let k = factor;
  for (const { shape, s } of cluster) k = Math.min(LIMITS[shape][1] / s, Math.max(LIMITS[shape][0] / s, k));
  const [px, py] = pivotOf(cluster);
  return update(items, idsOf(cluster), (i) => {
    const [dx, dy] = turn((i.x - px) * k, (i.y - py) * k, angle);
    return { ...i, x: px + dx, y: py + dy, r: i.r + angle, s: i.s * k };
  });
}

/** The touched figure goes last: drawn, and above all found, before the others. */
export function toFront(items: readonly Item[], id: string): Item[] {
  const ids = idsOf(clusterOf(items, id));
  return [...items.filter((i) => !ids.has(i.id)), ...items.filter((i) => ids.has(i.id))];
}

/** Takes one piece off its figure. The others stay attached to each other. */
export function detach(items: readonly Item[], id: string): Item[] {
  const cluster = clusterOf(items, id);
  if (cluster.length < 2) return [...items];
  const alone = cluster.length === 2 ? idsOf(cluster) : new Set([id]);
  return update(items, alone, (i) => ({ ...i, tied: false }));
}

/** How far a piece leans out of its figure, for a hint of `amount`. */
export function lean(i: Item, amount: number): Point {
  const [x, y] = LEAN[i.shape] ?? [0, 0];
  return turn(x * amount, y * amount, i.r);
}

/** How far apart two places are; along a band there is no difference. */
const apart = (a: Item, b: Item) =>
  a.shape === 'band'
    ? Math.abs((a.x - b.x) * Math.sin(b.r) - (a.y - b.y) * Math.cos(b.r))
    : Math.hypot(a.x - b.x, a.y - b.y);
const near = (a: Item, b: Item) =>
  apart(a, b) < 0.5 && Math.abs(a.s - b.s) < 0.001 && Math.abs(a.r - b.r) < 0.001;
export const isHome = (items: readonly Item[], id: string, home: readonly Item[]): boolean =>
  clusterOf(items, id).every((i) => {
    const start = home.find((h) => h.id === i.id);
    return start !== undefined && near(i, start);
  });

/** Whether a person arranged it: something is out of its place, put away or taken apart. */
export const isOwn = (items: readonly Item[], home: readonly Item[]): boolean =>
  items.some((i) => i.kept || !isHome(items, i.id, home));

// ---- The clock, taken apart (core/clock.ts) ----

const looseOf = (items: readonly Item[]) => new Set(items.map((i) => i.id));

/** Takes a piece of the clock off the part that holds it. `centre` is where its centre is, seen from that part's. */
export function takeOff(items: readonly Item[], from: string, piece: string, [cx, cy]: Point): Item[] {
  const one = items.find((i) => i.id === from);
  if (!one || !isPart(piece) || items.some((i) => i.id === piece)) return [...items];
  const [dx, dy] = turn(cx * one.s, cy * one.s, one.r);
  return [...items, item(piece, piece, 'letra', one.x + dx, one.y + dy, one.r, one.s)];
}

/** A loose piece goes back into the part it came from, wherever that is now, even if it was put away. */
function joinBack(items: readonly Item[], id: string): Item[] {
  const rest = items.filter((i) => i.id !== id);
  const holder = holderOf(id, looseOf(rest));
  return update(rest, new Set([holder]), (i) => ({ ...i, kept: false }));
}
/** Who carries it now: itself, or the part it went back into. */
export const carrierOf = (items: readonly Item[], id: string): string =>
  id === CLOCK || isPart(id) ? holderOf(id, looseOf(items)) : id;

/** Sends a piece (with what is attached to it) back to where it started; pieces of a figure that meet there join again. */
export function goHome(items: readonly Item[], id: string, home: readonly Item[]): Item[] {
  if (isPart(id)) return joinBack(items, id);
  const back = idsOf(clusterOf(items, id));
  const figure = items.find((i) => i.id === id)?.figure;
  const start = (i: Item) => home.find((h) => h.id === i.id)!;
  const moved = update(items, back, (i) => ({ ...start(i), tied: i.tied, kept: i.kept }));
  const there = moved.filter((i) => i.figure === figure && start(i).tied && !i.kept && near(i, start(i)));
  return there.length > 1 ? update(moved, idsOf(there), (i) => ({ ...i, tied: true })) : moved;
}

/** Puts a piece away, or takes it out again where it was. What was attached goes with it. */
export function keep(items: readonly Item[], id: string, kept: boolean): Item[] {
  return update(items, idsOf(clusterOf(items, id)), (i) => ({ ...i, kept }));
}

/** Brings what got lost beyond the edges to the middle of the screen. */
export function toCentre(items: readonly Item[], id: string): Item[] {
  const cluster = clusterOf(items, id);
  if (!cluster.length) return [...items];
  const [x, y] = pivotOf(cluster);
  return move(items, id, -x, -y);
}

// ---- The white point ----

/** Half the width and half the height of what is seen. */
export interface View {
  w: number;
  h: number;
}
const inView = ([x, y]: Point, v: View, margin: number) => Math.abs(x) <= v.w - margin && Math.abs(y) <= v.h - margin;

/** The outline cut in short steps, each with the direction that leaves the figure. */
function edge(cluster: readonly Item[], v: View): { at: Point; out: Point }[] {
  const found: { at: Point; out: Point }[] = [];
  const reach = Math.hypot(v.w, v.h) * 1.2;
  for (const i of cluster) {
    for (const loop of loopsOf(i)) {
      loop.forEach(([ax, ay], n) => {
        const [bx, by] = loop[(n + 1) % loop.length]!;
        const length = Math.hypot(bx - ax, by - ay);
        if (!length) return;
        const [ux, uy] = [(bx - ax) / length, (by - ay) / length];
        // Endless edges: only the stretch close to the screen.
        const middle = -(ax * ux + ay * uy);
        const from = Math.max(0, middle - reach);
        const to = Math.min(length, middle + reach);
        const steps = Math.max(1, Math.ceil((to - from) / 12));
        for (let k = 0; k <= steps && to >= from; k++) {
          const d = from + ((to - from) * k) / steps;
          const at: Point = [ax + ux * d, ay + uy * d];
          const side = contains(i, [at[0] - uy, at[1] + ux]) ? -1 : 1;
          found.push({ at, out: [-uy * side, ux * side] });
        }
      });
    }
  }
  return found;
}

/**
 * Where the white point goes: beside the spot of the outline closest to `to` (where the figure was taken), `off`
 * away from it and always inside the screen. When no edge is in sight, at `to` itself, brought inside.
 */
export function gripAt(cluster: readonly Item[], to: Point, off: number, v: View): Point {
  let best: Point | null = null;
  let least = Infinity;
  for (const { at, out } of edge(cluster, v)) {
    const p: Point = [at[0] + out[0] * off, at[1] + out[1] * off];
    const d = Math.hypot(at[0] - to[0], at[1] - to[1]);
    if (d < least && inView(p, v, off)) [best, least] = [p, d];
  }
  const clamp = (n: number, max: number) => Math.min(max - off, Math.max(off - max, n));
  return best ?? [clamp(to[0], v.w), clamp(to[1], v.h)];
}

/** A band looks the same all along, so it turns around the point where it was taken. */
export function holdAt(items: readonly Item[], id: string, [px, py]: Point): Item[] {
  return items.map((i) => {
    if (i.id !== id || i.shape !== 'band') return i;
    const along = (px - i.x) * Math.cos(i.r) + (py - i.y) * Math.sin(i.r);
    return { ...i, x: i.x + along * Math.cos(i.r), y: i.y + along * Math.sin(i.r) };
  });
}

/** Whether enough of it is seen to take it back; `margin` is what does not count at the edges. */
export function isSeen(cluster: readonly Item[], v: View, margin: number): boolean {
  // A letter that today's date does not have is not lost: it will be back.
  if (!cluster.some((i) => loopsOf(i).length)) return true;
  if (edge(cluster, v).some(({ at }) => inView(at, v, margin))) return true;
  return cluster.some((i) => contains(i, [0, 0]));
}

/**
 * The same composition on a screen of another shape. What a person left in sight stays so: over a scene
 * (`loose`) at the same distance from the edges in proportion, so a corner is still that corner; in a design, where
 * figures touch each other, only what would be cut comes in. What is at home, or beyond the edges on purpose, does not move.
 */
export function refit(items: readonly Item[], home: readonly Item[], from: View, to: View, loose: boolean): Item[] {
  let out = [...items];
  const done = new Set<string>();
  for (const { id } of items) {
    if (done.has(id)) continue;
    const cluster = clusterOf(items, id);
    cluster.forEach((i) => done.add(i.id));
    if (cluster.some((i) => i.shape === 'band' || i.shape === 'ray') || isHome(items, id, home)) continue;
    const points = cluster.flatMap(loopsOf).flat();
    if (!points.length) continue;
    const span = (n: 0 | 1) => {
      const all = points.map((p) => p[n]);
      const [low, high] = [Math.min(...all), Math.max(...all)];
      return { at: (low + high) / 2, half: (high - low) / 2 };
    };
    const [x, y] = [span(0), span(1)];
    if (Math.abs(x.at) >= from.w || Math.abs(y.at) >= from.h) continue;
    // What already went over the edge a little keeps doing it, by the same amount.
    x.half = Math.min(x.half, from.w - Math.abs(x.at));
    y.half = Math.min(y.half, from.h - Math.abs(y.at));
    if (!loose && Math.abs(x.at) + x.half <= to.w && Math.abs(y.at) + y.half <= to.h) continue;
    const shift = ({ at, half }: { at: number; half: number }, a: number, b: number) =>
      a - half > 1 ? at * (Math.max(0, b - half) / (a - half)) - at : 0;
    out = move(out, id, shift(x, from.w, to.w), shift(y, from.h, to.h));
  }
  return out;
}

// ---- Saving ----

/** What is stored of one design: only what can change, in drawing order. */
export type Saved = Pick<Item, 'id' | 'x' | 'y' | 'r' | 's' | 'tied' | 'kept'>[];

export const toSaved = (items: readonly Item[]): Saved =>
  items.map(({ id, x, y, r, s, tied, kept }) => ({ id, x, y, r, s, tied, kept }));

/** Reads a stored composition; anything missing or broken goes back to where it started. */
export function fromSaved(raw: unknown, home: readonly Item[]): Item[] {
  const rows = (Array.isArray(raw) ? raw : []).filter((v): v is Partial<Item> => typeof v === 'object' && v !== null);
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < FAR;
  const order = new Map<string, number>();
  // Figures brought from another design come after its own.
  const guests = [...TRAVELLERS.values()].filter((t) => rows.some((v) => v.id === t.id) && !home.some((h) => h.id === t.id));
  const items = [...home, ...guests].flatMap((h) => {
    const at = rows.findIndex((v) => v.id === h.id);
    const v = rows[at];
    if (!v || !ok(v.x) || !ok(v.y) || !ok(v.r) || !ok(v.s)) return guests.includes(h) ? [] : [h];
    order.set(h.id, at);
    const [low, high] = LIMITS[h.shape];
    const s = Math.min(high, Math.max(low, v.s));
    return [{ ...h, x: v.x, y: v.y, r: v.r, s, tied: h.tied && v.tied === true, kept: v.kept === true }];
  });
  if (home.some((h) => h.id === CLOCK)) {
    rows.forEach((v, at) => {
      if (!isPart(v.id) || order.has(v.id) || !ok(v.x) || !ok(v.y) || !ok(v.r) || !ok(v.s)) return;
      order.set(v.id, at);
      const [low, high] = LIMITS.letra;
      items.push({ ...item(v.id, v.id, 'letra', v.x, v.y, v.r, Math.min(high, Math.max(low, v.s))), kept: v.kept === true });
    });
  }
  return items.sort((a, b) => (order.get(a.id) ?? -1) - (order.get(b.id) ?? -1));
}
