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
