import { awardPiece, DEV_PREFIX, openScenes } from './board.js';
import { DEFAULT_SITES } from './config.js';
import { trackSlots, type TrackId } from './music.js';
import { sceneData, sceneIndex, SCENES } from './scenes.js';
import type { AppData, Piece, PieceKind, Progress } from './types.js';

/**
 * The bar and its gifts. It fills with things tried for the first time, new sites and completed sessions; when it is
 * full, a gift: a background, if one is still closed, and three pieces. Then it starts again.
 *
 * Nothing is counted down or stored as a total: the points come from what only grows (what was tried, the pieces the
 * sessions brought), so the bar never goes back and two devices can join theirs without giving anything twice.
 * Pure, like the rest of core/.
 */

export const GIFT = { size: 100, pieces: 3 } as const;
/** What each thing adds. The first times weigh, and so does each session. */
export const POINTS = { first: 10, site: 5, session: 25, step: 5 } as const;

/** What pages tell the background that was used; the rest is noticed in what changes. */
export const TRIED = ['pantalla', 'coleccion', 'completa', 'acomodar'] as const;
export type Tried = (typeof TRIED)[number];

/** A site is remembered by a short mark, not by its name: taking it off the list should also forget it. */
function markOf(site: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < site.length; i++) h = Math.imul(h ^ site.charCodeAt(i), 0x01000193);
  return `s:${(h >>> 0).toString(36)}`;
}
const pointsFor = (key: string): number =>
  key.startsWith('s:') ? POINTS.site : key.startsWith('t:') ? POINTS.step : POINTS.first;

export const emptyProgress = (): Progress => ({ since: 0, done: [], given: 0, scenes: {} });

/** Pieces of a gift say which one in their id, the same on every device. */
const giftId = (n: number, i: number) => `g${n}-${i}`;
export const isGiftPiece = (p: Pick<Piece, 'id'>): boolean => /^g\d+-/.test(p.id);
const isSession = (p: Piece) => !p.id.startsWith(DEV_PREFIX) && !isGiftPiece(p);

/** For data from before the bar: it starts today, and the backgrounds that were open stay open. */
export function progressFrom(pieces: readonly Piece[]): Progress {
  const mine = pieces.filter(isSession);
  const scenes = SCENES.flatMap((s, i) => (i > 0 && mine.length >= s.unlock ? [[s.id, 0]] : []));
  return { ...emptyProgress(), since: Math.max(0, ...mine.map((p) => p.earnedAt)), scenes: Object.fromEntries(scenes) };
}

const count = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/** Validates what was stored or came from another device. Null when there is nothing. */
export function normalizeProgress(raw: unknown): Progress | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { since, done, given, scenes } = raw as Record<string, unknown>;
  const opened = typeof scenes === 'object' && scenes !== null ? Object.entries(scenes) : [];
  return {
    since: count(since),
    done: [...new Set(Array.isArray(done) ? done.filter((k): k is string => typeof k === 'string' && k.length <= 40) : [])].sort(),
    given: count(given),
    scenes: Object.fromEntries(opened.filter(([id]) => sceneIndex(id) > 0).map(([id, n]) => [id, count(n)] as const).sort()),
  };
}

/**
 * When the bar started for two devices: the first of their dates. One that began from nothing (0 or 1) takes the
 * date of the other, so sessions from before the bar are never paid all at once.
 */
const startOf = (a: number, b: number): number => (Math.min(a, b) > 1 ? Math.min(a, b) : Math.max(a, b));

/** Joins what two devices have. */
export function joinProgress(a: Progress, b: Progress): Progress {
  const scenes = { ...a.scenes };
  for (const [id, n] of Object.entries(b.scenes)) scenes[id] = Math.min(n, scenes[id] ?? n);
  return normalizeProgress({
    since: startOf(a.since, b.since),
    done: [...a.done, ...b.done],
    given: Math.max(a.given, b.given),
    scenes,
  })!;
}

/** Whether `a` has something that `b` lacks. */
export function progressHasNews(a: Progress, b: Progress | null): boolean {
  const other = b ?? emptyProgress();
  return a.given > other.given || a.done.some((k) => !other.done.includes(k)) || Object.keys(a.scenes).some((id) => !(id in other.scenes));
}

type Data = Pick<AppData, 'pieces' | 'progress'>;

