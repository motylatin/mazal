/**
 * The blade: a short trail of recent pointer positions, plus the geometry
 * for deciding what a swipe cut through. No three.js or DOM here, so the hit
 * test is unit tested in Node.
 */

/** Distance from point (px, py) to the segment a-b. */
export function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export class Blade {
  /**
   * @param {{trailMs?: number, minSpeed?: number}} [opts]
   *   trailMs: how long a point stays in the visible trail
   *   minSpeed: px per second the blade must move to cut (a resting cursor cuts nothing)
   */
  constructor({ trailMs = 160, minSpeed = 650 } = {}) {
    this.trailMs = trailMs;
    this.minSpeed = minSpeed;
    /** @type {{x:number, y:number, t:number}[]} */
    this.points = [];
  }

  /** Adds a pointer sample; returns the segment it made, or null. */
  add(x, y, t) {
    const prev = this.points[this.points.length - 1];
    this.points.push({ x, y, t });
    this.prune(t);
    if (!prev || t - prev.t > 150) return null; // a gap: hand reappeared, not a swipe
    const dt = Math.max((t - prev.t) / 1000, 1e-3);
    const speed = Math.hypot(x - prev.x, y - prev.y) / dt;
    return { ax: prev.x, ay: prev.y, bx: x, by: y, speed, cutting: speed >= this.minSpeed };
  }

  prune(now) {
    while (this.points.length && now - this.points[0].t > this.trailMs) this.points.shift();
  }

  clear() {
    this.points = [];
  }

  /** Whether a segment passes through a circle (screen px). */
  static hits(segment, cx, cy, r) {
    return distanceToSegment(cx, cy, segment.ax, segment.ay, segment.bx, segment.by) <= r;
  }
}
