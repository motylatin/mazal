/**
 * Turns one frame of MediaPipe hand landmarks into a hand pose.
 *
 * Stateless except for the pinch hysteresis flag the caller passes in, so it
 * can be unit tested with hand-written landmark sets.
 *
 * Landmark indices follow MediaPipe's 21-point hand model:
 * https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker
 */

export const LM = Object.freeze({
  WRIST: 0,
  THUMB_MCP: 2, THUMB_IP: 3, THUMB_TIP: 4,
  INDEX_MCP: 5, INDEX_PIP: 6, INDEX_TIP: 8,
  MIDDLE_MCP: 9, MIDDLE_PIP: 10, MIDDLE_TIP: 12,
  RING_MCP: 13, RING_PIP: 14, RING_TIP: 16,
  PINKY_MCP: 17, PINKY_PIP: 18, PINKY_TIP: 20,
});

/** Poses the gesture engine reacts to. */
export const Pose = Object.freeze({
  NONE: 'none',       // hand visible but no recognised shape: just moves the cursor
  POINT: 'point',     // index finger up: moves the cursor
  PINCH: 'pinch',     // thumb tip touching index tip: click / open in new tab
  TWO: 'two',         // index + middle up, ring + pinky down: scroll mode
  PALM: 'palm',       // all five fingers spread: pause / resume
  FIST: 'fist',       // all fingers curled: close tab
});

const FINGERS = [
  ['index', LM.INDEX_PIP, LM.INDEX_TIP],
  ['middle', LM.MIDDLE_PIP, LM.MIDDLE_TIP],
  ['ring', LM.RING_PIP, LM.RING_TIP],
  ['pinky', LM.PINKY_PIP, LM.PINKY_TIP],
];

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
}

/**
 * Measures which fingers are extended and how closed the pinch is.
 *
 * "Extended" compares distances from the wrist instead of y coordinates, so
 * it works whatever way the hand is rotated: a straight finger's tip is
 * farther from the wrist than its middle joint, a curled one's is not.
 *
 * @param {Array<{x:number,y:number,z?:number}>} lm 21 normalized landmarks
 */
export function measureHand(lm) {
  const wrist = lm[LM.WRIST];
  const handSize = dist(wrist, lm[LM.MIDDLE_MCP]) || 1e-6;

  const extended = {};
  for (const [name, pip, tip] of FINGERS) {
    extended[name] = dist(wrist, lm[tip]) > dist(wrist, lm[pip]) * 1.1;
  }
  // The thumb bends sideways, so judge it by how far its tip sits from the
  // pinky knuckle (the far side of the palm) compared with its own base.
  extended.thumb =
    dist(lm[LM.THUMB_TIP], lm[LM.PINKY_MCP]) > dist(lm[LM.THUMB_MCP], lm[LM.PINKY_MCP]) * 1.2;

  return {
    extended,
    pinchRatio: dist(lm[LM.THUMB_TIP], lm[LM.INDEX_TIP]) / handSize,
    // GUESS: the cursor follows the index knuckle, not the fingertip. The
    // knuckle barely moves while the fingers close into a pinch, so the
    // cursor stays on the link being clicked.
    anchor: { x: lm[LM.INDEX_MCP].x, y: lm[LM.INDEX_MCP].y },
  };
}

/**
 * @param {ReturnType<typeof measureHand>} m
 * @param {{pinchOn:number, pinchOff:number}} thresholds
 * @param {boolean} wasPinching whether the previous stable pose was a pinch
 * @returns {string} one of Pose
 */
export function classifyPose(m, { pinchOn, pinchOff }, wasPinching) {
  const { index, middle, ring, pinky, thumb } = m.extended;
  const curled = [index, middle, ring, pinky].filter((e) => !e).length;

  // Fist first: in a fist the thumb rests near the index finger, which can
  // look like a pinch. Requiring all four fingers curled avoids eating real
  // pinches, which usually leave the middle/ring/pinky at least partly open.
  if (curled === 4 && !thumb) return Pose.FIST;

  const pinchLimit = wasPinching ? pinchOff : pinchOn;
  if (m.pinchRatio < pinchLimit) return Pose.PINCH;

  if (index && middle && ring && pinky && thumb) return Pose.PALM;
  if (index && middle && !ring && !pinky) return Pose.TWO;
  if (index && !middle && !ring && !pinky) return Pose.POINT;
  return Pose.NONE;
}
