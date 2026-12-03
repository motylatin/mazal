import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIG } from '../extension/lib/config.js';
import { SliceDetector } from '../extension/lib/gestures/slice-detector.js';

/** Sweeps the hand; `drop(i)` true = tracking lost that frame, `open(i)` = hand reads open. */
function sweep(d, { dx, dy = 0, frames, open = () => true, drop = () => false, t0 = 0, x0 = 0.3 }) {
  let fired = 0;
  let last;
  for (let i = 0; i < frames; i++) {
    const pos = drop(i) ? null : { x: x0 + dx * i, y: 0.5 + dy * i };
    last = d.update(t0 + i * 33, pos, open(i));
    if (last.fired) fired++;
  }
  return { fired, last };
}
const { levels, ...base } = CONFIG.slice;
const fresh = (over = {}) => new SliceDetector({ ...base, ...levels[3], direction: 'either', ...over });

test('fires on a fast horizontal swipe, either direction', () => {
  assert.equal(sweep(fresh(), { dx: 0.04, frames: 10 }).fired, 1);
  assert.equal(sweep(fresh(), { dx: -0.04, frames: 10, x0: 0.7 }).fired, 1);
});

test('survives tracking dropouts mid-swipe', () => {
  assert.equal(sweep(fresh(), { dx: 0.04, frames: 10, drop: (i) => i >= 3 && i <= 6 }).fired, 1);
});

test('fingers only need to read open in part of the frames', () => {
  assert.equal(sweep(fresh(), { dx: 0.04, frames: 10, open: (i) => i % 3 === 0 }).fired, 1);
});

test('ignores a pointing hand, a slow drift and a steep diagonal', () => {
  assert.equal(sweep(fresh(), { dx: 0.04, frames: 10, open: () => false }).fired, 0);
  assert.equal(sweep(fresh(), { dx: 0.003, frames: 60 }).fired, 0);
  assert.equal(sweep(fresh(), { dx: 0.02, dy: 0.05, frames: 10 }).fired, 0);
});

test('explains a near miss', () => {
  const d = fresh();
  sweep(d, { dx: 0.02, frames: 6 }); // too short
  const { last } = sweep(d, { dx: 0, frames: 30, t0: 200, x0: 0.4 }); // hand stops
  assert.match(last.hint, /further or faster/);

  const d2 = fresh();
  sweep(d2, { dx: 0.04, frames: 8, open: () => false });
  assert.match(sweep(d2, { dx: 0, frames: 30, t0: 300, x0: 0.58, open: () => false }).last.hint, /open and flat/);
});

test('reports progress while swiping', () => {
  const { last } = sweep(fresh(), { dx: 0.02, frames: 5 });
  assert.ok(last.progress > 0.3 && last.progress < 1, `${last.progress}`);
});

test('cooldown stops a second slice right after the first', () => {
  const d = fresh();
  assert.equal(sweep(d, { dx: 0.04, frames: 10 }).fired, 1);
  assert.equal(sweep(d, { dx: -0.04, frames: 10, t0: 400, x0: 0.7 }).fired, 0);
  assert.equal(sweep(d, { dx: 0.04, frames: 10, t0: 400 + CONFIG.slice.cooldownMs }).fired, 1);
});

test('direction setting', () => {
  assert.equal(sweep(fresh({ direction: 'right' }), { dx: 0.04, frames: 10 }).fired, 1);
  assert.equal(sweep(fresh({ direction: 'right' }), { dx: -0.04, frames: 10, x0: 0.7 }).fired, 0);
  assert.equal(sweep(fresh({ direction: 'left' }), { dx: -0.04, frames: 10, x0: 0.7 }).fired, 1);
});
