/**
 * Air-mouse mapping from hand position to cursor position.
 *
 * Only a small rectangle of the camera picture (the "zone") maps to the
 * screen, so small hand movements cover the whole page. The zone is not
 * fixed: when the hand pushes past an edge, the zone slides along with it.
 * The cursor stays pinned at that screen edge, and as soon as the hand
 * comes back the cursor moves away from the edge again. That lets the user
 * drift their hand back to a comfortable spot at any time, like lifting and
 * re-placing a mouse.
 *
 * All positions are camera-frame fractions (0..1), mirrored so +x is the
 * user's right.
 */
export class PointerZone {
  /**
   * @param {number} width zone width as a fraction of the frame width
   * @param {number} height zone height as a fraction of the frame height
   */
  constructor(width, height) {
    this.width = width;
    this.height = height;
    /** Top-left corner of the zone, or null until a hand anchors it. */
    this.origin = null;
    /** Pinned zones never move: no edge dragging, no re-anchoring. */
    this.pinned = false;
  }

  /**
   * Pins the zone at `origin` (top-left), or where it is now if null, or
   * centred if it was never placed. Pinned, the zone works like a fixed
   * touchpad: the same hand position always means the same screen spot.
   * @param {{x:number, y:number}|null} origin
   */
  pin(origin) {
    this.pinned = true;
    this.origin = origin
      ? { ...origin }
      : this.origin ?? { x: 0.5 - this.width / 2, y: 0.5 - this.height / 2 };
  }

  unpin() {
    this.pinned = false;
  }

  /** Resize around the current centre, so changing sensitivity does not jump the zone. */
  resize(width, height) {
    if (this.origin && !this.pinned) {
      this.origin = {
        x: this.origin.x + (this.width - width) / 2,
        y: this.origin.y + (this.height - height) / 2,
      };
    }
    this.width = width;
    this.height = height;
  }

  /**
   * Places the zone so `hand` maps exactly to `cursor`. Used when a hand
   * (re)appears and when a pinch or scroll releases the frozen cursor, so
   * the cursor never jumps.
   */
  anchor(hand, cursor) {
    if (this.pinned) return;
    this.origin = { x: hand.x - cursor.x * this.width, y: hand.y - cursor.y * this.height };
  }

  /**
   * Drags the zone if the hand is outside it, then maps the hand to the screen.
   * @returns {{x:number, y:number}} cursor position, viewport fractions 0..1
   */
  map(hand) {
    if (!this.origin) this.anchor(hand, { x: 0.5, y: 0.5 });
    const o = this.origin;
    if (this.pinned) {
      const clamp = (v) => Math.min(1, Math.max(0, v));
      return { x: clamp((hand.x - o.x) / this.width), y: clamp((hand.y - o.y) / this.height) };
    }
    if (hand.x < o.x) o.x = hand.x;
    else if (hand.x > o.x + this.width) o.x = hand.x - this.width;
    if (hand.y < o.y) o.y = hand.y;
    else if (hand.y > o.y + this.height) o.y = hand.y - this.height;
    return { x: (hand.x - o.x) / this.width, y: (hand.y - o.y) / this.height };
  }

  /** @returns {{x:number, y:number, w:number, h:number}|null} for drawing the zone */
  rect() {
    return this.origin && { x: this.origin.x, y: this.origin.y, w: this.width, h: this.height };
  }
}
