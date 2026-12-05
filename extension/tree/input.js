/**
 * Turns raw pointers (mouse, touch, and the webcam cursor fed in by main.js)
 * into game intents: tap, item drag, orbit drag, pinch / wheel zoom, hover.
 *
 * A press first asks `handlers.press(x, y)` whether it grabbed an item (a
 * placed decoration). If so, moves and the release go to `dragMove` / `drop`
 * and the camera never turns. Otherwise the press is a tap until it moves
 * more than `tapSlopPx`, after which it orbits the camera. Two touches zoom.
 */
export class PointerInput {
  /**
   * @param {HTMLElement} surface element that receives presses
   * @param {{press(x,y):boolean, tap(x,y):void, dragMove(x,y):void, drop(x,y):void,
   *          orbit(dx,dy):void, zoom(factor):void, hover(x,y):void}} handlers
   */
  constructor(surface, handlers, { tapSlopPx = 8 } = {}) {
    this.h = handlers;
    this.slop = tapSlopPx;
    this.pointers = new Map(); // id -> { x, y, sx, sy, mode: 'pending'|'orbit'|'item'|'pinch' }
    this.pinchDist = 0;
    this.enabled = true;

    surface.addEventListener('pointerdown', (e) => {
      // content.js clicks with synthetic events; webcam input arrives via down().
      if (!e.isTrusted || e.button > 0) return;
      e.preventDefault();
      this.down(e.pointerId, e.clientX, e.clientY);
    });
    window.addEventListener('pointermove', (e) => {
      if (!e.isTrusted) return;
      if (this.pointers.has(e.pointerId)) this.move(e.pointerId, e.clientX, e.clientY);
      else if (e.pointerType === 'mouse' && e.target === surface) this.h.hover(e.clientX, e.clientY);
    });
    window.addEventListener('pointerup', (e) => e.isTrusted && this.up(e.pointerId, e.clientX, e.clientY));
    window.addEventListener('pointercancel', (e) => e.isTrusted && this.cancel(e.pointerId));
    surface.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.enabled) this.h.zoom(Math.exp(Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 100) * 0.0012));
    }, { passive: false });
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  get dragging() {
    return [...this.pointers.values()].some((p) => p.mode === 'item');
  }

  down(id, x, y) {
    if (!this.enabled) return;
    if (this.pointers.size === 1 && !this.dragging) {
      // Second finger: switch both to pinch zoom.
      for (const p of this.pointers.values()) p.mode = 'pinch';
      this.pointers.set(id, { x, y, sx: x, sy: y, mode: 'pinch' });
      this.pinchDist = this.spread();
      return;
    }
    if (this.pointers.size) return;
    const mode = this.h.press(x, y) ? 'item' : 'pending';
    this.pointers.set(id, { x, y, sx: x, sy: y, mode });
  }

  /** Adopts a pointer that started elsewhere (an inventory slot) as an item drag. */
  adopt(id, x, y) {
    this.pointers.clear();
    this.pointers.set(id, { x, y, sx: x, sy: y, mode: 'item' });
    this.h.dragMove(x, y);
  }

  move(id, x, y) {
    const p = this.pointers.get(id);
    if (!p) {
      if (id === 'camera' || this.pointers.size === 0) this.h.hover(x, y);
      return;
    }
    const dx = x - p.x;
    const dy = y - p.y;
    p.x = x;
    p.y = y;
    if (p.mode === 'item') this.h.dragMove(x, y);
    else if (p.mode === 'pinch') {
      const d = this.spread();
      if (this.pinchDist > 0 && d > 0) this.h.zoom(this.pinchDist / d);
      this.pinchDist = d;
    } else {
      if (p.mode === 'pending' && Math.hypot(x - p.sx, y - p.sy) > this.slop) p.mode = 'orbit';
      if (p.mode === 'orbit') this.h.orbit(dx, dy);
    }
  }

  up(id, x, y) {
    const p = this.pointers.get(id);
    if (!p) return;
    this.pointers.delete(id);
    if (p.mode === 'item') this.h.drop(x, y);
    else if (p.mode === 'pending') this.h.tap(x, y);
    // Lifting one pinch finger shouldn't turn the other into an orbit.
    if (p.mode === 'pinch') for (const q of this.pointers.values()) q.mode = 'done';
  }

  cancel(id) {
    const p = this.pointers.get(id);
    this.pointers.delete(id);
    if (p?.mode === 'item') this.h.drop(NaN, NaN);
  }

  spread() {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }
}
