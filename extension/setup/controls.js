import { Msg } from '../lib/messages.js';
import { ACTIONS, GESTURES, loadSettings, saveGesture, saveSettings } from '../lib/settings.js';

/**
 * The settings form: gesture table and the sliders / checkboxes. Every change
 * is saved straight away; the page re-renders from storage when it changes.
 */

const $ = (id) => document.getElementById(id);

/** Sliders and how their value is shown next to them. */
const SLIDERS = {
  zoneWidth: (v) => `${Math.round(v * 100)}%`,
  zoneHeight: (v) => `${Math.round(v * 100)}%`,
  scrollSpeed: (v) => String(v),
  sliceSensitivity: (v) => String(v),
  pinchSensitivity: (v) => String(v),
  headAutoCalibrateSec: (v) => `${v} s`,
};

const CHECKBOXES = ['smartPoses', 'miniMap', 'reverseHead', 'headAutoCalibrate'];

function gestureRow(name, info, state, tried) {
  const tr = document.createElement('tr');
  tr.dataset.gesture = name;
  tr.classList.toggle('off', !state.enabled);
  tr.classList.toggle('tried', tried);

  const on = Object.assign(document.createElement('input'), { type: 'checkbox', checked: state.enabled });
  on.setAttribute('aria-label', `${info.label} on`);
  on.addEventListener('change', () => saveGesture(name, { enabled: on.checked }));

  let does;
  if (info.mappable) {
    does = document.createElement('select');
    does.setAttribute('aria-label', `${info.label} action`);
    for (const [value, label] of Object.entries(ACTIONS)) does.add(new Option(label, value, false, value === state.action));
    does.addEventListener('change', () => saveGesture(name, { action: does.value }));
  } else {
    does = Object.assign(document.createElement('span'), { className: 'fixed', textContent: info.fixed });
  }
  const mark = Object.assign(document.createElement('span'), { className: 'tick', textContent: '✓' });
  mark.setAttribute('aria-label', 'tried');

  for (const child of [on, document.createTextNode(info.label), does, mark]) {
    const td = document.createElement('td');
    td.append(child);
    tr.append(td);
  }
  return tr;
}

/**
 * Re-renders the whole form from settings. Skips a control the user is
 * dragging, so a slider does not jump under the pointer as storage echoes.
 *
 * @param {object} settings normalized settings
 * @param {Set<string>} tried gesture names recognised on this page
 */
export function renderControls(settings, tried) {
  $('gesture-rows').replaceChildren(
    ...Object.entries(GESTURES).map(([name, info]) => gestureRow(name, info, settings.gestures[name], tried.has(name))),
  );
  $('pause-note').hidden = Object.values(settings.gestures).some((g) => g.enabled && g.action === 'togglePause');

  for (const [key, format] of Object.entries(SLIDERS)) {
    if (document.activeElement !== $(key)) $(key).value = settings[key];
    $(`${key}-out`).textContent = format(settings[key]);
  }
  for (const key of CHECKBOXES) $(key).checked = settings[key];
  $('zonePinned').checked = settings.zonePinned;
  $('headAutoCalibrateSec').disabled = !settings.headAutoCalibrate;
  $('resetPin').disabled = !settings.zonePinned;
  $('sliceDirection').value = settings.sliceDirection;
}

/** Marks a gesture as tried without rebuilding the table. */
export function markTried(name) {
  document.querySelector(`tr[data-gesture="${name}"]`)?.classList.add('tried');
}

/**
 * Wires the form's inputs to storage.
 *
 * @param {() => ({x:number,y:number}|null)} currentZone where the pointing area is drawn now,
 *   so pinning keeps it exactly there instead of jumping
 */
export function bindControls(currentZone) {
  for (const [key, format] of Object.entries(SLIDERS)) {
    $(key).addEventListener('input', () => {
      $(`${key}-out`).textContent = format(Number($(key).value));
      saveSettings({ [key]: Number($(key).value) });
    });
  }
  for (const key of CHECKBOXES) $(key).addEventListener('change', () => saveSettings({ [key]: $(key).checked }));
  $('zonePinned').addEventListener('change', () => {
    const pinned = $('zonePinned').checked;
    const zone = currentZone();
    saveSettings(pinned && zone ? { zonePinned: true, zonePin: { x: zone.x, y: zone.y } } : { zonePinned: pinned });
  });
  $('resetPin').addEventListener('click', async () => {
    const { zoneWidth, zoneHeight } = await loadSettings();
    saveSettings({ zonePin: { x: 0.5 - zoneWidth / 2, y: 0.5 - zoneHeight / 2 } });
  });
  $('sliceDirection').addEventListener('change', () => saveSettings({ sliceDirection: $('sliceDirection').value }));
  $('recalibrate').addEventListener('click', () => chrome.runtime.sendMessage({ type: Msg.RECALIBRATE }));
}
