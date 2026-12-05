/** Small pure music helpers shared by the game songs (no audio APIs, unit tested). */

/**
 * MIDI note for a scale degree (0 = tonic) in a major key; degrees past 6
 * wrap into higher octaves, negative ones into lower.
 */
export function degreeToMidi(degree, tonicMidi) {
  const scale = [0, 2, 4, 5, 7, 9, 11];
  const octave = Math.floor(degree / 7);
  return tonicMidi + scale[((degree % 7) + 7) % 7] + 12 * octave;
}
