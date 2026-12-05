/**
 * Scores the Settings page's pinch test. Pure logic (no DOM), so it is unit
 * tested in Node; setup/pinch-test.js drives it from gesture events.
 *
 * Two rounds:
 * - aim: click `targets` targets. A click on the target is a hit, anywhere
 *   else is off target. A pinch that visibly closed (the cursor ring nearly
 *   full, closeness >= nearOn) and opened again (closeness <= nearOff)
 *   without clicking is a missed pinch: the user meant to click.
 * - still: point around without pinching for `stillMs`. Every click is a
 *   phantom click.
 */
export class PinchTrial {
  /** @param {{targets:number, stillMs:number, nearOn:number, nearOff:number}} cfg */
  constructor(cfg) {
    this.cfg = cfg;
    this.phase = 'aim'; // 'aim' | 'still' | 'done'
    this.hits = 0;
    this.offTarget = 0;
    this.missed = 0;
    this.phantom = 0;
    this.hitTimes = [];
    this.closing = false;  // closeness went past nearOn, no click yet
    this.cooling = false;  // just clicked: wait for the fingers to open
    this.targetSince = null;
    this.stillSince = null;
  }

  /** A new target is showing. */
  targetShown(t) {
    this.targetSince = t;
  }

  /**
   * @param {number} closeness the cursor event's `pinch` value
   * @param {number} t ms
   */
  closeness(closeness, t) {
    if (this.phase === 'still' && t - this.stillSince >= this.cfg.stillMs) this.phase = 'done';
    if (this.phase !== 'aim') return;
    if (closeness <= this.cfg.nearOff) {
      if (this.closing) this.missed += 1;
      this.closing = false;
      this.cooling = false;
    } else if (closeness >= this.cfg.nearOn && !this.cooling) {
      this.closing = true;
    }
  }

  /**
   * @param {boolean} onTarget whether the click landed on the current target
   * @param {number} t ms
   * @returns {'hit'|'off'|'phantom'|null} how the click was counted
   */
  click(onTarget, t) {
    this.closing = false;
    this.cooling = true;
    if (this.phase === 'still') {
      if (t - this.stillSince >= this.cfg.stillMs) {
        this.phase = 'done';
        return null;
      }
      this.phantom += 1;
      return 'phantom';
    }
    if (this.phase !== 'aim') return null;
    if (!onTarget) {
      this.offTarget += 1;
      return 'off';
    }
    this.hits += 1;
    if (this.targetSince !== null) this.hitTimes.push(t - this.targetSince);
    if (this.hits >= this.cfg.targets) {
      this.phase = 'still';
      this.stillSince = t;
    }
    return 'hit';
  }

  /** Ms left in the still round, or null outside it. */
  stillLeft(t) {
    return this.phase === 'still' ? Math.max(0, this.cfg.stillMs - (t - this.stillSince)) : null;
  }

  summary() {
    const pinches = this.hits + this.offTarget + this.missed;
    const avgMs = this.hitTimes.length ? this.hitTimes.reduce((a, b) => a + b, 0) / this.hitTimes.length : null;
    return {
      hits: this.hits,
      offTarget: this.offTarget,
      missed: this.missed,
      phantom: this.phantom,
      /** Hits out of every pinch the user meant to make. */
      hitRate: pinches ? this.hits / pinches : 0,
      avgMs,
      advice: this.advice(),
    };
  }

  /**
   * What to change, if anything: 'lower' / 'higher' pinch sensitivity, or
   * 'aim' (clicks land beside the target: a bigger pointing area aims steadier).
   */
  advice() {
    if (this.phantom > 0 && this.missed <= 1) return 'lower';
    if (this.missed >= 2 && this.phantom === 0) return 'higher';
    if (this.offTarget >= 3) return 'aim';
    return null;
  }
}
