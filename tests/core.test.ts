import { test } from 'node:test';
import assert from 'node:assert/strict';
import { breakFor, createInitialData, OWN, sessionOf } from '../src/core/config.js';
import {
  advance,
  cancel,
  endBreak,
  focusedMinutesOn,
  isBlocking,
  normalizePending,
  postpone,
  resumable,
  saveSettings,
  start,
  suggestProfile,
} from '../src/core/machine.js';
import { adviceForLeaving } from '../src/core/advice.js';
import { mergeSites, normalizeSite, parseSiteList } from '../src/core/sites.js';
import { dayKey, MINUTE, needleAngle } from '../src/core/time.js';
import type { AppData, SessionRecord } from '../src/core/types.js';

const T0 = new Date(2026, 10, 17, 10, 0, 0).getTime();

function fresh(): AppData {
  return saveSettings(createInitialData(), { dailyMinutes: 120 });
}

test('start goes from idle to focus with the profile length', () => {
  const d = start(fresh(), T0);
  assert.equal(d.state.kind, 'focus');
  if (d.state.kind === 'focus') assert.equal(d.state.endsAt - T0, 25 * MINUTE);
  assert.ok(isBlocking(d.state));
});

test('start does nothing when not idle', () => {
  const d = start(fresh(), T0);
  assert.equal(start(d, T0 + 1000), d);
});

test('completing focus earns a break, then returns to idle', () => {
  let d = start(fresh(), T0);
  d = advance(d, T0 + 25 * MINUTE);
  assert.equal(d.state.kind, 'break');
  assert.equal(isBlocking(d.state), false);
  assert.equal(d.history.at(-1)?.outcome, 'completed');
  d = advance(d, T0 + 30 * MINUTE);
  assert.equal(d.state.kind, 'idle');
});

test('advance skips straight to idle if the worker slept through the break', () => {
  const d = advance(start(fresh(), T0), T0 + 3 * 60 * MINUTE);
  assert.equal(d.state.kind, 'idle');
  assert.equal(d.history.length, 1);
});

test('cancel without strict mode goes idle and records partial focus', () => {
  const d = cancel(start(fresh(), T0), T0 + 10 * MINUTE);
  assert.equal(d.state.kind, 'idle');
  assert.equal(d.history.at(-1)?.outcome, 'cancelled');
  assert.equal(d.history.at(-1)?.focusedMinutes, 10);
});

test('cancel with strict mode waits, keeps blocking, then releases', () => {
  let d = saveSettings(fresh(), { strictMode: true, strictWaitMinutes: 20 });
  d = cancel(start(d, T0), T0 + 5 * MINUTE);
  assert.equal(d.state.kind, 'waiting');
  assert.ok(isBlocking(d.state));
  d = advance(d, T0 + 25 * MINUTE);
  assert.equal(d.state.kind, 'idle');
});

test('turning strict mode off releases the wait immediately (never trapped)', () => {
  let d = saveSettings(fresh(), { strictMode: true });
  d = cancel(start(d, T0), T0 + MINUTE);
  d = saveSettings(d, { strictMode: false });
  assert.equal(d.state.kind, 'idle');
});

test('postpone goes idle with a reminder and is not a cancel', () => {
  const d = postpone(start(fresh(), T0), T0 + 2 * MINUTE, 10);
  assert.deepEqual(d.state, { kind: 'idle', remindAt: T0 + 12 * MINUTE });
  assert.equal(d.history.at(-1)?.outcome, 'postponed');
  assert.deepEqual(advance(d, T0 + 13 * MINUTE).state, { kind: 'idle' });
});

test('endBreak returns to idle early', () => {
  const d = advance(start(fresh(), T0), T0 + 25 * MINUTE);
  assert.equal(endBreak(d).state.kind, 'idle');
});

test('settings are sanitized', () => {
  const d = saveSettings(fresh(), {
    dailyMinutes: -5,
    strictWaitMinutes: 9999,
    // @ts-expect-error invalid on purpose
    profile: 'nope',
  });
  assert.equal(d.settings.dailyMinutes, 0);
  assert.equal(d.settings.strictWaitMinutes, 120);
  assert.equal(d.settings.profile, 'gentle');
});

test('a session of your own has kind limits, its own break, and does not change halfway', () => {
  const own = (ownFocus: number, ownBreak: number) => saveSettings(fresh(), { profile: 'own', ownFocus, ownBreak });
  assert.deepEqual(sessionOf(own(1, 1).settings), { id: 'own', focusMinutes: OWN.focus.min, breakMinutes: OWN.rest.min });
  assert.deepEqual(sessionOf(own(500, 500).settings), { id: 'own', focusMinutes: OWN.focus.max, breakMinutes: OWN.rest.max });
  assert.deepEqual([5, 25, 50, 90].map(breakFor), [5, 5, 10, 20], 'like the profiles');
  let d = start(own(40, 15), T0);
  d = saveSettings(d, { ownFocus: 10, ownBreak: 5 });
  assert.equal(advance(d, T0 + 39 * MINUTE).state.kind, 'focus');
  d = advance(d, T0 + 40 * MINUTE);
  assert.deepEqual(d.state, { kind: 'break', startedAt: T0 + 40 * MINUTE, endsAt: T0 + 55 * MINUTE });
  assert.equal(d.history.at(-1)?.focusedMinutes, 40);
  const back = decode(encode(toSynced(d)))!;
  assert.deepEqual([back.settings.profile, back.settings.ownFocus, back.history.at(-1)?.profile], ['own', 10, 'own']);
  assert.equal(suggestProfile([1, 2, 3, 4].map(() => rec('completed', 'own')), 'own'), null);
  // One that was running since a version from before does not say its minutes.
  const old = { ...fresh(), state: { kind: 'focus', startedAt: T0, endsAt: T0 + 50 * MINUTE, profile: 'medium' } as const };
  assert.equal(advance(old, T0 + 50 * MINUTE).history.at(-1)?.focusedMinutes, 50);
});

test('today progress sums focused minutes of the day', () => {
  let d = start(fresh(), T0);
  d = advance(d, T0 + 30 * MINUTE);
  d = cancel(start(d, T0 + 40 * MINUTE), T0 + 50 * MINUTE);
  assert.equal(focusedMinutesOn(d.history, dayKey(T0)), 35);
});

function rec(outcome: SessionRecord['outcome'], profile: SessionRecord['profile'] = 'medium'): SessionRecord {
  return { at: T0, day: dayKey(T0), outcome, profile, focusedMinutes: 10 };
}

test('suggests a shorter profile after repeated cancels', () => {
  const h = [rec('completed'), rec('cancelled'), rec('cancelled')];
  assert.deepEqual(suggestProfile(h, 'medium'), { direction: 'lower', profile: 'gentle' });
  assert.equal(suggestProfile(h, 'gentle'), null);
});

test('suggests a longer profile after a steady run', () => {
  const h = [rec('completed'), rec('completed'), rec('postponed'), rec('completed'), rec('completed')];
  assert.deepEqual(suggestProfile(h, 'medium'), { direction: 'higher', profile: 'deep' });
});

test('advice adapts to the moment', () => {
  assert.equal(adviceForLeaving(0.05, [], T0), 'leaving.early');
  assert.equal(adviceForLeaving(0.9, [], T0), 'leaving.late');
  assert.equal(adviceForLeaving(0.5, [], T0), 'leaving.default');
  assert.equal(adviceForLeaving(0.5, [rec('cancelled'), rec('postponed')], T0), 'leaving.tired');
});

test('sites are normalized', () => {
  assert.equal(normalizeSite('https://www.YouTube.com/watch?v=1'), 'youtube.com');
  assert.equal(normalizeSite('m.twitch.tv:443'), 'm.twitch.tv');
  assert.equal(normalizeSite('hola'), null);
  assert.deepEqual(parseSiteList('tiktok.com\nwww.tiktok.com, x.com\n\nbad'), ['tiktok.com', 'x.com']);
});

test('the compass needle reaches its opening when the time is over', () => {
  const end = T0 + 25 * MINUTE;
  assert.equal(needleAngle(T0, end, T0), -300);
  assert.equal(needleAngle(T0, end, T0 + 12.5 * MINUTE), -150);
  assert.equal(Math.abs(needleAngle(T0, end, end)), 0);
  assert.equal(Math.abs(needleAngle(T0, end, end + MINUTE)), 0);
  assert.equal(needleAngle(T0, end, T0 - MINUTE), -300);
});

// ---- Toolbar badge ----

import { badgeText } from '../src/core/time.js';

test('badge shows whole minutes left with an m', () => {
  assert.equal(badgeText(12 * MINUTE), '12m');
  assert.equal(badgeText(11 * MINUTE + 1), '12m');
  assert.equal(badgeText(0), '0m');
});

// ---- Reward board ----

