import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  clusterOf, contains, detach, DESIGNS, fromSaved, goHome, gripAt, holdAt, homeOf, isHome, isSeen, keep, loopsOf, move,
  pivotOf, refit, reshape, toCentre, toFront, toSaved, type Item, type Point,
} from '../src/core/poster.js';

const VIEW = { w: 800, h: 500 };
const close = (a: number, b: number, by = 0.01) => assert.ok(Math.abs(a - b) < by, `${a} ≈ ${b}`);
const get = (items: Item[], id: string) => items.find((i) => i.id === id)!;
/** Distance from a point to the outline of a figure. */
const gap = (cluster: Item[], [px, py]: Point) =>
  Math.min(
    ...cluster.flatMap(loopsOf).flatMap((loop) =>
      loop.map(([ax, ay], n) => {
        const [bx, by] = loop[(n + 1) % loop.length]!;
        const l2 = (bx - ax) ** 2 + (by - ay) ** 2;
        const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / l2));
        return Math.hypot(ax + t * (bx - ax) - px, ay + t * (by - ay) - py);
      }),
    ),
  );

test('over a scene there are only the clock and the compass', () => {
  assert.deepEqual([...new Set(homeOf('jardin').map((i) => i.figure))], ['hora', 'brujula']);
});

test('every design starts with the clock left, the compass right, and only one or two figures touching', () => {
  for (const id of DESIGNS) {
    const items = homeOf(id);
    const clock = get(items, 'hora');
    assert.ok(clock.x < pivotOf(clusterOf(items, 'aro'))[0], id);
    const touching = new Set<string>();
    for (let x = -700; x <= 700; x += 5) {
      for (let y = -500; y <= 500; y += 5) {
        const here = [...new Set(items.filter((i) => contains(i, [x, y])).map((i) => i.figure))];
        if (here.length > 1) touching.add(here.sort().join('+'));
      }
    }
    assert.ok(touching.size >= 1 && touching.size <= 2, `${id}: ${[...touching].join(', ')}`);
    assert.ok(![...touching].some((t) => t.includes('hora')), `${id}: nothing covers the clock`);
    assert.ok([...touching].every((t) => t.includes('brujula')), `${id}: figures do not touch each other`);
  }
});

test('touching a band without moving it leaves it at home', () => {
  const home = homeOf('franjas');
  assert.ok(isHome(holdAt(home, 'franja1', [90, 300]), 'franja1', home));
});

test('a band crosses the screen from side to side however it is moved, turned or resized', () => {
  let items = homeOf('franjas');
  for (const [dx, dy, k, a] of [[900, 40, 0.1, 0.7], [-2000, 0, 3, 1.2], [0, -90, 0.5, -2]] as const) {
    items = reshape(move(items, 'franja1', dx, dy), 'franja1', k, a);
    const b = get(items, 'franja1');
    for (const d of [-3000, 0, 3000]) assert.ok(contains(b, [b.x + d * Math.cos(b.r), b.y + d * Math.sin(b.r)]));
  }
});

test('the compass comes apart one piece at a time; the rest stays together', () => {
  const home = homeOf('franjas');
  assert.equal(clusterOf(home, 'norte').length, 3);
  let items = detach(home, 'norte');
  assert.deepEqual(clusterOf(items, 'norte').map((i) => i.id), ['norte']);
  assert.deepEqual(clusterOf(items, 'aro').map((i) => i.id), ['aro', 'sur']);
  items = move(items, 'aro', 50, 0);
  close(get(items, 'sur').x, get(home, 'sur').x + 50);
  close(get(items, 'norte').x, get(home, 'norte').x);
  items = detach(items, 'sur');
  assert.equal(clusterOf(items, 'aro').length, 1);
});

test('arcs come apart the same way', () => {
  const items = detach(homeOf('arcos'), 'arco1-ring50');
  assert.equal(clusterOf(items, 'arco1-ring150').length, 2);
  assert.equal(clusterOf(items, 'arco2-ring150').length, 3, 'the other arcs do not notice');
});

test('the white point stays beside the outline, of the whole figure or of one piece alone', () => {
  for (const id of DESIGNS) {
    for (const i of homeOf(id)) {
      for (const items of [homeOf(id), detach(homeOf(id), i.id)]) {
        const cluster = clusterOf(items, i.id);
        const p = gripAt(cluster, [i.x, i.y], 30, VIEW);
        assert.ok(Math.abs(p[0]) <= 800 && Math.abs(p[1]) <= 500, `${id}/${i.id} on screen`);
        assert.ok(gap(cluster, p) <= 31, `${id}/${i.id}: ${gap(cluster, p)}`);
      }
    }
  }
});

