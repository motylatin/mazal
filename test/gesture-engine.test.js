import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIG } from '../extension/lib/config.js';
import { GestureEngine } from '../extension/lib/gestures/gesture-engine.js';
import { fakeHand, SHAPES } from './fake-hand.js';

const STEP = 33;

/** Feeds `ms` worth of frames of one shape; returns all non-cursor events. */
function run(engine, state, shape, ms, extra = {}) {
  const out = [];
  for (let end = state.t + ms; state.t < end; state.t += STEP) {
    const hand = shape ? fakeHand({ ...shape, ...extra }) : null;
    for (const e of engine.update({ t: state.t, hand, pitch: state.pitch ?? null })) {
      if (e.type !== 'cursor') out.push(e);
    }
  }
  return out;
}

const types = (events) => events.map((e) => e.type);

function setup(settings) {
  return { engine: new GestureEngine(CONFIG, { headScroll: false, ...settings }), state: { t: 0 } };
}

test('short pinch clicks on release', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.point, 300);
  assert.deepEqual(types(run(engine, state, SHAPES.pinch, 300)), []);
  assert.deepEqual(types(run(engine, state, SHAPES.point, 200)), ['click']);
});

test('long pinch opens a new tab and does not also click', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.point, 300);
  const held = run(engine, state, SHAPES.pinch, CONFIG.holds.pinchHoldMs + 300);
  assert.deepEqual(types(held), ['openInNewTab']);
  assert.deepEqual(types(run(engine, state, SHAPES.point, 200)), []);
});

test('losing the hand mid-pinch does not click', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.point, 300);
  run(engine, state, SHAPES.pinch, 200);
  assert.deepEqual(types(run(engine, state, null, 200)), []);
});

test('click lands where the pinch started, even if the hand drifts', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.point, 600);
  const before = engine.update({ t: state.t, hand: fakeHand(SHAPES.point), pitch: null })[0];
  state.t += STEP;
  run(engine, state, SHAPES.pinch, 300, { dx: 0.1 });
  const [click] = run(engine, state, SHAPES.point, 200);
  assert.ok(Math.abs(click.x - before.x) < 0.05, `click x ${click.x} vs cursor ${before.x}`);
});

test('fist held closes the tab once', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.point, 200);
  assert.deepEqual(types(run(engine, state, SHAPES.fist, CONFIG.holds.fistHoldMs - 200)), []);
  assert.deepEqual(types(run(engine, state, SHAPES.fist, 1500)), ['closeTab']);
});

test('open palm toggles pause, and pause blocks other gestures', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.point, 200);
  const paused = run(engine, state, SHAPES.palm, CONFIG.holds.palmHoldMs + 200);
  assert.deepEqual(paused, [{ type: 'paused', paused: true }]);

  assert.deepEqual(types(run(engine, state, SHAPES.fist, 2500)), []);
  run(engine, state, SHAPES.point, 200);
  assert.deepEqual(types(run(engine, state, SHAPES.pinch, 300)), []);
  assert.deepEqual(types(run(engine, state, SHAPES.point, 200)), []);

  const resumed = run(engine, state, SHAPES.palm, CONFIG.holds.palmHoldMs + 200);
  assert.deepEqual(resumed, [{ type: 'paused', paused: false }]);
});

test('two fingers moving up scrolls down', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.two, 200);
  let total = 0;
  for (let i = 0; i < 10; i++) {
    for (const e of run(engine, state, SHAPES.two, STEP, { dy: -0.02 * i })) {
      if (e.type === 'scroll') total += e.dy;
    }
  }
  assert.ok(total > 0, `expected downward scroll, got ${total}`);
});

test('a brief one-frame flicker does not change pose', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.point, 300);
  run(engine, state, SHAPES.fist, STEP); // one stray frame
  run(engine, state, SHAPES.point, 300);
  assert.equal(engine.pose, 'point');
});

test('head tilt scrolls after calibration, and respects reverse', () => {
  const tilt = (reverseHead) => {
    const { engine, state } = setup({ headScroll: true, reverseHead });
    state.pitch = 0;
    run(engine, state, null, CONFIG.head.calibrationMs + 100);
    state.pitch = 20;
    return run(engine, state, null, 500).reduce((sum, e) => sum + e.dy, 0);
  };
  assert.ok(tilt(false) > 0);
  assert.ok(tilt(true) < 0);
});

test('a still two-finger hand does not scroll', () => {
  const { engine, state } = setup();
  const events = [];
  for (let i = 0; i < 30; i++) {
    // Tracking noise: a few thousandths of the frame either way.
    events.push(...run(engine, state, SHAPES.two, STEP, { dy: (i % 2 ? 1 : -1) * 0.0015 }));
  }
  assert.deepEqual(types(events), []);
});
