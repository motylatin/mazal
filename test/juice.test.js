import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as TWEEN from '@tweenjs/tween.js';
import { Juice } from '../extension/shared/juice.js';

const scaled = (s = 1) => ({
  scale: { x: s, y: s, z: s, setScalar(n) { this.x = this.y = this.z = n; } },
});

test('kick springs back to exactly where it started, even when hit again mid-kick', () => {
  const juice = new Juice(TWEEN);
  const cam = { y: 2.5 };
  const t0 = performance.now();
  juice.kick(cam, 'y', -0.3, 400);
  juice.update(t0 + 40);
  assert.notEqual(cam.y, 2.5);
  juice.kick(cam, 'y', -0.3, 400); // starts from the half-kicked value
  juice.update(t0 + 5000);
  assert.equal(cam.y, 2.5);
});

test('boing settles at the original scale, and repeated boings do not grow the object', () => {
  const juice = new Juice(TWEEN);
  const obj = scaled(1.8);
  const t0 = performance.now();
  juice.boing(obj, { from: 0.3, ms: 500 });
  juice.update(t0 + 100);
  juice.boing(obj, { from: 0.3, ms: 500 });
  juice.update(t0 + 5000);
  assert.ok(Math.abs(obj.scale.x - 1.8) < 1e-9);
});

test('punch clears its inline scale when done', () => {
  const juice = new Juice(TWEEN);
  const el = { style: { scale: '' } };
  const t0 = performance.now();
  juice.punch(el, { scale: 1.5, ms: 300 });
  juice.update(t0 + 10);
  assert.notEqual(el.style.scale, '');
  juice.update(t0 + 5000);
  assert.equal(el.style.scale, '');
});