import {
  applyBoards,
  arrivedAt,
  awardPiece,
  cellsAt,
  chapterOf,
  companionOf,
  firstFit,
  fits,
  kindFor,
  normalizePieces,
  piecesFromHistory,
  placePiece,
  PIECE_KINDS,
  PIECES_LIMIT,
  shapeSize,
  unplacePiece,
  viewOf,
  withCatalog,
  withView,
} from '../src/core/board.js';
import { completeNow } from '../src/core/machine.js';
import { blinkOf, castOf, hangs, isObject, layerOf, lookSize, SCENES } from '../src/core/scenes.js';
import { sceneAt } from '../src/core/board.js';

// The garden's lawn.
const BOARD_COLS = 10;
const BOARD_ROWS = 5;
const CIRCUS = 1;
const THEATRE = 2;
import type { Piece, Placed } from '../src/core/types.js';

/** Every taken cell of one scene's view, as layer|scene/floor:x,y, to check for overlaps. */
const cellKeys = (pieces: readonly Placed[]) =>
  pieces.flatMap((p) =>
    p.placed && p.placed.on === undefined
      ? cellsAt(p.kind, p.placed).map(
          (c) => `${layerOf(p.kind) ?? 'room'}|${sceneAt(p.placed!)}/${p.placed!.floor ?? 0}:${c}`,
        )
      : [],
  );
/** The same over every scene of stored pieces. */
const allCells = (pieces: readonly Piece[]) => SCENES.flatMap((_, s) => cellKeys(viewOf(pieces, s)));

/** A piece as one scene sees it. */
const piece = (id: string, kind: Placed['kind'], placed: Placed['placed']): Placed => ({
  id,
  kind,
  earnedAt: T0,
  placed,
});
/** Stored pieces with (at most) the one spot each view gives them. */
const owned = (...views: Placed[]): Piece[] =>
  views.map((v) => ({ id: v.id, kind: v.kind, earnedAt: v.earnedAt, spots: v.placed ? [v.placed] : [] }));
const inGarden = (pieces: readonly Piece[]) => viewOf(pieces, 0);

test('every piece takes 1 to 3 cells, one row deep, and keeps its drawing proportions', () => {
  assert.ok(PIECE_KINDS.length >= 100);
  assert.ok(PIECE_KINDS.every((k) => [1, 2, 3].includes(shapeSize(k).w) && shapeSize(k).h === 1));
  assert.deepEqual(shapeSize('1-06'), { w: 1, h: 1 }, 'stretching up takes one cell…');
  assert.ok(lookSize('1-06').h > 1.4 * lookSize('1-06').w, '…but looks tall');
  assert.deepEqual(shapeSize('circo-tambor'), { w: 2, h: 1 }, 'the drum is wide');
  assert.deepEqual(shapeSize('teatro-trono'), { w: 2, h: 1 }, 'so is the throne');
  assert.deepEqual(shapeSize('teatro-arco'), { w: 3, h: 1 }, 'the arch spans three');
  assert.deepEqual(cellsAt('circo-tambor', { x: 3, y: 1, flip: true }), [[3, 1], [4, 1]]);
});

test('fits respects the board edges and other pieces', () => {
  assert.ok(fits([], 'circo-tambor', { x: BOARD_COLS - 2, y: 0, flip: false }));
  assert.ok(!fits([], 'circo-tambor', { x: BOARD_COLS - 1, y: 0, flip: false }));
  assert.ok(fits([], '1-06', { x: 3, y: BOARD_ROWS - 1, flip: false }));
  assert.ok(!fits([], '1-06', { x: 3, y: BOARD_ROWS, flip: false }));
  assert.ok(!fits([], 'circo-tambor', { x: -1, y: 0, flip: false }));
  const board = [piece('a', 'circo-tambor', { x: 0, y: 0, flip: false })];
  assert.ok(!fits(board, 'circo-tambor', { x: 1, y: 0, flip: false }));
  assert.ok(fits(board, 'circo-tambor', { x: 2, y: 0, flip: false }));
  // A piece never collides with itself while being moved.
  assert.ok(fits(board, 'circo-tambor', { x: 1, y: 0, flip: false }, 'a'));
});

test('first fit fills from the left edge and the front backwards', () => {
  // The front-left lawn cells hold a bench, so the first spot is one row back.
  assert.deepEqual(firstFit([], 'circo-tambor'), { x: 0, y: BOARD_ROWS - 2, flip: false });
});

test('earned pieces land on the boards, and go to the tray when everything is full', () => {
  let pieces: Piece[] = [];
  for (let i = 0; i < 200; i++) pieces = awardPiece(pieces, T0 + i * MINUTE);
  assert.equal(pieces.length, 200);
  const garden = inGarden(pieces);
  assert.ok(garden[0]!.placed);
  assert.equal(new Set(cellKeys(garden)).size, cellKeys(garden).length, 'no overlaps');
  assert.ok(garden.some((p) => p.placed === null), 'the rest wait in the tray, never lost');
});

test('placing moves a piece only when it fits', () => {
  const pieces = [piece('a', 'circo-tambor', { x: 0, y: 0, flip: false }), piece('b', '1-12', null)];
  assert.equal(placePiece(pieces, 'b', { x: 1, y: 0, flip: false }), pieces);
  const moved = placePiece(pieces, 'b', { x: 5, y: 2, flip: true });
  assert.deepEqual(moved[1]!.placed, { x: 5, y: 2, flip: true, z: 1 }, 'z: placed last, in front at its depth');
  assert.equal(placePiece(pieces, 'zzz', { x: 5, y: 2, flip: false }), pieces);
  assert.equal(unplacePiece(moved, 'b')[1]!.placed, null);
});

test('every piece can stand once in each scene, and each scene has its own tray', () => {
  let pieces = owned(piece('a', '1-09', { x: 0, y: 0, flip: false }));
  assert.equal(viewOf(pieces, CIRCUS)[0]!.placed, null, 'placed in the garden, still in the circus tray');
  const circus = placePiece(viewOf(pieces, CIRCUS), 'a', { x: 2, y: 1, flip: true, scene: 'circo' });
  pieces = withView(pieces, CIRCUS, circus);
  assert.equal(pieces[0]!.spots.length, 2);
  assert.deepEqual(inGarden(pieces)[0]!.placed, { x: 0, y: 0, flip: false }, 'the garden keeps its spot');
  pieces = withView(pieces, CIRCUS, unplacePiece(viewOf(pieces, CIRCUS), 'a'));
  assert.ok(inGarden(pieces)[0]!.placed, 'back to the circus tray, still in the garden');
  assert.equal(viewOf(pieces, CIRCUS)[0]!.placed, null);
});

test('rugs, arches and flower boxes take no room: rugs and arches go behind, flower boxes in front', () => {
  assert.equal(layerOf('teatro-alfombra'), 'back');
  assert.equal(layerOf('teatro-arco'), 'back');
  assert.equal(layerOf('teatro-macetero'), 'front');
  assert.equal(layerOf('teatro-zorro-laud'), undefined);
  const at = { x: 2, y: 1, flip: false, scene: 'teatro' };
  const arch = [piece('r', 'teatro-arco', at)];
  assert.ok(fits(arch, 'teatro-zorro-laud', at), 'someone can stand under the arch');
  assert.ok(fits(arch, 'teatro-zorro-laud', { ...at, x: 4 }), 'in any of its three cells');
  assert.ok(fits(arch, 'teatro-macetero', at), 'a flower box is on another layer');
  assert.ok(!fits(arch, 'teatro-alfombra', { ...at, x: 3 }), 'a rug and an arch do not overlap');
  const fox = [piece('f', 'teatro-zorro-laud', at)];
  assert.ok(fits(fox, 'teatro-alfombra', at), 'a rug can go under someone already there');
  assert.ok(!fits([piece('t', 'teatro-mesa', at)], 'teatro-alfombra', { x: 0, y: 0, flip: false, on: 't' }), 'nothing that takes no room goes on top');
});

test('completing a session earns exactly one piece; cancelling earns none and takes none', () => {
  let d = start(fresh(), T0);
  d = advance(d, T0 + 25 * MINUTE);
  assert.equal(d.pieces.length, 1);
  d = advance(d, T0 + 40 * MINUTE);
  d = start(d, T0 + 41 * MINUTE);
  d = cancel(d, T0 + 45 * MINUTE);
  assert.equal(d.pieces.length, 1);
});

test('completeNow finishes a session at once, from idle or from a break', () => {
  let d = completeNow(fresh(), T0);
  assert.equal(d.state.kind, 'break');
  assert.equal(d.pieces.length, 1);
  d = completeNow(d, T0 + 1000);
  assert.equal(d.state.kind, 'break');
  assert.equal(d.pieces.length, 2);
  assert.equal(d.history.filter((r) => r.outcome === 'completed').length, 2);
});

