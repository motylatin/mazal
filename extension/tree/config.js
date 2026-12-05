/**
 * Tuning values for Town Square Tree. Change these to adjust a round; values
 * not tried on a real device yet are marked GUESS.
 */
export const CONFIG = {
  hearts: 5,
  presents: 30,
  bombShare: 0.2,
  /** Decorations needed on the tree before "Finish" is enabled. */
  minToFinish: 1,

  /** Star colours for the finale; the next star never repeats the last one. */
  starColors: [0xffd23f, 0xff4b5c, 0x4fd6ff, 0x9b6bff, 0x4fd67a, 0xff8fd1, 0xffffff, 0xff9f1c],

  tree: {
    height: 11,
    baseRadius: 5.4,
    tiers: 8,
    trunkHeight: 1.4,
  },

  /** Size of decorations relative to their models. */
  decorationScale: 1.6,

  presentRing: { inner: 6.2, outer: 10 },

  camera: {
    target: [0, 5.2, 0],
    distance: 19,
    minDistance: 8,
    maxDistance: 34,
    minPolar: 0.35, // radians from straight up
    maxPolar: 1.52, // just above the ground
    orbitSpeed: 0.008, // radians per dragged pixel
    buttonStep: Math.PI / 4,
    zoomStep: 0.12, // share of distance per wheel notch / button press
  },

  /** Screen distance within which a press still grabs a placed decoration. GUESS */
  pickRadiusPx: 30,
  /** Pixels a press may move before it counts as a drag instead of a tap. */
  tapSlopPx: 8,
  /** Seconds from tap to a present's contents showing. */
  openSeconds: 0.55,
  /** Seconds a bomb's fuse fizzes before it pops. */
  fuseSeconds: 0.7,

  snow: { count: 1400, area: 70, height: 30, speed: 1.4 }, // GUESS: fine on mid-range phones
  maxPixelRatio: 2,
};
