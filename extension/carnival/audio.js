import { Music } from '../shared/music.js';
import { Sfx } from '../shared/sfx.js';
import { carnivalSong } from './music.js';

/**
 * ZzFX layers (see shared/sfx.js) that add bite to some synth sounds:
 * volume, randomness, frequency, attack, sustain, release, shape, ...
 * GUESS, not yet tried by ear on real speakers.
 */
const ZZ = {
  /** Short noise crackle: the rubber snapping when a balloon pops. */
  pop: [0.9, 0.1, 300, , 0.01, 0.08, 4, 0, , , , , , 1.2, , 0.3],
  /** Low drum thump under hits on wood. */
  thump: [1, 0.1, 129, 0.01, , 0.15, , , , , , , , 5],
};
/** ZzFX sounds peak at full scale; this sits them level with the synth. */
const ZZ_LEVEL = 0.3;

/**
 * Every sound in Carnival Pop! is synthesised with WebAudio, so the game ships
 * no audio files. The browser only allows audio after a user gesture, so call
 * `resume()` from a click / pinch handler.
 */
export class CarnivalAudio {
  constructor() {
    this.zz = new Sfx(ZZ, () => ({ ctx: this.ensure(), out: this.sfx }), ZZ_LEVEL);
    /** Tone.js version of the waltz; the plain scheduler below is the fallback. */
    this.song = new Music(() => ({ ctx: this.ensure(), out: this.music }), carnivalSong);
    this.ctx = null;
    this.muted = false;
    this.musicOn = false;
    this.nextNote = 0;
    this.step = 0;
    this.timer = null;
  }

  ensure() {
    if (this.ctx) return this.ctx;
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.7;
    this.master.connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = 0.8;
    this.sfx.connect(this.master);
    this.music = ctx.createGain();
    this.music.gain.value = 0.16;
    this.music.connect(this.master);
    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return ctx;
  }

