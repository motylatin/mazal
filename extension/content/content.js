/**
 * Content script: draws the camera cursor and performs page actions
 * (click, scroll, find the link to open in a new tab).
 *
 * Content scripts declared in the manifest cannot be ES modules, so this file
 * is self-contained. Message type strings mirror lib/messages.js.
 */
(() => {
  // The service worker may inject this file into a tab that already has it.
  if (window.__cameraBrowserLoaded) return;
  window.__cameraBrowserLoaded = true;

  const PAGE_GESTURES = 'page-gestures';
  const OPEN_IN_NEW_TAB = 'open-in-new-tab';
  /** Hide the cursor if frames stop arriving (camera off, tab switched). */
  const STALE_MS = 400;

  const HOLD_LABELS = { pinch: 'New tab', fist: 'Close tab', palm: 'Pause' };

  // ---------- overlay ----------

  class CursorOverlay {
    constructor() {
      this.host = document.createElement('camera-browser-overlay');
      // A closed shadow root keeps page CSS out and our CSS in.
      const root = this.host.attachShadow({ mode: 'closed' });
      root.innerHTML = `
        <style>
          :host { all: initial; position: fixed; inset: 0; pointer-events: none; z-index: 2147483647; }
          .cursor {
            position: fixed; left: 0; top: 0; width: 28px; height: 28px; margin: -14px 0 0 -14px;
            border-radius: 50%; box-sizing: border-box; display: none;
            border: 3px solid #fff; background: rgba(26,115,232,.55);
            box-shadow: 0 0 0 1.5px rgba(0,0,0,.45), 0 2px 8px rgba(0,0,0,.35);
            transition: background-color .12s, transform .12s;
          }
          .cursor[data-mode="pinch"] { background: rgba(26,115,232,.95); transform: scale(.8); }
          .cursor[data-mode="two"]   { background: rgba(30,142,62,.8); border-radius: 8px; }
          .cursor[data-mode="fist"]  { background: rgba(179,38,30,.8); }
          .cursor[data-mode="palm"]  { background: rgba(255,255,255,.6); }
          .cursor[data-mode="paused"] { background: rgba(120,120,120,.5); border-style: dashed; }
          .ring { position: absolute; inset: -9px; width: 46px; height: 46px; transform: rotate(-90deg); }
          .ring circle { fill: none; stroke: #fff; stroke-width: 4; stroke-linecap: round;
                         filter: drop-shadow(0 0 1.5px rgba(0,0,0,.7)); }
          .label {
            position: absolute; left: 30px; top: -4px; white-space: nowrap; display: none;
            font: 600 12px/1 system-ui, sans-serif; color: #fff; background: rgba(0,0,0,.75);
            padding: 5px 7px; border-radius: 6px;
          }
          .toast {
            position: fixed; left: 50%; bottom: 32px; transform: translateX(-50%); display: none;
            font: 600 14px/1 system-ui, sans-serif; color: #fff; background: rgba(0,0,0,.8);
            padding: 10px 14px; border-radius: 999px;
          }
          .ripple {
            position: fixed; width: 40px; height: 40px; margin: -20px 0 0 -20px; border-radius: 50%;
            border: 3px solid rgba(26,115,232,.9); animation: ripple .45s ease-out forwards;
          }
          @keyframes ripple { from { transform: scale(.3); opacity: 1; } to { transform: scale(1.6); opacity: 0; } }
        </style>
        <div class="cursor">
          <svg class="ring" viewBox="0 0 46 46"><circle cx="23" cy="23" r="20"/></svg>
          <div class="label"></div>
        </div>
        <div class="toast"></div>`;
      this.root = root;
      this.cursor = root.querySelector('.cursor');
      this.ring = root.querySelector('.ring circle');
      this.label = root.querySelector('.label');
      this.toastEl = root.querySelector('.toast');
      this.circumference = 2 * Math.PI * 20;
      this.ring.style.strokeDasharray = `${this.circumference}`;
      this.attach();
    }

    /** Pages that rewrite <html> (some SPAs) can drop our node; put it back. */
    attach() {
      if (!this.host.isConnected) document.documentElement.appendChild(this.host);
    }

    render({ x, y, visible, mode, progress }) {
      this.attach();
      this.cursor.style.display = visible ? 'block' : 'none';
      if (!visible) return;
      this.cursor.style.left = `${x}px`;
      this.cursor.style.top = `${y}px`;
      this.cursor.dataset.mode = mode;
      this.ring.style.strokeDashoffset = `${this.circumference * (1 - progress)}`;
      this.ring.style.display = progress > 0 ? '' : 'none';
      const label = progress > 0.15 ? HOLD_LABELS[mode] : null;
      this.label.style.display = label ? 'block' : 'none';
      if (label) this.label.textContent = label;
    }

    hide() {
      this.cursor.style.display = 'none';
    }

    ripple(x, y) {
      const el = document.createElement('div');
      el.className = 'ripple';
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      this.root.appendChild(el);
      el.addEventListener('animationend', () => el.remove());
    }

    toast(text) {
      this.toastEl.textContent = text;
      this.toastEl.style.display = 'block';
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => (this.toastEl.style.display = 'none'), 1500);
    }
  }

  // ---------- page actions ----------

  const toPx = (fx, fy) => ({ x: fx * window.innerWidth, y: fy * window.innerHeight });

  function isScrollable(el) {
    const style = getComputedStyle(el);
    return /(auto|scroll|overlay)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1;
  }

  /** Scrolls the innermost scrollable box under the cursor, else the page. */
  function scrollAt(x, y, dyPx) {
    for (let el = document.elementFromPoint(x, y); el && el !== document.body; el = el.parentElement) {
      if (el !== document.documentElement && isScrollable(el)) {
        const before = el.scrollTop;
        el.scrollTop += dyPx;
        if (el.scrollTop !== before) return; // at its end: let the page scroll instead
      }
    }
    window.scrollBy({ top: dyPx, behavior: 'instant' });
  }

  /**
   * Synthetic events are not "trusted", so a few sites ignore them. el.click()
   * still runs the browser's default action, which is what makes links,
   * buttons and checkboxes work.
   */
  function clickAt(x, y) {
    const el = document.elementFromPoint(x, y);
    if (!el) return;
    const init = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, view: window };
    el.dispatchEvent(new PointerEvent('pointerdown', { ...init, pointerType: 'mouse', isPrimary: true }));
    el.dispatchEvent(new MouseEvent('mousedown', init));
    el.dispatchEvent(new PointerEvent('pointerup', { ...init, pointerType: 'mouse', isPrimary: true }));
    el.dispatchEvent(new MouseEvent('mouseup', init));
    if (el.matches('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) el.focus();
    el.click();
  }

  function linkAt(x, y) {
    return document.elementFromPoint(x, y)?.closest('a[href]') ?? null;
  }

  // ---------- message handling ----------

  let overlay = null;
  let last = { x: 0, y: 0 };
  let staleTimer = null;

  function handle(event) {
    switch (event.type) {
      case 'cursor': {
        if (event.visible === false && !overlay) return;
        overlay ??= new CursorOverlay();
        if (event.visible) last = toPx(event.x, event.y);
        overlay.render({ ...event, ...last });
        clearTimeout(staleTimer);
        staleTimer = setTimeout(() => overlay.hide(), STALE_MS);
        break;
      }
      case 'click': {
        const p = toPx(event.x, event.y);
        overlay?.ripple(p.x, p.y);
        clickAt(p.x, p.y);
        break;
      }
      case 'openInNewTab': {
        const p = toPx(event.x, event.y);
        const link = linkAt(p.x, p.y);
        if (link) {
          overlay?.ripple(p.x, p.y);
          chrome.runtime.sendMessage({ type: OPEN_IN_NEW_TAB, url: link.href });
          overlay?.toast('Opened in new tab');
        } else {
          overlay?.toast('No link here');
        }
        break;
      }
      case 'scroll':
        scrollAt(last.x, last.y, event.dy * window.innerHeight);
        break;
      case 'paused':
        overlay?.toast(event.paused ? 'Camera control paused (open palm to resume)' : 'Camera control on');
        break;
    }
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type !== PAGE_GESTURES) return;
    for (const event of msg.events) handle(event);
  });
})();