test('old data gets one piece per completed session; bad stored pieces are cleaned', () => {
  const history: SessionRecord[] = [
    { at: T0, day: dayKey(T0), outcome: 'completed', profile: 'gentle', focusedMinutes: 25 },
    { at: T0 + 1, day: dayKey(T0), outcome: 'cancelled', profile: 'gentle', focusedMinutes: 3 },
    { at: T0 + 2, day: dayKey(T0), outcome: 'completed', profile: 'gentle', focusedMinutes: 25 },
  ];
  assert.equal(piecesFromHistory(history).length, 2);
  // Data from before every scene had its own spots: one `placed` each.
  const cleaned = inGarden(
    normalizePieces([
      piece('a', 'circo-tambor', { x: 0, y: 0, flip: false }),
      piece('b', 'circo-tambor', { x: 1, y: 0, flip: false }), // overlaps a
      { id: 'c', kind: 'X' },
      null,
    ]),
  );
  assert.equal(cleaned.length, 2);
  // The overlapping piece finds a free spot instead of being lost.
  assert.deepEqual(cleaned[0]!.placed, { x: 0, y: 0, flip: false });
  assert.ok(cleaned[1]!.placed && fits([cleaned[0]!], 'circo-tambor', cleaned[1]!.placed));
});

test('pieces whose spot no longer works move to free spots of their scene, or the tray', () => {
  const outside = Array.from({ length: 60 }, (_, i) => piece(`o${i}`, 'circo-tambor', { x: 12 + i, y: 7, flip: false }));
  const kept = piece('k', 'circo-tambor', { x: 0, y: 0, flip: false });
  const stored = normalizePieces([...outside, kept]);
  const result = inGarden(stored);
  assert.deepEqual(result.at(-1)!.placed, kept.placed, 'valid spots win over moved pieces');
  assert.equal(new Set(cellKeys(result)).size, cellKeys(result).length, 'no overlaps');
  assert.ok(stored.every((p) => p.spots.every((s) => sceneAt(s) === 0)), 'they stay in the garden');
  assert.ok(result.some((p) => p.placed === null), 'extra pieces wait in the tray');
  assert.equal(result.length, 61);
});

// ---- Sync between devices ----

import { decode, encode, merge, restamp, toChunks, toSynced, touch } from '../src/core/sync.js';

function deviceWith(sessions: number[]): AppData {
  let d = fresh();
  for (const at of sessions) d = completeNow(d, at);
  return d;
}

test('synced data survives the compact text form', () => {
  let d = deviceWith([T0, T0 + MINUTE]);
  d = cancel(start(endBreak(d), T0 + 2 * MINUTE), T0 + 3 * MINUTE);
  const back = decode(encode(toSynced(d)))!;
  assert.deepEqual(back.history, d.history);
  assert.deepEqual(back.pieces, d.pieces);
  assert.equal(back.settings.dailyMinutes, 120);
  assert.equal('syncEnabled' in back.settings, false);
  assert.equal(decode('{"v":9}'), null);
  assert.equal(decode('no es json'), null);
});

test('four-block pieces from before become kittens, the same on every device, and keep their id', () => {
  const old = JSON.stringify({ v: 1, h: [], p: [['pa', 'T', T0, 0, 0, 1], ['pb', 'I', T0 + 1], ['pc', '?', T0]], ba: 5 });
  const a = decode(old)!;
  const b = decode(old)!;
  assert.deepEqual(a.pieces.map((p) => p.id), ['pa', 'pb']);
  assert.ok(a.pieces.every((p) => PIECE_KINDS.includes(p.kind)));
  assert.deepEqual(a.pieces, b.pieces);
  assert.ok(inGarden(a.pieces)[0]!.placed, 'a piece that was on the board finds a new spot');
  assert.equal(inGarden(a.pieces)[1]!.placed, null, 'a piece in the tray stays there');
});

test('version 2 rows (one spot each) still read, stacks included', () => {
  const v2 = JSON.stringify({
    v: 2,
    h: [],
    p: [
      ['pa', 'circo-tambor', T0, 1, 0, 1, 0, 'circo'],
      ['pb', '1-09', T0, 'pa', 0],
    ],
    z: { pa: 4 },
    ba: 5,
  });
  const back = decode(v2)!.pieces;
  assert.deepEqual(back[0]!.spots, [{ x: 1, y: 0, flip: true, scene: 'circo', z: 4 }]);
  assert.deepEqual(back[1]!.spots, [{ x: 0, y: 0, flip: false, on: 'pa', scene: 'circo' }], 'on the drum, in the circus');
});

test('rewards are drawn by kind (things, characters, characters that blink) and can repeat', () => {
  const seen = { object: 0, character: 0, blink: 0 };
  const kinds = Array.from({ length: 600 }, (_, i) => kindFor(T0 + i * 7919));
  for (const k of kinds) seen[isObject(k) ? 'object' : blinkOf(k) ? 'blink' : 'character']++;
  for (const n of Object.values(seen)) assert.ok(n > 150, `each kind about a third of the time (${JSON.stringify(seen)})`);
  assert.ok(new Set(kinds.slice(0, 60)).size < 60, 'the same piece can come twice');
});

test('chunks stay under the per-item limit and join back exactly', () => {
  const text = encode(toSynced(deviceWith(Array.from({ length: 120 }, (_, i) => T0 + i * MINUTE)))) + '"\ñ😀'.repeat(500);
  const chunks = toChunks(text, 8000);
  assert.ok(chunks.length > 1);
  for (const c of chunks) assert.ok(new TextEncoder().encode(JSON.stringify(c)).length <= 8000);
  assert.equal(chunks.join(''), text);
});

test('touch stamps only what changed', () => {
  const d = fresh();
  assert.equal(touch(d, d, T0), d);
  const s = touch(d, saveSettings(d, { strictMode: true }), T0);
  assert.deepEqual(s.stamps, { settings: T0, board: 0 });
  const local = touch(d, saveSettings(d, { syncEnabled: false }), T0);
  assert.deepEqual(local.stamps, { settings: 0, board: 0 }, 'the sync switch is per device');
  const b = touch(d, completeNow(d, T0), T0);
  assert.equal(b.stamps.board, T0);
});

test('merging joins history and pieces from both devices without losing any', () => {
  const a = deviceWith([T0, T0 + MINUTE]);
  const b = deviceWith([T0 + 10 * MINUTE]);
  const merged = merge(a, toSynced(b));
  assert.equal(merged.history.length, 3);
  assert.equal(merged.pieces.length, 3);
  assert.equal(new Set(allCells(merged.pieces)).size, allCells(merged.pieces).length, 'no overlaps');
  // Merging again changes nothing.
  assert.deepEqual(merge(merged, toSynced(merged)).pieces, merged.pieces);
});

test('the newest settings edit wins, but the sync switch stays local', () => {
  const a = touch(fresh(), saveSettings(fresh(), { dailyMinutes: 60 }), T0);
  const b0 = saveSettings(fresh(), { syncEnabled: false });
  const b = touch(b0, saveSettings(b0, { dailyMinutes: 240 }), T0 + 1);
  const intoA = merge(a, toSynced(b));
  assert.equal(intoA.settings.dailyMinutes, 240);
  assert.equal(intoA.settings.syncEnabled, true);
  assert.equal(merge(b, toSynced(a)).settings.dailyMinutes, 240);
});

test('two devices converge after one round trip', () => {
  const a = deviceWith([T0]);
  const b = deviceWith([T0 + 5 * MINUTE]);
  // A merges B, sees a difference, and shares it as a fresh edit.
  const a2 = restamp(merge(a, toSynced(b)), T0 + 20 * MINUTE);
  // B adopts it and has nothing new to add.
  const b2 = merge(b, toSynced(a2));
  assert.equal(encode(toSynced(b2)), encode(toSynced(a2)));
});

test('the companion is a character you have, the same all day', () => {
  const piece = (kind: (typeof PIECE_KINDS)[number], n: number) => ({ id: `c${n}`, kind, earnedAt: T0 + n, spots: [] });
  const [a, b] = PIECE_KINDS.filter((k) => !isObject(k));
  const thing = PIECE_KINDS.find((k) => isObject(k))!;
  assert.equal(companionOf([], '2026-11-17'), null);
  assert.equal(companionOf([piece(thing, 0)], '2026-11-17'), null, 'things do not look out');
  const mine = [piece(a!, 0), piece(b!, 1), piece(b!, 2), piece(thing, 3)];
  const today = companionOf(mine, '2026-11-17');
  assert.equal(companionOf([...mine].reverse(), '2026-11-17'), today);
  assert.notEqual(companionOf(mine, '2026-11-18'), today, 'another one the next day');
});

test('development builds have every piece at hand, and those pieces never travel', () => {
  const d = deviceWith([T0]);
  const all = withCatalog(d.pieces);
  assert.equal(new Set(all.map((p) => p.kind)).size, PIECE_KINDS.length);
  assert.equal(withCatalog(all).length, all.length, 'added once');
  const dev = { ...d, pieces: all };
  assert.deepEqual(toSynced(dev).pieces, d.pieces, 'only real pieces are shared');
  assert.equal(pointsOf({ ...d, pieces: all }), pointsOf(d), 'and only real ones fill the bar');
});

import { applyBoard, layoutOf } from '../src/core/board.js';

