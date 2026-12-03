import { Msg } from '../lib/messages.js';
import { ACTIONS, GESTURES, loadSettings } from '../lib/settings.js';

const $ = (id) => document.getElementById(id);
const send = (type) => chrome.runtime.sendMessage({ type });

const LABELS = { off: 'Off', loading: 'Starting…', running: 'On', paused: 'Paused', error: 'Error', 'needs-permission': 'Needs camera access' };

function renderStatus({ state = 'off', paused = false, error = null, perf = null } = {}) {
  const showPerf = state === 'running' && perf;
  $('perf').hidden = !showPerf;
  if (showPerf) {
    const slow = perf.fps < 20 ? ' (slow: clicks will lag; close other heavy tabs or apps)' : '';
    $('perf').textContent = `Tracking ${perf.fps} fps, ${perf.ms} ms per frame${slow}`;
  }
  const shown = state === 'running' && paused ? 'paused' : state;
  $('status').textContent = LABELS[shown] ?? shown;
  $('status').dataset.state = shown;
  const on = state === 'running' || state === 'loading';
  $('toggle').textContent = on ? 'Stop camera' : 'Start camera';
  $('pause').disabled = state !== 'running';
  $('pause').textContent = paused ? 'Resume' : 'Pause';
  $('recalibrate').disabled = state !== 'running';
  $('error').hidden = !(state === 'error' && error);
  $('error').textContent = error ?? '';
}

async function init() {
  const { status } = await chrome.storage.session.get('status');
  renderStatus(status);
  chrome.storage.session.onChanged.addListener((changes) => {
    if (changes.status) renderStatus(changes.status.newValue);
  });

  $('toggle').addEventListener('click', async () => {
    const { status: current = {} } = await chrome.storage.session.get('status');
    const on = current.state === 'running' || current.state === 'loading';
    send(on ? Msg.STOP : Msg.START);
  });
  $('pause').addEventListener('click', () => send(Msg.TOGGLE_PAUSE));
  $('recalibrate').addEventListener('click', () => send(Msg.RECALIBRATE));

  renderGestures(await loadSettings());
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area === 'local') renderGestures(await loadSettings());
  });
  $('practice').addEventListener('click', () => chrome.tabs.create({ url: 'practice/practice.html' }));
  $('options').addEventListener('click', () => chrome.runtime.openOptionsPage());
  $('game').addEventListener('click', () => chrome.tabs.create({ url: 'games/games.html' }));
}

/** Lists the enabled gestures with what each is currently assigned to. */
function renderGestures({ gestures }) {
  const items = [];
  for (const [name, info] of Object.entries(GESTURES)) {
    const g = gestures[name];
    if (!g.enabled) continue;
    const does = info.mappable ? ACTIONS[g.action] : info.fixed;
    items.push(Object.assign(document.createElement('dt'), { textContent: info.label }));
    items.push(Object.assign(document.createElement('dd'), { textContent: does }));
  }
  $('gesture-list').replaceChildren(...items);
}

init();
