import { EXTRA_BACKUP_KEYS, SETTING_KEYS, makeBackup, readBackup } from '../lib/settings.js';

/**
 * Save / load settings (and game progress) as a JSON file. Loading writes
 * straight to storage; the page re-renders through its storage listener.
 */

const $ = (id) => document.getElementById(id);
const status = (text) => ($('backup-status').textContent = text);

export function bindBackup() {
  $('export').addEventListener('click', async () => {
    const stored = await chrome.storage.local.get([...SETTING_KEYS, ...EXTRA_BACKUP_KEYS]);
    const { version } = chrome.runtime.getManifest();
    const blob = new Blob([JSON.stringify(makeBackup(stored, version), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `camerabrowser-settings-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    status(`Saved ${a.download} to your downloads.`);
  });

  $('import').addEventListener('click', () => $('import-file').click());
  $('import-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      await chrome.storage.local.set(readBackup(await file.text()));
      status(`Loaded settings from ${file.name}.`);
    } catch (err) {
      status(err.message);
    }
  });
}
