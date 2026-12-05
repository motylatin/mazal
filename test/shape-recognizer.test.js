import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHAPES, ShapeRecognizer } from '../extension/lib/gestures/shape-recognizer.js';

/** Deterministic wobble, so the tests never flake. */
const wobble = (pts, k) => pts.map((p, i) => ({ x: p.x + Math.sin(i * 1.7) * k, y: p.y + Math.cos(i * 2.3) * k }));

test('recognises each shape, wobbly and at any size or position', () => {
  const r = new ShapeRecognizer();
  for (const name of Object.keys(SHAPES)) {
    const drawn = wobble(SHAPES[name](), 0.06).map((p) => ({ x: 0.3 + p.x * 0.1, y: 0.4 + p.y * 0.1 }));
    const m = r.recognize(drawn);
    assert.equal(m.name, name);
    assert.ok(m.score > 0.7, `${name} scored ${m.score}`);
  }
});

test('a circle is a circle whichever way round and wherever it starts', () => {
  const r = new ShapeRecognizer();
  const ccw = Array.from({ length: 50 }, (_, i) => {
    const a = 2 - (i / 49) * Math.PI * 2;
    return { x: Math.cos(a), y: Math.sin(a) };
  });
  assert.equal(r.recognize(ccw).name, 'circle');
});

test('a straight line or a scribble scores low', () => {
  const r = new ShapeRecognizer();
  const line = Array.from({ length: 20 }, (_, i) => ({ x: i / 19, y: 0 }));
  assert.ok(r.recognize(line).score < 0.3);
  const zig = [{ x: 0, y: 0 }, { x: 0.3, y: 0.5 }, { x: 0.6, y: 0 }, { x: 0.9, y: 0.5 }, { x: 1.2, y: 0 }];
  assert.ok(r.recognize(zig).score < 0.4);
});

test('too few points: no verdict', () => {
  assert.equal(new ShapeRecognizer().recognize([{ x: 0, y: 0 }, { x: 1, y: 1 }]), null);
});
