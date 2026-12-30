import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { DEFAULT_SITES } from '../src/core/config.js';
import { ES } from '../src/shared/strings.es.js';
import { Browser } from './browser.js';

/** The background as a whole: that a session blocks, keeps, tells and lets go, whatever happens to the browser. */

const SITES = [...DEFAULT_SITES].sort();
/** Nine in the morning, far from midnight. */
const MORNING = new Date(2027, 2, 9, 9).getTime();
const warn = console.warn;

beforeEach(() => {
  mock.timers.enable({ apis: ['Date'], now: MORNING });
  // What goes wrong on purpose says so in the console.
  console.warn = () => undefined;
});
afterEach(() => {
  mock.timers.reset();
  console.warn = warn;
});

test('a session blocks the sites, and frees them when it ends', async () => {
  const b = await new Browser().open();
  assert.deepEqual(b.blocked, []);
  await b.send({ type: 'start' });
  assert.deepEqual(b.blocked, SITES);
  const running = b.data;
  assert.equal(running.state.kind, 'focus');
  assert.match(b.badge.icon, /focus/);

  await b.pass(24);
  assert.deepEqual(b.blocked, SITES);
  assert.deepEqual(b.notes, []);

  await b.pass(1);
  assert.equal(b.data.state.kind, 'break');
  assert.deepEqual(b.blocked, []);
  assert.equal(b.data.pieces.length, 1);
  assert.deepEqual(b.notes, [ES.notify.focusDone]);

  await b.pass(5);
  assert.equal(b.data.state.kind, 'idle');
  assert.deepEqual(b.notes, [ES.notify.focusDone, ES.notify.breakDone]);
  assert.equal(b.badge.text, '');
  assert.equal(b.alarms.size, 0);
});

test('it ends on time, not at the next minute of the toolbar', async () => {
  const b = await new Browser().open();
  await b.send({ type: 'start' });
  await b.pass(24.5);
  // Looking at it starts the minute of the toolbar again.
  await b.send({ type: 'getSnapshot' });
  await b.pass(0.5);
  assert.equal(b.data.state.kind, 'break');
  assert.deepEqual(b.blocked, []);
});

test('tabs already open go to the calm page, which remembers where they were', async () => {
  const b = await new Browser({ tabs: [{ id: 1, url: 'https://www.youtube.com/watch?v=1' }, { id: 2, url: 'https://notyoutube.com/' }] }).open();
  await b.send({ type: 'start' });
  assert.deepEqual(b.tabs.map((t) => t.url), ['chrome-extension://compaz/blocked/blocked.html#https://www.youtube.com/watch?v=1', 'https://notyoutube.com/']);
});

test('closing the browser in the middle: the session is still there', async () => {
  const b = await new Browser().open();
  await b.send({ type: 'start' });
  await b.pass(10);
  b.close();
  mock.timers.setTime(Date.now() + 5 * 60_000);
  await b.open('startup');
  assert.equal(b.data.state.kind, 'focus');
  assert.deepEqual(b.blocked, SITES);
  await b.pass(10);
  assert.equal(b.data.state.kind, 'break');
  assert.deepEqual(b.blocked, []);
});

test('opening it the next day: nothing stays blocked, and the session counts once', async () => {
  const b = await new Browser().open();
  await b.send({ type: 'start' });
  b.close();
  mock.timers.setTime(Date.now() + 24 * 60 * 60_000);
  await b.open('startup');
  assert.equal(b.data.state.kind, 'idle');
  assert.deepEqual(b.blocked, []);
  assert.deepEqual(b.data.history.map((h) => [h.outcome, h.focusedMinutes]), [['completed', 25]]);
  await b.pass(3);
  assert.equal(b.data.history.length, 1);
});

test('leaving frees the sites at once, and the minutes count', async () => {
  const b = await new Browser().open();
  await b.send({ type: 'start' });
  await b.pass(7);
  const snap = await b.send({ type: 'cancel' });
  assert.deepEqual(b.blocked, []);
  assert.equal(snap.todayMinutes, 7);
  assert.equal(snap.resume, 18);
});

test('strict mode waits, and turning it off is always a way out', async () => {
  const b = await new Browser().open();
  await b.save({ strictMode: true, strictWaitMinutes: 20 });
  await b.send({ type: 'start' });
  await b.send({ type: 'cancel' });
  assert.equal(b.data.state.kind, 'waiting');
  assert.deepEqual(b.blocked, SITES);
  await b.pass(20);
  assert.deepEqual(b.blocked, []);

  await b.send({ type: 'start' });
  await b.send({ type: 'cancel' });
  assert.deepEqual(b.blocked, SITES);
  await b.save({ strictMode: false });
  assert.deepEqual(b.blocked, []);
});

test('postponing reminds once', async () => {
  const b = await new Browser().open();
  await b.send({ type: 'start' });
  await b.send({ type: 'postpone', minutes: 10 });
  assert.deepEqual(b.blocked, []);
  await b.pass(9);
  assert.deepEqual(b.notes, []);
  await b.pass(30);
  assert.deepEqual(b.notes, [ES.notify.reminder]);
});

