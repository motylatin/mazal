/**
 * User settings: schema, defaults and storage helpers.
 *
 * Shared by the popup, options page, practice page and service worker so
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
});

export const DEFAULT_GESTURES = Object.freeze({
  indexPinch: { enabled: true, action: 'click' },
  middlePinch: { enabled: true, action: 'openInNewTab' },
  palmHold: { enabled: true, action: 'togglePause' },
  slice: { enabled: true, action: 'closeTab' },
  twoFingerScroll: { enabled: true },
  headTilt: { enabled: true },
});

export const DEFAULT_SETTINGS = Object.freeze({
  gestures: DEFAULT_GESTURES,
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
  /** Pinned: the area stays put instead of following the hand at its edges. */
  zonePinned: false,
  /** Top-left of the pinned area, or null to pin wherever it currently is. */
  zonePin: null,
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
