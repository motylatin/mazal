/**
 * Tuning constants for gesture recognition.
 *
 * Every value marked GUESS was picked without testing on a real webcam and
 * will probably need adjusting once someone tries it. They live in one place
 * so tuning never means touching the recognition logic.
 */
export const CONFIG = Object.freeze({
  /** Target processing rate. ~30 fps is plenty for gestures and keeps CPU sane. */
  frameIntervalMs: 33,
  /** Run face tracking every Nth frame; head tilt changes slowly. */
  faceEveryNFrames: 2,

  pointer: {
    /**
     * GUESS: only the central part of the camera frame maps to the screen, so
     * the user can reach the screen edges without their hand leaving the frame.
     */
    marginX: 0.18,
    marginY: 0.18,
    /** One-euro filter: lower minCutoff = smoother but laggier when still; higher beta = less lag when moving fast. */
    minCutoff: 1.2,
    beta: 4,
  },

  pose: {
    /**
     * GUESS: pinch = thumb tip to index tip distance, divided by hand size
     * (wrist to middle knuckle). Two thresholds give hysteresis so the pinch
     * does not flicker on and off at the boundary.
     */
    pinchOn: 0.28,
    pinchOff: 0.42,
    /** Frames a new pose must persist before it counts (flicker filter). */
    stableFrames: 3,
  },

  holds: {
    /** GUESS: pinch released before this = click; held this long = new tab. */
    pinchHoldMs: 700,
    /** GUESS: open palm held this long toggles pause. */
    palmHoldMs: 1000,
    /** GUESS: fist held this long closes the tab. Long on purpose: it is destructive. */
    fistHoldMs: 1500,
  },

  scroll: {
    /**
     * GUESS: two-finger scroll is "drag the page" (like a touchscreen):
     * moving the hand up moves the content up. Value = viewport heights
     * scrolled per full frame-height of hand travel.
     */
    handGain: 2.5,
    /** GUESS: per-frame hand movement (fraction of screen height) below this is tracking noise. */
    jitter: 0.006,
  },

  head: {
    /** Degrees of pitch around the calibrated neutral that do nothing. */
    deadZoneDeg: 8,
    /** GUESS: scroll speed in viewport heights per second, per degree past the dead zone. */
    speedPerDeg: 0.06,
    /** Cap so a big nod does not fling the page. */
    maxSpeed: 1.2,
    /** How long the head is averaged to find "neutral" after start or recalibrate. */
    calibrationMs: 1000,
  },
});
