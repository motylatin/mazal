import { Music } from '../shared/music.js';
import { Sfx } from '../shared/sfx.js';
import { treeSong } from './music.js';

/**
 * ZzFX layers (see shared/sfx.js) that add texture to some synth sounds:
 * volume, randomness, frequency, attack, sustain, release, shape, ...
 * GUESS, not yet tried by ear on real speakers.
 */
const ZZ = {
  /** Crunchy, bit-crushed noise tail for the bomb. */
  crunch: [1.6, 0.1, 80, 0.005, 0.08, 0.5, 4, 1, -2, , , , , 1, , 0.4, 0.05, 0.6],
  /** Soft wobbling spring, in time with a decoration's bounce. */
  spring: [0.6, 0.05, 180, 0.01, 0.04, 0.35, 0, 1, 8, -0.4, , , , , 14],
};
/** ZzFX sounds peak at full scale; this sits them level with the synth. */
const ZZ_LEVEL = 0.3;

/**
 * Synthesised sound effects (WebAudio), so the game ships no audio files.
 * Browsers only allow audio after a user gesture: call `resume()` from a
 * click or tap handler.
 */
export class TreeAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.zz = new Sfx(ZZ, () => ({ ctx: this.ensure(), out: this.master }), ZZ_LEVEL);
    this.song = new Music(() => ({ ctx: this.ensure(), out: this.master }), treeSong);
  }

  ensure() {
    if (this.ctx) return this.ctx;
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.6;
    this.master.connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return ctx;
  }

  resume() {
    this.ensure();
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  /** Gentle background tune (Tone.js); keeps playing between rounds, silenced by mute. */
  startMusic() {
    this.song.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.6, this.ctx.currentTime, 0.05);
  }

  tone(freq, { type = 'sine', at = 0, dur = 0.2, vol = 0.3, slideTo = null, attack = 0.005 } = {}) {
    if (this.muted) return;
    const ctx = this.ensure();
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  hiss({ at = 0, dur = 0.2, vol = 0.3, freq = 1500, q = 1, slideTo = null, type = 'bandpass' } = {}) {
    if (this.muted) return;
    const ctx = this.ensure();
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = dur > 0.9;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t);
    if (slideTo) filter.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t, Math.random() * 0.3);
    src.stop(t + dur + 0.05);
  }

  /** A bell-like strike: a few inharmonic partials. */
  chime(freq, at = 0, vol = 0.12) {
    this.tone(freq, { at, dur: 0.9, vol });
    this.tone(freq * 2.76, { at, dur: 0.4, vol: vol * 0.3 });
    this.tone(freq * 5.4, { at, dur: 0.2, vol: vol * 0.15 });
  }

  /** Paper rustle as the wrapping comes off. */
  unwrap() {
    for (let i = 0; i < 4; i++) this.hiss({ at: i * 0.07, dur: 0.09, vol: 0.18, freq: 2500 + Math.random() * 2000, q: 0.8 });
    this.tone(500, { at: 0.42, dur: 0.12, vol: 0.12, slideTo: 900 });
  }

  /** A decoration appears. */
  sparkle() {
    [1046, 1318, 1568, 2093].forEach((f, i) => this.chime(f, i * 0.06, 0.08));
  }

  /** The bomb's fuse fizzing before it pops. */
  fuse(seconds) {
    this.hiss({ dur: seconds, vol: 0.12, freq: 5000, q: 0.6 });
    this.tone(700, { dur: 0.18, vol: 0.1, type: 'triangle', slideTo: 500 }); // "uh-oh"
    this.tone(560, { at: 0.2, dur: 0.25, vol: 0.1, type: 'triangle', slideTo: 380 });
  }

  /** Cartoon boom: a soft thump and puff, then a comic slide-whistle down. */
  boom() {
    this.tone(120, { dur: 0.5, vol: 0.5, slideTo: 40 });
    this.hiss({ dur: 0.6, vol: 0.5, freq: 900, q: 0.4, slideTo: 200, type: 'lowpass' });
    this.tone(1400, { at: 0.15, dur: 0.55, vol: 0.06, slideTo: 300 });
    this.zz.play('crunch');
  }

  /** A present set down in the snow. */
  thud() {
    this.tone(110, { dur: 0.15, vol: 0.25, slideTo: 70 });
    this.hiss({ dur: 0.12, vol: 0.12, freq: 600, q: 0.6, type: 'lowpass' });
  }

  /** The snow gust that mixes the pile. */
  gust(seconds) {
    this.hiss({ dur: seconds, vol: 0.35, freq: 300, q: 0.8, slideTo: 1800 });
    this.hiss({ at: seconds * 0.4, dur: seconds * 0.7, vol: 0.2, freq: 1800, q: 1, slideTo: 400 });
    for (let i = 0; i < 6; i++) this.chime(2000 + Math.random() * 1500, 0.2 + Math.random() * seconds, 0.04);
  }

  /** Rising shimmer while the camera climbs the tree. */
  rise(seconds) {
    this.tone(220, { dur: seconds, vol: 0.08, type: 'triangle', slideTo: 660, attack: 0.5 });
    this.tone(330, { dur: seconds, vol: 0.05, type: 'sine', slideTo: 990, attack: 0.5 });
    for (let i = 0; i < 8; i++) this.chime(1046 + i * 150, (i / 8) * seconds, 0.04);
  }

  /** Dropped on the tree. */
  place() {
    this.chime(1568, 0, 0.1);
    this.tone(220, { dur: 0.08, vol: 0.12, type: 'triangle' });
    this.zz.play('spring', { volume: 0.7 });
  }

  /** Taken back off the tree. */
  remove() {
    this.tone(880, { dur: 0.15, vol: 0.1, type: 'triangle', slideTo: 440 });
  }

  select() {
    this.tone(1200, { dur: 0.05, vol: 0.06, type: 'square' });
  }

  /** Star fanfare, then sleigh-bell shimmer. */
  finish() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, { at: i * 0.13, dur: 0.5, vol: 0.12, type: 'triangle' }));
    this.tone(1046, { at: 0.55, dur: 1.3, vol: 0.12, type: 'triangle' });
    this.tone(1318, { at: 0.55, dur: 1.3, vol: 0.08, type: 'triangle' });
    for (let i = 0; i < 12; i++) this.hiss({ at: 0.5 + i * 0.09, dur: 0.07, vol: 0.12, freq: 7000, q: 3 });
    [2093, 2637, 3136].forEach((f, i) => this.chime(f, 0.7 + i * 0.12, 0.06));
  }

  firework() {
    this.hiss({ dur: 0.5, vol: 0.3, freq: 700, q: 0.5, type: 'lowpass' });
    for (let i = 0; i < 5; i++) this.hiss({ at: 0.1 + i * 0.07 + Math.random() * 0.05, dur: 0.05, vol: 0.1, freq: 5000 });
  }

  /** Out of hearts: a gentle "wah-wah", never harsh. */
  gameOver() {
    [392, 370, 349].forEach((f, i) => this.tone(f, { at: i * 0.35, dur: 0.32, vol: 0.14, type: 'triangle' }));
    this.tone(330, { at: 1.05, dur: 0.9, vol: 0.14, type: 'triangle', slideTo: 300 });
  }
}
