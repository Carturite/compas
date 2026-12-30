import assert from 'node:assert/strict';
import { test } from 'node:test';
import { awardPiece } from '../src/core/board.js';
import { createInitialData } from '../src/core/config.js';
import { saveSettings, start } from '../src/core/machine.js';
import { chosenTrack, musicFor, scoreOf, TRACKS, trackSlots } from '../src/core/music.js';
import { decode, encode, merge, toSynced } from '../src/core/sync.js';

const having = (tracks: Record<string, number>) => {
  const data = createInitialData();
  return { ...data, progress: { ...data.progress, tracks } };
};

test('every track is a soft loop of about a minute, always the same', () => {
  for (const id of TRACKS) {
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

test('it starts with two tracks; the others come in gifts and say when', () => {
  assert.deepEqual(trackSlots(createInitialData()).filter((t) => t.open).map((t) => t.id), ['norte', 'marea']);
  const data = { ...having({ caja: 2 }), pieces: awardPiece([], 5000).map((p) => ({ ...p, id: 'g2-0' })) };
  assert.deepEqual(trackSlots(data).find((t) => t.id === 'caja'), { id: 'caja', open: true, since: data.pieces[0]!.earnedAt });
  assert.equal(trackSlots(having({ caja: 0 })).find((t) => t.id === 'caja')!.since, 0, 'the ones from before are not news');
  assert.ok(trackSlots(createInitialData(), true).every((t) => t.open));
});

test('music is off by default, and sounds only with a page of Compaz open', () => {
  const data = having({ caja: 1 });
  const on = saveSettings(data, { musicOn: true, music: 'caja' });
  assert.equal(musicFor(on), null);
  assert.equal(musicFor(start(on, 0)), null, 'a session alone is silent');
  assert.deepEqual(musicFor(on, false, true), { track: 'caja', volume: 40 });
  assert.equal(musicFor(data, false, true), null, 'an open page never turns it on');
  assert.deepEqual(musicFor(start(on, 0), false, true), { track: 'caja', volume: 40 });
  assert.equal(musicFor(start(saveSettings(on, { musicVolume: 0 }), 0), false, true), null);
  assert.equal(chosenTrack({ ...on, progress: createInitialData().progress }), 'norte', 'a closed track waits');
  assert.equal(saveSettings(data, { music: 'nada' }).settings.music, 'norte');
});

test('the chosen track travels; whether a device sounds does not', () => {
  const here = saveSettings(createInitialData(), { musicOn: true, music: 'caja', musicVolume: 80 });
  const shared = decode(encode({ ...toSynced(here), settingsAt: 5 }))!;
  assert.ok(!('musicOn' in shared.settings) && !('musicVolume' in shared.settings));
  const there = merge(createInitialData(), shared).settings;
  assert.deepEqual([there.music, there.musicOn, there.musicVolume], ['caja', false, 40]);
});
