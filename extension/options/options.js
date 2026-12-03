import { Msg } from '../lib/messages.js';
import {
  ACTIONS, EXTRA_BACKUP_KEYS, GESTURES, SETTING_KEYS, loadSettings, makeBackup, readBackup, saveGesture, saveSettings,
} from '../lib/settings.js';

const $ = (id) => document.getElementById(id);

const FORMAT = {
  zoneWidth: (v) => `${Math.round(v * 100)}%`,
  zoneHeight: (v) => `${Math.round(v * 100)}%`,
  scrollSpeed: (v) => String(v),
  sliceSensitivity: (v) => String(v),
  headAutoCalibrateSec: (v) => `${v} s`,
};

function gestureRow(name, info, state) {
  const tr = document.createElement('tr');
  tr.classList.toggle('off', !state.enabled);

  const on = document.createElement('input');
  on.type = 'checkbox';
  on.checked = state.enabled;
  on.setAttribute('aria-label', `${info.label} on`);
  on.addEventListener('change', () => {
    tr.classList.toggle('off', !on.checked);
    saveGesture(name, { enabled: on.checked });
  });

  let does;
  if (info.mappable) {
    does = document.createElement('select');
    does.setAttribute('aria-label', `${info.label} action`);
    for (const [value, label] of Object.entries(ACTIONS)) does.add(new Option(label, value, false, value === state.action));
    does.addEventListener('change', () => saveGesture(name, { action: does.value }));
  } else {
    does = Object.assign(document.createElement('span'), { className: 'fixed', textContent: info.fixed });
  }

  for (const child of [on, document.createTextNode(info.label), does]) {
    const td = document.createElement('td');
    td.append(child);
    tr.append(td);
  }
  return tr;
}

function render(settings) {
  const rows = $('gesture-rows');
  rows.replaceChildren(
    ...Object.entries(GESTURES).map(([name, info]) => gestureRow(name, info, settings.gestures[name])),
  );
  const canPause = Object.entries(settings.gestures).some(([, g]) => g.enabled && g.action === 'togglePause');
  $('pause-note').hidden = canPause;

  for (const [key, format] of Object.entries(FORMAT)) {
    $(key).value = settings[key];
    $(`${key}-out`).textContent = format(settings[key]);
  }
  $('zonePinned').checked = settings.zonePinned;
  $('reverseHead').checked = settings.reverseHead;
  $('headAutoCalibrate').checked = settings.headAutoCalibrate;
  $('headAutoCalibrateSec').disabled = !settings.headAutoCalibrate;
  $('sliceDirection').value = settings.sliceDirection;
}

for (const [key, format] of Object.entries(FORMAT)) {
  $(key).addEventListener('input', () => {
    $(`${key}-out`).textContent = format(Number($(key).value));
    saveSettings({ [key]: Number($(key).value) });
  });
}
$('zonePinned').addEventListener('change', () => saveSettings({ zonePinned: $('zonePinned').checked }));
$('resetPin').addEventListener('click', async () => {
  const { zoneWidth, zoneHeight } = await loadSettings();
  saveSettings({ zonePin: { x: 0.5 - zoneWidth / 2, y: 0.5 - zoneHeight / 2 } });
});
$('headAutoCalibrate').addEventListener('change', () => {
  $('headAutoCalibrateSec').disabled = !$('headAutoCalibrate').checked;
  saveSettings({ headAutoCalibrate: $('headAutoCalibrate').checked });
});
$('reverseHead').addEventListener('change', () => saveSettings({ reverseHead: $('reverseHead').checked }));
$('sliceDirection').addEventListener('change', () => saveSettings({ sliceDirection: $('sliceDirection').value }));
$('recalibrate').addEventListener('click', () => chrome.runtime.sendMessage({ type: Msg.RECALIBRATE }));
$('practice').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('practice/practice.html') }));

// Keep the pause warning current when gestures change here or elsewhere.
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area === 'local' && changes.gestures) {
    const settings = await loadSettings();
    const canPause = Object.values(settings.gestures).some((g) => g.enabled && g.action === 'togglePause');
    $('pause-note').hidden = canPause;
  }
});

// ---------- backup ----------

const backupStatus = (text) => ($('backup-status').textContent = text);

$('export').addEventListener('click', async () => {
  const stored = await chrome.storage.local.get([...SETTING_KEYS, ...EXTRA_BACKUP_KEYS]);
  const { version } = chrome.runtime.getManifest();
  const blob = new Blob([JSON.stringify(makeBackup(stored, version), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `camerabrowser-settings-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  backupStatus(`Saved ${a.download} to your downloads.`);
});

$('import').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    await chrome.storage.local.set(readBackup(await file.text()));
    render(await loadSettings());
    backupStatus(`Loaded settings from ${file.name}.`);
  } catch (err) {
    backupStatus(err.message);
  }
});

render(await loadSettings());
