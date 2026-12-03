import { DEFAULT_SETTINGS, Msg } from '../lib/messages.js';

const $ = (id) => document.getElementById(id);
const send = (type) => chrome.runtime.sendMessage({ type });

const LABELS = { off: 'Off', loading: 'Starting…', running: 'On', paused: 'Paused', error: 'Error', 'needs-permission': 'Needs camera access' };

function renderStatus({ state = 'off', paused = false, error = null } = {}) {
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

  const settings = { ...DEFAULT_SETTINGS, ...(await chrome.storage.local.get(Object.keys(DEFAULT_SETTINGS))) };
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    const input = $(key);
    if (input.type === 'checkbox') {
      input.checked = settings[key];
      input.addEventListener('change', () => chrome.storage.local.set({ [key]: input.checked }));
    } else {
      input.value = settings[key];
      input.addEventListener('input', () => chrome.storage.local.set({ [key]: Number(input.value) }));
    }
  }
  $('practice').addEventListener('click', () => chrome.tabs.create({ url: 'practice/practice.html' }));
}

init();
