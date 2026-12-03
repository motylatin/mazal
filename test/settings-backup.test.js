import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_SETTINGS, makeBackup, readBackup } from '../extension/lib/settings.js';

test('a backup round-trips settings and game progress', () => {
  const stored = { zoneWidth: 0.25, sliceSensitivity: 4, carnivalProgress: { stars: { cans: 2 } }, unrelated: 1 };
  const text = JSON.stringify(makeBackup(stored, '0.9.0'));
  const back = readBackup(text);
  assert.equal(back.zoneWidth, 0.25);
  assert.equal(back.sliceSensitivity, 4);
  assert.deepEqual(back.carnivalProgress, { stars: { cans: 2 } });
  assert.equal('unrelated' in back, false);
  assert.equal(back.zoneHeight, DEFAULT_SETTINGS.zoneHeight, 'missing keys get defaults');
});

test('a backup from another version drops unknown settings', () => {
  const back = readBackup(JSON.stringify({ app: 'CameraBrowser', settings: { someFutureKey: 1, scrollSpeed: 2 } }));
  assert.equal(back.scrollSpeed, 2);
  assert.equal('someFutureKey' in back, false);
});

test('rejects files that are not a backup', () => {
  assert.throws(() => readBackup('not json'), /not a CameraBrowser settings file/);
  assert.throws(() => readBackup('{"hello":1}'), /not a CameraBrowser settings file/);
});
