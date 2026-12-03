/**
 * One-euro filter (Casiez et al., CHI 2012): an adaptive low-pass filter.
 *
 * Chosen over a plain moving average because a hand cursor needs two
 * conflicting things: heavy smoothing when the hand is almost still (to kill
 * tracking jitter while aiming at a link) and little lag when it moves fast.
 * The filter raises its cutoff frequency with speed to get both.
 */
export class OneEuroFilter {
  /**
   * @param {{minCutoff?: number, beta?: number, dCutoff?: number}} [opts]
   */
  constructor({ minCutoff = 1.0, beta = 0.0, dCutoff = 1.0 } = {}) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.reset();
  }

  reset() {
    this.prevValue = null;
    this.prevDeriv = 0;
    this.prevTime = null;
  }

  /**
   * @param {number} value raw sample
   * @param {number} timeMs sample timestamp in milliseconds
   * @returns {number} filtered value
   */
  filter(value, timeMs) {
    if (this.prevValue === null) {
      this.prevValue = value;
      this.prevTime = timeMs;
      return value;
    }
    const dt = Math.max((timeMs - this.prevTime) / 1000, 1e-3);
    this.prevTime = timeMs;

    const deriv = (value - this.prevValue) / dt;
    const smoothDeriv = lerp(this.prevDeriv, deriv, alpha(this.dCutoff, dt));
    this.prevDeriv = smoothDeriv;

    const cutoff = this.minCutoff + this.beta * Math.abs(smoothDeriv);
    this.prevValue = lerp(this.prevValue, value, alpha(cutoff, dt));
    return this.prevValue;
  }
}

function alpha(cutoff, dt) {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}