test('saving the board applies every position at once, or none', () => {
  const pieces = [piece('a', 'circo-tambor', { x: 0, y: 0, flip: false }), piece('b', '1-12', null)];
  const ok = applyBoard(pieces, { a: { x: 4, y: 3, flip: false }, b: { x: 0, y: 0, flip: false } });
  assert.deepEqual(layoutOf(ok), { a: { x: 4, y: 3, flip: false }, b: { x: 0, y: 0, flip: false } });
  const clash = applyBoard(pieces, { b: { x: 0, y: 0, flip: false } }); // a is still there
  assert.equal(clash, pieces);
  assert.equal(applyBoard(pieces, { a: null })[0]!.placed, null);
});

test('saving several scenes at once changes all of them or none', () => {
  const pieces = owned(piece('a', '1-09', { x: 0, y: 0, flip: false }), piece('b', '1-12', null));
  const ok = applyBoards(pieces, {
    jardin: { a: { x: 3, y: 2, flip: false }, b: null },
    circo: { a: { x: 0, y: 0, flip: false, scene: 'circo' }, b: { x: 1, y: 0, flip: false, scene: 'circo' } },
  });
  assert.deepEqual(inGarden(ok)[0]!.placed, { x: 3, y: 2, flip: false });
  assert.deepEqual(viewOf(ok, CIRCUS)[1]!.placed, { x: 1, y: 0, flip: false, scene: 'circo' });
  const clash = { a: { x: 0, y: 0, flip: false, scene: 'circo' }, b: { x: 0, y: 0, flip: false, scene: 'circo' } };
  assert.equal(applyBoards(pieces, { jardin: { a: { x: 3, y: 2, flip: false } }, circo: clash }), pieces);
  const misfiled = { a: { x: 0, y: 0, flip: false } };
  assert.equal(applyBoards(pieces, { circo: misfiled }), pieces, 'a garden spot listed under the circus');
  assert.equal(applyBoards(pieces, { luna: {} }), pieces);
});

// ---- Perspective ----

import { apply, invert, squareToQuad } from '../src/core/perspective.js';

test('perspective sends the board corners to the ground corners and comes back', () => {
  const quad = [[250, 318], [1030, 318], [1250, 700], [30, 700]] as const;
  const m = squareToQuad(quad);
  const corners = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;
  corners.forEach(([u, v], i) => {
    const [x, y] = apply(m, u, v);
    assert.ok(Math.abs(x - quad[i]![0]) < 1e-6 && Math.abs(y - quad[i]![1]) < 1e-6);
  });
  const [u, v] = apply(invert(m), ...apply(m, 0.3, 0.7));
  assert.ok(Math.abs(u - 0.3) < 1e-9 && Math.abs(v - 0.7) < 1e-9);
  // Rows near the front look deeper than rows at the back (foreshortening).
  const rowH = (v0: number, v1: number) => apply(m, 0.5, v1)[1] - apply(m, 0.5, v0)[1];
  assert.ok(rowH(0.8, 1) > rowH(0, 0.2));
});

test('a parallelogram needs no foreshortening', () => {
  const m = squareToQuad([[0, 0], [10, 0], [12, 5], [2, 5]]);
  assert.deepEqual(apply(m, 0.5, 0.5), [6, 2.5]);
});

// ---- Floors ----

import { backgroundScene, floorsOf, openScenes } from '../src/core/board.js';
import {
  GIFT, giftOf, giveGifts, noteChanges, noteTried, normalizeProgress, POINTS, pointsOf, progressFrom, pushBar,
} from '../src/core/gifts.js';

const FLOORS = floorsOf(0);

test('raised floors hold characters that fit them, and scenery cells hold none', () => {
  const tarima = FLOORS.findIndex((f) => f.id === 'tarima');
  assert.ok(fits([], 'circo-tambor', { x: 1, y: 0, flip: false, floor: tarima }), 'the drum fits the platform');
  assert.ok(!fits([], 'circo-tambor', { x: 2, y: 0, flip: false, floor: tarima }), 'but not past its edge');
  assert.ok(!fits([], '1-02', { x: 0, y: 4, flip: false }), 'the bench stands on that lawn cell');
  assert.ok(!fits([], '1-02', { x: 0, y: 0, flip: false, floor: 99 }));
  const a = piece('a', 'circo-tambor', { x: 0, y: 0, flip: false, floor: tarima });
  assert.ok(fits([a], 'circo-tambor', { x: 0, y: 0, flip: false }), 'same cell numbers on another floor are free');
  assert.ok(!fits([a], '1-02', { x: 1, y: 0, flip: false, floor: tarima }));
});

test('when the lawn is full, characters go up to the raised floors', () => {
  let pieces: Piece[] = [];
  for (let i = 0; i < 60; i++) pieces = awardPiece(pieces, T0 + i * MINUTE);
  assert.ok(inGarden(pieces).some((p) => (p.placed?.floor ?? 0) > 0));
});

test('the theatre has its stage, its boxes and its stairs', () => {
  const ids = floorsOf(THEATRE).map((f) => f.id);
  for (const id of ['tablas', 'proscenio', 'pie', 'palco-izq-arriba', 'palco-der-abajo', 'escalera-izq-1']) {
    assert.ok(ids.includes(id), id);
  }
  const boxes = floorsOf(THEATRE).filter((f) => f.id.startsWith('palco-'));
  assert.equal(boxes.reduce((n, f) => n + f.cols * f.rows, 0), 8, 'eight places in the boxes');
});

test('floor and scene travel between devices', () => {
  const d = {
    ...deviceWith([T0]),
    pieces: owned(
      piece('a', 'circo-tambor', { x: 0, y: 0, flip: true, floor: 3 }),
      piece('b', '1-09', { x: 1, y: 0, flip: false, floor: 4, scene: 'circo' }),
    ),
  };
  const back = decode(encode(toSynced(d)))!.pieces;
  assert.deepEqual(inGarden(back)[0]!.placed, { x: 0, y: 0, flip: true, floor: 3 });
  assert.deepEqual(viewOf(back, CIRCUS)[1]!.placed, { x: 1, y: 0, flip: false, floor: 4, scene: 'circo' });
});

// ---- Scenes ----

const withPieces = (pieces: Piece[]): AppData => ({ ...fresh(), pieces, progress: progressFrom(pieces) });

test('who had backgrounds open before the gifts keeps them, and the bar starts from there', () => {
  assert.deepEqual(openScenes(fresh()), [], 'the first gift opens the first one');
  assert.deepEqual(openScenes(fresh(), true), [0, 1, 2], 'development opens them all');
  let pieces: Piece[] = [];
  for (let i = 0; i < 14; i++) pieces = awardPiece(pieces, T0 + i * MINUTE);
  assert.deepEqual(openScenes(withPieces(pieces)), [0]);
  pieces = awardPiece(pieces, T0 + 20 * MINUTE);
  const before = withPieces(pieces);
  assert.deepEqual(openScenes(before), [0, 1]);
  assert.equal(pointsOf(before), 0, 'old sessions are not paid again');
  assert.equal(giveGifts(before, T0 + 30 * MINUTE), before);
});

// ---- The bar and its gifts ----

/** What the background does with a change of the person. */
const change = (d: AppData, patch: Partial<AppData['settings']>, now = T0) => giveGifts(noteChanges(d, saveSettings(d, patch)), now);

test('trying something adds once, and each new site adds once too', () => {
  let d = change(createInitialData(), { dailyMinutes: 60 });
  assert.equal(pointsOf(d), POINTS.first);
  d = change(d, { dailyMinutes: 120 });
  assert.equal(pointsOf(d), POINTS.first, 'the second time it is just a setting');
  d = change(d, { background: 'arcos' });
  d = change(d, { background: 'rayos' });
  assert.equal(pointsOf(d), 3 * POINTS.first, 'each background has its first time');
  const sites = d.settings.blockedSites;
  d = change(d, { blockedSites: [...sites, 'reddit.com'] });
  const once = pointsOf(d);
  assert.equal(once, 3 * POINTS.first + POINTS.site);
  d = change(change(d, { blockedSites: [] }), { blockedSites: [...sites, 'reddit.com'] });
  assert.equal(pointsOf(d), once, 'taking it off and back, or the ones that come with Compaz, add nothing');
  assert.ok(!JSON.stringify(d.progress).includes('reddit'), 'its name is not kept');
  assert.equal(noteTried(d, 'otra cosa'), d);
  assert.equal(pointsOf(noteTried(noteTried(d, 'pantalla'), 'pantalla')), once + POINTS.first);
});

