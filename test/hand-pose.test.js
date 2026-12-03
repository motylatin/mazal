import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIG } from '../extension/lib/config.js';
import { classifyPose, isOpenHand, measureHand, Pose } from '../extension/lib/gestures/hand-pose.js';
import { fakeHand, SHAPES } from './fake-hand.js';

const classify = (shape, prevPose = null) => classifyPose(measureHand(fakeHand(shape)), CONFIG.pose, prevPose);

test('recognises each pose', () => {
  assert.equal(classify(SHAPES.point), Pose.POINT);
  assert.equal(classify(SHAPES.pinch), Pose.PINCH);
  assert.equal(classify(SHAPES.middlePinch), Pose.PINCH_MIDDLE);
  assert.equal(classify(SHAPES.two), Pose.TWO);
  assert.equal(classify(SHAPES.palm), Pose.PALM);
  assert.equal(classify(SHAPES.fist), Pose.FIST);
});

test('pinch has hysteresis', () => {
  const m = measureHand(fakeHand(SHAPES.point));
  // Halfway between the on and off thresholds: only an ongoing pinch keeps it.
  m.pinchRatio = (CONFIG.pose.pinchOn + CONFIG.pose.pinchOff) / 2;
  assert.notEqual(classifyPose(m, CONFIG.pose, Pose.POINT), Pose.PINCH);
  assert.equal(classifyPose(m, CONFIG.pose, Pose.PINCH), Pose.PINCH);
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
  assert.equal(classifyPose(m, CONFIG.pose, null), Pose.NONE);
  assert.equal(classifyPose(m, CONFIG.pose, Pose.PINCH), Pose.PINCH, 'an ongoing pinch is kept');
  m.middlePinchRatio = 0.2;
  assert.equal(classifyPose(m, CONFIG.pose, null), Pose.PINCH);
});
