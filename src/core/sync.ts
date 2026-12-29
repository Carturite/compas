import { DEV_PREFIX, firstFit, fits, normalizePieces, sceneAt, viewOf, withView } from './board.js';
import { HISTORY_LIMIT, isProfile } from './config.js';
import { joinProgress, normalizeProgress, progressFrom, progressHasNews } from './gifts.js';
import { joinMedals, medalsFrom, normalizeMedals } from './medals.js';
import { saveSettings } from './machine.js';
import { dayKey } from './time.js';
import type { AppData, Medals, Outcome, Piece, Placement, ProfileId, Progress, SessionRecord, Settings } from './types.js';

/**
 * What travels between devices through the browser's own sync: settings, history and pieces.
 * The running timer stays on each device. Pure: storage I/O lives in platform/sync.ts.
 */

/** Whether this device syncs and whether it sounds are its own business. */
export type SyncedSettings = Omit<Settings, 'syncEnabled' | 'musicOn' | 'musicVolume'>;

export interface Synced {
  settings: SyncedSettings;
  settingsAt: number;
  history: SessionRecord[];
  pieces: Piece[];
  /** Null when it was shared by a version from before the bar. */
  progress: Progress | null;
  /** The same with a version from before the medals. */
  medals: Medals | null;
  boardAt: number;
}

function syncedSettings(s: Settings): SyncedSettings {
  const { syncEnabled: _sync, musicOn: _on, musicVolume: _volume, ...rest } = s;
  return rest;
}

/** Pieces that travel: the ones development builds add to have every kind at hand stay on that device. */
const shared = (pieces: readonly Piece[]) => pieces.filter((p) => !p.id.startsWith(DEV_PREFIX));

export function toSynced(data: AppData): Synced {
  return {
    settings: syncedSettings(data.settings),
    settingsAt: data.stamps.settings,
    history: data.history,
    pieces: shared(data.pieces),
    progress: data.progress,
    medals: data.medals,
    boardAt: data.stamps.board,
  };
}

/** Stamps the synced parts that this change touched, so the newest edit wins on other devices. */
export function touch(before: AppData, after: AppData, now: number): AppData {
  const settingsChanged =
    JSON.stringify(syncedSettings(before.settings)) !== JSON.stringify(syncedSettings(after.settings));
  const boardChanged = JSON.stringify(before.pieces) !== JSON.stringify(after.pieces);
  if (!settingsChanged && !boardChanged) return after;
  return {
    ...after,
    stamps: {
      settings: settingsChanged ? now : after.stamps.settings,
      board: boardChanged ? now : after.stamps.board,
    },
  };
}

/** Marks a merge result as a fresh edit, so the other devices adopt it instead of bouncing back. */
export function restamp(data: AppData, now: number): AppData {
  return { ...data, stamps: { settings: now, board: now } };
}

const recordKey = (r: SessionRecord) => `${r.at}|${r.outcome}`;

/**
 * Whether this device has something the shared copy lacks: a newer edit, or pieces or sessions
 * it never saw. Only then it writes. Differences in form alone (say, another device on an older
 * version that drops a setting it does not know) never trigger a write, so devices never ping-pong.
 */
export function hasNews(local: AppData, remote: Synced): boolean {
  if (local.stamps.board > remote.boardAt || local.stamps.settings > remote.settingsAt) return true;
  if (progressHasNews(local.progress, remote.progress)) return true;
  if (Object.keys(local.medals).some((id) => !(id in (remote.medals ?? {})))) return true;
  const pieceIds = new Set(remote.pieces.map((p) => p.id));
  if (shared(local.pieces).some((p) => !pieceIds.has(p.id))) return true;
  const records = new Set(remote.history.map(recordKey));
  return local.history.some((r) => !records.has(recordKey(r)));
}

/**
 * Brings what another device shared into local data. Nothing earned is ever lost:
 * history and pieces are joined; settings and piece positions follow the newest edit.
 */
