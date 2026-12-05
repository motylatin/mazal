/**
 * Content script: draws the camera cursor and performs page actions
 * (click, scroll, open link in new tab, slice animation before close).
 *
 * Content scripts declared in the manifest cannot be ES modules, so this file
 * is self-contained. Message type strings mirror lib/messages.js.
 *
 * Extension pages (settings and practice, games) load this same file as a normal script and set
 * `window.__cameraBrowserPractice`, which makes new-tab and close-tab
 * gestures play their feedback without actually opening or closing tabs.
 * Every handled gesture is also re-dispatched on `window` as a
 * `camerabrowser:gesture` CustomEvent so that page can show what happened.
 */
(() => {
  // The service worker may inject this file into a tab that already has it.
  if (window.__cameraBrowserLoaded) return;
  window.__cameraBrowserLoaded = true;

  const PAGE_GESTURES = 'page-gestures';
  const OPEN_IN_NEW_TAB = 'open-in-new-tab';
  const FRAME_CLICK = 'frame-click';
  /** Hide the cursor if frames stop arriving (camera off, tab switched). */
  const STALE_MS = 400;
  /** How far from the cursor (px) to look for a link or button: fingers are not precise. */
  const SNAP_RADII = [0, 10, 20, 32];
  const CLICKABLE =
    'a[href], button, input, select, textarea, label, summary, [role="button"], [role="link"], ' +
    '[role="tab"], [role="menuitem"], [role="checkbox"], [onclick], [tabindex]:not([tabindex="-1"])';
  const SLICE_MS = 520;

  /** Short labels for assigned actions (mirrors ACTIONS in lib/settings.js). */
  const ACTION_LABELS = {
    click: 'Click', openInNewTab: 'New tab', closeTab: 'Close tab', togglePause: 'Pause',
    goBack: 'Back', goForward: 'Forward', reload: 'Reload', nextTab: 'Next tab', prevTab: 'Previous tab',
    newTab: 'New tab',
  };

  const isPractice = () => window.__cameraBrowserPractice === true;

  // ---------- overlay ----------

  class CursorOverlay {
    constructor() {
      this.host = document.createElement('camera-browser-overlay');
      // A closed shadow root keeps page CSS out and our CSS in.
      const root = this.host.attachShadow({ mode: 'closed' });
      root.innerHTML = `
        <style>
          :host { all: initial; position: fixed; inset: 0; pointer-events: none; z-index: 2147483647; }
          * { pointer-events: none; }
          .cursor {
            position: fixed; left: 0; top: 0; width: 28px; height: 28px; margin: -14px 0 0 -14px;
            border-radius: 50%; box-sizing: border-box; display: none;
            border: 3px solid #fff; background: rgba(26,115,232,.55);
            box-shadow: 0 0 0 1.5px rgba(0,0,0,.45), 0 2px 8px rgba(0,0,0,.35);
            transition: background-color .12s, transform .12s, width .12s, height .12s, margin .12s, border-radius .12s;
          }
          .cursor[data-mode="pinch"] { background: rgba(26,115,232,.95); transform: scale(.75); }
          .cursor[data-mode="pinch-middle"] { background: rgba(147,52,230,.95); transform: scale(.75); }
          .cursor[data-mode="palm"]  { background: rgba(255,255,255,.6); }
          .cursor[data-mode="pen"]   { background: rgba(255,170,0,.9); transform: scale(.8); }
          .cursor[data-mode="paused"] { background: rgba(120,120,120,.5); border-style: dashed; }
          .cursor[data-mode="two"] {
            width: 30px; height: 56px; margin: -28px 0 0 -15px; border-radius: 15px;
            background: rgba(30,142,62,.85);
          }
          .arrows { display: none; position: absolute; inset: 0; flex-direction: column;
                    align-items: center; justify-content: space-between; padding: 3px 0;
                    font: 12px/1 system-ui, sans-serif; color: rgba(255,255,255,.45); }
          .cursor[data-mode="two"] .arrows { display: flex; }
          .cursor[data-dir="-1"] .up, .cursor[data-dir="1"] .down { color: #fff; transform: scale(1.35); }
          /* Pinch approach ring: shrinks onto the cursor as thumb and finger close. */
          .pinch { position: absolute; left: 50%; top: 50%; width: 30px; height: 30px; margin: -15px 0 0 -15px;
                   border-radius: 50%; border: 2.5px solid #fff; box-sizing: border-box; display: none;
                   box-shadow: 0 0 0 1px rgba(0,0,0,.35); }
          .ring { position: absolute; inset: -9px; width: 46px; height: 46px; transform: rotate(-90deg); }
          .ring circle { fill: none; stroke: #fff; stroke-width: 4; stroke-linecap: round;
                         filter: drop-shadow(0 0 1.5px rgba(0,0,0,.7)); }
          .label {
            position: absolute; left: 34px; top: 50%; transform: translateY(-50%); white-space: nowrap; display: none;
            font: 600 12px/1 system-ui, sans-serif; color: #fff; background: rgba(0,0,0,.75);
            padding: 5px 7px; border-radius: 6px;
          }
          /* Shown in the top-left corner for as long as camera control is paused. */
          .pausebadge { position: fixed; left: 12px; top: 12px; display: none; align-items: center; gap: 8px;
                        font: 600 13px/1.2 system-ui, sans-serif; color: #fff; background: rgba(60,60,60,.88);
                        padding: 7px 12px 7px 8px; border-radius: 999px; box-shadow: 0 2px 8px rgba(0,0,0,.35); }
          .pausebadge i { width: 18px; height: 18px; border-radius: 50%; border: 2.5px dashed #fff; box-sizing: border-box;
                          background: rgba(120,120,120,.6); flex: none; }
          .toast {
            position: fixed; left: 50%; bottom: 32px; transform: translateX(-50%); display: none;
            font: 600 14px/1 system-ui, sans-serif; color: #fff; background: rgba(0,0,0,.8);
            padding: 10px 14px; border-radius: 999px;
          }
          .ripple {
            position: fixed; width: 40px; height: 40px; margin: -20px 0 0 -20px; border-radius: 50%;
            border: 3px solid rgba(26,115,232,.9); animation: ripple .45s ease-out forwards;
          }
          .ripple.newtab { border-color: rgba(147,52,230,.9); }
          @keyframes ripple { from { transform: scale(.3); opacity: 1; } to { transform: scale(1.6); opacity: 0; } }
          .slash { position: fixed; inset: 0; width: 100vw; height: 100vh; overflow: visible; }
          .slash .blade { fill: none; stroke: #fff; stroke-linecap: round;
                          filter: drop-shadow(0 0 6px #fff) drop-shadow(0 0 14px #7fd4ff); }
          .slash .edge { fill: none; stroke: rgba(10,40,90,.55); stroke-linecap: round; }
          .slash .juice { fill: #ffb020; stroke: rgba(120,60,0,.4); stroke-width: 1; }
          .flash { position: fixed; inset: 0; background: #fff; opacity: 0; animation: flash .25s ease-out; }
          /* Pointing map: the camera frame, the pointing area in it and the hand. */
          .minimap { position: fixed; right: 12px; bottom: 12px; width: 150px; display: none;
                     background: rgba(15,18,30,.72); border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,.35);
                     transition: opacity .2s; }
          .minimap svg { display: block; width: 100%; height: 100%; }
          .minimap .zone { fill: rgba(26,115,232,.28); stroke: #4c9aff; stroke-width: .012; }
          .minimap .zone.edge, .minimap .zone.outside { fill: rgba(255,153,0,.3); stroke: #ff9900; }
          .minimap .zone.outside { stroke-dasharray: .03 .02; }
          .minimap .hand { fill: none; stroke: #fff; stroke-width: .012; }
          .minimap .dot { fill: #7fb6ff; }
          @keyframes flash { 0% { opacity: .55; } 100% { opacity: 0; } }
        </style>
        <div class="cursor">
          <div class="pinch"></div>
          <svg class="ring" viewBox="0 0 46 46"><circle cx="23" cy="23" r="20"/></svg>
          <div class="arrows"><span class="up">▲</span><span class="down">▼</span></div>
          <div class="label"></div>
        </div>
        <div class="toast"></div>
        <div class="minimap"><svg viewBox="0 0 1 1" preserveAspectRatio="none">
          <rect class="zone"/><ellipse class="dot"/><ellipse class="hand"/></svg></div>
        <div class="pausebadge"><i></i><span>CameraBrowser paused · hold an open palm to resume</span></div>`;
      this.root = root;
      this.cursor = root.querySelector('.cursor');
      this.ring = root.querySelector('.ring circle');
      this.pinchRing = root.querySelector('.pinch');
      this.label = root.querySelector('.label');
      this.toastEl = root.querySelector('.toast');
      this.pauseBadge = root.querySelector('.pausebadge');
      this.minimap = root.querySelector('.minimap');
      this.mapZone = root.querySelector('.minimap .zone');
      this.mapHand = root.querySelector('.minimap .hand');
      this.mapDot = root.querySelector('.minimap .dot');
      /** Set from the miniMap setting (see the storage listener below). */
      this.mapEnabled = false;
      this.circumference = 2 * Math.PI * 20;
      this.ring.style.strokeDasharray = `${this.circumference}`;
      this.attach();
    }

    /** Pages that rewrite <html> (some SPAs) can drop our node; put it back. */
    attach() {
      if (!this.host.isConnected) document.documentElement.appendChild(this.host);
    }

    render({ x, y, visible, mode, progress, paused, scrollDir, holdAction, pinch = 0, ...rest }) {
      this.attach();
      // Always on while paused, games included, hand in view or not.
      this.pauseBadge.style.display = paused ? 'flex' : 'none';
      this.renderMap(rest);
      // The game draws its own blade while playing.
      if (window.__cameraBrowserHideCursor) visible = false;
      this.cursor.style.display = visible ? 'block' : 'none';
      if (!visible) return;
      this.cursor.style.left = `${x}px`;
      this.cursor.style.top = `${y}px`;
      this.cursor.dataset.mode = mode;
      this.cursor.dataset.dir = String(scrollDir ?? 0);
      this.ring.style.strokeDashoffset = `${this.circumference * (1 - progress)}`;
      this.ring.style.display = progress > 0 ? '' : 'none';
      const approaching = pinch > 0.05 && (mode === 'point' || mode === 'none' || mode === 'fist');
      this.pinchRing.style.display = approaching ? 'block' : 'none';
      if (approaching) {
        this.pinchRing.style.transform = `scale(${(2.2 - 1.2 * pinch).toFixed(3)})`;
        this.pinchRing.style.opacity = String(Math.min(1, 0.25 + pinch));
      }
      let label = { two: 'Scroll', pen: 'Drawing a shape' }[mode] ?? null;
      if (holdAction && progress > 0.15) {
        label = holdAction === 'togglePause' && paused ? 'Resume' : ACTION_LABELS[holdAction];
      }
      this.label.style.display = label ? 'block' : 'none';
      if (label) this.label.textContent = label;
    }

    /**
     * Pointing map: the camera frame (in its own proportions), the pointing
     * area and the hand, so the user can see how close the hand is to the
     * area's edges without the settings page open. The small dot is the
     * cursor's spot on the screen, drawn inside the area.
     */
    renderMap({ zone, hand, zoneState, aspect, cursorFrac: { x: cx, y: cy } = { x: 0.5, y: 0.5 } }) {
      const show = this.mapEnabled && !window.__cameraBrowserNoMiniMap && zone;
      this.minimap.style.display = show ? 'block' : 'none';
      if (!show) return;
      const ratio = aspect || 4 / 3;
      this.minimap.style.aspectRatio = String(ratio);
      // The SVG stretches to the camera's shape; ellipses keep the dots round.
      this.mapHand.setAttribute('rx', 0.035);
      this.mapHand.setAttribute('ry', 0.035 * ratio);
      this.mapDot.setAttribute('rx', 0.018);
      this.mapDot.setAttribute('ry', 0.018 * ratio);
      const z = this.mapZone;
      z.setAttribute('x', zone.x);
      z.setAttribute('y', zone.y);
      z.setAttribute('width', zone.w);
      z.setAttribute('height', zone.h);
      z.setAttribute('class', `zone ${zoneState ?? ''}`);
      this.minimap.style.opacity = hand ? '1' : '.55';
      this.mapHand.setAttribute('cx', hand ? hand.x : -1);
      this.mapHand.setAttribute('cy', hand ? hand.y : -1);
      this.mapDot.setAttribute('cx', zone.x + zone.w * cx);
      this.mapDot.setAttribute('cy', zone.y + zone.h * cy);
    }

    /** No tracking updates any more (camera stopped): clear everything. */
    hide() {
      this.cursor.style.display = 'none';
      this.pauseBadge.style.display = 'none';
      this.minimap.style.display = 'none';
    }

    ripple(x, y, kind = '') {
      const el = document.createElement('div');
      el.className = `ripple ${kind}`;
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

    /**
     * Blade swipe across the screen at height `y`, a splash of juice, then
     * the page drops away. Resolves when the animation is done.
     */
    slice(y) {
      this.attach();
      const w = window.innerWidth;
      const svgNs = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNs, 'svg');
      svg.setAttribute('class', 'slash');
      const tilt = Math.min(60, w * 0.04);
      const d = `M ${-20} ${y + tilt} Q ${w / 2} ${y - 6} ${w + 20} ${y - tilt}`;
      const len = w + 80;
      // A dark edge under a glowing core keeps the blade visible on both
      // light and dark pages.
      for (const [cls, width] of [['edge', 16], ['blade', 9]]) {
        const path = document.createElementNS(svgNs, 'path');
        path.setAttribute('class', cls);
        path.setAttribute('d', d);
        svg.appendChild(path);
        path.animate(
          [
            { strokeDasharray: `${len}`, strokeDashoffset: `${len}`, strokeWidth: 2 },
            { strokeDashoffset: '0', strokeWidth: width, offset: 0.55 },
            { strokeDashoffset: '0', strokeWidth: 0 },
          ],
          { duration: 320, easing: 'ease-out', fill: 'forwards' },
        );
      }
      for (let i = 0; i < 14; i++) {
        const drop = document.createElementNS(svgNs, 'circle');
        drop.setAttribute('class', 'juice');
        const cx = (w * (i + 0.5)) / 14;
        drop.setAttribute('cx', `${cx}`);
        drop.setAttribute('cy', `${y + tilt * (1 - (2 * cx) / w)}`);
        drop.setAttribute('r', `${3 + Math.random() * 4}`);
        svg.appendChild(drop);
        const dx = (Math.random() - 0.5) * 80;
        const dy = (Math.random() - 0.3) * 120;
        drop.animate(
          [{ transform: 'translate(0,0)', opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: `translate(${dx}px,${dy}px)`, opacity: 0 }],
          { duration: 450, delay: 60 + i * 12, easing: 'ease-out', fill: 'forwards' },
        );
      }
      const flash = document.createElement('div');
      flash.className = 'flash';
      this.root.append(svg, flash);

      // The page itself splits: top half lifts and tips one way, the whole
      // page falls away and fades.
      const html = document.documentElement;
      const page = html.animate(
        [
          { transform: 'none', opacity: 1, transformOrigin: `50% ${y}px` },
          { transform: 'none', opacity: 1, transformOrigin: `50% ${y}px`, offset: 0.4 },
          { transform: 'translateY(40vh) rotate(-6deg) scale(.92)', opacity: 0, transformOrigin: `50% ${y}px` },
        ],
        { duration: SLICE_MS, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' },
      );
      return page.finished.then(() => {
        if (isPractice()) {
          // Practising: put everything back instead of closing.
          setTimeout(() => {
            page.cancel();
            svg.remove();
            flash.remove();
          }, 250);
        }
      });
    }
  }

  // ---------- page actions ----------

  const toPx = (fx, fy) => ({ x: fx * window.innerWidth, y: fy * window.innerHeight });

  /**
   * The deepest element at (x, y), looking inside open shadow roots. Plain
   * elementFromPoint stops at a web component's host, so buttons inside
   * components never got the click.
   */
  function deepElementFromPoint(root, x, y) {
    let el = root.elementFromPoint(x, y);
    while (el?.shadowRoot) {
      const inner = el.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === el) break;
      el = inner;
    }
    return el;
  }

  /** Element.closest() that keeps climbing out of shadow roots to their hosts. */
  function closestDeep(el, selector) {
    while (el) {
      const hit = el.closest(selector);
      if (hit) return hit;
      el = el.getRootNode()?.host ?? null;
    }
    return null;
  }

  /**
   * Whether a click on `el` likely does something: a known control, or
   * anything showing the hand cursor. Sites often make plain divs clickable
   * with JavaScript and only the cursor style gives them away.
   */
  function looksClickable(el) {
    if (closestDeep(el, CLICKABLE)) return true;
    try {
      return getComputedStyle(el).cursor === 'pointer';
    } catch {
      return false;
    }
  }

  const isFrame = (el) => el?.tagName === 'IFRAME' || el?.tagName === 'FRAME';

  /**
   * Finds the nearest element around (x, y) that passes `test`, so a cursor
   * that lands a few pixels off a link still hits it. What is right under
   * the cursor always wins, and an iframe there is never snapped away from.
   * @param {(el: Element) => Element|boolean|null} test
   * @returns {{el: Element, hit: Element, x: number, y: number}|null}
   *   `el` the deepest element at the point (where real events start), `hit` what passed
   */
  function findTarget(x, y, test, root = document) {
    for (const r of SNAP_RADII) {
      const steps = r === 0 ? 1 : 8;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * 2 * Math.PI;
        const px = x + r * Math.cos(a);
        const py = y + r * Math.sin(a);
        const el = deepElementFromPoint(root, px, py);
        if (!el) continue;
        if (r === 0 && isFrame(el)) return { el, hit: el, x: px, y: py };
        const hit = test(el);
        if (hit) return { el, hit: hit === true ? el : hit, x: px, y: py };
      }
    }
    return null;
  }

  const findLink = (x, y) => findTarget(x, y, (el) => closestDeep(el, 'a[href]'))?.hit ?? null;

  const FOCUSABLE =
    'a[href], button, input, select, textarea, summary, iframe, [tabindex], [contenteditable=""], [contenteditable="true"]';

  /**
   * Plays the events a real mouse click produces, in order and with
   * coordinates and button state: hover, pointerdown / mousedown, focus,
   * pointerup / mouseup, click. Sites listen to different ones (menus open
   * on pointerdown, React reads click coordinates, some check `buttons`); a
   * bare el.click() reached only some of them. Events start at the deepest
   * element and bubble out of shadow roots (`composed`).
   *
   * They are still untrusted (isTrusted false): nothing an extension can do
   * from a page changes that without the debugger API, and the few sites
   * that insist on trusted events will ignore them.
   */
  function dispatchClick(el, x, y) {
    const view = el.ownerDocument.defaultView ?? window;
    const mouse = {
      bubbles: true, cancelable: true, composed: true, view,
      clientX: x, clientY: y, screenX: x + (view.screenX ?? 0), screenY: y + (view.screenY ?? 0), button: 0,
    };
    const pointer = { ...mouse, pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1 };
    const fire = (Type, type, init) => el.dispatchEvent(new Type(type, init));
    const noBubble = { bubbles: false, cancelable: false };

    fire(PointerEvent, 'pointerover', { ...pointer, buttons: 0 });
    fire(PointerEvent, 'pointerenter', { ...pointer, ...noBubble, buttons: 0 });
    fire(MouseEvent, 'mouseover', { ...mouse, buttons: 0 });
    fire(MouseEvent, 'mouseenter', { ...mouse, ...noBubble, buttons: 0 });
    fire(PointerEvent, 'pointermove', { ...pointer, buttons: 0 });
    fire(MouseEvent, 'mousemove', { ...mouse, buttons: 0 });

    // As in a browser: a cancelled pointerdown suppresses the mouse events
    // (not the click), and a cancelled mousedown skips the focus change.
    const pointerOk = fire(PointerEvent, 'pointerdown', { ...pointer, buttons: 1, pressure: 0.5 });
    const mouseOk = pointerOk ? fire(MouseEvent, 'mousedown', { ...mouse, buttons: 1, detail: 1 }) : true;
    if (mouseOk) moveFocus(el);
    fire(PointerEvent, 'pointerup', { ...pointer, buttons: 0, pressure: 0 });
    if (pointerOk) fire(MouseEvent, 'mouseup', { ...mouse, buttons: 0, detail: 1 });
    // A dispatched click still runs the element's activation (follow a link,
    // toggle a checkbox or label, submit a form). Chrome's own clicks are
    // PointerEvents too.
    fire(PointerEvent, 'click', { ...pointer, buttons: 0, detail: 1 });
  }

  /** A mousedown focuses the nearest focusable element, or blurs the current one. */
  function moveFocus(el) {
    const target = closestDeep(el, FOCUSABLE);
    if (target && !target.disabled) target.focus({ preventScroll: true });
    else el.ownerDocument.activeElement?.blur?.();
  }

  /**
   * Clicks at (x, y) in `root`'s viewport. Iframes: a same-origin one is
   * entered directly; a cross-origin one gets the click through the service
   * worker (FRAME_CLICK), since a page cannot reach into it.
   * @returns {Element|null} what was clicked (the iframe for a cross-origin one)
   */
  function clickAt(x, y, root = document) {
    const found = findTarget(x, y, looksClickable, root);
    const el = found?.el ?? deepElementFromPoint(root, x, y);
    if (!el) return null;
    const cx = found?.x ?? x;
    const cy = found?.y ?? y;
    if (isFrame(el)) return clickInFrame(el, cx, cy);
    dispatchClick(el, cx, cy);
    return found?.hit ?? el;
  }

  function clickInFrame(frame, x, y) {
    const rect = frame.getBoundingClientRect();
    // A CSS transform or zoom can scale the frame; map into its own pixels.
    const scale = frame.offsetWidth ? rect.width / frame.offsetWidth : 1;
    const fx = (x - rect.left) / scale - frame.clientLeft;
    const fy = (y - rect.top) / scale - frame.clientTop;
    let doc = null;
    try {
      doc = frame.contentDocument;
    } catch {
      // cross-origin
    }
    if (doc?.documentElement) return clickAt(fx, fy, doc) ?? frame;
    let origin = null;
    try {
      const url = new URL(frame.src, location.href);
      if (/^https?:$/.test(url.protocol)) origin = url.origin;
    } catch {
      // no usable src
    }
    chrome.runtime
      .sendMessage({ type: FRAME_CLICK, x: fx, y: fy, w: frame.clientWidth, h: frame.clientHeight, origin })
      .catch(() => {});
    return frame;
  }

  /**
   * In an iframe: whether a FRAME_CLICK is meant for this frame. The parent
   * only knows the iframe element's size and src, so match on those
   * (a frame that navigated elsewhere keeps its size).
   */
  function isFrameClickForMe(msg) {
    const fits = (a, b) => Math.abs(a - b) <= 2;
    if (!fits(window.innerWidth, msg.w) || !fits(window.innerHeight, msg.h)) return false;
    return !msg.origin || msg.origin === location.origin;
  }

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

  // ---------- message handling ----------

  let overlay = null;
  let last = { x: 0, y: 0 };
  /** The same cursor position as viewport fractions, for the pointing map. */
  let lastFrac = { x: 0.5, y: 0.5 };
  let staleTimer = null;

  /** Creates the overlay and keeps its pointing map in step with the miniMap setting. */
  function createOverlay() {
    const o = new CursorOverlay();
    chrome.storage.local.get('miniMap').then(({ miniMap = true }) => (o.mapEnabled = miniMap)).catch(() => {});
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.miniMap) o.mapEnabled = changes.miniMap.newValue !== false;
    });
    return o;
  }

  const report = (detail) => window.dispatchEvent(new CustomEvent('camerabrowser:gesture', { detail }));

  /** @returns {Promise<void>|undefined} a promise for actions the sender waits on */
  function handle(event) {
    switch (event.type) {
      case 'cursor': {
        if (event.visible === false && !event.paused && !overlay) return;
        overlay ??= createOverlay();
        if (event.visible) {
          last = toPx(event.x, event.y);
          lastFrac = { x: event.x, y: event.y };
        }
        overlay.render({ ...event, ...last, cursorFrac: lastFrac });
        report(event);
        clearTimeout(staleTimer);
        staleTimer = setTimeout(() => overlay.hide(), STALE_MS);
        break;
      }
      case 'click': {
        const p = toPx(event.x, event.y);
        overlay?.ripple(p.x, p.y);
        report({ ...event, target: clickAt(p.x, p.y) });
        return;
      }
      case 'openInNewTab': {
        const p = toPx(event.x, event.y);
        const link = findLink(p.x, p.y);
        if (link) {
          overlay?.ripple(p.x, p.y, 'newtab');
          if (!isPractice()) chrome.runtime.sendMessage({ type: OPEN_IN_NEW_TAB, url: link.href });
          overlay?.toast('Opened in new tab');
        } else {
          overlay?.toast('No link under the cursor');
        }
        report({ ...event, link });
        return;
      }
      case 'scroll':
        scrollAt(last.x, last.y, event.dy * window.innerHeight);
        break;
      case 'shapeDrawn':
        if (!event.name) overlay?.toast('Shape not recognised, try a bigger, smoother one');
        break;
      case 'paused':
        overlay?.toast(event.paused ? 'Camera control paused (hold open palm to resume)' : 'Camera control on');
        break;
      case 'slice': {
        overlay ??= createOverlay();
        report(event);
        if (window.__cameraBrowserNoSliceAnimation) return undefined;
        return overlay.slice(toPx(0, event.y).y);
      }
      default:
        // Tab-level actions only reach a page when it is an extension page.
        if (ACTION_LABELS[event.type]) overlay?.toast(`${ACTION_LABELS[event.type]} (practice: nothing happens)`);
    }
    if (event.type !== 'cursor') report(event);
  }

  // Inside an iframe the script only takes clicks routed from the page
  // around it; the top frame draws the cursor and does everything else.
  if (window.top !== window) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg.type === FRAME_CLICK && isFrameClickForMe(msg)) clickAt(msg.x, msg.y);
      return false;
    });
    return;
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type !== PAGE_GESTURES) return false;
    // Extension pages get these by broadcast; only the addressed tab reacts.
    const ownTab = window.__cameraBrowserTabId;
    if (msg.tabId != null && ownTab != null && msg.tabId !== ownTab) return false;
    const pending = msg.events.map(handle).filter(Boolean);
    if (!pending.length) return false;
    Promise.all(pending).then(() => sendResponse({ done: true }));
    return true; // keep the channel open until the animation ends
  });
})();
