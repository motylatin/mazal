/**
 * Decides when the thumb touches the index or middle fingertip ("pinch"),
 * separately from the rest of the hand pose.
 *
 * Why separate: in v1-v7 a pinch was one of the hand poses, so it only
 * registered when the whole hand also matched a shape. A relaxed pinch, with
 * the other fingers curled, often read as a fist and did nothing; a pinch
 * that briefly read as another pose ended and restarted (a double click held
 * back only by the cooldown). Here the pinch has its own state machine:
 *
 *   open --(ratio < on for `stableFrames` frames)--> pinched (fires once)
 *   pinched --(ratio > off for `releaseFrames` frames, or hand lost)--> open
 *
 * The gap between `on` and `off` (hysteresis) means a pinch holds steady
 * while the fingers wobble, and a new click needs a clear release first.
 *
 * It also reports `closeness`, 0 (fingers apart) to 1 (about to click), so
 * the cursor can show how close a pinch is to clicking.
 */
export class PinchDetector {
  /**
   * @param {{on:number, off:number, approach:number, stableFrames:number,
   *   releaseFrames:number, separation:number}} cfg ratios are fingertip gap / hand size
   */
  constructor(cfg) {
    this.cfg = cfg;
    this.reset();
  }

  reset() {
    this.active = null;     // 'index' | 'middle' | null
    this.candidate = null;
    this.frames = 0;
    this.releaseCount = 0;
  }

  /**
   * @param {{pinchRatio:number, middlePinchRatio:number, indexOut:boolean,
   *   reach:{middle:boolean}, extended:{index:boolean}}|null} m measureHand() output
   * @returns {{active:'index'|'middle'|null, started:'index'|'middle'|null, closeness:number}}
   */
  update(m) {
    if (!m) {
      this.reset();
      return { active: null, started: null, closeness: 0 };
    }
    const { on, off, approach, stableFrames, releaseFrames } = this.cfg;
    const ratio = { index: m.pinchRatio, middle: m.middlePinchRatio };

    if (this.active) {
      this.releaseCount = ratio[this.active] > off ? this.releaseCount + 1 : 0;
      if (this.releaseCount >= releaseFrames) this.reset();
      return { active: this.active, started: null, closeness: this.active ? 1 : this.closeness(m, ratio) };
    }

    const next = this.touching(m, ratio, on);
    if (next && next === this.candidate) this.frames += 1;
    else {
      this.candidate = next;
      this.frames = next ? 1 : 0;
    }
    if (next && this.frames >= stableFrames) {
      this.active = next;
      this.candidate = null;
      this.frames = 0;
      this.releaseCount = 0;
      return { active: next, started: next, closeness: 1 };
    }
    return { active: null, started: null, closeness: this.closeness(m, ratio) };
  }

  /** Which finger the thumb touches this frame, if exactly one clearly does. */
  touching(m, ratio, on) {
    // A fist tucks the index tip into the palm, near the thumb: not a pinch.
    const index = m.indexOut && ratio.index < on;
    // The index stays up for a middle pinch; that keeps it apart from a click.
    // The middle finger must clearly reach out: in a pointing hand the thumb
    // often rests on the curled middle finger's tip.
    const middle = m.reach.middle && m.extended.index && ratio.middle < on;
    if (index && middle) {
      const [near, far] = [ratio.index, ratio.middle].sort((a, b) => a - b);
      if (near / far > this.cfg.separation) return null;
      return ratio.index < ratio.middle ? 'index' : 'middle';
    }
    return index ? 'index' : middle ? 'middle' : null;
  }

  closeness(m, ratio) {
    const { on, approach } = this.cfg;
    const r = Math.min(m.indexOut ? ratio.index : Infinity, m.reach.middle && m.extended.index ? ratio.middle : Infinity);
    return Math.min(1, Math.max(0, (approach - r) / (approach - on)));
  }
}
