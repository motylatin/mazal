/**
 * Turns one frame of MediaPipe hand landmarks into a hand pose.
 *
 * Stateless, so it can be unit tested with hand-written landmark sets.
 * Pinches are decided by PinchDetector from the measurements here.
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
  PINCH: 'pinch',     // thumb tip touching index tip: click
  PINCH_MIDDLE: 'pinch-middle', // thumb tip touching middle tip: open link in new tab
  TWO: 'two',         // index + middle up, ring + pinky down: scroll mode
  PALM: 'palm',       // all five fingers spread: pause / resume
  FIST: 'fist',       // all fingers curled: no action, but must not be mistaken for a pinch
  PEN: 'pen',         // index + pinky up (🤟 / 🤘): draw an air shape while held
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
export function measureHand(lm, world = null) {
  const wrist = lm[LM.WRIST];
  // Pinch gaps are measured on MediaPipe's world landmarks when available:
  // real 3D positions in metres, so a gap reads the same whether the palm
  // faces the camera or is turned side-on. Image landmarks have only a rough
  // depth, so turning the hand used to change the gap by a lot.
  const p = world?.length === 21 ? world : lm;
  const pSize = dist(p[LM.WRIST], p[LM.MIDDLE_MCP]) || 1e-6;
  // "Out": the fingertip is not folded back into the palm (as in a fist).
  // Looser than `reach`: a natural pinch curls the index a little.
  const out = (mcp, tip) => dist(p[LM.WRIST], p[tip]) > dist(p[LM.WRIST], p[mcp]) * 0.9;

  const extended = {};
  for (const [name, pip, tip] of FINGERS) {
    extended[name] = dist(wrist, lm[tip]) > dist(wrist, lm[pip]) * 1.1;
  }
  // The thumb bends sideways, so judge it by how far its tip sits from the
  // pinky knuckle (the far side of the palm) compared with its own base.
  extended.thumb =
    dist(lm[LM.THUMB_TIP], lm[LM.PINKY_MCP]) > dist(lm[LM.THUMB_MCP], lm[LM.PINKY_MCP]) * 1.2;

  // "Reaches out": the fingertip is farther from the wrist than its knuckle.
  // A real pinch happens out in front of the palm; a curled finger whose tip
  // merely lies next to a tucked thumb (pointing, near-fist) does not.
  const reaches = (mcp, tip) => dist(wrist, lm[tip]) > dist(wrist, lm[mcp]);

  return {
    extended,
    reach: { index: reaches(LM.INDEX_MCP, LM.INDEX_TIP), middle: reaches(LM.MIDDLE_MCP, LM.MIDDLE_TIP) },
    pinchRatio: dist(p[LM.THUMB_TIP], p[LM.INDEX_TIP]) / pSize,
    middlePinchRatio: dist(p[LM.THUMB_TIP], p[LM.MIDDLE_TIP]) / pSize,
    indexOut: out(LM.INDEX_MCP, LM.INDEX_TIP),
    // GUESS: the cursor follows the index knuckle, not the fingertip. The
    // knuckle barely moves while the fingers close into a pinch, so the
    // cursor stays on the link being clicked.
    anchor: { x: lm[LM.INDEX_MCP].x, y: lm[LM.INDEX_MCP].y },
  };
}

/**
 * The hand's shape, ignoring pinches (PinchDetector handles those).
 * @returns {string} FIST, PALM, TWO, PEN, POINT or NONE
 */
export function classifyShape(m) {
  const { index, middle, ring, pinky, thumb } = m.extended;
  if (!index && !middle && !ring && !pinky && !thumb) return Pose.FIST;
  if (index && middle && ring && pinky && thumb) return Pose.PALM;
  if (index && middle && !ring && !pinky) return Pose.TWO;
  if (index && !middle && !ring && pinky) return Pose.PEN;
  if (index && !middle && !ring && !pinky) return Pose.POINT;
  return Pose.NONE;
}

/**
 * MediaPipe Gesture Recognizer's built-in labels that match one of our
 * shapes. Its other labels (Thumb_Up, ILoveYou, None, ...) have no shape here.
 */
export const MODEL_SHAPES = Object.freeze({
  Closed_Fist: Pose.FIST,
  Open_Palm: Pose.PALM,
  Victory: Pose.TWO,
  Pointing_Up: Pose.POINT,
  ILoveYou: Pose.PEN,
});

/**
 * Combines the hand-written shape rules with the trained classifier's label.
 *
 * The rules judge each finger on its own and break down when fingers hide
 * each other (a palm turned side-on, a loose fist); the classifier looks at
 * the whole hand and copes better there. So a confident label that maps to
 * one of our shapes wins. A weak label, or one we have no shape for, leaves
 * the rules in charge: the classifier answering 'None' must not block a pose
 * the rules recognise.
 *
 * @param {string} ruleShape from classifyShape
 * @param {{name: string, score: number}|null} label classifier's top label
 * @param {number} minScore labels below this score are ignored
 * @returns {string} a Pose
 */
export function fuseShape(ruleShape, label, minScore) {
  const modelShape = label && label.score >= minScore ? MODEL_SHAPES[label.name] : undefined;
  return modelShape ?? ruleShape;
}

/** True when at least three long fingers are straight: the flat hand used for the slice. */
export function isOpenHand(m) {
  const { index, middle, ring, pinky } = m.extended;
  return [index, middle, ring, pinky].filter(Boolean).length >= 3;
}
