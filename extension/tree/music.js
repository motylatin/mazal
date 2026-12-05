import { degreeToMidi } from '../shared/music-theory.js';

/**
 * Town Square Tree's background tune for Tone.js (see shared/music.js): an
 * original slow music-box waltz in D, glassy FM bells in a big soft reverb
 * over a quiet low pad, kept gentle so it never competes with the sounds.
 */

const BPM = 84;
const TONIC = 62; // D4
// 16 bars of 3 beats, scale degrees (null = rest).
const MELODY = [
  4, null, 2, 3, 2, 1, 0, null, null, 2, null, null,
  5, null, 4, 3, 4, 5, 4, null, null, null, null, null,
  4, null, 5, 6, 5, 4, 3, null, 1, 2, null, null,
  4, 3, 2, 1, 2, 3, 0, null, null, null, null, null,
];
// Root degree per bar (D, G, A, Bm ...).
const CHORDS = [0, 3, 0, 4, 3, 0, 4, 4, 0, 3, 1, 4, 3, 4, 0, 0];

export function treeSong(Tone, out) {
  const freq = (deg, octaveShift = 0) => Tone.Frequency(degreeToMidi(deg, TONIC) + 12 * octaveShift, 'midi').toFrequency();
  const reverb = new Tone.Reverb({ decay: 3.5, wet: 0.4 }).connect(out);
  const bell = new Tone.PolySynth(Tone.FMSynth, {
    harmonicity: 5.01,
    modulationIndex: 6,
    envelope: { attack: 0.002, decay: 1.4, sustain: 0, release: 1.2 },
    modulationEnvelope: { attack: 0.002, decay: 0.25, sustain: 0, release: 0.2 },
    volume: -12,
  }).connect(reverb);
  const pad = new Tone.Synth({
    oscillator: { type: 'sine' },
    envelope: { attack: 0.4, decay: 0.5, sustain: 0.6, release: 1.5 },
    volume: -18,
  }).connect(reverb);

  const steps = MELODY.map((_, i) => i);
  const seq = new Tone.Sequence((time, i) => {
    if (MELODY[i] != null) bell.triggerAttackRelease(freq(MELODY[i], 1), '2n', time);
    if (i % 3 === 0) pad.triggerAttackRelease(freq(CHORDS[Math.floor(i / 3) % CHORDS.length], -1), '2n.', time);
  }, steps, '4n');

  return {
    start() {
      const transport = Tone.getTransport();
      transport.bpm.value = BPM;
      transport.timeSignature = 3;
      seq.start(0);
    },
    dispose() {
      for (const node of [seq, bell, pad, reverb]) node.dispose();
    },
  };
}
