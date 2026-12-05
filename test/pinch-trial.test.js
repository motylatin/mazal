import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PinchTrial } from '../extension/setup/pinch-trial.js';

const CFG = { targets: 3, stillMs: 1000, nearOn: 0.85, nearOff: 0.3 };

test('hits and off-target clicks are counted, then the still round starts', () => {
  const p = new PinchTrial(CFG);
  p.targetShown(0);
  assert.equal(p.click(false, 100), 'off');
  assert.equal(p.click(true, 500), 'hit');
  p.targetShown(500);
  p.click(true, 900);
  p.targetShown(900);
  p.click(true, 1200);
  assert.equal(p.phase, 'still');
  const s = p.summary();
  assert.equal(s.hits, 3);
  assert.equal(s.offTarget, 1);
  assert.equal(s.avgMs, (500 + 400 + 300) / 3);
});

test('a pinch that nearly closes and opens without a click is a miss', () => {
  const p = new PinchTrial(CFG);
  for (const c of [0, 0.5, 0.9, 0.95, 0.6, 0.2]) p.closeness(c, 0);
  assert.equal(p.missed, 1);
});

test('the pinch held after a click is not a miss when it opens', () => {
  const p = new PinchTrial(CFG);
  p.closeness(0.9, 0);
  p.closeness(1, 0);
  p.click(true, 0);
  for (const c of [1, 1, 0.7, 0.1]) p.closeness(c, 10);
  assert.equal(p.missed, 0);
});

test('clicks in the still round are phantom clicks; the round ends on time', () => {
  const p = new PinchTrial({ ...CFG, targets: 1 });
  p.click(true, 0);
  assert.equal(p.click(false, 300), 'phantom');
  assert.equal(p.stillLeft(400), 600);
  p.closeness(0, 1000);
  assert.equal(p.phase, 'done');
  assert.equal(p.click(false, 1100), null);
  assert.equal(p.summary().phantom, 1);
  assert.equal(p.summary().advice, 'lower');
});

test('several misses and no phantoms advise a higher sensitivity', () => {
  const p = new PinchTrial(CFG);
  for (let i = 0; i < 2; i++) for (const c of [0.9, 0.1]) p.closeness(c, 0);
  assert.equal(p.summary().advice, 'higher');
  assert.equal(p.summary().hitRate, 0);
});
