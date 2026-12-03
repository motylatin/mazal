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
     * Air-mouse zone: only this part of the camera picture maps to the
     * screen, and it slides along when the hand pushes past its edge.
     * Width (fraction of frame width) by sensitivity setting 1..5:
     * smaller zone = less hand travel to cross the screen.
     */
    zoneWidthBySensitivity: [0.5, 0.4, 0.32, 0.26, 0.2],
    /**
     * GUESS: zone height = width x this, in frame-height units. 0.75 would
     * give equal sensitivity both ways for a 4:3 camera and a 16:9 screen;
     * lower means less raising of the hand to reach the top of the page.
     */
    zoneHeightRatio: 0.6,
    /** One-euro filter: lower minCutoff = smoother but laggier when still; higher beta = less lag when moving fast. */
    minCutoff: 1.2,
    beta: 4,
  },

  pose: {
    /**
     * GUESS: pinch = thumb tip to fingertip distance, divided by hand size
     * (wrist to middle knuckle). Two thresholds give hysteresis so the pinch
     * does not flicker on and off at the boundary.
     */
    pinchOn: 0.28,
    pinchOff: 0.42,
    /** Frames a new pose must persist before it counts (flicker filter). */
    stableFrames: 3,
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
    /**
     * Loosened after the first real try, where the slice never fired.
     * Horizontal travel needed, as a fraction of the camera frame width...
     */
    minDx: 0.2,
    /** ...within this many ms... */
    maxMs: 500,
    /** ...staying roughly level (|dy| <= dx * maxSlope). */
    maxSlope: 1.0,
    /** The hand only needs to look open in this share of frames: fingers blur at speed. */
    minOpenShare: 0.3,
    /** Tracking lost for up to this long mid-swipe (motion blur) does not break the swipe. */
    maxGapMs: 300,
    /** Accept right-to-left too, so the direction can never be the reason it fails. */
    bothDirections: true,
    cooldownMs: 1500,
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
