/**
 * Prism Slash sound effects as ZzFX parameter arrays (see shared/sfx.js).
 * Order: volume, randomness, frequency, attack, sustain, release, shape,
 * shapeCurve, slide, deltaSlide, pitchJump, pitchJumpTime, repeatTime, noise,
 * modulation, bitCrush, delay, sustainVolume, decay. Untested by ear on
 * real speakers: GUESS.
 */
export const SOUNDS = {
  /** Rising saw sweep with a little noise: the blade cutting through. */
  slice: [0.8, 0.08, 600, 0.005, 0.01, 0.12, 2, 1.4, 18, , , , , 0.2, , , , 0.7, 0.02],
  /** Bright two-note coin for a gold prism. */
  gold: [1, 0.02, 1675, , 0.06, 0.24, 1, 1.82, , , 837, 0.06],
  /** Quick rising arpeggio for a combo. */
  combo: [0.8, 0, 880, , 0.04, 0.18, 1, 1.8, , , 440, 0.04, 0.08],
  /** Noisy crunch for a mine. */
  mine: [1, 0.1, 333, 0.01, 0, 0.9, 4, 1.9, , , , , , 0.5, , 0.6],
  /** Falling blip when a prism drops off screen. */
  miss: [0.7, 0.05, 220, 0.02, 0.05, 0.25, 1, 1.5, -8],
  /** Stepping-up fanfare for a cleared level. */
  level: [0.8, 0, 523, 0.02, 0.25, 0.35, 0, 1, , , 262, 0.12, 0.24],
  /** Wobbling slide down for game over. */
  gameOver: [1, 0.05, 925, 0.04, 0.3, 0.6, 1, 0.3, , 6.27, -184, 0.09, 0.17],
};
