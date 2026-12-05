import assert from 'node:assert/strict';
import { test } from 'node:test';
import { degreeToMidi } from '../extension/shared/music-theory.js';

test('scale degrees map to major-scale MIDI notes across octaves', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((d) => degreeToMidi(d, 60)), [60, 62, 64, 65, 67, 69, 71, 72]);
  assert.equal(degreeToMidi(-1, 60), 59);
  assert.equal(degreeToMidi(-7, 60), 48);
});