test('a full bar gives a background, while one is closed, and three things; then it starts again', () => {
  let d = giveGifts(pushBar(fresh(), true), T0);
  assert.equal(d.progress.given, 1);
  assert.equal(pointsOf(d), GIFT.size);
  assert.deepEqual(openScenes(d), [0]);
  const gift = giftOf(d, 1);
  assert.equal(gift.scene, 0);
  assert.equal(gift.kinds.length + gift.tracks.length, GIFT.pieces);
  assert.ok(d.pieces.every((p) => p.spots.length === 0), 'they wait in the collection');
  assert.equal(giveGifts(d, T0 + 1), d, 'only once');
  for (let n = 2; n <= 4; n++) d = giveGifts(pushBar(d, true), T0 + n * MINUTE);
  assert.deepEqual(openScenes(d), [0, 1, 2]);
  assert.equal(giftOf(d, 4).scene, -1);
  assert.equal(giftOf(d, 4).kinds.length + giftOf(d, 4).tracks.length, 3, 'without a closed background, the pieces keep coming');
  assert.equal(pointsOf(d), 4 * GIFT.size, 'its own pieces do not fill the bar');
});

test('music comes in gifts, at random, in place of a piece, and each track brings its medal', () => {
  const firsts = new Set<string>();
  for (let k = 0; k < 12; k++) {
    let d = fresh();
    const came: string[] = [];
    for (let n = 1; n <= 40; n++) {
      const at = T0 + k * DAY + n * MINUTE;
      d = giveMedals(giveGifts(pushBar(d, true), at), at);
      const gift = giftOf(d, n);
      assert.ok(gift.tracks.length <= 1);
      assert.equal(gift.kinds.length + gift.tracks.length, 3);
      for (const id of gift.tracks) assert.equal(d.medals[id as 'caja'], at);
      came.push(...gift.tracks);
    }
    assert.deepEqual([...came].sort(), ['caja', 'jardin', 'telon'], 'all of them, once');
    firsts.add(came[0]!);
  }
  assert.ok(firsts.size > 1, 'not always in the same order');
});

test('who had music from before keeps it, with its medal and no announcement', () => {
  const pieces = Array.from({ length: 12 }).reduce<Piece[]>((all, _, i) => awardPiece(all, T0 + i), []);
  const { tracks, ...before } = progressFrom(pieces);
  assert.deepEqual(tracks, { caja: 0, jardin: 0 });
  assert.deepEqual(normalizeProgress(before, pieces)!.tracks, tracks, 'data stored before this did not say it');
  assert.deepEqual(normalizeProgress({ ...before, tracks: {} }, pieces)!.tracks, {});
  const { medals } = giveMedals({ ...fresh(), progress: { ...before, tracks } }, T0);
  assert.ok(medals.jardin && medals.caja && !medals.telon);
  assert.deepEqual(medalsSince({ jardin: medals.jardin, caja: medals.caja }, 0), []);
  const d = { ...fresh(), progress: { ...fresh().progress, tracks: { telon: 3 } } };
  const shared = decode(encode(toSynced(d)))!;
  assert.equal(hasNews(fresh(), shared), false);
  assert.equal(hasNews(d, toSynced(fresh())), true);
  assert.deepEqual(merge(withPieces(pieces), shared).progress.tracks, { caja: 0, jardin: 0, telon: 3 });
});

test('a session left halfway goes on from there, without counting anything twice', () => {
  let d = cancel(start(fresh(), T0), T0 + 1.5 * MINUTE);
  assert.equal(resumable(d, T0 + 5 * MINUTE)!.done, 1);
  d = start(d, T0 + 5 * MINUTE);
  assert.ok(d.state.kind === 'focus' && d.state.endsAt === T0 + 29 * MINUTE, '24 minutes left');
  // Left again, and once more before the first minute.
  d = postpone(d, T0 + 15 * MINUTE, 10);
  d = cancel(start(d, T0 + 20 * MINUTE), T0 + 20 * MINUTE + 1000);
  assert.equal(resumable(d, T0 + 21 * MINUTE)!.done, 11);
  assert.equal(focusedMinutesOn(d.history, dayKey(T0)), 11);
  d = advance(start(d, T0 + 21 * MINUTE), T0 + 35 * MINUTE);
  assert.equal(d.state.kind, 'break');
  assert.equal(focusedMinutesOn(d.history, dayKey(T0)), 25, 'the whole one, once');
  assert.equal(d.pieces.length, 1, 'it is worth the same as any other');
  assert.equal(resumable(d, T0 + 36 * MINUTE), null);
});

test('what is left waits that day, for the same kind of session, and never forces', () => {
  const d = cancel(start(fresh(), T0), T0 + 10 * MINUTE);
  assert.equal(resumable(d, T0 + DAY), null);
  assert.equal(resumable(saveSettings(d, { profile: 'medium' }), T0), null);
  assert.ok(resumable(saveSettings(saveSettings(d, { profile: 'medium' }), { profile: 'gentle' }), T0), 'changing one\'s mind loses nothing');
  const whole = start(d, T0 + 11 * MINUTE, true);
  assert.ok(whole.state.kind === 'focus' && whole.state.endsAt === T0 + 36 * MINUTE);
  assert.equal(cancel(whole, T0 + 11 * MINUTE + 1000).pending, d.pending, 'a quick change of mind keeps it');
  assert.equal(advance(whole, T0 + 36 * MINUTE).pending, undefined);
  assert.equal(cancel(start(fresh(), T0), T0 + 1000).pending, undefined, 'less than a minute leaves nothing');
  assert.deepEqual(normalizePending(d.pending), d.pending);
  for (const bad of [null, 3, {}, { ...d.pending, done: 25 }, { ...d.pending, profile: 'x' }]) assert.equal(normalizePending(bad), undefined);
});

test('a gift waits for the session to end, and each session brings it closer', () => {
  let d = giveGifts(pushBar(start(fresh(), T0), true), T0);
  assert.equal(d.progress.given, 0, 'nothing interrupts');
  d = giveGifts(advance(d, T0 + 25 * MINUTE), T0 + 25 * MINUTE);
  assert.equal(d.state.kind, 'break');
  assert.equal(d.progress.given, 1);
  assert.equal(pointsOf(d), GIFT.size + POINTS.session);
  assert.equal(d.pieces.length, 1 + giftOf(d, 1).kinds.length, 'the session still brings its own');
  assert.ok(arrivedAt(d.pieces, T0 + 25 * MINUTE));
});

test('before the first scene, what the sessions bring waits in the collection', () => {
  const d = completeNow(fresh(), T0);
  assert.equal(d.pieces.length, 1);
  assert.deepEqual(d.pieces[0]!.spots, []);
  assert.deepEqual(openScenes(d), [], 'and it does not open one by itself');
  const opened = completeNow(giveGifts(pushBar(endBreak(d), true), T0 + MINUTE), T0 + 2 * MINUTE);
  assert.equal(opened.pieces.at(-1)!.spots.length, 1, 'then they go right in');
});

test('two devices join their bars without going back or giving twice', () => {
  const base = noteTried(fresh(), 'pantalla');
  const a = giveGifts(pushBar(base, true), T0);
  const b = giveGifts(pushBar(base, true), T0 + MINUTE);
  const shared = decode(encode(toSynced(b)))!;
  assert.deepEqual(shared.progress, b.progress);
  const joined = merge(a, shared);
  assert.equal(joined.progress.given, 1);
  assert.equal(joined.pieces.length, Math.max(a.pieces.length, b.pieces.length));
  assert.ok(pointsOf(joined) >= pointsOf(a));
  assert.equal(giveGifts(joined, T0 + 2 * MINUTE).progress.given, 1);
  // A new device takes the date of the old one: what was earned before the bar is not paid.
  let pieces: Piece[] = [];
  for (let i = 0; i < 20; i++) pieces = awardPiece(pieces, T0 + i * MINUTE);
  assert.equal(pointsOf(merge(createInitialData(), toSynced(withPieces(pieces)))), 0);
  // The same if it had already begun on its own, or if the old one does not know about the bar yet.
  const begun = giveGifts(noteTried(createInitialData(), 'pantalla'), T0);
  const old = toSynced(withPieces(pieces));
  for (const remote of [old, { ...old, progress: null }]) {
    assert.equal(giveGifts(merge(begun, remote), T0 + 60 * MINUTE).progress.given, 0);
    assert.equal(giveGifts(merge(createInitialData(), remote), T0 + 60 * MINUTE).progress.given, 0);
  }
  // One that shares from before the bar takes nothing away, and brings the music it had.
  const tracks = { ...a.progress.tracks, jardin: 0 };
  assert.deepEqual(merge(a, { ...shared, progress: null }).progress, { ...a.progress, tracks });
  assert.equal(hasNews(a, { ...toSynced(a), progress: null }), true);
});

test('the whole collection can always be completed, never with two repeats in a row before that', () => {
  for (const start of [T0, T0 + 12_345_678, T0 + 987_654_321]) {
    let pieces: Piece[] = [];
    const have = new Set<string>();
    let repeats = 0;
    while (have.size < PIECE_KINDS.length) {
      pieces = awardPiece(pieces, start + pieces.length * 30 * MINUTE);
      const { kind } = pieces[pieces.length - 1]!;
      repeats = have.has(kind) ? repeats + 1 : 0;
      assert.ok(repeats < 2, 'two repeats in a row');
      have.add(kind);
    }
    assert.ok(pieces.length < PIECE_KINDS.length * 2, `complete after ${pieces.length} sessions`);
  }
});