/** Everything added so far, gifts already given included. */
export function pointsOf({ pieces, progress }: Data): number {
  const sessions = pieces.filter((p) => isSession(p) && p.earnedAt > progress.since).length;
  return progress.done.reduce((sum, key) => sum + pointsFor(key), sessions * POINTS.session);
}

function add(data: AppData, keys: readonly string[]): AppData {
  const fresh = [...new Set(keys)].filter((k) => !data.progress.done.includes(k));
  if (!fresh.length) return data;
  return { ...data, progress: { ...data.progress, done: [...data.progress.done, ...fresh].sort() } };
}

export const noteTried = (data: AppData, what: unknown): AppData =>
  TRIED.some((t) => t === what) ? add(data, [what as Tried]) : data;

/** What a person just changed, seen by comparing: each thing adds once, however many times it is used later. */
export function noteChanges(before: AppData, after: AppData): AppData {
  const [a, b] = [before.settings, after.settings];
  const keys: string[] = [];
  if (b.dailyMinutes > 0 && b.dailyMinutes !== a.dailyMinutes) keys.push('tiempo');
  if (b.background !== a.background) keys.push(`fondo:${b.background}`);
  if (b.profile !== a.profile) keys.push('sesion');
  if (b.palette !== a.palette || b.tone !== a.tone) keys.push('color');
  if (b.strictMode && !a.strictMode) keys.push('estricto');
  if (b.musicOn && !a.musicOn) keys.push('musica');
  if (b.music !== a.music) keys.push('pista');
  if (before.pieces !== after.pieces) keys.push('acomodar');
  for (const site of b.blockedSites) if (!a.blockedSites.includes(site) && !DEFAULT_SITES.includes(site)) keys.push(markOf(site));
  return add(after, keys);
}

/** Gives the gifts that are ready. Never in the middle of a session: they wait for the break. */
export function giveGifts(data: AppData, now: number): AppData {
  let next = data;
  // From the first thing on, this collection has started: joining an older device no longer moves its date.
  if (!next.progress.since && (next.progress.done.length || next.pieces.some(isSession))) {
    next = { ...next, progress: { ...next.progress, since: 1 } };
  }
  if (data.state.kind === 'focus' || data.state.kind === 'waiting') return next;
  while (pointsOf(next) >= (next.progress.given + 1) * GIFT.size) next = give(next, now);
  return next;
}

function give(data: AppData, now: number): AppData {
  const n = data.progress.given + 1;
  const open = openScenes(data);
  const closed = SCENES.findIndex((_, i) => !open.includes(i));
  let { pieces } = data;
  for (let i = 0; i < GIFT.pieces; i++) {
    const before = pieces.length;
    const more = awardPiece(pieces, now + n * 10 + i);
    if (more.length === before) break;
    const { kind, earnedAt } = more[more.length - 1]!;
    // They wait in the collection: where they go is for the person to choose.
    pieces = [...pieces, { id: giftId(n, i), kind, earnedAt, spots: [] }];
  }
  const scenes = closed > 0 ? { ...data.progress.scenes, [sceneData(closed).id]: n } : data.progress.scenes;
  return { ...data, pieces, progress: { ...data.progress, given: n, scenes } };
}

export interface Gift {
  /** The background it opened, or -1. */
  scene: number;
  kinds: PieceKind[];
  /** Tracks that opened thanks to its pieces. */
  tracks: TrackId[];
}

/** What came in the gift number `n`. */
export function giftOf({ pieces, progress }: Data, n: number): Gift {
  const mine = pieces.filter((p) => p.id.startsWith(`g${n}-`));
  const at = new Set(mine.map((p) => p.earnedAt));
  const scene = Object.entries(progress.scenes).find(([, given]) => given === n)?.[0];
  return {
    scene: scene === undefined ? -1 : sceneIndex(scene),
    kinds: mine.map((p) => p.kind),
    tracks: trackSlots(pieces).filter((t) => at.has(t.since)).map((t) => t.id),
  };
}

/** Development only: one more step of the bar, or as many as needed to fill it. */
export function pushBar(data: AppData, fill: boolean): AppData {
  const left = (data.progress.given + 1) * GIFT.size - pointsOf(data);
  const steps = fill ? Math.max(1, Math.ceil(left / POINTS.step)) : 1;
  const from = data.progress.done.filter((k) => k.startsWith('t:')).length;
  return add(data, Array.from({ length: steps }, (_, i) => `t:${from + i}`));
}
