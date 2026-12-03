// Builds synthetic 21-point hand landmarks for tests: an upright right hand
// in image coordinates (y grows downward), with each finger either extended
// or curled back toward the wrist.

const MCP_Y = 0.6;
const COLUMNS = { index: 0.44, middle: 0.48, ring: 0.52, pinky: 0.56 };
const BASE = { index: 5, middle: 9, ring: 13, pinky: 17 };

/**
 * @param {{thumb?:boolean, index?:boolean, middle?:boolean, ring?:boolean, pinky?:boolean,
 *   pinch?:boolean, middlePinch?:boolean, dx?:number, dy?:number}} shape
 */
export function fakeHand(shape = {}) {
  const { dx = 0, dy = 0 } = shape;
  const lm = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  lm[0] = { x: 0.5, y: 0.8, z: 0 };

  for (const [name, x] of Object.entries(COLUMNS)) {
    const b = BASE[name];
    const up = shape[name] ?? false;
    lm[b] = { x, y: MCP_Y, z: 0 };
    lm[b + 1] = { x, y: up ? 0.5 : 0.52, z: 0 };
    lm[b + 2] = { x, y: up ? 0.45 : 0.58, z: 0 };
    lm[b + 3] = { x, y: up ? 0.4 : 0.62, z: 0 };
  }

  lm[1] = { x: 0.45, y: 0.76, z: 0 };
  lm[2] = { x: 0.42, y: 0.72, z: 0 };
  lm[3] = { x: 0.39, y: 0.67, z: 0 };
  if (shape.pinch) {
    lm[4] = { x: lm[8].x + 0.01, y: lm[8].y + 0.01, z: 0 };
  } else if (shape.middlePinch) {
    lm[4] = { x: lm[12].x + 0.01, y: lm[12].y + 0.01, z: 0 };
  } else if (shape.thumb) {
    lm[4] = { x: 0.3, y: 0.6, z: 0 };
  } else {
    lm[4] = { x: 0.5, y: 0.6, z: 0 };
  }

  return lm.map((p) => ({ x: p.x + dx, y: p.y + dy, z: p.z }));
}

export const SHAPES = {
  point: { index: true },
  pinch: { index: true, pinch: true },
  middlePinch: { index: true, middle: true, middlePinch: true },
  two: { index: true, middle: true },
  palm: { thumb: true, index: true, middle: true, ring: true, pinky: true },
  fist: {},
};
