/**
 * User settings: schema, defaults and storage helpers.
 *
 * Shared by the popup, settings and practice page and service worker so
 * they all agree on names and defaults. Stored flat in chrome.storage.local,
 * one key per setting, so a change to one setting fires a change for just
 * that key.
 */

/** Actions a discrete gesture can be assigned to. */
export const ACTIONS = Object.freeze({
  none: 'Do nothing',
  click: 'Click',
  openInNewTab: 'Open link in new tab',
  closeTab: 'Close tab',
  togglePause: 'Pause / resume camera control',
  goBack: 'Go back',
  goForward: 'Go forward',
  reload: 'Reload page',
  nextTab: 'Next tab',
  prevTab: 'Previous tab',
  newTab: 'Open a new tab',
});

/**
 * Gestures the user can turn on/off. `mappable` ones can be assigned any
 * action; the others do one fixed thing (scrolling is continuous, not a
 * one-shot action).
 */
export const GESTURES = Object.freeze({
  indexPinch: { label: '👌 Thumb + index tap', mappable: true },
  middlePinch: { label: '🤌 Thumb + middle tap (index up)', mappable: true },
  palmHold: { label: '✋ Hold open palm still', mappable: true },
  slice: { label: '🔪 Quick flat-hand slice', mappable: true },
  twoFingerScroll: { label: '✌️ Two fingers up, hold above / below', mappable: false, fixed: 'Scroll' },
  headTilt: { label: '🙂 Tilt head (no hand in view)', mappable: false, fixed: 'Scroll' },
  shapeCircle: { label: '⭕ Air shape: circle (🤟 to draw)', mappable: true },
  shapeLeft: { label: '◀ Air shape: < (🤟 to draw)', mappable: true },
  shapeRight: { label: '▶ Air shape: > (🤟 to draw)', mappable: true },
});

export const DEFAULT_GESTURES = Object.freeze({
  indexPinch: { enabled: true, action: 'click' },
  middlePinch: { enabled: true, action: 'openInNewTab' },
  palmHold: { enabled: true, action: 'togglePause' },
  slice: { enabled: true, action: 'closeTab' },
  twoFingerScroll: { enabled: true },
  headTilt: { enabled: true },
  // Off until the user tries them, so a stray hand shape never navigates.
  shapeCircle: { enabled: false, action: 'reload' },
  shapeLeft: { enabled: false, action: 'goBack' },
  shapeRight: { enabled: false, action: 'goForward' },
});

export const DEFAULT_SETTINGS = Object.freeze({
  gestures: DEFAULT_GESTURES,
  /** Let MediaPipe's trained pose classifier help recognise palm, fist, two fingers and pointing. */
  smartPoses: true,
  reverseHead: false,
  /** Re-centre head tilt automatically to follow slow posture changes. */
  headAutoCalibrate: false,
  /** How often auto-calibration re-centres, in seconds. */
  headAutoCalibrateSec: 20,
  /** Two-finger scroll speed, 1..5. */
  scrollSpeed: 3,
  /** Pointing area size, fractions of the camera picture. */
  zoneWidth: 0.32,
  zoneHeight: 0.19,
  /** Show a small map of the pointing area and your hand in the corner of every page. */
  miniMap: true,
  /** Pinned: the area stays put instead of following the hand at its edges. */
  zonePinned: false,
  /** Top-left of the pinned area, or null to pin wherever it currently is. */
  zonePin: null,
  /** Pinch sensitivity, 1 (fingers must really touch) .. 5 (a near touch clicks). */
  pinchSensitivity: 3,
  /** Slice sensitivity, 1 (strict) .. 5 (easy). */
  sliceSensitivity: 2,
  /** 'either' | 'right' (user's left to right) | 'left'. */
  sliceDirection: 'either',
});

export const SETTING_KEYS = Object.freeze(Object.keys(DEFAULT_SETTINGS));

/**
 * Fills in defaults, including gestures added after the user last saved,
 * so older stored settings keep working.
 */
export function normalizeSettings(stored) {
  const merged = { ...DEFAULT_SETTINGS, ...stored };
  const gestures = {};
  for (const [name, def] of Object.entries(DEFAULT_GESTURES)) {
    gestures[name] = { ...def, ...(stored?.gestures?.[name] ?? {}) };
  }
  merged.gestures = gestures;
  return merged;
}

export async function loadSettings() {
  return normalizeSettings(await chrome.storage.local.get(SETTING_KEYS));
}

/** @param {Partial<typeof DEFAULT_SETTINGS>} patch */
export function saveSettings(patch) {
  return chrome.storage.local.set(patch);
}

/** Updates one gesture's entry without touching the others. */
export async function saveGesture(name, patch) {
  const { gestures } = await loadSettings();
  gestures[name] = { ...gestures[name], ...patch };
  return saveSettings({ gestures });
}

/** Other things worth keeping across versions: game progress and prizes. */
export const EXTRA_BACKUP_KEYS = Object.freeze(['gameProgress', 'carnivalProgress']);
const BACKUP_APP = 'CameraBrowser';

/**
 * Builds a settings backup (a plain object, saved as JSON). Includes game
 * progress so prizes survive too.
 * @param {object} stored everything read from chrome.storage.local
 * @param {string} version the extension version that wrote it
 */
export function makeBackup(stored, version) {
  const settings = {};
  for (const k of SETTING_KEYS) if (k in stored) settings[k] = stored[k];
  const extra = {};
  for (const k of EXTRA_BACKUP_KEYS) if (k in stored) extra[k] = stored[k];
  return { app: BACKUP_APP, version, savedAt: new Date().toISOString(), settings, ...extra };
}

/**
 * Validates a backup and returns what to store. Unknown keys are dropped and
 * missing ones get defaults, so a backup from an older or newer version
 * still loads.
 * @param {string} text file contents
 * @returns {object} keys to pass to chrome.storage.local.set
 * @throws {Error} with a message fit to show the user
 */
export function readBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('That file is not a CameraBrowser settings file (not valid JSON).');
  }
  if (data?.app !== BACKUP_APP || typeof data.settings !== 'object' || !data.settings) {
    throw new Error('That file is not a CameraBrowser settings file.');
  }
  const settings = normalizeSettings(Object.fromEntries(
    Object.entries(data.settings).filter(([k]) => SETTING_KEYS.includes(k)),
  ));
  const out = { ...settings };
  for (const k of EXTRA_BACKUP_KEYS) if (data[k] && typeof data[k] === 'object') out[k] = data[k];
  return out;
}
