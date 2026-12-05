import { Msg } from '../lib/messages.js';
import { ACTIONS, loadSettings } from '../lib/settings.js';
import { bindBackup } from './backup.js';
import { bindControls, markTried, renderControls } from './controls.js';
import { Monitor } from './monitor.js';
import { PinchTest } from './pinch-test.js';

/**
 * Settings and practice in one page: each setting sits next to a place to
 * try it, and a live camera panel shows the effect straight away.
 * content.js (loaded as a plain script above) does the real work and
 * re-dispatches every gesture as a `camerabrowser:gesture` event.
 */

// Tell content.js this is a practice page, and which tab it is, before any
// gesture arrives: tab actions are then only shown, never performed.
window.__cameraBrowserPractice = true;
// The camera panel already shows the pointing area here.
window.__cameraBrowserNoMiniMap = true;
chrome.tabs.getCurrent().then((tab) => (window.__cameraBrowserTabId = tab?.id));

const $ = (id) => document.getElementById(id);
const monitor = new Monitor();
const pinchTest = new PinchTest({
  start: $('pinch-test-start'),
  arena: $('pinch-arena'),
  target: $('pinch-target'),
  msg: $('pinch-arena-msg'),
  results: $('pinch-results'),
});
/** Gestures recognised on this page, ticked in the gesture table. */
const tried = new Set();

function render(settings) {
  renderControls(settings, tried);
  monitor.setPinned(settings.zonePinned);
}

function tick(name) {
  if (!name || tried.has(name)) return;
  tried.add(name);
  markTried(name);
}

/** How air shapes are named on this page. */
const SHAPE_NAMES = { circle: '⭕ Circle', left: '◀ <', right: '▶ >' };

let lastShown = '';
function show(text) {
  if (text === lastShown) return;
  lastShown = text;
  $('last').textContent = text;
}

window.addEventListener('camerabrowser:gesture', ({ detail: e }) => {
  pinchTest.onGesture(e);
  switch (e.type) {
    case 'cursor':
      monitor.update(e);
      return;
    case 'scroll':
      show(e.source === 'head' ? 'Head scroll' : 'Finger scroll');
      tick(e.source === 'head' ? 'headTilt' : 'twoFingerScroll');
      return;
    case 'click': {
      const name = e.target?.closest?.('button, a')?.textContent?.trim();
      show(name ? `Click on "${name.replace(/ · \d+$/, '')}"` : 'Click');
      break;
    }
    case 'openInNewTab':
      show(e.link ? `New tab: ${e.link.textContent}` : 'New tab (no link under the cursor)');
      break;
    case 'paused':
      show(e.paused ? 'Paused' : 'Resumed');
      break;
    case 'shapeDrawn': {
      const pct = `${Math.round(e.score * 100)}%`;
      const text = e.name ? `${SHAPE_NAMES[e.name]} recognised (${pct})` : `Not recognised (best match ${pct})`;
      $('shape-result').textContent = text;
      show(e.name ? `Air shape: ${SHAPE_NAMES[e.name]}` : 'Air shape not recognised');
      return;
    }
    case 'slice':
      show('Close tab (page springs back here)');
      monitor.sliceRecognised(e.via === 'slice' ? 'Slice recognised!' : 'Close tab');
      break;
    default:
      if (!ACTIONS[e.type]) return;
      show(`${ACTIONS[e.type]} (would happen)`);
  }
  tick(e.via);
});

// ---------- camera on / off ----------

const STATUS_LABELS = { off: 'Off', loading: 'Starting…', running: 'On', paused: 'Paused', error: 'Error', 'needs-permission': 'Needs camera access' };

function renderStatus({ state = 'off', paused = false } = {}) {
  const shown = state === 'running' && paused ? 'paused' : state;
  $('status').textContent = STATUS_LABELS[shown] ?? shown;
  $('status').dataset.state = shown;
  const on = state === 'running' || state === 'loading';
  $('toggle').textContent = on ? 'Stop camera' : 'Start camera';
  $('toggle').dataset.on = String(on);
  $('recalibrate').disabled = state !== 'running';
  monitor.setCameraOn(on);
}

$('toggle').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: $('toggle').dataset.on === 'true' ? Msg.STOP : Msg.START });
});
chrome.storage.session.get('status').then(({ status }) => renderStatus(status));
chrome.storage.session.onChanged.addListener((changes) => {
  if (changes.status) renderStatus(changes.status.newValue);
});

// ---------- practice content ----------

for (const btn of document.querySelectorAll('.target')) {
  btn.addEventListener('click', () => {
    btn.dataset.count = String(Number(btn.dataset.count) + 1);
    btn.classList.remove('hit');
    void btn.offsetWidth; // restart the animation
    btn.classList.add('hit');
  });
}
document.querySelector('.target-link').addEventListener('click', (ev) => ev.preventDefault());

$('scrollbox').append(
  ...Array.from({ length: 60 }, (_, i) => Object.assign(document.createElement('div'), { textContent: `Line ${i + 1}` })),
);
const sentences = [
  'Reading with your hands away from the keyboard takes a little practice.',
  'Keep your hand about an arm’s length from the camera.',
  'Good, even lighting on your hand makes tracking much steadier.',
  'If the cursor needs too much hand movement, make the pointing area smaller.',
  'Head tilt only scrolls while no hand is in view, so the two never fight.',
];
$('article').append(
  ...Array.from({ length: 16 }, (_, i) =>
    Object.assign(document.createElement('p'), { textContent: `${i + 1}. ${sentences[i % sentences.length]} `.repeat(3) }),
  ),
);

// ---------- wiring ----------

bindControls(() => monitor.zone);
bindBackup();
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area === 'local' && Object.keys(changes).some((k) => k !== 'gameProgress')) render(await loadSettings());
});
render(await loadSettings());
monitor.startPreview();

// Deep links from the popup (#pointing, #scrolling, …) land on the right card.
if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
