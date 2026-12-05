import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIG } from '../extension/lib/config.js';
import { GestureEngine } from '../extension/lib/gestures/gesture-engine.js';
import { DEFAULT_GESTURES } from '../extension/lib/settings.js';
import { fakeHand, SHAPES } from './fake-hand.js';

const STEP = 33;

/** Feeds `ms` worth of frames of one shape; returns all non-cursor events. */
function run(engine, state, shape, ms, extra = {}) {
  const out = [];
  for (let end = state.t + ms; state.t < end; state.t += STEP) {
    const hand = shape ? fakeHand({ ...shape, ...extra }) : null;
    for (const e of engine.update({ t: state.t, hand, label: state.label ?? null, pitch: state.pitch ?? null })) {
      if (e.type !== 'cursor') out.push(e);
    }
  }
  return out;
}

const types = (events) => events.map((e) => e.type);

/** `gestures` entries are merged over the defaults; head tilt is off unless asked for. */
function setup({ gestures = {}, ...settings } = {}) {
  const merged = { ...DEFAULT_GESTURES, headTilt: { enabled: false }, ...gestures };
  return { engine: new GestureEngine(CONFIG, { ...settings, gestures: merged }), state: { t: 0 } };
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

test('a smaller pointing area magnifies hand movement', () => {
  const travel = (zoneWidth) => {
    const { engine, state } = setup({ zoneWidth });
    run(engine, state, SHAPES.point, 500);
    const a = engine.cursor.x;
    run(engine, state, SHAPES.point, 800, { dx: -0.05 });
    return engine.cursor.x - a;
  };
  assert.ok(travel(0.2) > travel(0.5) * 1.5, `${travel(0.2)} vs ${travel(0.5)}`);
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
  assert.equal(events[0].via, 'slice');
});

test('slice slowly or while pointing does nothing', () => {
  const sweep = (shape, step, frames) => {
    const { engine, state } = setup();
    run(engine, state, shape, 200);
    const events = [];
    for (let i = 0; i < frames; i++) events.push(...run(engine, state, shape, STEP, { dx: step * i }));
    return types(events).filter((t) => t === 'closeTab');
  };
  assert.deepEqual(sweep(SHAPES.palm, -0.01, 40), [], 'slow');
  assert.deepEqual(sweep(SHAPES.point, -0.04, 10), [], 'pointing');
});

test('open palm held still toggles pause, and pause blocks other gestures', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.point, 200);
  const paused = run(engine, state, SHAPES.palm, CONFIG.palm.holdMs + 200);
  assert.deepEqual(paused, [{ type: 'paused', paused: true, via: 'palmHold' }]);

  run(engine, state, SHAPES.point, 200);
  assert.deepEqual(types(run(engine, state, SHAPES.pinch, 300)), []);
  assert.deepEqual(types(run(engine, state, SHAPES.two, 300, { dy: 0.3 })), []);

  const resumed = run(engine, state, SHAPES.palm, CONFIG.palm.holdMs + 200);
  assert.deepEqual(resumed, [{ type: 'paused', paused: false, via: 'palmHold' }]);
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
    const { engine, state } = setup({ reverseHead, gestures: { headTilt: { enabled: true } } });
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

test('gestures can be reassigned to other actions', () => {
  const { engine, state } = setup({
    gestures: { indexPinch: { enabled: true, action: 'goBack' }, middlePinch: { enabled: true, action: 'nextTab' } },
  });
  run(engine, state, SHAPES.point, 300);
  const [back] = run(engine, state, SHAPES.pinch, 300);
  assert.equal(back.type, 'goBack');
  assert.equal(back.via, 'indexPinch');
  run(engine, state, SHAPES.point, 300);
  assert.deepEqual(types(run(engine, state, SHAPES.middlePinch, 300)), ['nextTab']);
});

test('a disabled gesture does nothing', () => {
  const { engine, state } = setup({
    gestures: {
      indexPinch: { enabled: false, action: 'click' },
      twoFingerScroll: { enabled: false },
      palmHold: { enabled: false, action: 'togglePause' },
    },
  });
  run(engine, state, SHAPES.point, 300);
  assert.deepEqual(run(engine, state, SHAPES.pinch, 300), []);
  run(engine, state, SHAPES.two, 200);
  assert.deepEqual(run(engine, state, SHAPES.two, 600, { dy: 0.15 }), []);
  assert.deepEqual(run(engine, state, SHAPES.palm, 2000), []);
});

test('while paused, only the gesture assigned to pause works', () => {
  const { engine, state } = setup({ gestures: { indexPinch: { enabled: true, action: 'togglePause' } } });
  run(engine, state, SHAPES.point, 300);
  assert.deepEqual(types(run(engine, state, SHAPES.pinch, 300)), ['paused']);
  run(engine, state, SHAPES.point, 300);
  assert.deepEqual(types(run(engine, state, SHAPES.middlePinch, 300)), []); // new tab blocked
  run(engine, state, SHAPES.point, 300);
  assert.deepEqual(run(engine, state, SHAPES.pinch, 300).map((e) => e.paused), [false]);
});

test('a pinned pointing area does not follow the hand, and a hand outside it freezes the cursor', () => {
  const { engine, state } = setup({ zonePinned: true, zonePin: { x: 0.3, y: 0.3 }, zoneWidth: 0.4, zoneHeight: 0.3 });
  run(engine, state, SHAPES.point, 300); // inside the area
  const before = { ...engine.cursor };
  run(engine, state, SHAPES.point, 300, { dx: -0.5 }); // far to the user's right
  assert.deepEqual(engine.cursor, before);
  assert.deepEqual(engine.zone.rect(), { x: 0.3, y: 0.3, w: 0.4, h: 0.3 });
  const ev = engine.update({ t: state.t, hand: fakeHand({ ...SHAPES.point, dx: -0.5 }), pitch: null })[0];
  assert.equal(ev.zoneState, 'outside');
});

test('stricter slice sensitivity needs a longer swipe', () => {
  const fires = (sliceSensitivity) => {
    const { engine, state } = setup({ sliceSensitivity });
    run(engine, state, SHAPES.palm, 200);
    const events = [];
    for (let i = 0; i < 10; i++) events.push(...run(engine, state, SHAPES.palm, STEP, { dx: -0.025 * i }));
    return types(events).includes('closeTab');
  };
  assert.equal(fires(5), true);
  assert.equal(fires(1), false);
});

test('a pinch clicks within two frames', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.point, 300);
  assert.deepEqual(types(run(engine, state, SHAPES.pinch, STEP * CONFIG.pinch.stableFrames)), ['click']);
});

