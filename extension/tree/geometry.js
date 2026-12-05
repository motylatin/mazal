import * as THREE from '../vendor/three/three.module.js';

/**
 * Merges geometries (each already transformed) into one non-indexed
 * geometry with position, normal and uv, so a multi-part model costs a
 * single draw call. three.js ships this in its examples folder, which the
 * extension does not vendor.
 */
export function mergeGeometries(parts) {
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  // Vertex colours are kept when every part has them (see `tint`).
  const names = ['position', 'normal', 'uv', ...(flat.every((g) => g.attributes.color) ? ['color'] : [])];
  const merged = new THREE.BufferGeometry();
  for (const name of names) {
    const size = name === 'uv' ? 2 : 3; // position, normal and color have 3
    const total = flat.reduce((n, g) => n + g.attributes.position.count, 0);
    const out = new Float32Array(total * size);
    let offset = 0;
    for (const g of flat) {
      const attr = g.attributes[name];
      if (attr) out.set(attr.array.subarray(0, attr.count * size), offset);
      offset += g.attributes.position.count * size;
    }
    merged.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
  for (const g of new Set([...parts, ...flat])) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

/** Paints a whole geometry one vertex colour, for merging multi-coloured models. */
export function tint(geo, hex) {
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/** Shorthand: a geometry moved / rotated / scaled in place. */
export function placed(geo, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = null } = {}) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    s == null ? new THREE.Vector3(1, 1, 1) : Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s),
  );
  return geo.applyMatrix4(m);
}

/** Draws on a fresh canvas and wraps it as a texture. */
export function canvasTexture(size, paint, { repeat = null } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  paint(c.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(...repeat);
  }
  return tex;
}

/**
 * A cache of shared geometries, materials and textures keyed by name, so
 * every decoration of a kind reuses the same GPU resources.
 */
export class ResourceKit {
  constructor() {
    this.items = new Map();
  }

  get(key, make) {
    if (!this.items.has(key)) this.items.set(key, make());
    return this.items.get(key);
  }
}