test('with storage full of repeats, missing pieces still arrive and survive loading', () => {
  const stored = (id: string, kind: Piece['kind']): Piece => ({ id, kind, earnedAt: 1, spots: [] });
  const full = Array.from({ length: PIECES_LIMIT }, (_, i) => stored(`r${i}`, 'circo-tambor'));
  const more = awardPiece(full, T0);
  assert.equal(more.length, PIECES_LIMIT + 1);
  assert.notEqual(more[PIECES_LIMIT]!.kind, 'circo-tambor');
  assert.equal(normalizePieces(more).length, PIECES_LIMIT + 1);
  const all = [...full, ...PIECE_KINDS.map((k) => stored(`k-${k}`, k))];
  assert.equal(awardPiece(all, T0).length, all.length, 'nothing missing and no room: nothing arrives');
  assert.equal(arrivedAt(awardPiece(all, T0), T0), null, 'and nothing is announced');
});

test('the collection book shows what arrived, what repeats and what is still to come', () => {
  const pieces = awardPiece([], T0);
  const { kind } = pieces[0]!;
  assert.deepEqual(arrivedAt(pieces, T0), { kind, count: 1 });
  assert.equal(arrivedAt(pieces, T0 + 1), null);
  const slots = SCENES.flatMap((_, i) => chapterOf(pieces, i));
  assert.equal(slots.length, PIECE_KINDS.length);
  assert.deepEqual(slots.filter((s) => s.count > 0), [{ kind, count: 1, since: T0 }]);
});

test('any character can stand in any scene', () => {
  assert.ok(fits([], 'circo-ninfa', { x: 0, y: 0, flip: false }), 'a bird in the garden');
  assert.ok(fits([], '1-06', { x: 0, y: 0, flip: false, floor: 4, scene: 'circo' }), 'a kitten on a trapeze');
  assert.ok(!fits([], '1-06', { x: 0, y: 0, flip: false, scene: 'luna' }), 'not in a scene that does not exist');
  const kitten = piece('k', 'circo-tambor', { x: 0, y: 0, flip: false });
  assert.ok(fits([kitten], 'circo-tucan', { x: 0, y: 0, flip: false, scene: 'circo' }), 'garden cells do not block the circus');
});

test('new pieces arrive in the chosen scene, and the background follows settings when it is open', () => {
  const [p] = awardPiece([], T0, CIRCUS);
  assert.equal(p!.spots[0]?.scene, 'circo');
  assert.equal(inGarden([p!])[0]!.placed, null, 'and wait in the garden tray');
  const data = { ...fresh(), settings: { ...fresh().settings, scene: 'circo' } };
  assert.equal(backgroundScene(data), -1, 'no scene is open yet');
  assert.equal(backgroundScene({ ...data, progress: { ...data.progress, scenes: { jardin: 1 } } }), 0, 'the circus is still closed');
  assert.equal(backgroundScene(data, true), 1, 'development shows it');
});

import { hasNews } from '../src/core/sync.js';

test('a device writes only when it brings something new, so versions never ping-pong', () => {
  const a = deviceWith([T0]);
  const shared = toSynced(a);
  assert.equal(hasNews(a, shared), false, 'nothing new: no write');
  // Another device on an older version shares the same data without a setting it does not know.
  const older = { ...shared, settings: { ...shared.settings, scene: undefined as unknown as string }, settingsAt: shared.settingsAt + 5 };
  assert.equal(hasNews(merge(a, older), older), false, 'a difference in form alone is not news');
  const b = completeNow(a, T0 + 30 * MINUTE);
  assert.equal(hasNews(b, shared), true, 'a new piece and session are news');
  assert.equal(hasNews({ ...a, pieces: withCatalog(a.pieces) }, shared), false, 'development pieces are not news');
});

// ---- Characters on top of others ----

import { holds, rootOf } from '../src/core/board.js';

test('a table, a drum and a hat hold one more character; it moves and leaves with them', () => {
  assert.ok(holds('circo-mesa') && holds('circo-tambor') && holds('circo-sombrero'));
  assert.ok(!holds('1-09'));
  const table = piece('t', 'circo-mesa', { x: 4, y: 2, flip: false });
  const cat = piece('c', '1-09', null);
  const bird = piece('b', 'circo-ninfa', null);
  let pieces = [table, cat, bird];
  pieces = placePiece(pieces, 'c', { x: 0, y: 0, flip: true, on: 't' });
  assert.deepEqual(pieces[1]!.placed, { x: 0, y: 0, flip: true, on: 't', z: 1 });
  assert.equal(placePiece(pieces, 'b', { x: 0, y: 0, flip: false, on: 't' }), pieces, 'only one on top');
  assert.equal(placePiece(pieces, 'b', { x: 0, y: 0, flip: false, on: 'c' }), pieces, 'a cat has no room on top');
  // The cat does not take floor cells: another piece can use the table's neighbours freely, and the table moves with it.
  pieces = placePiece(pieces, 't', { x: 7, y: 1, flip: false });
  assert.equal(rootOf(pieces, pieces[1]!)!.id, 't');
  assert.equal(unplacePiece(pieces, 't')[1]!.placed, null, 'sending the table to the tray takes the cat too');
});

test('stacks never loop, survive saving and travel between devices', () => {
  const drum = piece('d', 'circo-tambor', { x: 2, y: 3, flip: false });
  const hat = piece('h', 'circo-tucan', { x: 0, y: 0, flip: false, on: 'd' });
  const pieces = [drum, hat];
  assert.ok(!fits(pieces, 'circo-tambor', { x: 0, y: 0, flip: false, on: 'h' }, 'd'), 'the drum cannot go on the one standing on it');
  const saved = applyBoard(pieces, layoutOf(pieces));
  assert.deepEqual(saved, pieces);
  assert.equal(applyBoard(pieces, { h: { x: 0, y: 0, flip: false, on: 'nadie' } }), pieces);
  const back = decode(encode(toSynced({ ...deviceWith([T0]), pieces: owned(...pieces) })))!.pieces;
  assert.deepEqual(inGarden(back).find((p) => p.id === 'h')!.placed, { x: 0, y: 0, flip: false, on: 'd' });
  assert.equal(inGarden(normalizePieces([hat]))[0]!.placed, null, 'without its base it waits in the tray');
});

test('a stack in another scene keeps its scene', () => {
  const view = [
    piece('d', 'circo-tambor', { x: 1, y: 0, flip: false, scene: 'circo' }),
    piece('h', 'circo-tucan', { x: 0, y: 0, flip: false, on: 'd' }),
  ];
  const stored = withView(owned(piece('d', 'circo-tambor', null), piece('h', 'circo-tucan', null)), CIRCUS, view);
  assert.deepEqual(stored[1]!.spots, [{ x: 0, y: 0, flip: false, on: 'd', scene: 'circo' }]);
  const back = decode(encode(toSynced({ ...deviceWith([T0]), pieces: stored })))!.pieces;
  assert.deepEqual(viewOf(back, CIRCUS), view);
  assert.equal(inGarden(back)[1]!.placed, null);
});

test('only characters stand on top: never a thing on another thing', () => {
  const at = { x: 2, y: 1, flip: false, scene: 'teatro' };
  const box = [piece('c', 'teatro-caja', at)];
  const onBox = { x: 0, y: 0, flip: false, on: 'c' };
  assert.ok(fits(box, 'teatro-zorro-laud', onBox), 'a character that blinks can');
  assert.ok(fits(box, '1-09', onBox), 'a kitten can');
  assert.ok(!fits(box, 'teatro-barril', onBox), 'a barrel on a box cannot');
  assert.ok(!fits(box, 'teatro-trono', onBox), 'a throne on a box cannot');
  assert.ok(!fits(box, '1-02', onBox), 'a ball cannot either');
  // Stacks of things saved before this rule are not lost: the one on top waits in the tray.
  const old = normalizePieces(
    owned(piece('c', 'teatro-caja', null), piece('b', 'teatro-barril', null)).map((p, i) => ({
      ...p,
      spots: [i === 0 ? at : { ...onBox, scene: 'teatro' }],
    })),
  );
  assert.equal(old.length, 2);
  assert.deepEqual(old[1]!.spots, [], 'the barrel waits in the theatre tray');
});

test('the circus: every bird takes one cell, things stand behind, in front or hold one more', () => {
  const circus = castOf(CIRCUS);
  assert.equal(circus.length, 33);
  const birds = circus.filter((k) => !isObject(k));
  assert.equal(birds.length, 20);
  assert.ok(birds.every((k) => shapeSize(k).w === 1), 'every bird takes one cell');
  assert.deepEqual(birds.filter((k) => hangs(k)), ['circo-perico'], 'only the green parakeet hangs from its feet');
  assert.equal(shapeSize('circo-canon').w, 2);
  for (const k of ['circo-canon', 'circo-diana'] as const) assert.equal(layerOf(k), 'back', k);
  for (const k of ['circo-varita', 'circo-clavas', 'circo-pelotitas', 'circo-carro-palomitas', 'circo-carro-algodon'] as const) {
    assert.equal(layerOf(k), 'front', k);
  }
  for (const k of ['circo-mesa', 'circo-pelota', 'circo-monociclo', 'circo-sombrero'] as const) {
    assert.ok(holds(k) && shapeSize(k).w === 1, k);
  }
  for (const k of ['circo-tambor', 'circo-plataforma'] as const) assert.ok(holds(k) && shapeSize(k).w === 2, k);
});

