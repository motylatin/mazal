import { ACTIONS, GESTURES, loadSettings, saveSettings } from '../lib/settings.js';

/**
 * Practice page: shows which gesture was just recognised and ticks off each
 * one. content.js (loaded as a plain script above) does the real work and
 * re-dispatches every gesture as a `camerabrowser:gesture` event.
 */

// Tell content.js this is the practice page, and which tab it is, before any
// gesture arrives.
window.__cameraBrowserPractice = true;
chrome.tabs.getCurrent().then((tab) => (window.__cameraBrowserTabId = tab?.id));

const $ = (id) => document.getElementById(id);
let settings = await loadSettings();

// ---------- checklist: one entry per gesture, ticked by the gesture that fired ----------

const done = new Set();

function renderChecklist() {
  const items = Object.entries(GESTURES).map(([name, info]) => {
    const g = settings.gestures[name];
    const does = info.mappable ? ACTIONS[g.action] : info.fixed;
    const li = Object.assign(document.createElement('li'), { textContent: `${info.label} → ${does}` });
    li.dataset.goal = name;
    li.classList.toggle('done', done.has(name));
    li.classList.toggle('off', !g.enabled);
    if (!g.enabled) li.title = 'Turned off in Settings';
    return li;
  });
  $('checklist').replaceChildren(...items);
}

function tick(name) {
  if (!name) return;
  done.add(name);
  document.querySelector(`[data-goal="${name}"]`)?.classList.add('done');
}

let lastShown = '';
function show(text) {
  if (text === lastShown) return;
  lastShown = text;
  $('last').textContent = text;
}

const viaLabel = (via) => (via ? ` (${GESTURES[via]?.label ?? via})` : '');

window.addEventListener('camerabrowser:gesture', ({ detail: e }) => {
  switch (e.type) {
    case 'cursor':
      drawZone(e);
      drawSlice(e);
      drawPinch(e);
      return;
    case 'scroll':
      show(e.source === 'head' ? 'Head scroll' : 'Finger scroll');
      tick(e.source === 'head' ? 'headTilt' : 'twoFingerScroll');
      return;
    case 'click': {
      const name = e.target?.closest?.('button, a')?.textContent?.trim();
      show(name ? `Click on "${name.replace(/ · \d+$/, '')}"` : 'Click (missed the targets)');
      break;
    }
    case 'openInNewTab':
      show(e.link ? `New tab: ${e.link.textContent}` : 'New tab (no link under the cursor)');
      break;
    case 'paused':
      show(e.paused ? 'Paused' : 'Resumed');
      break;
    case 'slice':
      show('Close tab (page springs back here)');
      slicePeak = 1;
      $('slice-hint').textContent = e.via === 'slice' ? 'Slice recognised!' : 'Close tab';
      break;
    default:
      if (!ACTIONS[e.type]) return;
      show(`${ACTIONS[e.type]} (would happen)`);
  }
  tick(e.via);
});

// ---------- click targets ----------

for (const btn of document.querySelectorAll('.target')) {
  btn.addEventListener('click', () => {
    btn.dataset.count = String(Number(btn.dataset.count) + 1);
    btn.classList.remove('hit');
    void btn.offsetWidth; // restart the animation
    btn.classList.add('hit');
  });
}
document.querySelector('.target-link').addEventListener('click', (ev) => ev.preventDefault());

// ---------- content to scroll through ----------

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
  ...Array.from({ length: 30 }, (_, i) =>
    Object.assign(document.createElement('p'), { textContent: `${i + 1}. ${sentences[i % sentences.length]} `.repeat(3) }),
  ),
);

// ---------- pointing area controls ----------

function renderAreaControls() {
  $('zoneWidth').value = settings.zoneWidth;
  $('zoneHeight').value = settings.zoneHeight;
  $('zonePinned').checked = settings.zonePinned;
  $('zone').classList.toggle('pinned', settings.zonePinned);
}
for (const key of ['zoneWidth', 'zoneHeight']) {
  $(key).addEventListener('input', () => saveSettings({ [key]: Number($(key).value) }));
}
$('zonePinned').addEventListener('change', () => {
  const pinned = $('zonePinned').checked;
  // Pin exactly where the box is drawn now.
  saveSettings(pinned && lastZone ? { zonePinned: true, zonePin: { x: lastZone.x, y: lastZone.y } } : { zonePinned: pinned });
});
$('options').addEventListener('click', () => chrome.runtime.openOptionsPage());

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== 'local') return;
  settings = await loadSettings();
  renderChecklist();
  renderAreaControls();
});

// ---------- camera preview with the pointing area ----------

