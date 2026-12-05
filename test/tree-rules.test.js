import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIG } from '../extension/tree/config.js';
import { TreeRound, layoutPresents, parseKind, pickStarColor, shuffle } from '../extension/tree/rules.js';

const CATALOG = [{ id: 'bauble', colors: 4 }, { id: 'bell', colors: 2 }, { id: 'cane', colors: 1 }];

/** Deterministic PRNG (mulberry32) so failures are reproducible. */
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const newRound = (over = {}, seed = 1) => new TreeRound({ ...CONFIG, ...over }, CATALOG, seeded(seed));

test('a round deals the configured presents and bombs', () => {
  const r = newRound();
  assert.equal(r.presents.length, 30);
  assert.equal(r.presents.filter((p) => p.bomb).length, 6);
  assert.equal(r.hearts, 5);
  for (const p of r.presents.filter((x) => !x.bomb)) {
    const { type, color } = parseKind(p.kind);
    const def = CATALOG.find((c) => c.id === type);
    assert.ok(def && color >= 0 && color < def.colors);
  }
});

test('bomb positions are shuffled between rounds', () => {
  const bombsAt = (r) => r.presents.filter((p) => p.bomb).map((p) => p.id).join();
  assert.notEqual(bombsAt(newRound({}, 1)), bombsAt(newRound({}, 2)));
});

test('opening a decoration fills the inventory, a bomb costs a heart', () => {
  const r = newRound();
  const deco = r.presents.find((p) => !p.bomb);
  const bomb = r.presents.find((p) => p.bomb);
  assert.deepEqual(r.open(deco.id), { bomb: false, kind: deco.kind, lost: false });
  assert.equal(r.count(deco.kind), 1);
  assert.equal(r.open(deco.id), null, 'cannot open twice');
  assert.equal(r.open(bomb.id).bomb, true);
  assert.equal(r.hearts, 4);
});

test('losing every heart ends the round', () => {
  const r = newRound({ hearts: 2 });
  const bombs = r.presents.filter((p) => p.bomb);
  assert.equal(r.open(bombs[0].id).lost, false);
  assert.equal(r.open(bombs[1].id).lost, true);
  assert.equal(r.status, 'lost');
  assert.equal(r.open(r.presents.find((p) => !p.opened).id), null);
});

test('place, remove and finish', () => {
  const r = newRound();
  const deco = r.presents.find((p) => !p.bomb);
  assert.equal(r.canFinish, false);
  assert.equal(r.place(deco.kind), null, 'nothing to place yet');
  r.open(deco.id);
  const id = r.place(deco.kind);
  assert.ok(id);
  assert.equal(r.count(deco.kind), 0);
  assert.equal(r.canFinish, true);
  assert.equal(r.remove(id), true);
  assert.equal(r.count(deco.kind), 1);
  assert.equal(r.canFinish, false);
  r.place(deco.kind);
  const color = r.finish([1, 2, 3], 2);
  assert.notEqual(color, 2);
  assert.equal(r.status, 'finished');
  assert.equal(r.place(deco.kind), null, 'locked after finish');
});

test('star colour never repeats the last one', () => {
  const rng = seeded(7);
  let last = null;
  for (let i = 0; i < 200; i++) {
    const c = pickStarColor([1, 2, 3], last, rng);
    assert.notEqual(c, last);
    last = c;
  }
  assert.equal(pickStarColor([5], 5), 5, 'a single colour is still used');
});

test('presents never overlap and stay on the ring', () => {
  const ring = { inner: 5, outer: 9 };
  const ps = layoutPresents(30, ring, seeded(3));
  assert.equal(ps.length, 30);
  for (const [i, p] of ps.entries()) {
    const r = Math.hypot(p.x, p.z);
    assert.ok(r >= ring.inner - 1e-9 && r <= ring.outer + 1e-9);
    for (const q of ps.slice(i + 1)) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > (p.size + q.size) * 0.5);
  }
});

test('shuffle keeps every item', () => {
  assert.deepEqual(shuffle([1, 2, 3, 4], seeded(4)).sort(), [1, 2, 3, 4]);
});
