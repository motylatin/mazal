/**
 * Message types passed between the extension's parts:
 *
 *   offscreen (camera + tracking) --> background (router, tab actions) --> content script (cursor, page actions)
 *
 * Kept in one module so a typo in a type string is an import error, not a
 * silently ignored message.
 */
export const Msg = Object.freeze({
  // background -> offscreen
  SETTINGS: 'settings',
  RECALIBRATE: 'recalibrate',
  // offscreen -> background
  GET_SETTINGS: 'get-settings',
  GESTURES: 'gestures',
  STATUS: 'status',
  // background -> content
  PAGE_GESTURES: 'page-gestures',
  // content -> background
  OPEN_IN_NEW_TAB: 'open-in-new-tab',
  // content (a frame) -> background -> content (every frame of that tab):
  // click inside a cross-origin iframe, which the parent page cannot reach
  FRAME_CLICK: 'frame-click',
  // popup / permission page -> background
  START: 'start',
  STOP: 'stop',
  TOGGLE_PAUSE: 'toggle-pause',
});

/** Where a message is meant to be handled, so each listener can ignore the rest. */
export const Target = Object.freeze({
  BACKGROUND: 'background',
  OFFSCREEN: 'offscreen',
});
