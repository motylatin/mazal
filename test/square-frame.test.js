import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unletterbox } from '../extension/lib/square-frame.js';

test('maps square-normalized landmarks back to a 4:3 frame', () => {
  // 640x480 padded to 640x640: 80 px bars top and bottom.
  const box = { size: 640, padX: 0, padY: 80, w: 640, h: 480 };
  const [top, centre, bottom] = unletterbox(
    [{ x: 0, y: 80 / 640, z: 0 }, { x: 0.5, y: 0.5, z: 0.1 }, { x: 1, y: 560 / 640, z: 0 }],
    box,
  );
  assert.deepEqual([top.x, top.y], [0, 0]);
  assert.deepEqual([centre.x, centre.y], [0.5, 0.5]);
  assert.deepEqual([bottom.x, bottom.y], [1, 1]);
  assert.ok(Math.abs(centre.z - 0.1) < 1e-9);
});
