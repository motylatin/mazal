import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIG } from '../extension/lib/config.js';
import { GestureEngine } from '../extension/lib/gestures/gesture-engine.js';
import { PinchDetector } from '../extension/lib/gestures/pinch-detector.js';
import { DEFAULT_GESTURES } from '../extension/lib/settings.js';
import { fakeHand, SHAPES } from './fake-hand.js';

const hand = (index, middle = 1.2) => ({
  pinchRatio: index, middlePinchRatio: middle, indexOut: true,
  reach: { middle: true }, extended: { index: true },
});

const feed = (d, ratios) => ratios.map((r) => d.update(hand(r)));

test('a touch must last two frames, then fires once', () => {
  const d = new PinchDetector(CONFIG.pinch);
  const out = feed(d, [1, 0.2, 0.2, 0.2, 0.2]);
  assert.deepEqual(out.map((o) => o.started), [null, null, 'index', null, null]);
});

test('wobbling inside the hysteresis band keeps one pinch', () => {
  const d = new PinchDetector(CONFIG.pinch);
  // 0.38 is above "on" but below "off": still pinched.
  const out = feed(d, [0.2, 0.2, 0.38, 0.2, 0.38, 0.38, 0.2]);
  assert.equal(out.filter((o) => o.started).length, 1);
  assert.ok(out.slice(2).every((o) => o.active === 'index'));
});

test('one frame apart is not a release; two frames are', () => {
  const d = new PinchDetector(CONFIG.pinch);
  const flicker = feed(d, [0.2, 0.2, 0.6, 0.2, 0.2]);
  assert.equal(flicker.filter((o) => o.started).length, 1);
  const again = feed(d, [0.6, 0.6, 0.2, 0.2]);
  assert.deepEqual(again.map((o) => o.started), [null, null, null, 'index']);
});

test('closeness rises as the fingers approach', () => {
  const d = new PinchDetector(CONFIG.pinch);
  const c = feed(d, [1.2, 0.7, 0.5, 0.35]).map((o) => o.closeness);
  assert.equal(c[0], 0);
  assert.ok(c[1] < c[2] && c[2] < c[3] && c[3] <= 1, c.join());
});

test('a fist (index tip folded into the palm) is not a pinch', () => {
  const d = new PinchDetector(CONFIG.pinch);
  const fist = { ...hand(0.2), indexOut: false };
  assert.deepEqual([d.update(fist), d.update(fist), d.update(fist)].map((o) => o.active), [null, null, null]);
});

// ---------- through the engine ----------

const STEP = 33;
function setup() {
  const gestures = { ...DEFAULT_GESTURES, headTilt: { enabled: false } };
  return { engine: new GestureEngine(CONFIG, { gestures }), t: 0 };
}
function step(s, lm, world = null) {
  s.t += STEP;
  return s.engine.update({ t: s.t, hand: lm, world, pitch: null });
}
const actions = (events) => events.filter((e) => e.type !== 'cursor').map((e) => e.type);

test('a relaxed pinch with the index curled and other fingers folded still clicks', () => {
  const s = setup();
  for (let i = 0; i < 10; i++) step(s, fakeHand(SHAPES.point));
  // Index half curled, thumb on its tip, the rest folded: used to read as a fist.
  const relaxed = fakeHand({});
  relaxed[7] = { x: 0.44, y: 0.5, z: 0 };
  relaxed[8] = { x: 0.45, y: 0.52, z: 0 };
  relaxed[4] = { x: 0.455, y: 0.53, z: 0 };
  const out = [];
  for (let i = 0; i < 5; i++) out.push(...actions(step(s, relaxed)));
  assert.deepEqual(out, ['click']);
});

test('world landmarks decide the pinch when present (side-on hands)', () => {
  const s = setup();
  for (let i = 0; i < 10; i++) step(s, fakeHand(SHAPES.point));
  // In the image the fingertips look apart, but in 3D they touch.
  const world = fakeHand(SHAPES.pinch).map((p) => ({ x: p.x * 0.4, y: p.y * 0.4, z: 0 }));
  const out = [];
  for (let i = 0; i < 4; i++) out.push(...actions(step(s, fakeHand(SHAPES.point), world)));
  assert.deepEqual(out, ['click']);
});

test('the click lands where the cursor was when the fingers started closing', () => {
  const s = setup();
  for (let i = 0; i < 20; i++) step(s, fakeHand(SHAPES.point));
  const aimed = { ...s.engine.cursor };
  // Close the pinch over 6 frames while the hand drifts right.
  let click = null;
  for (let i = 1; i <= 8; i++) {
    const lm = fakeHand({ index: true, dx: -0.012 * i });
    const k = Math.min(1, i / 6);
    lm[4] = { x: lm[4].x + (lm[8].x + 0.01 - lm[4].x) * k, y: lm[4].y + (lm[8].y + 0.01 - lm[4].y) * k, z: 0 };
    click ??= step(s, lm).find((e) => e.type === 'click');
  }
  assert.ok(click, 'clicked');
  assert.ok(Math.abs(click.x - aimed.x) < 0.02, `click ${click.x} vs aimed ${aimed.x}`);
});
