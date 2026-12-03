/**
 * Level definitions for Prism Slash. Each level is won by slicing `goal`
 * prisms before losing all lives (a missed prism or a sliced mine costs one).
 *
 * spawnEvery: seconds between waves; perWave: [min, max] objects per wave;
 * speed: time scale (higher = faster throws and falls); mineChance: share
 * of objects that are mines; goldChance: share of prisms that are golden
 * (worth more).
 */
export const LEVELS = [
  { name: 'Warm-up', goal: 10, spawnEvery: 1.7, perWave: [1, 2], speed: 0.85, mineChance: 0, goldChance: 0 },
  { name: 'Sparks', goal: 16, spawnEvery: 1.5, perWave: [1, 3], speed: 0.95, mineChance: 0.12, goldChance: 0.05 },
  { name: 'Prism Storm', goal: 24, spawnEvery: 1.3, perWave: [2, 4], speed: 1.05, mineChance: 0.18, goldChance: 0.08 },
  { name: 'Overdrive', goal: 32, spawnEvery: 1.1, perWave: [2, 5], speed: 1.2, mineChance: 0.25, goldChance: 0.1 },
];

/** Generous on purpose: camera swipes are less precise than a mouse. */
export const LIVES = 5;

export const POINTS = { prism: 10, gold: 50, comboPerExtra: 15 };
