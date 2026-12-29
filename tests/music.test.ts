import assert from 'node:assert/strict';
import { test } from 'node:test';
import { awardPiece } from '../src/core/board.js';
import { createInitialData } from '../src/core/config.js';
import { saveSettings, start } from '../src/core/machine.js';
import { chosenTrack, musicFor, scoreOf, trackOpenedAt, TRACKS, trackSlots } from '../src/core/music.js';
import { decode, encode, merge, toSynced } from '../src/core/sync.js';
import type { Piece } from '../src/core/types.js';

const earn = (n: number) => {
  let pieces: Piece[] = [];
  for (let i = 1; i <= n; i++) pieces = awardPiece(pieces, i * 1000);
  return pieces;
};

test('every track is a soft loop of about a minute, always the same', () => {
  for (const { id } of TRACKS) {
    const score = scoreOf(id);
    assert.deepEqual(score, scoreOf(id), id);
    assert.ok(score.length > 45 && score.length < 75, `${id}: ${score.length} s`);
    for (const n of score.notes) {
      assert.ok(n.at >= 0 && n.at < score.length, `${id}: inside the loop`);
      assert.ok(n.midi >= 33 && n.midi <= 92, `${id}: neither rumble nor whistle (${n.midi})`);
      assert.ok(n.gain > 0 && n.gain <= 0.6, id);
    }
  }
});

test('tracks open with earned pieces, say when, and never close', () => {
  assert.deepEqual(trackSlots([]).map((t) => t.open), [true, false, false, false, false]);
  const pieces = earn(10);
  assert.deepEqual(trackSlots(pieces)[1], { id: 'caja', unlock: 10, open: true, since: 10_000 });
  assert.equal(trackOpenedAt(pieces, 10_000), 'caja');
  assert.equal(trackOpenedAt(earn(11), 11_000), null);
  assert.ok(trackSlots([], true).every((t) => t.open));
});

test('music is off by default, and sounds while focusing or with a page of Compaz open', () => {
  const data = { ...createInitialData(), pieces: earn(10) };
  assert.equal(musicFor(start(data, 0)), null);
  const on = saveSettings(data, { musicOn: true, music: 'caja' });
  assert.equal(musicFor(on), null, 'not in pause');
  assert.deepEqual(musicFor(on, false, true), { track: 'caja', volume: 40 });
  assert.equal(musicFor(data, false, true), null, 'an open page never turns it on');
  assert.deepEqual(musicFor(start(on, 0)), { track: 'caja', volume: 40 });
  assert.equal(musicFor(start(saveSettings(on, { musicVolume: 0 }), 0)), null);
  assert.equal(chosenTrack({ ...on, pieces: [] }), 'jardin', 'a closed track waits');
  assert.equal(saveSettings(data, { music: 'nada' }).settings.music, 'jardin');
});

test('the chosen track travels; whether a device sounds does not', () => {
  const here = saveSettings(createInitialData(), { musicOn: true, music: 'caja', musicVolume: 80 });
  const shared = decode(encode({ ...toSynced(here), settingsAt: 5 }))!;
  assert.ok(!('musicOn' in shared.settings) && !('musicVolume' in shared.settings));
  const there = merge(createInitialData(), shared).settings;
  assert.deepEqual([there.music, there.musicOn, there.musicVolume], ['caja', false, 40]);
});