test('turning and resizing keeps the pieces of a figure together, within limits', () => {
  const home = homeOf('franjas');
  const before = pivotOf(clusterOf(home, 'aro'));
  const items = reshape(home, 'norte', 1.5, 0.8);
  for (const id of ['aro', 'norte', 'sur']) {
    const [x, y] = pivotOf([get(items, id), ...clusterOf(items, id).filter((i) => i.id !== id)]);
    close(x, before[0]);
    close(y, before[1]);
  }
  assert.ok(get(reshape(home, 'hora', 100, 0), 'hora').s <= 5.5, 'the clock has a limit');
  assert.ok(get(reshape(home, 'hora', 0.001, 0), 'hora').s >= 1);
});

test('each piece goes home on its own, and a figure is whole again when all are back', () => {
  const home = homeOf('franjas');
  let items = move(detach(home, 'norte'), 'norte', 200, 90);
  items = reshape(move(items, 'aro', -40, 10), 'aro', 1.2, 0.3);
  items = goHome(items, 'norte', home);
  assert.ok(isHome(items, 'norte', home));
  assert.equal(clusterOf(items, 'norte').length, 1, 'the ring is still away');
  items = goHome(items, 'aro', home);
  assert.equal(clusterOf(items, 'norte').length, 3);
  assert.ok(isHome(items, 'norte', home));
});

test('what leaves the screen is noticed and comes back to the centre', () => {
  const far = move(homeOf('franjas'), 'aro', 5000, 0);
  assert.ok(!isSeen(clusterOf(far, 'aro'), VIEW, 20));
  const [x, y] = pivotOf(clusterOf(toCentre(far, 'aro'), 'aro'));
  close(x, 0);
  close(y, 0);
  assert.ok(!isSeen(clusterOf(move(far, 'franja1', 3000, 0), 'franja1'), VIEW, 20), 'bands too');
  assert.ok(isSeen(clusterOf(far, 'franja1'), VIEW, 20));
});

test('holding a band anywhere does not move it', () => {
  const home = homeOf('franjas');
  const b = get(holdAt(home, 'franja1', [500, 100]), 'franja1');
  const a = get(home, 'franja1');
  close((b.x - a.x) * Math.sin(a.r) - (b.y - a.y) * Math.cos(a.r), 0);
});

test('a composition survives saving; broken data goes back to the start', () => {
  const home = homeOf('arcos');
  const items = keep(toFront(move(detach(home, 'sur'), 'sur', 12, 5), 'arco1-ring50'), 'hora', true);
  assert.deepEqual(fromSaved(JSON.parse(JSON.stringify(toSaved(items))), home), items);
  assert.deepEqual(fromSaved('x', home), home);
  assert.deepEqual(get(fromSaved([{ id: 'hora', x: null, y: 1, r: 0, s: 1 }], home), 'hora'), get(home, 'hora'));
});

test('on a screen of another shape nothing that was in sight gets cut, and coming back leaves it as it was', () => {
  const wide = { w: 1028, h: 500 };
  const full = { w: 800, h: 500 };
  const home = homeOf('jardin');
  const corner = move(home, 'hora', -340, 20);
  const reach = (items: Item[]) => Math.min(...loopsOf(get(items, 'hora')).flat().map(([x]) => x));
  assert.ok(reach(corner) < -full.w, 'as it was, the full screen would cut it');
  const there = refit(corner, home, wide, full, true);
  assert.ok(reach(there) >= -full.w && reach(there) < -full.w + 40, `still in its corner: ${reach(there)}`);
  close(get(refit(there, home, full, wide, true), 'hora').x, get(corner, 'hora').x);
  assert.deepEqual(clusterOf(there, 'aro'), clusterOf(home, 'aro'), 'what is at home stays there');
  // Its box is wider than the numbers: a corner a bit over the edge is a corner too.
  const over = refit(move(home, 'hora', -388, 0), home, wide, full, true);
  close(reach(over) + full.w, reach(move(home, 'hora', -388, 0)) + wide.w);
  // In a design figures touch each other: only what would be cut moves, and what never ends does not.
  const start = homeOf('circulos');
  const bit = move(start, 'hora', -100, 0);
  assert.deepEqual(refit(bit, start, wide, full, false), bit);
  assert.ok(reach(refit(move(start, 'hora', -340, 0), start, wide, full, false)) >= -full.w);
  const bands = move(homeOf('franjas'), 'franja1', 300, 0);
  assert.deepEqual(refit(bands, homeOf('franjas'), wide, full, false), bands);
});
