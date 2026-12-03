import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIG } from '../extension/lib/config.js';
import { angleDiff, HeadTiltScroller, pitchFromMatrix } from '../extension/lib/gestures/head-tilt.js';

/** Column-major 4x4 rotation about x. */
function rotX(deg) {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
}

test('pitchFromMatrix reads rotation about x', () => {
  assert.ok(Math.abs(pitchFromMatrix(rotX(15)) - 15) < 1e-9);
  assert.ok(Math.abs(pitchFromMatrix(rotX(-30)) + 30) < 1e-9);
});

test('angleDiff wraps around ±180', () => {
  assert.equal(angleDiff(179, -179), -2);
  assert.equal(angleDiff(-179, 179), 2);
});

test('dead zone, then speed grows with tilt and is capped', () => {
  const s = new HeadTiltScroller(CONFIG.head);
  for (let t = 0; t <= CONFIG.head.calibrationMs; t += 50) s.update(10, t);
  assert.ok(s.calibrated);
  assert.equal(s.update(10 + CONFIG.head.deadZoneDeg - 1, 2000), 0);
  const small = s.update(10 + CONFIG.head.deadZoneDeg + 2, 2000);
  const big = s.update(10 + CONFIG.head.deadZoneDeg + 10, 2000);
  assert.ok(big > small && small > 0);
  assert.equal(s.update(10 + 80, 2000), CONFIG.head.maxSpeed);
  assert.ok(s.update(10 - CONFIG.head.deadZoneDeg - 5, 2000) < 0);
});

test('neutral near 180 degrees calibrates correctly', () => {
  const s = new HeadTiltScroller(CONFIG.head);
  for (let t = 0; t <= CONFIG.head.calibrationMs; t += 50) s.update(t % 100 ? 178 : -178, t);
  assert.equal(s.update(179, 2000), 0);
});
