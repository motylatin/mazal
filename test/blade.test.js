import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Blade, distanceToSegment } from '../extension/game/blade.js';

test('distance to a segment', () => {
  assert.equal(distanceToSegment(5, 3, 0, 0, 10, 0), 3);
  assert.equal(distanceToSegment(-4, 3, 0, 0, 10, 0), 5); // past the end
});

test('only a fast blade cuts', () => {
  const b = new Blade({ minSpeed: 650 });
  b.add(0, 0, 0);
  assert.equal(b.add(5, 0, 33).cutting, false); // ~150 px/s
  assert.equal(b.add(105, 0, 66).cutting, true); // ~3000 px/s
});

test('a long gap starts a new stroke instead of cutting across the screen', () => {
  const b = new Blade();
  b.add(0, 0, 0);
  assert.equal(b.add(900, 0, 500), null);
});

test('hit test uses the swept segment', () => {
  const seg = { ax: 0, ay: 0, bx: 100, by: 0 };
  assert.equal(Blade.hits(seg, 50, 10, 12), true);
  assert.equal(Blade.hits(seg, 50, 30, 12), false);
});
