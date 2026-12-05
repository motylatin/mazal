import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIG } from '../extension/lib/config.js';
import { PinchDetector } from '../extension/lib/gestures/pinch-detector.js';
import { classifyShape, fuseShape, isOpenHand, measureHand, Pose } from '../extension/lib/gestures/hand-pose.js';
import { fakeHand, SHAPES } from './fake-hand.js';

const classify = (shape) => classifyShape(measureHand(fakeHand(shape)));

test('recognises each pose', () => {
  assert.equal(classify(SHAPES.point), Pose.POINT);
  assert.equal(classify(SHAPES.two), Pose.TWO);
  assert.equal(classify(SHAPES.palm), Pose.PALM);
  assert.equal(classify(SHAPES.fist), Pose.FIST);
});

test('pose does not depend on where the hand is in the frame', () => {
  assert.equal(classify({ ...SHAPES.two, dx: -0.3, dy: 0.1 }), Pose.TWO);
});

test('open hand: three or more long fingers straight', () => {
  assert.equal(isOpenHand(measureHand(fakeHand(SHAPES.palm))), true);
  assert.equal(isOpenHand(measureHand(fakeHand(SHAPES.point))), false);
  assert.equal(isOpenHand(measureHand(fakeHand(SHAPES.two))), false);
});

test('thumb equally close to index and middle fingertips is neither pinch', () => {
  const m = measureHand(fakeHand(SHAPES.middlePinch));
  m.pinchRatio = 0.1;
  m.middlePinchRatio = 0.11;
  const d = new PinchDetector(CONFIG.pinch);
  d.update({ ...m, pinchRatio: 1, middlePinchRatio: 1 }); // fingers open first: armed
  assert.equal([d.update(m), d.update(m), d.update(m)].some((o) => o.active), false);
  m.middlePinchRatio = 0.2;
  assert.equal([d.update(m), d.update(m)].at(-1).active, 'index');
});

test('fuseShape: a confident known label wins, anything else keeps the rule shape', () => {
  assert.equal(fuseShape(Pose.NONE, { name: 'Open_Palm', score: 0.9 }, 0.6), Pose.PALM);
  assert.equal(fuseShape(Pose.POINT, { name: 'Victory', score: 0.7 }, 0.6), Pose.TWO);
  assert.equal(fuseShape(Pose.NONE, { name: 'Closed_Fist', score: 0.6 }, 0.6), Pose.FIST);
  assert.equal(fuseShape(Pose.TWO, { name: 'Open_Palm', score: 0.5 }, 0.6), Pose.TWO, 'weak label');
  assert.equal(fuseShape(Pose.PALM, { name: 'None', score: 0.95 }, 0.6), Pose.PALM, "'None' never blocks");
  assert.equal(fuseShape(Pose.POINT, { name: 'Thumb_Up', score: 0.95 }, 0.6), Pose.POINT, 'unmapped label');
  assert.equal(fuseShape(Pose.FIST, null, 0.6), Pose.FIST);
});

test('index + pinky up is the pen pose, and the classifier label ILoveYou means pen too', () => {
  assert.equal(classify({ index: true, pinky: true }), Pose.PEN);
  assert.equal(classify({ thumb: true, index: true, pinky: true }), Pose.PEN);
  assert.equal(fuseShape(Pose.NONE, { name: 'ILoveYou', score: 0.9 }, 0.6), Pose.PEN);
});
