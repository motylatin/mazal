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
 * v17 guards against phantom clicks and misses:
 * - The hand must be "armed" (a finger that could pinch seen with its gap
 *   above `off + armMargin`) before a pinch clicks, and each click disarms
 *   it. One flag for both fingers: a middle pinch usually starts from a
 *   pointing hand, whose curled middle finger never shows an open gap. A fist opening into a point, or a
 *   hand entering the frame already pinched, never clicks.
 * - A very small gap (below `on * deepFactor`) clicks on its first frame,
 *   so a quick tap seen for one frame only is not lost.
 * - Losing the hand does not reset the detector; the caller decides how long
 *   a loss may be (GestureEngine keeps a pinch through short tracking drops).
 *
 * It also reports `closeness`, 0 (fingers apart) to 1 (about to click), so
 * the cursor can show how close a pinch is to clicking.
 */
export class PinchDetector {
  /**
   * @param {{on:number, off:number, armMargin:number, approach:number, stableFrames:number,
   *   deepFactor:number, releaseFrames:number, separation:number}} cfg
   *   ratios are fingertip gap / hand size
   */
  constructor(cfg) {
    this.cfg = cfg;
    this.reset();
  }

  /** Changes thresholds (the pinch sensitivity setting) without losing state. */
  configure(cfg) {
    this.cfg = cfg;
  }

  reset() {
    this.active = null;     // 'index' | 'middle' | null
    this.candidate = null;
    this.frames = 0;
    this.releaseCount = 0;
    this.armed = false;
  }

  /**
   * @param {{pinchRatio:number, middlePinchRatio:number, indexOut:boolean,
   *   reach:{middle:boolean}, extended:{index:boolean}}|null} m measureHand() output;
   *   null (hand gone for good) resets everything
   * @returns {{active:'index'|'middle'|null, started:'index'|'middle'|null, closeness:number}}
   */
  update(m) {
    if (!m) {
      this.reset();
      return { active: null, started: null, closeness: 0 };
    }
    const { on, off, armMargin, stableFrames, releaseFrames, deepFactor } = this.cfg;
    const ratio = { index: m.pinchRatio, middle: m.middlePinchRatio };
    const eligible = this.eligible(m);
    if (['index', 'middle'].some((f) => eligible[f] && ratio[f] > off + armMargin)) this.armed = true;

    if (this.active) {
      this.releaseCount = ratio[this.active] > off ? this.releaseCount + 1 : 0;
      if (this.releaseCount >= releaseFrames) {
        this.active = null;
        this.releaseCount = 0;
      }
      return { active: this.active, started: null, closeness: this.active ? 1 : this.closeness(m, ratio) };
    }

    const next = this.touching(eligible, ratio, on);
    if (next && next === this.candidate) this.frames += 1;
    else {
      this.candidate = next;
      this.frames = next ? 1 : 0;
    }
    const held = this.frames >= stableFrames || (next && ratio[next] < on * deepFactor);
    if (next && held && this.armed) {
      this.active = next;
      this.armed = false; // the next click needs a clear opening first
      this.candidate = null;
      this.frames = 0;
      this.releaseCount = 0;
      return { active: next, started: next, closeness: 1 };
    }
    return { active: null, started: null, closeness: this.closeness(m, ratio) };
  }

  /** Which fingers could pinch at all, given the hand's shape. */
  eligible(m) {
    return {
      // A fist tucks the index tip into the palm, near the thumb: not a pinch.
      index: m.indexOut,
      // The index stays up for a middle pinch; that keeps it apart from a click.
      // The middle finger must clearly reach out: in a pointing hand the thumb
      // often rests on the curled middle finger's tip.
      middle: m.reach.middle && m.extended.index,
    };
  }

  /** Which finger the thumb touches this frame, if exactly one clearly does. */
  touching(eligible, ratio, on) {
    const index = eligible.index && ratio.index < on;
    const middle = eligible.middle && ratio.middle < on;
    if (index && middle) {
      const [near, far] = [ratio.index, ratio.middle].sort((a, b) => a - b);
      if (near / far > this.cfg.separation) return null;
      return ratio.index < ratio.middle ? 'index' : 'middle';
    }
    return index ? 'index' : middle ? 'middle' : null;
  }

  closeness(m, ratio) {
    const { on, approach } = this.cfg;
    const eligible = this.eligible(m);
    const r = Math.min(eligible.index ? ratio.index : Infinity, eligible.middle ? ratio.middle : Infinity);
    return Math.min(1, Math.max(0, (approach - r) / (approach - on)));
  }
}