test('changing the list in the middle of a session blocks and frees right then', async () => {
  const b = await new Browser({ access: [...SITES, 'x.com'] }).open();
  await b.send({ type: 'start' });
  await b.save({ blockedSites: ['youtube.com', 'x.com'] });
  assert.deepEqual(b.blocked, ['x.com', 'youtube.com']);
});

test('a site without permission is told, and is blocked as soon as it is given', async () => {
  const b = await new Browser().open();
  assert.deepEqual((await b.save({ blockedSites: ['youtube.com', 'x.com'] })).closed, ['x.com']);
  await b.send({ type: 'start' });
  assert.deepEqual(b.blocked, ['youtube.com']);
  await b.allow('x.com', true);
  assert.deepEqual(b.blocked, ['x.com', 'youtube.com']);
  await b.allow('youtube.com', false);
  assert.deepEqual(b.blocked, ['x.com']);
});

test('two pages asking at the same time: neither change is lost', async () => {
  const b = await new Browser().open();
  await Promise.all([b.save({ dailyMinutes: 120 }), b.send({ type: 'start' }), b.save({ profile: 'deep' }), b.send({ type: 'tried', what: 'pantalla' })]);
  const { settings, state, progress } = b.data;
  assert.deepEqual([settings.dailyMinutes, settings.profile, state.kind], [120, 'deep', 'focus']);
  assert.ok(progress.done.includes('pantalla'));
});

for (const what of ['sync', 'notifications', 'toolbar', 'music'] as const) {
  test(`a session goes on from beginning to end without: ${what}`, async () => {
    const b = await new Browser({ hiddenPage: true }).open();
    b.openPages = 1;
    await b.save({ musicOn: true });
    b.broken.add(what);
    await b.send({ type: 'start' });
    assert.deepEqual(b.blocked, SITES);
    await b.pass(25);
    assert.equal(b.data.state.kind, 'break');
    assert.deepEqual(b.blocked, []);
    assert.equal(b.data.pieces.length, 1);
  });
}

test('a tab that closes just when the session starts does not break it', async () => {
  const b = await new Browser({ tabs: [{ id: 1, url: 'https://youtube.com/' }] }).open();
  b.broken.add('tabs');
  assert.ok(await b.send({ type: 'start' }), 'the page gets its answer');
  assert.deepEqual(b.blocked, SITES);
  await b.pass(25);
  assert.equal(b.data.state.kind, 'break');
  assert.deepEqual(b.blocked, []);
});

test('what is earned on one device arrives at the other, and they stop writing', async () => {
  const sync = new Map<string, unknown>();
  const home = await new Browser({ sync }).open();
  await home.save({ blockedSites: ['youtube.com'], palette: 'verde' });
  await home.send({ type: 'start' });
  await home.pass(31);
  home.close();

  const work = await new Browser({ sync }).open();
  assert.deepEqual(work.data.pieces.map((p) => p.id), home.data.pieces.map((p) => p.id));
  assert.deepEqual([work.data.settings.palette, work.data.settings.blockedSites], ['verde', ['youtube.com']]);
  // The session of one is not the session of the other.
  assert.equal(work.data.state.kind, 'idle');
  await work.settle();
  const { syncWrites } = work;
  for (let i = 0; i < 5; i++) await work.send({ type: 'getSnapshot' });
  await work.settle();
  assert.equal(work.syncWrites, syncWrites);
});

test('with sync off, nothing leaves this device', async () => {
  const b = new Browser();
  await b.open();
  await b.save({ syncEnabled: false });
  const { syncWrites } = b;
  await b.send({ type: 'start' });
  await b.pass(31);
  assert.equal(b.syncWrites, syncWrites);
});

test('the hidden page of the music lives only while it sounds', async () => {
  const b = await new Browser({ hiddenPage: true }).open();
  await b.save({ musicOn: true });
  await b.send({ type: 'start' });
  await b.settle();
  assert.equal(b.hiddenPages, 0, 'a session with no page of Compaz open is silent');
  const look = async (openPages: number) => {
    b.openPages = openPages;
    // What a page does when it opens, and the hidden page when the last one closes.
    await b.send({ type: 'getSnapshot' });
    await b.settle();
    return b.hiddenPages;
  };
  assert.equal(await look(1), 1);
  assert.equal(await look(2), 1, 'many pages, only one that sounds');
  assert.equal(await look(1), 1);
  assert.equal(await look(0), 0, 'the session goes on, in silence');
  assert.equal(b.data.state.kind, 'focus');
});

test('messages that are not of compaz are left alone', async () => {
  const b = await new Browser().open();
  for (const odd of [null, 'start', { type: 'start' }, { v: 2, payload: { type: 'start' } }, { music: null }]) assert.equal(b.receives(odd), false);
  await b.settle();
  assert.equal(b.data?.state.kind ?? 'idle', 'idle');
});
