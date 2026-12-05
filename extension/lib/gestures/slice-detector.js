/**
 * Detects a fast horizontal "slice" with a flat open hand, used to close
 * the tab.
 *
 * Built to be forgiving, because a fast hand is hard to track:
 * - the swipe is matched against a few hundred ms of history rather than
 *   per-frame speed, so a few smeared frames do not matter;
 * - short tracking dropouts mid-swipe (motion blur) are bridged instead of
 *   resetting the swipe;
 * - the hand only has to look open in part of the frames, since fingers
 *   blur and often read as curled at speed.
 *
 * It also explains itself: `progress` (0..1) says how close the current
 * motion is to a slice, and `hint` says why the last near-miss did not fire,
 * so the settings and practice page can coach the user.
 */
export class SliceDetector {
  /**
   * @param {object} cfg
   * @param {number} cfg.minDx horizontal travel needed, fraction of frame width
   * @param {number} cfg.maxMs the travel must happen within this window
   * @param {number} cfg.maxSlope max |dy| / dx, so a diagonal wave does not count
   * @param {number} cfg.minOpenShare share of swipe frames where the hand must look open
   * @param {number} cfg.maxGapMs tracking dropouts up to this long do not break a swipe
   * @param {'either'|'right'|'left'} cfg.direction 'right' = from the user's left to their right
   * @param {number} cfg.cooldownMs ignore further slices for this long after one fires
   */
  constructor(cfg) {
    this.configure(cfg);
    this.lastSeen = -Infinity;
    this.cooldownUntil = -Infinity;
    this.hint = null;
  }

  /** Swap thresholds (sensitivity / direction changed) without losing the cooldown. */
  configure(cfg) {
    this.cfg = cfg;
    this.reset();
  }

  reset() {
    this.history = [];
    this.attempt = null;
  }

  /**
   * @param {number} t ms
   * @param {{x:number, y:number}|null} pos hand position (mirrored camera space), null if not tracked
   * @param {boolean} open whether the hand looks open and flat this frame
   * @returns {{fired: boolean, progress: number, hint: string|null}}
   */
  update(t, pos, open) {
    const { maxMs, maxGapMs } = this.cfg;
    if (!pos) {
      if (t - this.lastSeen > maxGapMs) this.finishAttempt();
      return this.result(false, 0);
    }
    this.lastSeen = t;
    this.history.push({ t, x: pos.x, y: pos.y, open });
    while (this.history.length && t - this.history[0].t > maxMs) this.history.shift();

    const best = this.bestSwipe(pos);
    const progress = best ? Math.min(1, best.dx / this.cfg.minDx) : 0;

    if (best?.ok && t >= this.cooldownUntil) {
      this.cooldownUntil = t + this.cfg.cooldownMs;
      this.hint = null;
      this.reset();
      return this.result(true, 1);
    }

    // Track the closest call of the ongoing swipe, to explain a miss later.
    if (progress >= 0.35) {
      if (!this.attempt || progress >= this.attempt.progress) this.attempt = { ...best, progress };
    } else if (progress < 0.15) {
      this.finishAttempt();
    }
    return this.result(false, progress);
  }

  /** Strongest swipe ending at `pos`, measured from any sample still in the window. */
  bestSwipe(pos) {
    const { minDx, maxSlope, minOpenShare, direction } = this.cfg;
    let best = null;
    const n = this.history.length;
    let openCount = 0;
    // Walk backwards so the open-share of [start..now] accumulates cheaply.
    for (let i = n - 1; i >= 0; i--) {
      const s = this.history[i];
      if (s.open) openCount++;
      const signedDx = pos.x - s.x;
      const dx =
        direction === 'either' ? Math.abs(signedDx) : Math.max(0, direction === 'left' ? -signedDx : signedDx);
      if (dx <= 0) continue;
      const slopeOk = Math.abs(pos.y - s.y) <= dx * maxSlope;
      const openOk = openCount / (n - i) >= minOpenShare;
      const ok = dx >= minDx && slopeOk && openOk;
      // Prefer a passing swipe; otherwise the longest one.
      if (!best || (ok && !best.ok) || (ok === best.ok && dx > best.dx)) best = { dx, slopeOk, openOk, ok };
    }
    return best;
  }

  finishAttempt() {
    const a = this.attempt;
    this.attempt = null;
    if (!a) return;
    if (!a.slopeOk) this.hint = 'Keep the swipe level (it went too diagonal)';
    else if (!a.openOk) this.hint = 'Keep your hand open and flat while swiping';
    else if (a.dx < this.cfg.minDx) this.hint = `Swipe further or faster (got ${Math.round(a.progress * 100)}%)`;
  }

  result(fired, progress) {
    return { fired, progress, hint: this.hint };
  }
}
