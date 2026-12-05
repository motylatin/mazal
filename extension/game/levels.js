/**
 * Level definitions for Prism Slash. Each level is won by slicing `goal`
 * prisms before losing all lives (a missed prism or a sliced mine costs one).
 *
 * spawnEvery: seconds between waves; perWave: [min, max] objects per wave;
 * speed: time scale (higher = faster throws and falls); mineChance: share
 * of objects that are mines; goldChance: share of prisms that are golden
 * (worth more).
 *
 * Steps between neighbouring levels are deliberately small (one or two knobs
 * at a time), and mines are introduced only once swiping feels familiar:
 * players found the old four-level jump too steep.
 */
export const LEVELS = [
  { name: 'Warm-up', goal: 8, spawnEvery: 1.9, perWave: [1, 1], speed: 0.8, mineChance: 0, goldChance: 0 },
  { name: 'Doubles', goal: 10, spawnEvery: 1.8, perWave: [1, 2], speed: 0.82, mineChance: 0, goldChance: 0.04 },
  { name: 'First Sparks', goal: 12, spawnEvery: 1.75, perWave: [1, 2], speed: 0.86, mineChance: 0.06, goldChance: 0.05 },
  { name: 'Sparks', goal: 14, spawnEvery: 1.65, perWave: [1, 3], speed: 0.9, mineChance: 0.1, goldChance: 0.06 },
  { name: 'Shimmer', goal: 17, spawnEvery: 1.55, perWave: [1, 3], speed: 0.95, mineChance: 0.13, goldChance: 0.07 },
  { name: 'Prism Storm', goal: 20, spawnEvery: 1.45, perWave: [2, 3], speed: 1.0, mineChance: 0.16, goldChance: 0.08 },
  { name: 'Tempest', goal: 24, spawnEvery: 1.35, perWave: [2, 4], speed: 1.06, mineChance: 0.19, goldChance: 0.09 },
  { name: 'Overdrive', goal: 28, spawnEvery: 1.25, perWave: [2, 4], speed: 1.12, mineChance: 0.22, goldChance: 0.1 },
];

/**
 * Share of a level's goal over which it eases in from the previous level's
 * settings, so a new level never starts with a sudden jump. GUESS.
 */
export const RAMP_SHARE = 0.5;

/** Generous on purpose: camera swipes are less precise than a mouse. */
export const LIVES = 5;

export const POINTS = { prism: 10, gold: 50, comboPerExtra: 15 };

const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Effective spawn settings for a level at a given point in it. The level
 * starts at the previous level's values and blends to its own over the first
 * RAMP_SHARE of its goal. Level 1 has nothing before it and starts as is.
 *
 * perWave is blended per bound and rounded, so the bounds stay whole numbers.
 *
 * @param {number} index level index into LEVELS
 * @param {number} sliced prisms sliced so far in this level
 * @returns {{spawnEvery:number, perWave:[number,number], speed:number, mineChance:number, goldChance:number}}
 */
export function levelParams(index, sliced) {
  const cur = LEVELS[index];
  const prev = LEVELS[index - 1] ?? cur;
  const t = Math.min(1, Math.max(0, sliced / (cur.goal * RAMP_SHARE)));
  return {
    spawnEvery: lerp(prev.spawnEvery, cur.spawnEvery, t),
    perWave: [
      Math.round(lerp(prev.perWave[0], cur.perWave[0], t)),
      Math.round(lerp(prev.perWave[1], cur.perWave[1], t)),
    ],
    speed: lerp(prev.speed, cur.speed, t),
    mineChance: lerp(prev.mineChance, cur.mineChance, t),
    goldChance: lerp(prev.goldChance, cur.goldChance, t),
  };
}
