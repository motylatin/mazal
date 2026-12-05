import * as THREE from '../vendor/three/three.module.js';

/**
 * The big fir: stacked, drooping cone tiers with a scalloped hem. The tier
 * meshes double as the surface decorations snap to.
 */
export class ChristmasTree {
  /** @param {{height:number, baseRadius:number, tiers:number, trunkHeight:number}} cfg */
  constructor(cfg) {
    this.group = new THREE.Group();
    this.surfaces = [];
    const { height, baseRadius, tiers, trunkHeight } = cfg;

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.6, trunkHeight + 0.6, 12),
      new THREE.MeshLambertMaterial({ color: 0x5a3a22 }),
    );
    trunk.position.y = (trunkHeight + 0.6) / 2;
    this.group.add(trunk);

    const foliage = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
    const span = height - trunkHeight;
    const tierHeight = (span / tiers) * 1.9;
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1);
      const radius = baseRadius * (1 - 0.8 * t);
      const h = tierHeight * (1 - 0.35 * t);
      const bottom = trunkHeight + (span - h) * (i / (tiers - 1)) ** 0.92;
      const mesh = new THREE.Mesh(tierGeometry(radius, h, i), foliage);
      mesh.position.y = bottom + h / 2;
      this.group.add(mesh);
      this.surfaces.push(mesh);
    }
    this.topY = height;
  }
}

/**
 * One tier: an open cone whose hem droops between branch tips, with
 * jittered vertices and varied greens so it reads as foliage, not plastic.
 */
function tierGeometry(radius, h, seed) {
  const radial = 40;
  const geo = new THREE.ConeGeometry(radius, h, radial, 5, true);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const down = (h / 2 - y) / h; // 0 at the tip, 1 at the hem
    const angle = Math.atan2(z, x) + seed;
    // Branch tips every 1/10 turn stick out; the hem sags between them.
    const tip = Math.abs(Math.cos(angle * 5));
    // Noise from the position (not a running random) so the cone's seam
    // vertices, which share a position, move together and leave no crack.
    const n = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
    const noise = n - Math.floor(n) - 0.5;
    const out = 1 + down * (0.2 * tip ** 2 + noise * 0.1);
    const sag = down ** 3 * (1 - tip) * h * 0.18;
    if (down > 0.01) pos.setXYZ(i, x * out, y - sag + noise * 0.1 * down, z * out);
    c.setHSL(0.36 + (rnd() - 0.5) * 0.03, 0.55, 0.16 + 0.1 * down * tip + rnd() * 0.05);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}
