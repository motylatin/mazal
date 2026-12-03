import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIG } from '../extension/lib/config.js';
import { SliceDetector } from '../extension/lib/gestures/slice-detector.js';

const sweep = (d, { dx, dy = 0, frames, open = true, t0 = 0 }) => {
  let hits = 0;
  for (let i = 0; i < frames; i++) {
    if (d.update(t0 + i * 33, { x: 0.3 + dx * i, y: 0.5 + dy * i }, open)) hits++;
  }
  return hits;
};

test('fires on a fast horizontal swipe to the right', () => {
  assert.equal(sweep(new SliceDetector(CONFIG.slice), { dx: 0.05, frames: 10 }), 1);
});

test('ignores steep diagonals and closed hands', () => {
  assert.equal(sweep(new SliceDetector(CONFIG.slice), { dx: 0.04, dy: 0.05, frames: 10 }), 0);
  assert.equal(sweep(new SliceDetector(CONFIG.slice), { dx: 0.05, frames: 10, open: false }), 0);
});

test('cooldown stops a second slice right after the first', () => {
  const d = new SliceDetector(CONFIG.slice);
  assert.equal(sweep(d, { dx: 0.05, frames: 10 }), 1);
  assert.equal(sweep(d, { dx: 0.05, frames: 10, t0: 400 }), 0);
  assert.equal(sweep(d, { dx: 0.05, frames: 10, t0: 400 + CONFIG.slice.cooldownMs }), 1);
});
