import { Msg, Target } from './lib/messages.js';
import { loadSettings, SETTING_KEYS } from './lib/settings.js';

/**
 * Service worker: owns the offscreen document (where the camera runs),
 * routes gesture events to the active tab, and performs tab actions that
 * pages cannot do themselves (open a background tab, close a tab).
 *
 * Why an offscreen document: MV3 service workers have no DOM, so they cannot
 * hold a camera stream or run WebGL. Running the camera inside each web page
 * instead would ask every site for camera permission and restart tracking
 * on every navigation.
 */

const OFFSCREEN_URL = 'offscreen/offscreen.html';

// ---------- offscreen lifecycle ----------

async function hasOffscreen() {
  const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  return contexts.length > 0;
}

async function startCamera() {
  if (await hasOffscreen()) return;
  await setStatus({ state: 'loading', paused: false });
  await chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: ['USER_MEDIA'],
    justification: 'Reads the webcam to recognise hand and head gestures.',
  });
}

async function stopCamera() {
  if (await hasOffscreen()) await chrome.offscreen.closeDocument();
  await setStatus({ state: 'off', paused: false });
  await broadcastToActiveTab([{ type: 'cursor', visible: false }]);
}

async function toggleCamera() {
  if (await hasOffscreen()) await stopCamera();
  else await startCamera();
}

function sendToOffscreen(type, extra = {}) {
  return chrome.runtime.sendMessage({ target: Target.OFFSCREEN, type, ...extra }).catch(() => {});
}

// ---------- status (read by the popup) ----------

async function setStatus(patch) {
  const { status = {} } = await chrome.storage.session.get('status');
  const next = { ...status, ...patch };
  await chrome.storage.session.set({ status: next });
  updateBadge(next);
}

function updateBadge({ state, paused }) {
  const text = state === 'running' ? (paused ? '❚❚' : 'ON') : state === 'error' ? '!' : '';
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color: paused ? '#8a6d00' : state === 'error' ? '#b3261e' : '#1a7f37' });
}

// ---------- routing gestures to the page ----------

/** Tabs we already tried to inject into, so a restricted page is not retried 30x a second. */
const injectAttempted = new Set();

/**
 * The active tab, cached briefly: gestures arrive ~30 times a second, and a
 * tabs.query per frame adds delay to every cursor move and click. Tab and
 * window switches clear the cache at once.
 */
let activeTabCache = { tab: null, at: 0 };
const ACTIVE_TAB_TTL_MS = 500;

async function activeTab() {
  if (activeTabCache.tab && performance.now() - activeTabCache.at < ACTIVE_TAB_TTL_MS) return activeTabCache.tab;
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  activeTabCache = { tab, at: performance.now() };
  return tab;
}

const clearActiveTab = () => (activeTabCache = { tab: null, at: 0 });
chrome.tabs.onActivated.addListener(clearActiveTab);
chrome.windows.onFocusChanged.addListener(clearActiveTab);

const EXTENSION_ORIGIN = chrome.runtime.getURL('');

/** Extension pages (settings and practice, games) get messages via runtime, not tabs. */
const isExtensionPage = (tab) => tab.url?.startsWith(EXTENSION_ORIGIN);

/**
 * @returns {Promise<any>} the page's reply, or undefined if nothing listened
 */
async function sendToTab(tab, events) {
  const msg = { type: Msg.PAGE_GESTURES, events, tabId: tab.id };
  if (isExtensionPage(tab)) return chrome.runtime.sendMessage(msg).catch(() => {});
  try {
    // Only the top frame draws the cursor and acts; iframes get clicks
    // through FRAME_CLICK.
    return await chrome.tabs.sendMessage(tab.id, msg, { frameId: 0 });
  } catch {
    // No content script: either a restricted page (chrome://, Web Store) or a
    // tab that was open before the extension was installed. Inject once.
    if (!injectAttempted.has(tab.id)) {
      injectAttempted.add(tab.id);
      chrome.scripting
        .executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['content/content.js'] })
        .catch(() => {});
    }
    return undefined;
  }
}

async function broadcastToActiveTab(events) {
  const tab = await activeTab();
  if (tab?.id) await sendToTab(tab, events);
}

/** Longest we wait for the slice animation before closing anyway. */
const SLICE_ANIMATION_TIMEOUT_MS = 900;

/**
 * Plays the slice animation in the page, then closes the tab (whichever gesture asked for it). On pages that
 * cannot run the animation (chrome:// etc.) the tab closes straight away.
 * Extension pages only play the animation, so practising never closes them.
 */
