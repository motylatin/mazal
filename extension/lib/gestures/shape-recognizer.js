/**
 * Recognises shapes drawn in the air (circle, "<", ">") with a point-cloud
 * matcher in the style of the $P / $Q recognizers (Vatavu, Anthony and
 * Wobbrock, 2012 / 2018). Our own implementation of the published algorithm.
 *
 * A stroke is resampled to N evenly spaced points, scaled to a unit box and
 * centred, then greedily matched point-to-point against each template's
 * cloud. Because it compares clouds, not ordered paths, it does not matter
 * where a circle starts or which way it goes round, which suits a wobbly
 * hand in the air far better than a stroke-order matcher.
 *
 * Pure: no browser APIs, unit tested in Node.
 */

const N = 32;

/** @typedef {{x:number, y:number}} Pt */

/** Shapes the recognizer knows, as generator functions of a few control points. */
export const SHAPES = Object.freeze({
  circle: () => Array.from({ length: 64 }, (_, i) => {
    const a = (i / 63) * Math.PI * 2;
    return { x: Math.cos(a), y: Math.sin(a) };
  }),
  // "<" drawn from the top right, to the left point, to the bottom right (screen y down).
  left: () => polyline([{ x: 1, y: 0 }, { x: 0, y: 0.6 }, { x: 1, y: 1.2 }]),
  right: () => polyline([{ x: 0, y: 0 }, { x: 1, y: 0.6 }, { x: 0, y: 1.2 }]),
});

export class ShapeRecognizer {
  /** @param {string[]} [names] which SHAPES to recognise (all by default) */
  constructor(names = Object.keys(SHAPES)) {
    this.templates = names.map((name) => ({ name, cloud: normalize(SHAPES[name]()) }));
  }

  /**
   * @param {Pt[]} stroke raw points in drawing order
   * @returns {{name: string, score: number}|null} best match, score 0..1
   *   (1 = identical), or null for a stroke too short to judge
   */
  recognize(stroke) {
    if (stroke.length < 5) return null;
    const cloud = normalize(stroke);
    let best = null;
    for (const t of this.templates) {
      const d = cloudDistance(cloud, t.cloud);
      if (!best || d < best.d) best = { name: t.name, d };
    }
    // Map distance to a 0..1 score. A distance of MAX_D or more scores 0;
    // with N = 32 points in a unit box, good matches land around 0.3-0.8.
    const MAX_D = 3;
    return { name: best.name, score: Math.max(0, 1 - best.d / MAX_D) };
  }
}

/** Total length of a stroke. */
export function pathLength(pts) {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return len;
}

function polyline(corners) {
  const out = [];
  for (let i = 1; i < corners.length; i++) {
    const a = corners[i - 1];
    const b = corners[i];
    for (let k = 0; k < 16; k++) out.push({ x: a.x + ((b.x - a.x) * k) / 16, y: a.y + ((b.y - a.y) * k) / 16 });
  }
  out.push(corners.at(-1));
  return out;
}

/** Resample, scale uniformly into a unit box, centre on the origin. */
export function normalize(stroke) {
  const pts = resample(stroke, N);
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  // Uniform scale keeps proportions: a flat "<" must not look like a circle.
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) || 1;
  const cx = xs.reduce((a, b) => a + b, 0) / N;
  const cy = ys.reduce((a, b) => a + b, 0) / N;
  return pts.map((p) => ({ x: (p.x - cx) / size, y: (p.y - cy) / size }));
}

/** N points evenly spaced along the path (the standard $-family resampling). */
function resample(stroke, n) {
  const interval = pathLength(stroke) / (n - 1);
  if (interval === 0) return Array.from({ length: n }, () => ({ ...stroke[0] }));
  const pts = stroke.map((p) => ({ x: p.x, y: p.y }));
  const out = [{ ...pts[0] }];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (acc + d >= interval && d > 0) {
      const t = (interval - acc) / d;
      const q = { x: pts[i - 1].x + t * (pts[i].x - pts[i - 1].x), y: pts[i - 1].y + t * (pts[i].y - pts[i - 1].y) };
      out.push(q);
      pts.splice(i, 0, q); // q becomes the start of the next segment
      acc = 0;
    } else {
      acc += d;
    }
  }
  while (out.length < n) out.push({ ...pts.at(-1) });
  return out.slice(0, n);
}

/**
 * $P greedy cloud match: start the pairing from several points and in both
 * directions, keep the cheapest. Earlier pairs weigh more, as in $P.
 */
function cloudDistance(a, b) {
  const step = Math.floor(Math.sqrt(N));
  let min = Infinity;
  for (let start = 0; start < N; start += step) {
    min = Math.min(min, greedy(a, b, start), greedy(b, a, start));
  }
  return min;
}

function greedy(a, b, start) {
  const used = new Array(N).fill(false);
  let sum = 0;
  let i = start;
  do {
    let best = -1;
    let bestD = Infinity;
    for (let j = 0; j < N; j++) {
      if (used[j]) continue;
      const d = Math.hypot(a[i].x - b[j].x, a[i].y - b[j].y);
      if (d < bestD) {
        bestD = d;
        best = j;
      }
    }
    used[best] = true;
    const weight = 1 - ((i - start + N) % N) / N;
    sum += weight * bestD;
    i = (i + 1) % N;
  } while (i !== start);
  return sum;
}
