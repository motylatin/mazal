/**
 * Tuning values for Town Square Tree. Change these to adjust a round; values
 * not tried on a real device yet are marked GUESS.
 */
export const CONFIG = {
  hearts: 5,
  /** Bloom on lights, windows and the star (see shared/glow.js). GUESS values, tuned by eye. */
  glow: {
    strength: 0.6,
    radius: 0.4,
    threshold: 1,
    /** The lit finale star's emissive strength; above ~1 it blooms. */
    starEmissive: 1.8,
  },
  presents: 30,
  bombShare: 0.2,
  /**
   * Opening scene: townspeople carry in `deliveries` presents; `thieves` of
   * them are bombs carried by cartoon thieves. A snow gust then mixes the pile.
   */
  intro: { deliveries: 9, thieves: 3, walkSpeed: 3.2, stagger: 0.7, gustSeconds: 1.8 },
  /** People strolling round the square during play. */
  strollers: 6,

  /** Decorations needed on the tree before "Finish" is enabled. */
  minToFinish: 1,

  /**
   * Finale camera flight: from low and close at the foot of the tree up and
   * back to a full view (`targetShare` of the tree height), then the star lights.
   */
  finale: {
    flySeconds: 4.5,
    from: { phi: 1.45, distance: 11, targetY: 1.8 },
    to: { phi: 1.2, distance: 25, targetShare: 0.6, turn: 0.9 },
  },

  /** Star colours for the finale; the next star never repeats the last one. */
  starColors: [0xffd23f, 0xff4b5c, 0x4fd6ff, 0x9b6bff, 0x4fd67a, 0xff8fd1, 0xffffff, 0xff9f1c],

  /**
   * Tree types offered before a round. `hue`/`sat`/`light` colour the
   * needles (HSL, 0..1), `snow` whitens upward-facing branches, `droop`
   * scales how much each tier's hem sags between branch tips.
   */
  treeTypes: [
    { id: 'fir', name: 'Classic fir', height: 11, baseRadius: 5.4, tiers: 8, trunkHeight: 1.4, hue: 0.36, sat: 0.55, light: 0.17, snow: 0, droop: 1 },
    { id: 'snowy', name: 'Snowy spruce', height: 11.5, baseRadius: 5, tiers: 9, trunkHeight: 1.4, hue: 0.37, sat: 0.45, light: 0.15, snow: 0.8, droop: 1.1 },
    { id: 'blue', name: 'Blue spruce', height: 12.5, baseRadius: 4.6, tiers: 11, trunkHeight: 1.5, hue: 0.47, sat: 0.32, light: 0.22, snow: 0, droop: 0.8 },
    { id: 'pine', name: 'Plump pine', height: 10, baseRadius: 6.2, tiers: 6, trunkHeight: 1.2, hue: 0.3, sat: 0.6, light: 0.2, snow: 0, droop: 1.5 },
  ],

  /** Size of decorations relative to their models. */
  decorationScale: 1.6,

  /** Presents start this far outside the tree's hem. */
  presentRing: { gap: 0.8, width: 3.8 },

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
