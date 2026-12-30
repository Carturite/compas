import { awardPiece, DEV_PREFIX, earnedDates, openScenes } from './board.js';
import { DEFAULT_SITES } from './config.js';
import { GIFT_TRACKS, randomFrom, type TrackId } from './music.js';
import { sceneData, sceneIndex, SCENES } from './scenes.js';
import type { AppData, Piece, PieceKind, Progress } from './types.js';

/**
 * The bar and its gifts. It fills with things tried for the first time, new sites and completed sessions; when it is
 * full, a gift: a background, if one is still closed, and three things: pieces, and sometimes music in place of one. Then it starts again.
 *
 * Nothing is counted down or stored as a total: the points come from what only grows (what was tried, the pieces the
 * sessions brought), so the bar never goes back and two devices can join theirs without giving anything twice.
 * Pure, like the rest of core/.
 */

export const GIFT = { size: 100, pieces: 3 } as const;
/** What each thing adds. The first times weigh, and so does each session. */
export const POINTS = { first: 10, site: 5, session: 25, step: 5 } as const;

/** What pages tell the background that was used; the rest is noticed in what changes. */
export const TRIED = ['pantalla', 'coleccion', 'completa', 'acomodar', 'piezas', 'reloj'] as const;
export type Tried = (typeof TRIED)[number];

/** A site is remembered by a short mark, not by its name: taking it off the list should also forget it. */
function markOf(site: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < site.length; i++) h = Math.imul(h ^ site.charCodeAt(i), 0x01000193);
  return `s:${(h >>> 0).toString(36)}`;
}
const pointsFor = (key: string): number =>
  key.startsWith('s:') ? POINTS.site : key.startsWith('t:') ? POINTS.step : POINTS.first;

export const emptyProgress = (): Progress => ({ since: 0, done: [], given: 0, scenes: {}, tracks: {} });

/** Pieces of a gift say which one in their id, the same on every device. */
const giftId = (n: number, i: number) => `g${n}-${i}`;
export const isGiftPiece = (p: Pick<Piece, 'id'>): boolean => /^g\d+-/.test(p.id);
const isSession = (p: Piece) => !p.id.startsWith(DEV_PREFIX) && !isGiftPiece(p);

/** Music used to open with so many pieces earned: who had it keeps it. */
const OLD_UNLOCK: Partial<Record<TrackId, number>> = { jardin: 0, caja: 10, telon: 20 };
export function tracksFrom(pieces: readonly Piece[]): Progress['tracks'] {
  const earned = earnedDates(pieces).length;
  return Object.fromEntries(GIFT_TRACKS.filter((id) => earned >= (OLD_UNLOCK[id] ?? Infinity)).map((id) => [id, 0]));
}

/** For data from before the bar: it starts today, and the backgrounds that were open stay open. */
export function progressFrom(pieces: readonly Piece[]): Progress {
  const mine = pieces.filter(isSession);
  const scenes = SCENES.flatMap((s) => (mine.length > 0 && mine.length >= s.unlock ? [[s.id, 0]] : []));
  return { ...emptyProgress(), since: Math.max(0, ...mine.map((p) => p.earnedAt)), scenes: Object.fromEntries(scenes), tracks: tracksFrom(pieces) };
}

const count = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/** An `{ id: gift }` table, only with the ids that are known. */
const table = (raw: unknown, known: (id: string) => boolean): Record<string, number> =>
  Object.fromEntries(
    Object.entries(typeof raw === 'object' && raw !== null ? raw : {})
      .filter(([id]) => known(id))
      .map(([id, n]) => [id, count(n)] as const)
      .sort(),
  );

/** Gifts open them in order: who has a later one is from when the first came open, and keeps it. */
const withFirst = (scenes: Record<string, number>) =>
  Object.keys(scenes).length ? { ...scenes, [SCENES[0]!.id]: scenes[SCENES[0]!.id] ?? 0 } : scenes;