  resume() {
    this.ensure();
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.7, this.ctx.currentTime, 0.05);
  }

  // ---------- building blocks ----------

  tone(freq, { type = 'sine', at = 0, dur = 0.2, vol = 0.3, slideTo = null, out = this.sfx, attack = 0.005 } = {}) {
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
    osc.connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  hiss({ at = 0, dur = 0.2, vol = 0.3, freq = 1500, q = 1, slideTo = null, type = 'bandpass' } = {}) {
    const ctx = this.ensure();
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t);
    if (slideTo) filter.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(gain).connect(this.sfx);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  // ---------- sound effects ----------

  whoosh(power = 0.6) {
    this.hiss({ dur: 0.35, vol: 0.25 + 0.2 * power, freq: 400, slideTo: 2400, q: 2 });
  }

  /** Tin can: a few inharmonic partials, like struck metal. */
  clang() {
    const base = 520 + Math.random() * 120;
    for (const [ratio, vol] of [[1, 0.2], [2.76, 0.12], [5.4, 0.07], [8.9, 0.04]]) {
      this.tone(base * ratio, { type: 'triangle', dur: 0.5 / Math.sqrt(ratio), vol });
    }
    this.hiss({ dur: 0.08, vol: 0.2, freq: 3000 });
  }

  /** Wooden duck knock. */
  knock() {
    this.tone(320, { type: 'sine', dur: 0.12, vol: 0.4, slideTo: 180 });
    this.hiss({ dur: 0.05, vol: 0.25, freq: 900, q: 3 });
    this.zz.play('thump', { volume: 0.8 });
  }

  pop() {
    this.hiss({ dur: 0.12, vol: 0.6, freq: 2500, q: 0.7, type: 'highpass' });
    this.tone(900, { type: 'sine', dur: 0.08, vol: 0.25, slideTo: 300 });
    this.zz.play('pop');
  }

  squeak() {
    this.tone(900, { type: 'square', dur: 0.09, vol: 0.08, slideTo: 1800 });
    this.tone(1800, { type: 'square', at: 0.09, dur: 0.12, vol: 0.08, slideTo: 1100 });
  }

  /** Friendly "oops" for Teddy or a wrong robot button. Never harsh. */
  boing() {
    this.tone(260, { type: 'sine', dur: 0.4, vol: 0.3, slideTo: 140 });
    this.tone(520, { type: 'triangle', at: 0.05, dur: 0.3, vol: 0.08, slideTo: 300 });
  }

  bell() {
    for (const [f, at] of [[1318, 0], [1760, 0.08]]) {
      this.tone(f, { at, dur: 0.9, vol: 0.18 });
      this.tone(f * 2.76, { at, dur: 0.4, vol: 0.05 });
    }
  }

  /** Rising chime for a bonus. */
  sparkle() {
    [1046, 1318, 1568, 2093].forEach((f, i) => this.tone(f, { at: i * 0.06, dur: 0.35, vol: 0.12, type: 'triangle' }));
  }

  freeze() {
    [2093, 1760, 1568, 1318, 1046].forEach((f, i) => this.tone(f, { at: i * 0.05, dur: 0.5, vol: 0.1 }));
    this.hiss({ dur: 0.8, vol: 0.12, freq: 6000, q: 0.5 });
  }

  beep(n = 0) {
    this.tone(660 + n * 110, { type: 'square', dur: 0.12, vol: 0.08 });
  }

  cheer() {
    // A crowd swell (filtered noise) plus a fanfare.
    this.hiss({ dur: 1.6, vol: 0.18, freq: 1200, q: 0.4, slideTo: 2000 });
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, { at: i * 0.12, dur: 0.5, vol: 0.14, type: 'triangle' }));
    this.tone(1046, { at: 0.5, dur: 1, vol: 0.12, type: 'triangle' });
  }

  firework() {
    this.tone(300, { type: 'sine', dur: 0.5, vol: 0.06, slideTo: 1200 });
    this.hiss({ at: 0.45, dur: 0.6, vol: 0.35, freq: 800, q: 0.5, type: 'lowpass' });
    for (let i = 0; i < 6; i++) this.hiss({ at: 0.6 + i * 0.07 + Math.random() * 0.05, dur: 0.05, vol: 0.12, freq: 5000 });
  }

  // ---------- music ----------

  /**
   * A cheerful oom-pah-pah waltz in C, scheduled a little ahead with a timer
   * (the usual WebAudio look-ahead pattern) so it stays in time.
   */
  startMusic() {
    if (this.musicOn) return;
    const ctx = this.ensure();
    this.musicOn = true;
    if (Music.available()) {
      this.song.start();
      return;
    }
    this.nextNote = ctx.currentTime + 0.1;
    this.step = 0;
    this.timer = setInterval(() => this.schedule(), 50);
  }

  stopMusic() {
    this.musicOn = false;
    this.song.stop();
    clearInterval(this.timer);
  }

  schedule() {
    const beat = 0.22; // seconds per beat (~136 bpm, 3/4)
    // Melody in scale degrees per beat (null = rest), 8 bars of 3 beats.
    const melody = [
      7, 9, 11, 12, null, 12, 11, 9, 7, 4, null, 4,
      5, 7, 9, 11, null, 11, 9, 7, 5, 4, null, null,
      7, 9, 11, 12, null, 14, 12, 11, 9, 11, 12, 14,
      12, 11, 9, 7, 9, 11, 7, null, null, 7, null, null,
    ];
    // Root degree per bar: C C G C  F F G C  C C G C  F G C C
    const chords = [0, 0, 4, 0, 3, 3, 4, 0, 0, 0, 4, 0, 3, 4, 0, 0];
    const scale = [0, 2, 4, 5, 7, 9, 11];
    const freq = (deg, octave) => {
      const o = Math.floor(deg / 7);
      const semis = scale[((deg % 7) + 7) % 7] + 12 * (o + octave);
      return 261.63 * 2 ** (semis / 12);
    };
    while (this.nextNote < this.ctx.currentTime + 0.2) {
      const at = this.nextNote - this.ctx.currentTime;
      const i = this.step % melody.length;
      const bar = Math.floor(i / 3);
      const inBar = i % 3;
      const root = chords[bar];
      if (melody[i] != null) this.tone(freq(melody[i], 0), { at, dur: beat * 0.9, vol: 0.5, type: 'triangle', out: this.music });
      if (inBar === 0) this.tone(freq(root, -2), { at, dur: beat * 0.9, vol: 0.7, type: 'sine', out: this.music });
      else for (const d of [2, 4]) this.tone(freq(root + d, -1), { at, dur: beat * 0.5, vol: 0.18, type: 'square', out: this.music });
      this.nextNote += beat;
      this.step += 1;
    }
  }
}