export function merge(local: AppData, remote: Synced): AppData {
  let data = local;

  if (remote.settingsAt > local.stamps.settings) {
    const { syncEnabled, musicOn, musicVolume } = local.settings;
    data = saveSettings(data, { ...remote.settings, syncEnabled, musicOn, musicVolume });
  }

  const seen = new Map<string, SessionRecord>();
  for (const r of [...local.history, ...remote.history]) seen.set(recordKey(r), r);
  const history = [...seen.values()].sort((a, b) => a.at - b.at).slice(-HISTORY_LIMIT);

  const remoteNewer = remote.boardAt > local.stamps.board;
  const [primary, secondary] = remoteNewer ? [remote.pieces, local.pieces] : [local.pieces, remote.pieces];
  let pieces = normalizePieces(primary);
  const ids = new Set(pieces.map((p) => p.id));
  for (const p of secondary) {
    if (ids.has(p.id)) continue;
    ids.add(p.id);
    // A piece only the other copy has keeps its spot in each scene where it still fits, or finds a new one there.
    pieces.push({ ...p, spots: [] });
    for (const spot of p.spots) {
      const scene = sceneAt(spot);
      if (scene < 0 || spot.on !== undefined) continue;
      const view = viewOf(pieces, scene);
      const placed = fits(view, p.kind, spot) ? spot : firstFit(view, p.kind, scene);
      pieces = withView(pieces, scene, [{ id: p.id, kind: p.kind, earnedAt: p.earnedAt, placed }]);
    }
  }
  pieces.sort((a, b) => a.earnedAt - b.earnedAt || a.id.localeCompare(b.id));

  return {
    ...data,
    history,
    pieces,
    progress: joinProgress(local.progress, remote.progress ?? progressFrom(remote.pieces)),
    // What another device did before there were medals counts, without announcing it here.
    medals: joinMedals(local.medals, remote.medals ?? medalsFrom({ ...remote, settings: data.settings, progress: remote.progress ?? progressFrom(remote.pieces) })),
    stamps: {
      settings: Math.max(local.stamps.settings, remote.settingsAt),
      board: Math.max(local.stamps.board, remote.boardAt),
    },
  };
}

// ---- Compact text form (browser sync allows ~100 KB total, 8 KB per item) ----

const OUTCOME_CODE: Record<Outcome, string> = { completed: 'c', cancelled: 'x', postponed: 'p' };
const PROFILE_CODE: Record<ProfileId, string> = { gentle: 'g', medium: 'm', deep: 'd', own: 'o' };
const invert = <K extends string>(o: Record<K, string>) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [v, k])) as Record<string, K | undefined>;
const OUTCOME_OF = invert(OUTCOME_CODE);
const PROFILE_OF = invert(PROFILE_CODE);

type HistoryRow = [at: number, outcome: string, profile: string, minutes: number];
/** A spot as a short row: floor and scene only when not the defaults; on top of another piece: its id first. */
type SpotRow =
  | [x: number, y: number, flip: 0 | 1]
  | [x: number, y: number, flip: 0 | 1, floor: number]
  | [x: number, y: number, flip: 0 | 1, floor: number, scene: string]
  | [on: string, flip: 0 | 1]
  | [on: string, flip: 0 | 1, scene: string];
type PieceRow = [id: string, kind: string, earnedAt: number, ...spots: SpotRow[]];

function spotRow(p: Placement): SpotRow {
  const f = p.flip ? 1 : 0;
  if (p.on !== undefined) return p.scene !== undefined ? [p.on, f, p.scene] : [p.on, f];
  const { x, y, floor = 0, scene } = p;
  if (scene !== undefined) return [x, y, f, floor, scene];
  if (floor) return [x, y, f, floor];
  return [x, y, f];
}

/** Where a spot goes in the `z` (placement order) and `k` (size) tables: piece id and scene id (empty for the garden). */
const zKey = (id: string, scene: unknown) => `${id}@${typeof scene === 'string' ? scene : ''}`;

export function encode(s: Synced): string {
  return JSON.stringify({
    v: 3,
    s: s.settings,
    sa: s.settingsAt,
    h: s.history.map(
      (r): HistoryRow => [r.at, OUTCOME_CODE[r.outcome], PROFILE_CODE[r.profile], r.focusedMinutes],
    ),
    p: s.pieces.map((p): PieceRow => [p.id, p.kind, p.earnedAt, ...p.spots.map(spotRow)]),
    // Placement order (who is in front at the same depth), only for spots that have one.
    z: Object.fromEntries(
      s.pieces.flatMap((p) => p.spots.flatMap((sp) => (sp.z ? [[zKey(p.id, sp.scene), sp.z]] : []))),
    ),
    // Sizes, only for spots that changed theirs.
    k: Object.fromEntries(
      s.pieces.flatMap((p) => p.spots.flatMap((sp) => (sp.size ? [[zKey(p.id, sp.scene), sp.size]] : []))),
    ),
    // The bar: since when, gifts given, open backgrounds and what was tried.
    g: s.progress && [s.progress.since, s.progress.given, s.progress.scenes, s.progress.done, s.progress.tracks],
    m: s.medals,
    ba: s.boardAt,
  });
}

/** A spot row back into a placement (unchecked: normalizePieces validates it). */
function spotOf(row: unknown): Record<string, unknown> | null {
  if (!Array.isArray(row)) return null;
  const [a, b, c, d, e] = row as unknown[];
  if (typeof a === 'string') {
    const spot: Record<string, unknown> = { x: 0, y: 0, flip: b === 1, on: a };
    if (c !== undefined) spot.scene = c;
    return spot;
  }
  const spot: Record<string, unknown> = { x: a, y: b, flip: c === 1 };
  if (row.length >= 4) spot.floor = d;
  if (row.length >= 5) spot.scene = e;
  return spot;
}