// ---- Who is in front ----

import { nextZ } from '../src/core/board.js';

test('the last piece placed or earned is in front at its depth, and that order travels between devices', () => {
  let view: Placed[] = [piece('a', '1-09', { x: 0, y: 0, flip: false }), piece('b', '1-12', { x: 1, y: 0, flip: false })];
  assert.equal(nextZ(view), 1);
  view = placePiece(view, 'a', { x: 2, y: 0, flip: false });
  view = placePiece(view, 'b', { x: 3, y: 0, flip: false });
  assert.ok(view[1]!.placed!.z! > view[0]!.placed!.z!, 'b was placed after a');
  const pieces = awardPiece(withView(owned(...view), 0, view), T0);
  assert.equal(inGarden(pieces)[2]!.placed!.z, 3, 'a new piece goes in front too');
  const back = decode(encode(toSynced({ ...deviceWith([T0]), pieces })))!.pieces;
  assert.deepEqual(inGarden(back).map((p) => p.placed?.z), [1, 2, 3]);
});

// ---- Sizes ----

import { adjustPiece, sizeOf } from '../src/core/board.js';

test('a piece can be a little bigger or smaller, and takes the cells of its size', () => {
  assert.deepEqual([sizeOf(undefined), sizeOf(9), sizeOf(0), sizeOf(1.12), sizeOf('2')], [1, 1.4, 0.6, 1.1, 1]);
  const view = [piece('a', 'circo-tambor', { x: 3, y: 1, flip: false, z: 2 }), piece('b', '1-09', { x: 5, y: 1, flip: false })];
  const small = adjustPiece(view, 'a', true, 0.6);
  assert.deepEqual(small[0]!.placed, { x: 3, y: 1, flip: true, z: 2, size: 0.6 }, 'one cell, still in its place and order');
  assert.equal(cellsAt('circo-tambor', small[0]!.placed!).length, 1);
  assert.equal(adjustPiece(view, 'a', false, 1.4), view, 'three cells do not fit beside the kitten');
  assert.equal(cellsAt('circo-tambor', adjustPiece(view.slice(0, 1), 'a', false, 1.4)[0]!.placed!).length, 3);
  assert.equal(cellsAt('1-09', adjustPiece(view, 'b', false, 1.4)[1]!.placed!).length, 1, 'a kitten stays in its cell');
  assert.deepEqual(adjustPiece(small, 'a', false, 1)[0]!.placed!.size, undefined, 'its own size is not stored');
});

test('a size is kept per scene, on top of others too, and travels between devices', () => {
  const pieces = owned(
    piece('d', 'circo-tambor', { x: 3, y: 1, flip: false, size: 1.2 }),
    piece('b', '1-09', { x: 0, y: 0, flip: false, on: 'd', size: 0.8 }),
  );
  const loaded = normalizePieces(pieces);
  assert.deepEqual(inGarden(loaded).map((p) => p.placed?.size), [1.2, 0.8]);
  const back = decode(encode(toSynced({ ...deviceWith([T0]), pieces: loaded })))!.pieces;
  assert.deepEqual(back, loaded);
  const [bad] = normalizePieces([{ ...pieces[0]!, spots: [{ x: 3, y: 1, flip: false, size: 'grande' }] }]);
  assert.equal(inGarden([bad!])[0]!.placed!.size, undefined);
});

// ---- One background ----

import { activeBackground, openBackgrounds } from '../src/core/backgrounds.js';

test('designs come with Compaz and scenes open later; exactly one is in use', () => {
  assert.deepEqual(openBackgrounds(fresh()), ['franjas', 'circulos', 'arcos', 'rayos']);
  const d = saveSettings(fresh(), { background: 'rayos' });
  assert.deepEqual(activeBackground(d), { kind: 'design', id: 'rayos' });
  assert.equal(d.settings.scene, 'jardin', 'characters keep arriving in the last scene');
  const circus = saveSettings(d, { background: 'circo' });
  assert.equal(circus.settings.scene, 'circo');
  assert.equal(activeBackground(circus).id, 'franjas', 'no scene here yet');
  const garden = { ...circus, progress: { ...circus.progress, scenes: { jardin: 1 } } };
  assert.equal(activeBackground(garden).id, 'jardin', 'the circus is still closed here');
  assert.equal(normalizeProgress({ scenes: { circo: 1 } }, [])!.scenes.jardin, 0, 'who began with the garden open keeps it');
  assert.equal(activeBackground(circus, true).id, 'circo');
  assert.equal(saveSettings(d, { background: 'nada' }).settings.background, 'franjas');
});

test('a device from before, that only knows the scene, still changes the background', () => {
  assert.equal(saveSettings(saveSettings(fresh(), { background: 'jardin' }), { scene: 'teatro' }).settings.background, 'teatro');
  assert.equal(saveSettings(saveSettings(fresh(), { background: 'arcos' }), { scene: 'teatro' }).settings.background, 'arcos');
});

// ---- Colours ----

import { readFileSync } from 'node:fs';
import { FACES, FACE_FONTS, nextFace, type FaceId } from '../src/core/face.js';
import { nextColour, nextPalette, PALETTES, type PaletteId, type Tone } from '../src/core/palette.js';

test('four palettes, one after another, and the chosen one travels between devices', () => {
  assert.equal(PALETTES.length, 4);
  assert.deepEqual(PALETTES.map(nextPalette), [...PALETTES.slice(1), PALETTES[0]]);
  const d = saveSettings(fresh(), { palette: 'verde' });
  assert.equal(decode(encode(toSynced(d)))!.settings.palette, 'verde');
  assert.equal(saveSettings(d, { palette: 'fucsia' as never }).settings.palette, 'azul');
});

test('every palette can be read: AA for texts, and figures that stand out from the paper', () => {
  const css = readFileSync('src/shared/base.css', 'utf8');
  const read = (block: string) => Object.fromEntries([...block.matchAll(/--([a-z-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1]!, m[2]!]));
  const block = (from: string) => css.slice(css.indexOf(from), css.indexOf('}', css.indexOf(from)));
  const rgb = (hex: string) => [1, 3, 5].map((n) => parseInt(hex.slice(n, n + 2), 16));
  const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v * k + b[i]! * (1 - k));
  const light = (c: number[]) =>
    c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0);
  const contrast = (a: number[], b: number[]) => {
    const [low, high] = [light(a), light(b)].sort((x, y) => x - y) as [number, number];
    return (high + 0.05) / (low + 0.05);
  };
  const base = read(block(':root {'));
  for (const id of PALETTES) {
    const c = { ...base, ...(id === 'azul' ? {} : read(block(`[data-palette='${id}'] {`))) };
    const [paper, ink, night, onInk, dot] = [c.paper!, c.ink!, c.night!, c['on-ink']!, c.dot!].map(rgb) as [number[], number[], number[], number[], number[]];
    const surface = c.surface ? rgb(c.surface) : mix(paper, [255, 255, 255], 0.22);
    const dotInk = c['dot-ink'] ? rgb(c['dot-ink']) : ink;
    const muted = mix(night, paper, 0.84);
    const at = (name: string, a: number[], b: number[], least: number) =>
      assert.ok(contrast(a, b) >= least, `${id}: ${name} ${contrast(a, b).toFixed(2)}`);
    at('text on paper', night, paper, 4.5);
    at('muted on paper', muted, paper, 4.5);
    at('muted on a card', muted, surface, 4.5);
    at('accent on a card', ink, surface, 4.5);
    at('button', onInk, ink, 4.5);
    at('icon on its point', dotInk, dot, 4.5);
    at('figures', ink, paper, 3);
  }
});

test('over a scene, eight flat colours one after another, each one from its own pair', () => {
  const seen: string[] = [];
  let at: { palette: PaletteId; tone: Tone } = { palette: 'azul', tone: 'ink' };
  for (let i = 0; i < 8; i++) {
    seen.push(`${at.palette}-${at.tone}`);
    at = nextColour(at.palette, at.tone);
  }
  assert.equal(new Set(seen).size, 8);
  assert.deepEqual(at, { palette: 'azul', tone: 'ink' });
  const d = saveSettings(fresh(), { palette: 'morado', tone: 'paper' });
  assert.equal(decode(encode(toSynced(d)))!.settings.tone, 'paper');
  assert.equal(saveSettings(d, { background: 'arcos' }).settings.palette, 'morado');
  assert.equal(saveSettings(d, { tone: 'otro' as never }).settings.tone, 'ink');
});

