/**
 * Tuning constants for gesture recognition.
 *
 * Every value marked GUESS was picked without testing on a real webcam and
 * will probably need adjusting once someone tries it. They live in one place
 * so tuning never means touching the recognition logic.
 */
export const CONFIG = Object.freeze({
  /**
   * How often to check for a new camera frame when none is ready. Frames are
   * processed as soon as they arrive (the camera sets the rate, ~30 fps);
   * the old fixed 33 ms timer added up to a frame of waiting before each one.
   */
  pollMs: 4,
  /** Run face tracking every Nth frame; head tilt changes slowly. */
  faceEveryNFrames: 2,

  pointer: {
    // The pointing area's size and pinning are user settings (lib/settings.js).
    /** One-euro filter: lower minCutoff = smoother but laggier when still; higher beta = less lag when moving fast. */
    minCutoff: 1.2,
    beta: 4,
    /**
     * GUESS: a pinned area freezes the cursor once the hand is this far
     * (frame fraction) outside it, and lets go again only when the hand is
     * back inside, so a hand resting on the edge does not flicker.
     */
    pinnedExitMargin: 0.02,
  },

  pose: {
    /** Frames a new pose must persist before it counts (flicker filter). */
    stableFrames: 3,
    /** The same tap gesture cannot fire again within this many ms (double-fire guard). */
    triggerCooldownMs: 300,
    /**
     * GUESS: MediaPipe's pose classifier must be at least this sure before
     * its label overrides the hand-written shape rules (hand-pose.js fuseShape).
     */
    modelMinScore: 0.6,
  },

  /**
   * Pinch (click / new tab) detection, see gestures/pinch-detector.js.
   * Ratios are thumb-to-fingertip gap divided by hand size (wrist to middle
   * knuckle), measured in 3D world landmarks.
   */
  pinch: {
    /** GUESS: fingers count as touching below this gap (sensitivity level 3). */
    on: 0.3,
    /** GUESS: and as released only above this one (hysteresis). */
    off: 0.45,
    /**
     * GUESS: a finger is "armed" (may click) only after its gap has been
     * above this, with the fingertip out. A thumb sweeping past the index as
     * a fist opens, or a hand entering the frame already pinched, never
     * clicks. Kept just above `off` so a release has to be a real opening.
     */
    armMargin: 0.05,
    /**
     * Pinch sensitivity levels (setting 1 strict .. 5 easy) replace on / off.
     * GUESS: spread around the v8-v16 default (level 3).
     */
    levels: [
      { on: 0.22, off: 0.36 },
      { on: 0.26, off: 0.4 },
      { on: 0.3, off: 0.45 },
      { on: 0.34, off: 0.5 },
      { on: 0.38, off: 0.55 },
    ],
    /** GUESS: the cursor's pinch ring starts to show below this gap. */
    approach: 0.8,
    /** Frames the touch must last before it clicks (~65 ms). */
    stableFrames: 2,
    /**
     * GUESS: a gap below `on` times this clicks on its first frame. A quick
     * tap is often closed for one frame only, and a gap this small is no
     * wobble around the threshold.
     */
    deepFactor: 0.6,
    /** Frames the fingers must stay apart before the pinch counts as released. */
    releaseFrames: 2,
    /**
     * GUESS: tracking often drops for a frame or two while pinching (the
     * fingers hide each other). A pinch survives a loss this short, so the
     * hand coming back still pinched is not a second click.
     */
    lostGraceMs: 250,
    /**
     * When the thumb is near both the index and middle fingertips, the closer
     * one must be clearly closer (ratio below this) or it counts as neither,
     * so a sloppy tap does not click when you meant "new tab" or vice versa.
     */
    separation: 0.75,
    /**
     * The click lands where the cursor was when the fingers started closing,
     * if that was at most this long ago (closing a pinch tugs the hand).
     * GUESS: v8-v16 used 500 ms, which put clicks made while moving too far back.
     */
    rewindMs: 300,
    /** Fallback rewind when the approach was not seen (a very fast pinch). */
    minRewindMs: 120,
  },

  /** Pinch test on the Settings page (setup/pinch-trial.js). */
  pinchTest: {
    /** Targets to click in the aiming round. */
    targets: 10,
    /** Length of the "point around, don't pinch" round. */
    stillMs: 15000,
    /**
     * GUESS: closeness (0..1, the cursor's pinch ring) at or above this, then
     * falling to `nearOff` without a click, counts as a pinch that was missed.
     */
    nearOn: 0.85,
    nearOff: 0.3,
  },

  /** Air shapes (gestures/shape-recognizer.js): drawn while holding the 🤟 pen pose. */
  shapes: {
    /** GUESS: a match must score at least this (0..1) to count. */
    minScore: 0.55,
    /** GUESS: strokes shorter than this (frame fraction) are ignored, so a still pen pose draws nothing. */
    minLength: 0.08,
    /** Strokes are capped at this many points (~4 s at 30 fps); older points drop off. */
    maxPoints: 120,
  },

  palm: {
    /** GUESS: open palm held this long toggles pause. */
    holdMs: 1000,
    /** The hold restarts if the palm moves more than this (frame fraction), so a slice never pauses. */
    stillness: 0.06,
  },

  scroll: {
    /**
     * GUESS: two-finger scroll works like a joystick. Where the hand is when
     * the two fingers go up is the centre; moving it down keeps scrolling
     * down, moving it up keeps scrolling up, at a speed that grows with the
     * distance from the centre.
     */
    deadZone: 0.04,
    /** Viewport heights per second, per frame-height past the dead zone (at speed setting 3). */
    gain: 4,
    /** Cap in viewport heights per second (at speed setting 3). */
    maxSpeed: 1.5,
    /** Speed multiplier by scroll speed setting (1..5). */
    speedBySetting: [0.35, 0.6, 1, 1.5, 2.2],
  },

  slice: {
    /** The swipe must happen within this many ms. */
    maxMs: 500,
    /** Tracking lost for up to this long mid-swipe (motion blur) does not break the swipe. */
    maxGapMs: 300,
    /** Ignore further slices for this long after one fires. */
    cooldownMs: 2000,
    /**
     * Thresholds by the slice sensitivity setting, 1 (strict) .. 5 (easy).
     * minDx: horizontal travel, fraction of frame width; minOpenShare: share
     * of frames where the hand must read open (fingers blur at speed);
     * maxSlope: max |dy| / dx. Version 4 used level 4, which was too easy
     * to set off by accident; the default is now 2.
     */
    levels: [
      { minDx: 0.4, minOpenShare: 0.6, maxSlope: 0.6 },
      { minDx: 0.32, minOpenShare: 0.5, maxSlope: 0.7 },
      { minDx: 0.26, minOpenShare: 0.4, maxSlope: 0.8 },
      { minDx: 0.2, minOpenShare: 0.3, maxSlope: 1.0 },
      { minDx: 0.16, minOpenShare: 0.25, maxSlope: 1.1 },
    ],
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
