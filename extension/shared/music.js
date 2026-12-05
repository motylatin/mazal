import '../vendor/tone/Tone.js';

/**
 * Looping background music made with Tone.js, played through a game's own
 * AudioContext and music gain node, so the game's mute switch and volume
 * apply. The vendored UMD build of Tone.js sets `self.Tone` when imported.
 *
 * A song is a function `(Tone, out) => {start(), dispose()}` that builds its
 * instruments, wires them into `out` and schedules its notes on Tone's
 * transport; songs live with their game (carnival/music.js, tree/music.js).
 */
export class Music {
  /**
   * @param {() => {ctx: AudioContext, out: AudioNode}} output
   * @param {(Tone: object, out: AudioNode) => {start(): void, dispose(): void}} song
   */
  constructor(output, song) {
    this.output = output;
    this.song = song;
    this.playing = null;
  }

  /** @returns {boolean} false when Tone.js could not load (the caller can fall back) */
  static available() {
    return typeof self.Tone?.Transport !== 'undefined' || typeof self.Tone?.getTransport === 'function';
  }

  start() {
    if (this.playing || !Music.available()) return;
    const Tone = self.Tone;
    const { ctx, out } = this.output();
    // Tone must schedule on the game's own context so its music reaches `out`.
    if (Tone.getContext().rawContext !== ctx) Tone.setContext(ctx);
    this.playing = this.song(Tone, out);
    this.playing.start();
    Tone.getTransport().start('+0.05');
  }

  stop() {
    if (!this.playing) return;
    const transport = self.Tone.getTransport();
    transport.stop();
    transport.cancel();
    this.playing.dispose();
    this.playing = null;
  }
}