// ---- Pieces moved right on the screen ----

import { placesFor, roomFor, stepPiece } from '../src/core/board.js';

test('a piece asked into a scene goes near its middle, and not over another', () => {
  const cat = (id: string, placed: Placed['placed'] = null): Placed => ({ id, kind: '1-09', earnedAt: 1, placed });
  const first = roomFor([], '1-09', 0)!;
  assert.ok(Math.abs(first.x - 4.5) <= 1 && first.y === 2, JSON.stringify(first));
  const second = roomFor([cat('a', first)], '1-09', 0)!;
  assert.notDeepEqual(second, first);
  assert.ok(fits([cat('a', first)], '1-09', second));
  assert.equal(roomFor([], '1-09', CIRCUS)!.scene, 'circo');
  // A cart takes no room of its own, but it does not hide who is already there.
  const cart = roomFor([cat('a', roomFor([], '1-09', CIRCUS))], 'circo-carro-algodon', CIRCUS)!;
  assert.notDeepEqual([cart.x, cart.y], [roomFor([], '1-09', CIRCUS)!.x, roomFor([], '1-09', CIRCUS)!.y]);
});

test('with the keyboard: a step passes over others, and every place with room is offered once', () => {
  const at = (x: number, y: number) => ({ x, y, flip: true, size: 1.2 });
  const pieces: Placed[] = [
    { id: 'a', kind: '1-09', earnedAt: 1, placed: at(2, 2) },
    { id: 'b', kind: '1-09', earnedAt: 2, placed: at(3, 2) },
  ];
  const moved = stepPiece(pieces, 'a', 1, 0)[0]!.placed!;
  assert.deepEqual([moved.x, moved.y, moved.flip, moved.size], [4, 2, true, 1.2]);
  assert.equal(stepPiece([{ ...pieces[0]!, placed: at(0, 0) }], 'a', -1, 0)[0]!.placed!.x, 0);
  const places = placesFor(pieces, 'a', 0);
  assert.equal(places.length, floorsOf(0).length);
  assert.ok(places.every((p) => p.flip && p.size === 1.2 && fits(pieces, '1-09', p, 'a')));
});

// ---- Medals ----

import { DESIGNS } from '../src/core/poster.js';
import { giveMedals, joinMedals, MEDALS, medalsFrom, medalsSince } from '../src/core/medals.js';

const DAY = 24 * 60 * MINUTE;

test('medals arrive with good moments, once, and are never lost', () => {
  let d = giveMedals(completeNow(fresh(), T0), T0);
  assert.deepEqual(Object.keys(d.medals), ['primera']);
  assert.equal(giveMedals(d, T0 + DAY), d, 'only once, with its first date');
  // Three days, any of them.
  d = giveMedals(completeNow(d, T0 + 5 * DAY), T0 + 5 * DAY);
  assert.ok(!('tres' in d.medals));
  d = giveMedals(completeNow(d, T0 + 30 * DAY), T0 + 30 * DAY);
  assert.equal(d.medals.tres, T0 + 30 * DAY);
  // The day, the deep one and the own one.
  d = giveMedals(completeNow(saveSettings(d, { dailyMinutes: 60, profile: 'deep' }), T0 + 31 * DAY), T0 + 31 * DAY);
  assert.ok(d.medals.dia && d.medals.profunda && !d.medals.medida);
  d = giveMedals(completeNow(saveSettings(d, { profile: 'own', ownFocus: 5 }), T0 + 32 * DAY), T0 + 32 * DAY);
  assert.ok(d.medals.medida);
  const { medals } = giveMedals({ ...saveSettings(d, { dailyMinutes: 900 }), history: [] }, T0 + 40 * DAY);
  assert.deepEqual(medals, d.medals, 'nothing that changes later takes one away');
});

test('cancelling gives none, and a session is never interrupted by one', () => {
  const d = giveMedals(cancel(start(fresh(), T0), T0 + 10 * MINUTE), T0 + 10 * MINUTE);
  assert.deepEqual(d.medals, {});
  const busy = start(noteTried(fresh(), 'acomodar'), T0);
  assert.equal(giveMedals(busy, T0 + MINUTE), busy);
  assert.ok(giveMedals({ ...busy, state: { kind: 'idle' } }, T0).medals.pantalla);
});

test('a whole break has its medal; leaving it before does not', () => {
  const d = completeNow(fresh(), T0);
  assert.ok(!('recreo' in endBreak(d).medals));
  const rest = advance(d, T0 + 60 * MINUTE);
  assert.ok(rest.medals.recreo! < T0 + 60 * MINUTE, 'at the moment it ended');
});

test('who comes from before has the medals already deserved, without announcing them', () => {
  const old = completeNow(fresh(), T0);
  const medals = medalsFrom(old);
  assert.deepEqual(Object.keys(medals), ['primera']);
  assert.deepEqual(medalsSince(medals, 0), []);
  assert.deepEqual(medalsSince({ ...medals, regalo: T0, dia: T0 - 1 }, 0), ['dia', 'regalo']);
});

test('medals travel between devices and keep their first date', () => {
  const a = { ...fresh(), medals: { primera: T0, dia: T0 + 5 } };
  const b = { ...fresh(), medals: { primera: T0 + 9, regalo: T0 + 1 } };
  const shared = decode(encode(toSynced(b)))!;
  assert.deepEqual(shared.medals, b.medals);
  assert.deepEqual(merge(a, shared).medals, { primera: T0, dia: T0 + 5, regalo: T0 + 1 });
  assert.equal(hasNews(a, shared), true);
  assert.equal(hasNews(merge(a, shared), toSynced(merge(a, shared))), false);
  assert.deepEqual(merge(a, { ...shared, medals: null }).medals, a.medals);
  assert.deepEqual(joinMedals({}, { nada: 3 } as never), {});
  assert.equal(MEDALS.length, 15);
});

test('taking things apart and a session over a composition of one\'s own have their medals', () => {
  assert.ok(giveMedals(noteTried(fresh(), 'piezas'), T0).medals.piezas);
  assert.ok(giveMedals(noteTried(fresh(), 'reloj'), T0).medals.reloj);
  const d = saveSettings(fresh(), { background: 'rayos' });
  const later = T0 + 5 * 60 * MINUTE;
  assert.ok(!('obra' in advance(start(d, T0, false, ['franjas']), later).medals), 'another design is the one arranged');
  assert.ok(!('obra' in cancel(start(d, T0, false, ['rayos']), T0 + MINUTE).medals), 'only when it is completed');
  for (const id of DESIGNS) {
    const mine = start(saveSettings(fresh(), { background: id }), T0, false, [id]);
    const { endsAt } = mine.state as { endsAt: number };
    assert.equal(advance(mine, later).medals.obra, endsAt, id);
  }
});

// ---- The typeface of the clock ----

test('the typeface goes around, travels between devices and never stays unknown', () => {
  let at: FaceId = 'sistema';
  const seen = FACES.map(() => (at = nextFace(at)));
  assert.equal(new Set(seen).size, FACES.length);
  assert.equal(at, 'sistema');
  const d = saveSettings(fresh(), { face: 'cartel' });
  assert.equal(decode(encode(toSynced(d)))!.settings.face, 'cartel');
  assert.equal(saveSettings(d, { palette: 'morado' }).settings.face, 'cartel');
  assert.equal(saveSettings(d, { face: 'otra' as never }).settings.face, 'sistema');
});

test('every typeface has its file, its licence and its place in the styles', () => {
  const css = readFileSync('src/screen/screen.css', 'utf8');
  for (const id of FACES.filter((f) => f !== 'sistema')) {
    const { family, time, line } = FACE_FONTS[id];
    assert.equal(time, line);
    const rule = css.match(new RegExp(`font-family: '${family.replaceAll('"', '')}'; font-weight: ${time}; src: url\\('\\.\\./fuentes/([a-z-]+)\\.woff2'`));
    assert.ok(rule, id);
    assert.equal(readFileSync(`public/fuentes/${rule[1]}.woff2`).subarray(0, 4).toString(), 'wOF2');
    assert.match(readFileSync(`public/fuentes/${rule[1]}-OFL.txt`, 'utf8'), /SIL Open Font License/i);
  }
});

test('two pages changing the list of sites never undo each other', () => {
  const base = ['youtube.com', 'tiktok.com'];
  // Added in the popup, nothing written here.
  assert.deepEqual(mergeSites(base, base, [...base, 'x.com']), [...base, 'x.com']);
  // Removed in the popup.
  assert.deepEqual(mergeSites(base, base, ['youtube.com']), ['youtube.com']);
  // Both at once: here reddit in and tiktok out, there x in.
  assert.deepEqual(mergeSites(base, ['youtube.com', 'reddit.com'], [...base, 'x.com']), ['youtube.com', 'reddit.com', 'x.com']);
  // The same one in both places is there once.
  assert.deepEqual(mergeSites(base, [...base, 'x.com'], [...base, 'x.com']), [...base, 'x.com']);
});
