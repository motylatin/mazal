import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BOOTHS } from '../extension/carnival/levels.js';
import {
  GRAVITY, ScoreKeeper, comboMultiplier, flightTime, isBoothUnlocked, launchVelocity, starsFor,
  throwPower, totalStars, unlockedBalls, unlockedPlush, weakDrop,
} from '../extension/carnival/rules.js';

test('stars follow thresholds', () => {
  assert.equal(starsFor(0, [60, 110, 160]), 0);
  assert.equal(starsFor(60, [60, 110, 160]), 1);
  assert.equal(starsFor(159, [60, 110, 160]), 2);
  assert.equal(starsFor(500, [60, 110, 160]), 3);
});

test('combo multiplier is capped', () => {
  assert.equal(comboMultiplier(0), 1);
  assert.equal(comboMultiplier(3), 3);
  assert.equal(comboMultiplier(9), 5);
});

test('power grows with hold time and a quick tap still throws', () => {
  assert.equal(throwPower(0), 0.35);
  assert.equal(throwPower(10_000), 1);
  assert.ok(throwPower(400) > throwPower(100));
  assert.ok(flightTime(1) < flightTime(0.35));
  assert.equal(weakDrop(1), 0);
  assert.ok(weakDrop(0.35) > 0.3);
});

test('launch velocity lands the ball on the target', () => {
  const start = { x: 0, y: 1, z: 5 };
  const target = { x: 1.5, y: 2, z: 0 };
  const t = 0.7;
  const v = launchVelocity(start, target, t);
  const at = {
    x: start.x + v.x * t,
    y: start.y + v.y * t - 0.5 * GRAVITY * t * t,
    z: start.z + v.z * t,
  };
  for (const k of ['x', 'y', 'z']) assert.ok(Math.abs(at[k] - target[k]) < 1e-9, k);
});

test('booths unlock with one star on the previous booth', () => {
  assert.equal(isBoothUnlocked(0, {}), true);
  assert.equal(isBoothUnlocked(1, {}), false);
  assert.equal(isBoothUnlocked(1, { [BOOTHS[0].id]: 1 }), true);
  assert.equal(totalStars({ cans: 3, ducks: 2 }), 5);
});

test('prizes unlock by total stars', () => {
  assert.deepEqual(unlockedPlush(0), []);
  assert.equal(unlockedPlush(3).length, 2);
  assert.deepEqual(unlockedBalls(0), ['classic']);
  assert.ok(unlockedBalls(15).includes('galaxy'));
});

test('score keeper: combos, rainbow, friendly penalty, never negative', () => {
  const s = new ScoreKeeper(4);
  s.register([{ points: 10 }]);
  const second = s.register([{ points: 10 }, { points: 10 }]);
  assert.equal(second.multiplier, 2);
  assert.equal(s.score, 10 + 40);
  s.register([{ points: 10 }]);
  const fourth = s.register([{ points: 10 }]);
  assert.equal(fourth.earnedRainbow, true);
  assert.equal(s.takeRainbow(), true);
  assert.equal(s.takeRainbow(), false);
  s.register([]);
  assert.equal(s.streak, 0);
  const fresh = new ScoreKeeper(4);
  const oops = fresh.register([{ points: -10, friendly: true }]);
  assert.equal(fresh.score, 0);
  assert.equal(oops.gained, 0);
});