async function sliceCloseTab(tab, { y, via }) {
  const animation = sendToTab(tab, [{ type: 'slice', y, via }]);
  if (isExtensionPage(tab)) return;
  await Promise.race([animation, new Promise((r) => setTimeout(r, SLICE_ANIMATION_TIMEOUT_MS))]);
  chrome.tabs.remove(tab.id).catch(() => {});
}

/**
 * Tab-level actions a gesture can be assigned to. Page-level ones (click,
 * open link in new tab, scroll) are done by the content script instead.
 */
const TAB_ACTIONS = {
  closeTab: (tab, e) => sliceCloseTab(tab, e),
  goBack: (tab) => chrome.tabs.goBack(tab.id),
  goForward: (tab) => chrome.tabs.goForward(tab.id),
  reload: (tab) => chrome.tabs.reload(tab.id),
  newTab: (tab) => chrome.tabs.create({ index: tab.index + 1, windowId: tab.windowId }),
  nextTab: (tab) => switchTab(tab, +1),
  prevTab: (tab) => switchTab(tab, -1),
};

async function switchTab(tab, step) {
  const tabs = await chrome.tabs.query({ windowId: tab.windowId });
  const i = tabs.findIndex((t) => t.id === tab.id);
  const next = tabs[(i + step + tabs.length) % tabs.length];
  if (next) await chrome.tabs.update(next.id, { active: true });
}

async function handleGestures(events) {
  const forPage = [];
  for (const e of events) {
    const tabAction = TAB_ACTIONS[e.type];
    if (tabAction) {
      const tab = await activeTab();
      if (!tab?.id) continue;
      if (isExtensionPage(tab) && e.type !== 'closeTab') {
        // Practice page: show what would have happened instead of doing it.
        forPage.push(e);
      } else {
        Promise.resolve(tabAction(tab, e)).catch(() => {}); // e.g. no history to go back to
      }
    } else if (e.type === 'paused') {
      await setStatus({ paused: e.paused });
      forPage.push(e);
    } else {
      forPage.push(e);
    }
  }
  if (forPage.length) await broadcastToActiveTab(forPage);
}

async function openInNewTab(url, sender) {
  const opener = sender.tab;
  // GUESS: opens in the background, like a middle-click, so reading can
  // continue on the current page.
  await chrome.tabs.create({
    url,
    active: false,
    index: opener ? opener.index + 1 : undefined,
    openerTabId: opener?.id,
  });
}

const getSettings = loadSettings;

// ---------- listeners ----------

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.target === Target.OFFSCREEN) return false;

  switch (msg.type) {
    case Msg.GESTURES:
      handleGestures(msg.events);
      return false;
    case Msg.STATUS:
      setStatus(msg.status).then(() => {
        if (msg.status.state === 'needs-permission') {
          chrome.offscreen.closeDocument().catch(() => {});
          chrome.tabs.create({ url: 'permission/permission.html' });
        }
      });
      return false;
    case Msg.GET_SETTINGS:
      getSettings().then(sendResponse);
      return true; // async response
    case Msg.OPEN_IN_NEW_TAB:
      openInNewTab(msg.url, sender);
      return false;
    case Msg.FRAME_CLICK:
      // A frame cannot tell which frameId its iframe element has, so the
      // click goes to every frame of the tab; the right one recognises
      // itself by size and origin (see content.js).
      if (sender.tab?.id != null) chrome.tabs.sendMessage(sender.tab.id, msg).catch(() => {});
      return false;
    case Msg.START:
      startCamera().then(() => sendResponse({ ok: true }));
      return true;
    case Msg.STOP:
      stopCamera().then(() => sendResponse({ ok: true }));
      return true;
    case Msg.TOGGLE_PAUSE:
    case Msg.RECALIBRATE:
      sendToOffscreen(msg.type);
      return false;
    default:
      return false;
  }
});

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== 'local') return;
  if (Object.keys(changes).some((k) => SETTING_KEYS.includes(k))) {
    sendToOffscreen(Msg.SETTINGS, { settings: await getSettings() });
  }
});

chrome.commands.onCommand.addListener((command) => {
  if (command === 'toggle-camera') toggleCamera();
});

chrome.tabs.onRemoved.addListener((tabId) => {
  injectAttempted.delete(tabId);
  clearActiveTab();
});
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (tabId === activeTabCache.tab?.id) clearActiveTab(); // url may have changed
  if (info.status === 'loading') injectAttempted.delete(tabId);
});

chrome.runtime.onStartup.addListener(() => setStatus({ state: 'off', paused: false }));
chrome.runtime.onInstalled.addListener(() => setStatus({ state: 'off', paused: false }));
