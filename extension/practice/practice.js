import { DEFAULT_SETTINGS } from '../lib/messages.js';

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

function tick(goal) {
  document.querySelector(`[data-goal="${goal}"]`)?.classList.add('done');
}

let lastShown = '';
function show(text) {
  if (text === lastShown) return;
  lastShown = text;
  $('last').textContent = text;
}

window.addEventListener('camerabrowser:gesture', ({ detail: e }) => {
  switch (e.type) {
    case 'cursor':
      drawZone(e);
      drawSlice(e);
      break;
    case 'click': {
      const name = e.target?.closest?.('button, a')?.textContent?.trim();
      show(name ? `Click on "${name.replace(/ · \d+$/, '')}"` : 'Click (missed the targets)');
      if (name) tick('click');
      break;
    }
    case 'openInNewTab':
      show(e.link ? `New tab: ${e.link.textContent}` : 'New tab (no link under the cursor)');
      if (e.link) tick('newtab');
      break;
    case 'scroll':
      show(e.source === 'head' ? 'Head scroll' : 'Finger scroll');
      tick(e.source === 'head' ? 'headscroll' : 'handscroll');
      break;
    case 'paused':
      show(e.paused ? 'Paused' : 'Resumed');
      tick(e.paused ? 'pause' : 'resume');
      break;
    case 'slice':
      show('Slice! (tab would close)');
      tick('slice');
      slicePeak = 1;
      $('slice-hint').textContent = 'Slice recognised!';
      break;
  }
});

// Click targets count their hits.
for (const btn of document.querySelectorAll('.target')) {
  btn.addEventListener('click', () => {
    btn.dataset.count = String(Number(btn.dataset.count) + 1);
    btn.classList.remove('hit');
    void btn.offsetWidth; // restart the animation
    btn.classList.add('hit');
  });
}
document.querySelector('.target-link').addEventListener('click', (ev) => ev.preventDefault());

// Content to scroll through.
$('scrollbox').append(
  ...Array.from({ length: 60 }, (_, i) => Object.assign(document.createElement('div'), { textContent: `Line ${i + 1}` })),
);
const sentences = [
  'Reading with your hands away from the keyboard takes a little practice.',
  'Keep your hand about an arm’s length from the camera, roughly in the middle of the picture.',
  'Good, even lighting on your hand makes tracking much steadier.',
  'If the cursor feels too slow or too jumpy, change the sensitivity above.',
  'Head tilt only scrolls while no hand is in view, so the two never fight.',
];
$('article').append(
  ...Array.from({ length: 30 }, (_, i) =>
    Object.assign(document.createElement('p'), { textContent: `${i + 1}. ${sentences[i % sentences.length]} `.repeat(3) }),
  ),
);

// Sliders, shared with the popup.
const settings = { ...DEFAULT_SETTINGS, ...(await chrome.storage.local.get(['sensitivity', 'scrollSpeed'])) };
for (const key of ['sensitivity', 'scrollSpeed']) {
  const input = $(key);
  input.value = settings[key];
  input.addEventListener('input', () => chrome.storage.local.set({ [key]: Number(input.value) }));
}

// ---------- camera preview with the pointing zone ----------

const zoneEl = $('zone');
const handEl = $('hand');

/** Draws the zone and hand; both arrive in mirrored camera-frame fractions, like the mirrored video. */
function drawZone({ zone, hand }) {
  if (!zone || !hand) {
    handEl.setAttribute('cx', '-1');
    return;
  }
  zoneEl.setAttribute('x', zone.x);
  zoneEl.setAttribute('y', zone.y);
  zoneEl.setAttribute('width', zone.w);
  zoneEl.setAttribute('height', zone.h);
  handEl.setAttribute('cx', hand.x);
  handEl.setAttribute('cy', hand.y);
  // On (or past) an edge means the zone is being dragged along.
  const eps = 0.002;
  const dragging =
    hand.x <= zone.x + eps || hand.x >= zone.x + zone.w - eps || hand.y <= zone.y + eps || hand.y >= zone.y + zone.h - eps;
  zoneEl.classList.toggle('dragging', dragging);
}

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
    note.textContent = 'Start the camera from the toolbar button to see your zone.';
    window.addEventListener('camerabrowser:gesture', function clear({ detail }) {
      if (detail.type === 'cursor' && detail.zone) {
        note.textContent = '';
        window.removeEventListener('camerabrowser:gesture', clear);
      }
    });
  } catch (err) {
    note.textContent = `No camera preview (${err.name}). The zone still shows once tracking runs.`;
  }
}
startPreview();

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
