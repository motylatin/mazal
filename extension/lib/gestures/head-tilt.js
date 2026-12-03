/**
 * Head-tilt scrolling: nodding down scrolls down, tilting up scrolls up.
 */

/**
 * Extracts head pitch in degrees from MediaPipe's facial transformation
 * matrix (4x4, column-major). Positive = chin down, assuming MediaPipe's
 * camera space (y up, z toward the viewer).
 *
 * GUESS: the sign was derived on paper, not checked on a live face. The popup
 * has a "reverse head tilt" switch in case it is backwards.
 *
 * @param {ArrayLike<number>} m 16 numbers, column-major
 */
export function pitchFromMatrix(m) {
  // Row 2 / col 1 and row 2 / col 2 of the rotation part: atan2(R21, R22)
  // is the rotation about the x axis.
  return (Math.atan2(m[6], m[10]) * 180) / Math.PI;
}

/** Minimum resting samples in a period before auto-calibration trusts them. */
const MIN_REST_SAMPLES = 10;

/**
 * Converts head pitch into a scroll speed relative to a calibrated neutral
 * pose. Calibration matters because "looking straight" depends on where the
 * camera sits; a laptop camera looks up at the user, a monitor camera does not.
 */
export class HeadTiltScroller {
  /**
   * @param {{deadZoneDeg:number, speedPerDeg:number, maxSpeed:number, calibrationMs:number}} cfg
   */
  constructor(cfg) {
    this.cfg = cfg;
    this.autoPeriodMs = null;
    this.recalibrate();
  }

  /**
   * Auto-calibration: every `periodMs`, move neutral to where the head has
   * actually been resting. Only samples inside the dead zone count, so a
   * deliberate tilt (scrolling) is never mistaken for the new "straight";
   * slow posture drift gets corrected before it starts scrolling the page.
   * @param {number|null} periodMs null turns it off
   */
  setAutoPeriod(periodMs) {
    this.autoPeriodMs = periodMs;
    this.resetRest();
  }

  resetRest() {
    this.restStart = null;
    this.restSum = 0;
    this.restCount = 0;
  }

  /** Collects resting-head samples and re-centres neutral once per period. */
  trackRest(offset, timeMs) {
    this.restStart ??= timeMs;
    if (Math.abs(offset) < this.cfg.deadZoneDeg) {
      this.restSum += offset;
      this.restCount += 1;
    }
    if (timeMs - this.restStart < this.autoPeriodMs) return;
    if (this.restCount >= MIN_REST_SAMPLES) this.neutral += this.restSum / this.restCount;
    this.resetRest();
  }

  /** Re-learn the neutral pose from the next `calibrationMs` of samples. */
  recalibrate() {
    this.resetRest();
    this.neutral = null;
    this.calibStart = null;
    this.calibSum = 0;
    this.calibCount = 0;
  }

  get calibrated() {
    return this.neutral !== null;
  }

  /**
   * @param {number|null} pitchDeg null when no face is visible
   * @param {number} timeMs
   * @returns {number} scroll speed in viewport heights per second (+ = down)
   */
  update(pitchDeg, timeMs) {
    if (pitchDeg === null) return 0;

    if (this.neutral === null) {
      if (this.calibStart === null) {
        this.calibStart = timeMs;
        this.calibRef = pitchDeg;
      }
      // Average offsets from the first sample, so a neutral near ±180°
      // (depends on the matrix convention) does not average to ~0.
      this.calibSum += angleDiff(pitchDeg, this.calibRef);
      this.calibCount += 1;
      if (timeMs - this.calibStart >= this.cfg.calibrationMs) {
        this.neutral = this.calibRef + this.calibSum / this.calibCount;
      }
      return 0;
    }

    const offset = angleDiff(pitchDeg, this.neutral);
    if (this.autoPeriodMs) this.trackRest(offset, timeMs);
    const past = Math.abs(offset) - this.cfg.deadZoneDeg;
    if (past <= 0) return 0;
    const speed = Math.min(past * this.cfg.speedPerDeg, this.cfg.maxSpeed);
    return Math.sign(offset) * speed;
  }
}


/** Signed difference a - b in degrees, wrapped into [-180, 180). */
export function angleDiff(a, b) {
  return ((((a - b + 180) % 360) + 360) % 360) - 180;
}
