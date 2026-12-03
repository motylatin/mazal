/**
 * Detects a fast left-to-right "slice" with a flat open hand, used to close
 * the tab.
 *
 * A swipe is matched against recent history rather than per-frame speed:
 * tracking at ~30 fps with motion blur drops or smears single frames, but
 * the hand's start and end positions over a few hundred ms are reliable.
 */
export class SliceDetector {
  /**
   * @param {{minDx:number, maxMs:number, maxSlope:number, cooldownMs:number}} cfg
   *   minDx: horizontal travel needed, as a fraction of the camera frame width
   *   maxMs: the travel must happen within this window
   *   maxSlope: max |dy| / dx, so a diagonal wave does not count
   *   cooldownMs: ignore further slices for this long after one fires
   */
  constructor(cfg) {
    this.cfg = cfg;
    this.history = [];
    this.cooldownUntil = -Infinity;
  }

  reset() {
    this.history = [];
  }

  /**
   * @param {number} t ms
   * @param {{x:number, y:number}|null} pos hand position, mirrored so +x is the user's right
   * @param {boolean} openHand whether the hand is flat (pointing or pinching never slices)
   * @returns {boolean} true on the frame a slice is recognised
   */
  update(t, pos, openHand) {
    if (!pos || !openHand) {
      this.reset();
      return false;
    }
    const { minDx, maxMs, maxSlope, cooldownMs } = this.cfg;
    this.history.push({ t, ...pos });
    while (this.history.length && t - this.history[0].t > maxMs) this.history.shift();
    if (t < this.cooldownUntil) return false;

    for (const start of this.history) {
      const dx = pos.x - start.x;
      if (dx >= minDx && Math.abs(pos.y - start.y) <= dx * maxSlope) {
        this.cooldownUntil = t + cooldownMs;
        this.reset();
        return true;
      }
    }
    return false;
  }
}