const zoneEl = $('zone');
const handEl = $('hand');
let lastZone = null;
let dragging = null; // pointer drag of a pinned box

/** Draws the area and hand; both arrive in mirrored camera-frame fractions, like the mirrored video. */
function drawZone({ zone, hand }) {
  if (zone && !dragging) {
    lastZone = zone;
    zoneEl.setAttribute('x', zone.x);
    zoneEl.setAttribute('y', zone.y);
    zoneEl.setAttribute('width', zone.w);
    zoneEl.setAttribute('height', zone.h);
  }
  if (!zone || !hand) {
    handEl.setAttribute('cx', '-1');
    zoneEl.classList.remove('dragging');
    return;
  }
  handEl.setAttribute('cx', hand.x);
  handEl.setAttribute('cy', hand.y);
  // On (or past) an edge of an unpinned box means it is being dragged along.
  const eps = 0.002;
  const atEdge =
    hand.x <= zone.x + eps || hand.x >= zone.x + zone.w - eps || hand.y <= zone.y + eps || hand.y >= zone.y + zone.h - eps;
  zoneEl.classList.toggle('dragging', atEdge && !settings.zonePinned);
}

/** Converts a mouse position into the overlay's 0..1 coordinates. */
function toOverlay(ev) {
  const r = $('zone-overlay').getBoundingClientRect();
  return { x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height };
}

zoneEl.addEventListener('pointerdown', (ev) => {
  if (!settings.zonePinned || !lastZone) return;
  const p = toOverlay(ev);
  dragging = { dx: p.x - lastZone.x, dy: p.y - lastZone.y };
  zoneEl.setPointerCapture(ev.pointerId);
});
zoneEl.addEventListener('pointermove', (ev) => {
  if (!dragging) return;
  const p = toOverlay(ev);
  const clamp = (v, size) => Math.min(1 - size, Math.max(0, v));
  lastZone = { ...lastZone, x: clamp(p.x - dragging.dx, lastZone.w), y: clamp(p.y - dragging.dy, lastZone.h) };
  zoneEl.setAttribute('x', lastZone.x);
  zoneEl.setAttribute('y', lastZone.y);
});
zoneEl.addEventListener('pointerup', () => {
  if (!dragging) return;
  dragging = null;
  saveSettings({ zonePin: { x: lastZone.x, y: lastZone.y } });
});

async function startPreview() {
  const note = $('preview-note');
  try {
    // A second, independent view of the camera: the tracker keeps its own.
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
    const video = $('camera');
    video.srcObject = stream;
    await video.play();
    // Match the box to the real camera shape so the overlay lines up.
    $('preview').style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
    note.textContent = 'Start the camera from the toolbar button to see your pointing area.';
    window.addEventListener('camerabrowser:gesture', function clear({ detail }) {
      if (detail.type === 'cursor' && detail.zone) {
        note.textContent = '';
        window.removeEventListener('camerabrowser:gesture', clear);
      }
    });
  } catch (err) {
    note.textContent = `No camera preview (${err.name}). The area still shows once tracking runs.`;
  }
}

// ---------- slice coaching ----------

/** Peak slice strength, decaying slowly so a fast swipe stays readable. */
let slicePeak = 0;
let lastHint = null;

function drawSlice({ visible, sliceProgress = 0, sliceHint = null }) {
  slicePeak = Math.max(slicePeak * 0.96, sliceProgress);
  const meter = $('slice-meter');
  meter.style.width = `${Math.round(slicePeak * 100)}%`;
  meter.classList.toggle('full', slicePeak >= 0.99);
  $('slice-hand').classList.toggle('on', !!visible);
  $('slice-hand').title = visible ? 'Hand tracked' : 'Hand not visible';
  if (sliceHint && sliceHint !== lastHint) $('slice-hint').textContent = sliceHint;
  lastHint = sliceHint;
}

// ---------- pinch coaching ----------

let pinchCount = 0;
let wasPinched = false;

/** Live pinch closeness, so the user learns how far to close the fingers. */
function drawPinch({ visible, mode, pinch = 0 }) {
  const pinched = mode === 'pinch' || mode === 'pinch-middle';
  if (pinched && !wasPinched) $('pinch-count').textContent = String(++pinchCount);
  wasPinched = pinched;
  const meter = $('pinch-meter');
  meter.style.width = `${Math.round((visible ? pinch : 0) * 100)}%`;
  meter.classList.toggle('full', pinched);
  $('pinch-state').textContent = !visible ? 'No hand' : pinched ? 'Pinched: clicked!' : pinch > 0 ? 'Closing…' : 'Fingers apart';
}

renderChecklist();
renderAreaControls();
startPreview();
