import { BALLS, BOOTHS, MAX_COMBO, PLUSH } from './levels.js';

/**
 * Game rules with no browser or three.js dependencies, so they can be unit
 * tested in Node.
 */

export const GRAVITY = 9.8;

/** Hold time at which a throw reaches full power. */
export const FULL_POWER_MS = 800;

/** 0..1 stars earned for a score. */
export function starsFor(score, thresholds) {
  return thresholds.filter((t) => score >= t).length;
}

/** Points multiplier for the Nth hit in a row (1-based streak). */
export function comboMultiplier(streak) {
  return Math.max(1, Math.min(streak, MAX_COMBO));
}

/**
 * Throw power from how long the pinch / mouse button was held.
 * A quick tap still gives a usable throw (0.35) so young players are never
 * stuck; holding builds up to 1.
 */
export function throwPower(holdMs) {
  const t = Math.min(Math.max(holdMs / FULL_POWER_MS, 0), 1);
  return 0.35 + 0.65 * t;
}

/** Stronger throws fly faster (flatter arc). Seconds to reach the target. */
export function flightTime(power) {
  return 1.0 - 0.5 * power;
}

/**
 * How far below the aim point a weak throw lands, in metres. Full-ish power
 * hits where you aim; a feeble tap dips a little, which the aim guide shows.
 */
export function weakDrop(power) {
  return Math.max(0, 0.65 - power) * 1.6;
}

/**
 * Initial velocity that carries a ball from `start` to `target` in `t`
 * seconds under gravity (y up).
 */
export function launchVelocity(start, target, t, g = GRAVITY) {
  return {
    x: (target.x - start.x) / t,
    y: (target.y - start.y + 0.5 * g * t * t) / t,
    z: (target.z - start.z) / t,
  };
}

/** Booth i can be played when it is the first or the previous one has a star. */
export function isBoothUnlocked(i, starsByBooth) {
  return i === 0 || (starsByBooth[BOOTHS[i - 1].id] ?? 0) >= 1;
}

export function totalStars(starsByBooth) {
  return BOOTHS.reduce((n, b) => n + (starsByBooth[b.id] ?? 0), 0);
}

export const unlockedPlush = (total) => PLUSH.filter((p) => total >= p.stars);
export const unlockedBalls = (total) => BALLS.filter((b) => total >= b.stars).map((b) => b.id);

/**
 * Keeps score, combo streak and Rainbow Ball state for one booth round.
 * `register` is called once per finished throw with the points the throw
 * earned (one entry per thing it hit).
 */
export class ScoreKeeper {
  constructor(rainbowStreak) {
    this.rainbowStreak = rainbowStreak;
    this.score = 0;
    this.streak = 0;
    this.best = 0;
    this.rainbowReady = false;
  }

  /**
   * @param {{points:number, friendly?:boolean}[]} hits what one throw hit
   * @returns {{gained:number, multiplier:number, earnedRainbow:boolean}}
   */
  register(hits) {
    const good = hits.filter((h) => h.points > 0);
    const bad = hits.filter((h) => h.points <= 0);
    if (!good.length || bad.some((h) => h.friendly)) this.streak = 0;
    let multiplier = 1;
    let gained = 0;
    if (good.length) {
      this.streak += 1;
      multiplier = comboMultiplier(this.streak);
      gained += good.reduce((n, h) => n + h.points, 0) * multiplier;
    }
    gained += bad.reduce((n, h) => n + h.points, 0);
    // Never below zero: the game is for young kids.
    const before = this.score;
    this.score = Math.max(0, this.score + gained);
    this.best = Math.max(this.best, this.streak);
    let earnedRainbow = false;
    if (this.streak > 0 && this.streak % this.rainbowStreak === 0) {
      this.rainbowReady = true;
      earnedRainbow = true;
    }
    return { gained: this.score - before, multiplier, earnedRainbow };
  }

  /** Consumes the Rainbow Ball if one is waiting. */
  takeRainbow() {
    const ready = this.rainbowReady;
    this.rainbowReady = false;
    return ready;
  }
}
