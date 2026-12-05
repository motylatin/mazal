import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, RAMP_SHARE, levelParams } from '../extension/game/levels.js';

const KNOBS = ['speed', 'mineChance', 'goldChance', 'goal'];

test('no level gets easier than the one before it', () => {
  for (let i = 1; i < LEVELS.length; i++) {
    const [a, b] = [LEVELS[i - 1], LEVELS[i]];
    for (const k of KNOBS) assert.ok(b[k] >= a[k], `${b.name}.${k}`);
    assert.ok(b.spawnEvery <= a.spawnEvery, `${b.name}.spawnEvery`);
    assert.ok(b.perWave[1] >= a.perWave[1], `${b.name}.perWave`);
  }
});

test('steps between levels stay small', () => {
  for (let i = 1; i < LEVELS.length; i++) {
    const [a, b] = [LEVELS[i - 1], LEVELS[i]];
    assert.ok(b.speed - a.speed <= 0.07, `${b.name} speed step`);
    assert.ok(b.mineChance - a.mineChance <= 0.06, `${b.name} mine step`);
    assert.ok(b.perWave[1] - a.perWave[1] <= 1, `${b.name} wave step`);
  }
});

test('first level starts as defined', () => {
  assert.equal(levelParams(0, 0).speed, LEVELS[0].speed);
});

test('a level eases in from the previous level', () => {
  const start = levelParams(3, 0);
  assert.equal(start.speed, LEVELS[2].speed);
  assert.equal(start.mineChance, LEVELS[2].mineChance);
  const mid = levelParams(3, (LEVELS[3].goal * RAMP_SHARE) / 2);
  assert.ok(mid.speed > LEVELS[2].speed && mid.speed < LEVELS[3].speed);
  const done = levelParams(3, LEVELS[3].goal);
  assert.equal(done.speed, LEVELS[3].speed);
  assert.deepEqual(done.perWave, LEVELS[3].perWave);
});

test('perWave bounds stay whole numbers while ramping', () => {
  for (let s = 0; s <= LEVELS[6].goal; s++) {
    const { perWave } = levelParams(6, s);
    assert.ok(perWave.every(Number.isInteger));
    assert.ok(perWave[0] <= perWave[1]);
  }
});
