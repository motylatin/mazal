import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PointerZone } from '../extension/lib/gestures/pointer-zone.js';

const near = (a, b) => Math.abs(a - b) < 1e-9;

test('first hand position maps to the screen centre', () => {
  const z = new PointerZone(0.4, 0.3);
  const c = z.map({ x: 0.7, y: 0.2 });
  assert.ok(near(c.x, 0.5) && near(c.y, 0.5));
});

test('a small zone magnifies movement', () => {
  const z = new PointerZone(0.4, 0.3);
  z.map({ x: 0.5, y: 0.5 });
  const c = z.map({ x: 0.6, y: 0.56 });
  assert.ok(near(c.x, 0.75) && near(c.y, 0.7));
});

test('pushing past an edge drags the zone; coming back leaves the edge at once', () => {
  const z = new PointerZone(0.4, 0.3);
  z.map({ x: 0.5, y: 0.5 });
  assert.equal(z.map({ x: 0.9, y: 0.5 }).x, 1); // far past the right edge: pinned
  const back = z.map({ x: 0.8, y: 0.5 });       // 0.1 back to the left
  assert.ok(near(back.x, 0.75), `got ${back.x}`);
});

test('anchor makes a given hand position land on a given cursor', () => {
  const z = new PointerZone(0.4, 0.3);
  z.anchor({ x: 0.2, y: 0.8 }, { x: 0.9, y: 0.1 });
  const c = z.map({ x: 0.2, y: 0.8 });
  assert.ok(near(c.x, 0.9) && near(c.y, 0.1));
});

test('resize keeps the zone centred', () => {
  const z = new PointerZone(0.4, 0.3);
  z.map({ x: 0.5, y: 0.5 });
  z.resize(0.2, 0.15);
  const c = z.map({ x: 0.5, y: 0.5 });
  assert.ok(near(c.x, 0.5) && near(c.y, 0.5));
});

test('pinned zone clamps instead of moving, and ignores anchoring', () => {
  const z = new PointerZone(0.4, 0.3);
  z.pin({ x: 0.1, y: 0.2 });
  z.anchor({ x: 0.9, y: 0.9 }, { x: 0.5, y: 0.5 });
  assert.deepEqual(z.map({ x: 0.95, y: 0.05 }), { x: 1, y: 0 });
  assert.deepEqual(z.rect(), { x: 0.1, y: 0.2, w: 0.4, h: 0.3 });
});