/** Validates what was stored or came from another device, with its pieces. Null when there is nothing. */
export function normalizeProgress(raw: unknown, pieces: readonly Piece[]): Progress | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { since, done, given, scenes, tracks } = raw as Record<string, unknown>;
  return {
    since: count(since),
    done: [...new Set(Array.isArray(done) ? done.filter((k): k is string => typeof k === 'string' && k.length <= 40) : [])].sort(),
    given: count(given),
    scenes: withFirst(table(scenes, (id) => sceneIndex(id) >= 0)),
    // Data from before music came in gifts does not have this.
    tracks: table(tracks ?? tracksFrom(pieces), (id) => GIFT_TRACKS.some((t) => t === id)),
  };
}

/**
 * When the bar started for two devices: the first of their dates. One that began from nothing (0 or 1) takes the
 * date of the other, so sessions from before the bar are never paid all at once.
 */
const startOf = (a: number, b: number): number => (Math.min(a, b) > 1 ? Math.min(a, b) : Math.max(a, b));

/** What opened in either, each thing with its first gift. */
function joinTables(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const all = { ...a };
  for (const [id, n] of Object.entries(b)) all[id] = Math.min(n, all[id] ?? n);
  return all;
}

/** Joins what two devices have. */
export function joinProgress(a: Progress, b: Progress): Progress {
  const joined: Progress = {
    since: startOf(a.since, b.since),
    done: [...a.done, ...b.done],
    given: Math.max(a.given, b.given),
    scenes: joinTables(a.scenes, b.scenes),
    tracks: joinTables(a.tracks, b.tracks),
  };
  return normalizeProgress(joined, [])!;
}

/** Whether `a` has something that `b` lacks. */
export function progressHasNews(a: Progress, b: Progress | null): boolean {
  const other = b ?? emptyProgress();
  const more = (what: 'scenes' | 'tracks') => Object.keys(a[what]).some((id) => !(id in other[what]));
  return a.given > other.given || a.done.some((k) => !other.done.includes(k)) || more('scenes') || more('tracks');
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

/** Half of the gifts bring music while there is some to come, any of it. */
function trackFor(seed: number, { tracks }: Progress): TrackId | null {
  const closed = GIFT_TRACKS.filter((id) => !(id in tracks));
  const random = randomFrom(seed);
  return closed.length && random() < 0.5 ? closed[Math.floor(random() * closed.length)]! : null;
}

function give(data: AppData, now: number): AppData {
  const n = data.progress.given + 1;
  const open = openScenes(data);
  const closed = SCENES.findIndex((_, i) => !open.includes(i));
  const track = trackFor(now + n * 7919, data.progress);
  let { pieces } = data;
  for (let i = 0; i < GIFT.pieces - (track ? 1 : 0); i++) {
    const before = pieces.length;
    const more = awardPiece(pieces, now + n * 10 + i);
    if (more.length === before) break;
    const { kind, earnedAt } = more[more.length - 1]!;
    // They wait in the collection: where they go is for the person to choose.
    pieces = [...pieces, { id: giftId(n, i), kind, earnedAt, spots: [] }];
  }
  const scenes = closed >= 0 ? { ...data.progress.scenes, [sceneData(closed).id]: n } : data.progress.scenes;
  const tracks = track ? { ...data.progress.tracks, [track]: n } : data.progress.tracks;
  return { ...data, pieces, progress: { ...data.progress, given: n, scenes, tracks } };
}

export interface Gift {
  /** The background it opened, or -1. */
  scene: number;
  kinds: PieceKind[];
  /** The music it brought, in place of one of the pieces. */
  tracks: TrackId[];
}

/** What came in the gift number `n`. */
export function giftOf({ pieces, progress }: Data, n: number): Gift {
  const mine = pieces.filter((p) => p.id.startsWith(`g${n}-`));
  const scene = Object.entries(progress.scenes).find(([, given]) => given === n)?.[0];
  return {
    scene: scene === undefined ? -1 : sceneIndex(scene),
    kinds: mine.map((p) => p.kind),
    tracks: GIFT_TRACKS.filter((id) => progress.tracks[id] === n),
  };
}

/** Development only: one more step of the bar, or as many as needed to fill it. */
export function pushBar(data: AppData, fill: boolean): AppData {
  const left = (data.progress.given + 1) * GIFT.size - pointsOf(data);
  const steps = fill ? Math.max(1, Math.ceil(left / POINTS.step)) : 1;
  const from = data.progress.done.filter((k) => k.startsWith('t:')).length;
  return add(data, Array.from({ length: steps }, (_, i) => `t:${from + i}`));
}