/** Version 1 and 2 rows: one spot at most, written inline after the piece fields. */
function legacyRow(row: unknown[], kittens: boolean): Record<string, unknown> {
  const [id, kind, earnedAt, x, y, flip, floor, scene] = row;
  if (typeof x === 'string') return { id, kind, earnedAt, placed: { x: 0, y: 0, flip: y === 1, on: x } };
  const placed: Record<string, unknown> | null =
    row.length >= 6 ? { x, y, flip: kittens ? flip === 1 : undefined } : null;
  if (placed && row.length >= 7) placed.floor = floor;
  if (placed && row.length >= 8) placed.scene = scene;
  return { id, kind, earnedAt, placed };
}

/** Parses what another device wrote. Anything malformed is dropped rather than trusted. */
export function decode(text: string): Synced | null {
  let raw: { v?: unknown; s?: unknown; sa?: unknown; h?: unknown; p?: unknown; ba?: unknown; z?: unknown; k?: unknown; g?: unknown; m?: unknown };
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null || (raw.v !== 1 && raw.v !== 2 && raw.v !== 3)) return null;
  // v1 carried four-block pieces with a rotation: they become kittens and find a spot again.
  const kittens = raw.v !== 1;

  const history: SessionRecord[] = [];
  for (const row of Array.isArray(raw.h) ? (raw.h as unknown[]) : []) {
    if (!Array.isArray(row)) continue;
    const [at, o, p, m] = row as HistoryRow;
    const outcome = OUTCOME_OF[o];
    const profile = PROFILE_OF[p];
    if (typeof at !== 'number' || !outcome || !profile || typeof m !== 'number') continue;
    history.push({ at, day: dayKey(at), outcome, profile, focusedMinutes: m });
  }

  const order = typeof raw.z === 'object' && raw.z !== null ? (raw.z as Record<string, unknown>) : {};
  const sizes = typeof raw.k === 'object' && raw.k !== null ? (raw.k as Record<string, unknown>) : {};
  const pieceObjects = (Array.isArray(raw.p) ? (raw.p as unknown[]) : []).map((row) => {
    if (!Array.isArray(row)) return null;
    if (raw.v !== 3) {
      const piece = legacyRow(row as unknown[], kittens);
      const z = typeof piece.id === 'string' ? order[piece.id] : undefined;
      if (piece.placed && typeof z === 'number') (piece.placed as Record<string, unknown>).z = z;
      return piece;
    }
    const [id, kind, earnedAt, ...rows] = row as unknown[];
    const spots = rows.map(spotOf).filter((spot): spot is Record<string, unknown> => spot !== null);
    for (const spot of spots) {
      const z = order[zKey(String(id), spot.scene)];
      if (typeof z === 'number') spot.z = z;
      const size = sizes[zKey(String(id), spot.scene)];
      if (typeof size === 'number') spot.size = size;
    }
    return { id, kind, earnedAt, spots };
  });

  const settings: Partial<SyncedSettings> =
    typeof raw.s === 'object' && raw.s !== null ? { ...(raw.s as Partial<SyncedSettings>) } : {};
  if (settings.profile && !isProfile(settings.profile)) delete settings.profile;

  const [since, given, scenes, done, tracks] = Array.isArray(raw.g) ? (raw.g as unknown[]) : [];

  const pieces = normalizePieces(pieceObjects);

  return {
    settings: settings as SyncedSettings,
    settingsAt: typeof raw.sa === 'number' ? raw.sa : 0,
    history,
    pieces,
    progress: Array.isArray(raw.g) ? normalizeProgress({ since, given, scenes, done, tracks }, pieces) : null,
    medals: normalizeMedals(raw.m),
    boardAt: typeof raw.ba === 'number' ? raw.ba : 0,
  };
}

/** Bytes a character adds to the JSON form of a string (UTF-8, rounded up). */
function jsonCharCost(code: number): number {
  if (code === 0x22 || code === 0x5c) return 2; // " and \ get escaped
  if (code < 0x20) return 6;
  return code < 0x80 ? 1 : 3;
}

/** Splits text into pieces whose JSON form stays under `budget` bytes each. */
export function toChunks(text: string, budget = 8000): string[] {
  const chunks: string[] = [];
  let start = 0;
  let size = 2; // the surrounding quotes
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const cost = jsonCharCost(code);
    const lowSurrogate = code >= 0xdc00 && code <= 0xdfff; // never split an emoji in half
    if (size + cost > budget && !lowSurrogate) {
      chunks.push(text.slice(start, i));
      start = i;
      size = 2;
    }
    size += cost;
  }
  chunks.push(text.slice(start));
  return chunks;
}
