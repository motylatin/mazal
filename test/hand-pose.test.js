import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIG } from '../extension/lib/config.js';
import { classifyPose, measureHand, Pose } from '../extension/lib/gestures/hand-pose.js';
import { fakeHand, SHAPES } from './fake-hand.js';

const classify = (shape, wasPinching = false) =>
  classifyPose(measureHand(fakeHand(shape)), CONFIG.pose, wasPinching);

test('recognises each pose', () => {
  assert.equal(classify(SHAPES.point), Pose.POINT);
  assert.equal(classify(SHAPES.pinch), Pose.PINCH);
  assert.equal(classify(SHAPES.two), Pose.TWO);
  assert.equal(classify(SHAPES.palm), Pose.PALM);
  assert.equal(classify(SHAPES.fist), Pose.FIST);
});

test('pinch has hysteresis', () => {
  const m = measureHand(fakeHand(SHAPES.point));
  // Halfway between the on and off thresholds: only an ongoing pinch keeps it.
  m.pinchRatio = (CONFIG.pose.pinchOn + CONFIG.pose.pinchOff) / 2;
  assert.notEqual(classifyPose(m, CONFIG.pose, false), Pose.PINCH);
  assert.equal(classifyPose(m, CONFIG.pose, true), Pose.PINCH);
});

test('pose does not depend on where the hand is in the frame', () => {
  assert.equal(classify({ ...SHAPES.two, dx: -0.3, dy: 0.1 }), Pose.TWO);
});
