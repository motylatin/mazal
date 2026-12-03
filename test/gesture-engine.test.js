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

test('index pinch clicks once, as soon as it is recognised', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.point, 300);
  assert.deepEqual(types(run(engine, state, SHAPES.pinch, 2000)), ['click']);
  assert.deepEqual(types(run(engine, state, SHAPES.point, 200)), []);
});

test('middle-finger pinch opens a new tab and never clicks', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.point, 300);
  assert.deepEqual(types(run(engine, state, SHAPES.middlePinch, 2000)), ['openInNewTab']);
  assert.deepEqual(types(run(engine, state, SHAPES.point, 200)), []);
});

test('click lands where the cursor was before the pinch started, even if the hand drifts', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.point, 600);
  const before = { ...engine.cursor };
  const [click] = run(engine, state, SHAPES.pinch, 300, { dx: 0.1 });
  assert.ok(Math.abs(click.x - before.x) < 0.02, `click x ${click.x} vs cursor ${before.x}`);
});

test('sensitivity magnifies hand movement', () => {
  const travel = (sensitivity) => {
    const { engine, state } = setup({ sensitivity });
    run(engine, state, SHAPES.point, 500);
    const a = engine.cursor.x;
    run(engine, state, SHAPES.point, 800, { dx: -0.05 });
    return engine.cursor.x - a;
  };
  assert.ok(travel(5) > travel(1) * 1.5, `${travel(5)} vs ${travel(1)}`);
});

test('a slow fist does nothing', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.point, 200);
  assert.deepEqual(types(run(engine, state, SHAPES.fist, 3000)), []);
});

test('fast left-to-right slice with an open hand closes the tab once', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.palm, 200);
  const events = [];
  // Camera x is mirrored: the user's right is smaller image x.
  for (let i = 0; i < 10; i++) events.push(...run(engine, state, SHAPES.palm, STEP, { dx: -0.04 * i }));
  assert.deepEqual(types(events), ['closeTab']);
});

test('slice in the other direction, slowly, or while pointing does nothing', () => {
  const sweep = (shape, step, frames) => {
    const { engine, state } = setup();
    run(engine, state, shape, 200);
    const events = [];
    for (let i = 0; i < frames; i++) events.push(...run(engine, state, shape, STEP, { dx: step * i }));
    return types(events).filter((t) => t === 'closeTab');
  };
  assert.deepEqual(sweep(SHAPES.palm, 0.04, 10), [], 'right to left');
  assert.deepEqual(sweep(SHAPES.palm, -0.01, 40), [], 'slow');
  assert.deepEqual(sweep(SHAPES.point, -0.04, 10), [], 'pointing');
});

test('open palm held still toggles pause, and pause blocks other gestures', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.point, 200);
  const paused = run(engine, state, SHAPES.palm, CONFIG.palm.holdMs + 200);
  assert.deepEqual(paused, [{ type: 'paused', paused: true }]);

  run(engine, state, SHAPES.point, 200);
  assert.deepEqual(types(run(engine, state, SHAPES.pinch, 300)), []);
  assert.deepEqual(types(run(engine, state, SHAPES.two, 300, { dy: 0.3 })), []);

  const resumed = run(engine, state, SHAPES.palm, CONFIG.palm.holdMs + 200);
  assert.deepEqual(resumed, [{ type: 'paused', paused: false }]);
});

test('a moving palm does not pause', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.palm, 100);
  const events = [];
  for (let i = 0; i < 60; i++) events.push(...run(engine, state, SHAPES.palm, STEP, { dy: 0.1 * Math.sin(i / 3) }));
  assert.deepEqual(types(events).filter((t) => t === 'paused'), []);
});

test('two-finger joystick: hold below the start point keeps scrolling down', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.two, 200);
  const down = run(engine, state, SHAPES.two, 1000, { dy: 0.15 });
  assert.ok(down.length > 20, 'continuous');
  assert.ok(down.every((e) => e.type === 'scroll' && e.dy > 0 && e.source === 'hand'));
  const up = run(engine, state, SHAPES.two, 500, { dy: -0.15 });
  assert.ok(up.every((e) => e.dy < 0));
});

test('two-finger hand inside the dead zone does not scroll', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.two, 200);
  assert.deepEqual(run(engine, state, SHAPES.two, 1000, { dy: CONFIG.scroll.deadZone / 2 }), []);
});

test('scroll speed setting scales hand scrolling', () => {
  const total = (scrollSpeed) => {
    const { engine, state } = setup({ scrollSpeed });
    run(engine, state, SHAPES.two, 200);
    return run(engine, state, SHAPES.two, 1000, { dy: 0.15 }).reduce((s, e) => s + e.dy, 0);
  };
  assert.ok(total(1) < total(3) && total(3) < total(5));
});

test('a brief one-frame flicker does not change pose', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.point, 300);
  run(engine, state, SHAPES.fist, STEP);
  run(engine, state, SHAPES.point, 300);
  assert.equal(engine.pose, 'point');
});

test('head tilt scrolls after calibration, respects reverse, and stops when a hand is visible', () => {
  const tilt = (reverseHead, shape = null) => {
    const { engine, state } = setup({ headScroll: true, reverseHead });
    state.pitch = 0;
    run(engine, state, null, CONFIG.head.calibrationMs + 100);
    state.pitch = 20;
    return run(engine, state, shape, 500).reduce((sum, e) => sum + (e.dy ?? 0), 0);
  };
  assert.ok(tilt(false) > 0);
  assert.ok(tilt(true) < 0);
  assert.equal(tilt(false, SHAPES.point), 0);
});

test('air mouse: a hand that comes back somewhere else picks the cursor up where it was', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.point, 300);
  run(engine, state, SHAPES.point, 800, { dx: -0.06 }); // move right
  const before = { ...engine.cursor };
  run(engine, state, null, 300);                         // hand leaves
  run(engine, state, SHAPES.point, 300, { dx: 0.15 });   // returns far to the left
  assert.ok(Math.abs(engine.cursor.x - before.x) < 0.02, `${engine.cursor.x} vs ${before.x}`);
});

test('releasing a pinch does not make the cursor jump', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.point, 600);
  const before = { ...engine.cursor };
  run(engine, state, SHAPES.pinch, 300, { dy: 0.05 }); // hand drifts while pinching
  run(engine, state, SHAPES.point, 400, { dy: 0.05 });
  assert.ok(Math.abs(engine.cursor.y - before.y) < 0.03, `${engine.cursor.y} vs ${before.y}`);
});
