import { ZZFX } from '../vendor/zzfx/ZzFX.js';

/**
 * Procedural sound effects with ZzFX: each sound is a short list of numbers
 * (pitch, envelope, slide, noise, ...) rendered to samples in code, so games
 * ship no audio files. Design new ones at https://killedbyapixel.github.io/ZzFX/
 * and paste the parameter array into the game's preset table.
 *
 * Samples are rendered once per preset and replayed with a small random
 * pitch change, so repeated hits do not sound machine-identical. Sound goes
 * through the game's own AudioContext and gain node when it has one, so the
 * game's mute switch and volume apply.
 */
export class Sfx {
  /**
   * @param {Record<string, Array<number|undefined>>} presets ZzFX parameter arrays by name
   * @param {() => {ctx: AudioContext, out: AudioNode}} [output] where to play; by
   *   default a private context straight to the speakers
   * @param {number} [level] overall loudness: ZzFX sounds peak at full scale,
   *   much louder than typical game synths
   */
  constructor(presets, output = null, level = ZZFX.volume) {
    this.presets = presets;
    this.level = level;
    this.output = output ?? (() => this.ownOutput());
    /** @type {Map<string, {buffer: AudioBuffer, randomness: number}>} */
    this.cache = new Map();
    this.muted = false;
  }

  /**
   * @param {string} name preset name
   * @param {{volume?: number, pitch?: number}} [opts] pitch is a playback-rate factor
   */
  play(name, { volume = 1, pitch = 1 } = {}) {
    if (this.muted || !this.presets[name]) return;
    const { ctx, out } = this.output();
    if (ctx.state === 'suspended') ctx.resume();
    const { buffer, randomness } = this.sound(name, ctx);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = pitch * (1 + randomness * (Math.random() * 2 - 1));
    const gain = ctx.createGain();
    gain.gain.value = volume * this.level;
    source.connect(gain).connect(out);
    source.start();
  }

  setMuted(muted) {
    this.muted = muted;
  }

  /** Renders a preset's samples once (without ZzFX's own pitch randomness, applied per play instead). */
  sound(name, ctx) {
    let entry = this.cache.get(name);
    if (!entry) {
      const params = [...this.presets[name]];
      const randomness = params[1] ?? 0.05;
      params[1] = 0;
      const samples = ZZFX.buildSamples(...params);
      const buffer = ctx.createBuffer(1, samples.length, ZZFX.sampleRate);
      buffer.getChannelData(0).set(samples);
      entry = { buffer, randomness };
      this.cache.set(name, entry);
    }
    return entry;
  }

  ownOutput() {
    if (!this.own) {
      const ctx = new AudioContext();
      this.own = { ctx, out: ctx.destination };
    }
    return this.own;
  }
}
