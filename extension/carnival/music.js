import { degreeToMidi } from '../shared/music-theory.js';

/**
 * Carnival Pop!'s fairground waltz for Tone.js (see shared/music.js): the
 * same oom-pah-pah tune as the plain WebAudio fallback in audio.js, played
 * on a reedy, slightly wobbly calliope lead over a soft drum bass.
 */

const BPM = 136;
const TONIC = 60; // C4
// Melody in scale degrees per beat (null = rest), 8 bars of 3 beats.
const MELODY = [
  7, 9, 11, 12, null, 12, 11, 9, 7, 4, null, 4,
  5, 7, 9, 11, null, 11, 9, 7, 5, 4, null, null,
  7, 9, 11, 12, null, 14, 12, 11, 9, 11, 12, 14,
  12, 11, 9, 7, 9, 11, 7, null, null, 7, null, null,
];
// Root degree per bar: C C G C  F F G C  C C G C  F G C C
const CHORDS = [0, 0, 4, 0, 3, 3, 4, 0, 0, 0, 4, 0, 3, 4, 0, 0];

export function carnivalSong(Tone, out) {
  const freq = (deg, octaveShift = 0) => Tone.Frequency(degreeToMidi(deg, TONIC) + 12 * octaveShift, 'midi').toFrequency();
  const reverb = new Tone.Reverb({ decay: 1.5, wet: 0.2 }).connect(out);
  const vibrato = new Tone.Vibrato(5.5, 0.06).connect(reverb);
  const lead = new Tone.Synth({
    oscillator: { type: 'pulse', width: 0.35 },
    envelope: { attack: 0.01, decay: 0.12, sustain: 0.45, release: 0.15 },
    volume: -6,
  }).connect(vibrato);
  const bass = new Tone.MembraneSynth({
    pitchDecay: 0.02, octaves: 1.5,
    envelope: { attack: 0.004, decay: 0.3, sustain: 0, release: 0.1 },
    volume: -2,
  }).connect(reverb);
  const chord = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'triangle' },
    envelope: { attack: 0.004, decay: 0.12, sustain: 0, release: 0.08 },
    volume: -12,
  }).connect(reverb);

  const steps = MELODY.map((_, i) => i);
  const seq = new Tone.Sequence((time, i) => {
    const root = CHORDS[Math.floor(i / 3) % CHORDS.length];
    if (MELODY[i] != null) lead.triggerAttackRelease(freq(MELODY[i]), '8n.', time);
    if (i % 3 === 0) bass.triggerAttackRelease(freq(root, -2), '8n', time);
    else chord.triggerAttackRelease([freq(root + 2, -1), freq(root + 4, -1)], '16n', time);
  }, steps, '4n');

  return {
    start() {
      const transport = Tone.getTransport();
      transport.bpm.value = BPM;
      transport.timeSignature = 3;
      seq.start(0);
    },
    dispose() {
      for (const node of [seq, lead, bass, chord, vibrato, reverb]) node.dispose();
    },
  };
}