test('a pinch that flickers off and on does not click twice', () => {
  const { engine, state } = setup();
  run(engine, state, SHAPES.point, 300);
  const events = [
    ...run(engine, state, SHAPES.pinch, STEP * 3),
    ...run(engine, state, SHAPES.point, STEP * 3),
    ...run(engine, state, SHAPES.pinch, STEP * 3),
  ];
  assert.deepEqual(types(events), ['click']);
});

test('the face model is skipped while a hand is in view', () => {
  const { engine, state } = setup({ gestures: { headTilt: { enabled: true } } });
  assert.equal(engine.wantsFace(), true);
  run(engine, state, SHAPES.point, 100);
  assert.equal(engine.wantsFace(), false);
});

test('smart poses: a confident Open_Palm label pauses a palm the rules miss', () => {
  // Four fingers up, thumb tucked: the rules see no shape, the classifier sees a palm.
  const flat = { index: true, middle: true, ring: true, pinky: true };
  const { engine, state } = setup();
  state.label = { name: 'Open_Palm', score: 0.9 };
  assert.deepEqual(run(engine, state, flat, CONFIG.palm.holdMs + 200), [{ type: 'paused', paused: true, via: 'palmHold' }]);
});

test('smart poses off, or a weak label: the rules decide alone', () => {
  const flat = { index: true, middle: true, ring: true, pinky: true };
  const off = setup({ smartPoses: false });
  off.state.label = { name: 'Open_Palm', score: 0.9 };
  assert.deepEqual(run(off.engine, off.state, flat, CONFIG.palm.holdMs + 200), []);

  const weak = setup();
  weak.state.label = { name: 'Open_Palm', score: CONFIG.pose.modelMinScore - 0.1 };
  assert.deepEqual(run(weak.engine, weak.state, flat, CONFIG.palm.holdMs + 200), []);
});

test('cursor events carry the classifier label only while a hand is visible', () => {
  const { engine } = setup();
  const label = { name: 'Victory', score: 0.8 };
  assert.deepEqual(engine.update({ t: 0, hand: fakeHand(SHAPES.two), label, pitch: null })[0].label, label);
  assert.equal(engine.update({ t: 33, hand: null, label, pitch: null })[0].label, null);
});

test('air shapes: drawing a circle in the pen pose fires its action when the gesture is on', () => {
  const draw = (gestures) => {
    const { engine, state } = setup({ gestures });
    run(engine, state, SHAPES.point, 200);
    const events = [];
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      events.push(...run(engine, state, { index: true, pinky: true }, STEP, { dx: Math.cos(a) * 0.08, dy: Math.sin(a) * 0.08 }));
    }
    events.push(...run(engine, state, SHAPES.point, 200));
    return events;
  };
  const on = draw({ shapeCircle: { enabled: true, action: 'reload' } });
  assert.equal(on.find((e) => e.type === 'shapeDrawn')?.name, 'circle');
  assert.deepEqual(on.filter((e) => e.type === 'reload').map((e) => e.via), ['shapeCircle']);
  assert.deepEqual(draw({}).filter((e) => e.type === 'shapeDrawn' || e.type === 'reload'), [], 'off by default');
});

test('air shapes: holding the pen pose still draws nothing', () => {
  const { engine, state } = setup({ gestures: { shapeCircle: { enabled: true, action: 'reload' } } });
  run(engine, state, SHAPES.point, 200);
  const events = [...run(engine, state, { index: true, pinky: true }, 1500), ...run(engine, state, SHAPES.point, 200)];
  assert.deepEqual(events.filter((e) => e.type === 'shapeDrawn' || e.type === 'reload'), []);
});
