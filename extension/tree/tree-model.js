import * as THREE from '../vendor/three/three.module.js';
import { mergeGeometries, placed } from './geometry.js';

/**
 * The big tree: stacked, drooping cone tiers with a scalloped hem, branch
 * tufts along each hem (one InstancedMesh) for a fuller outline, a trunk
 * and a skirt. The tier meshes double as the surface decorations snap to.
 * Shape and colours come from a tree type in config.js.
 */
export class ChristmasTree {
  /** @param {{height, baseRadius, tiers, trunkHeight, hue, sat, light, snow, droop}} type */
  constructor(type) {
    this.type = type;
    this.group = new THREE.Group();
    this.surfaces = [];
    const { height, baseRadius, tiers, trunkHeight } = type;

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.65, trunkHeight + 0.8, 12),
      new THREE.MeshLambertMaterial({ color: 0x5a3a22 }),
    );
    trunk.position.y = (trunkHeight + 0.8) / 2;
    trunk.castShadow = true;
    this.group.add(trunk);

    const skirt = new THREE.Mesh(
      mergeGeometries([placed(new THREE.CylinderGeometry(baseRadius * 0.85, baseRadius * 0.95, 0.12, 40), { y: 0.06 })]),
      new THREE.MeshLambertMaterial({ color: 0xa3161c }),
    );
    const trim = new THREE.Mesh(
      new THREE.TorusGeometry(baseRadius * 0.9 + 0.05, 0.16, 8, 48).rotateX(Math.PI / 2),
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
    );
    trim.position.y = 0.12;
    skirt.receiveShadow = trim.receiveShadow = true;
    this.group.add(skirt, trim);

    const foliage = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
    const span = height - trunkHeight;
    const tierHeight = (span / tiers) * 1.9;
    const tufts = [];
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1);
      const radius = baseRadius * (1 - 0.8 * t);
      const h = tierHeight * (1 - 0.35 * t);
      const bottom = trunkHeight + (span - h) * t ** 0.92;
      const mesh = new THREE.Mesh(tierGeometry(radius, h, i, type), foliage);
      mesh.position.y = bottom + h / 2;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.surfaces.push(mesh);
      // Branch tips poking out of the hem, one every ~0.9 units.
      const n = Math.max(6, Math.round((radius * Math.PI * 2) / 0.9));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + i * 0.37;
        tufts.push({ a, r: radius * 1.02, y: bottom + h * 0.06, s: 0.5 + radius * 0.06 });
      }
    }
    this.group.add(tuftMesh(tufts, type));
    this.topY = height;
  }

  dispose() {
    this.group.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
  }
}

/** Seeded-by-position noise in -0.5..0.5, equal for vertices that share a position. */
function noiseAt(x, y, z) {
  const n = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return n - Math.floor(n) - 0.5;
}

function needleColor(c, type, shade, snowy) {
  c.setHSL(type.hue + shade * 0.04, type.sat, type.light + shade * 0.1);
  if (snowy) c.lerp(new THREE.Color(0xf4f8ff), snowy);
  return c;
}

/**
 * One tier: an open cone whose hem droops between branch tips, with
 * jittered vertices and varied greens so it reads as foliage, not plastic.
 */
function tierGeometry(radius, h, seed, type) {
  const radial = 40;
  const geo = new THREE.ConeGeometry(radius, h, radial, 5, true);
  const pos = geo.attributes.position;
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
    const noise = noiseAt(x, y, z);
    const out = 1 + down * (0.2 * tip ** 2 + noise * 0.1);
    const sag = down ** 3 * (1 - tip) * h * 0.18 * type.droop;
    if (down > 0.01) pos.setXYZ(i, x * out, y - sag + noise * 0.1 * down, z * out);
  }
  geo.computeVertexNormals();
  // Colour after shaping: snow settles where the surface faces up.
  const flat = geo.toNonIndexed();
  geo.dispose();
  flat.computeVertexNormals();
  const fp = flat.attributes.position;
  const normals = flat.attributes.normal;
  const colors = new Float32Array(fp.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < fp.count; i += 3) {
    // One colour per face for a crisp low-poly look.
    const y = (fp.getY(i) + fp.getY(i + 1) + fp.getY(i + 2)) / 3;
    const down = (h / 2 - y) / h;
    const shade = noiseAt(fp.getX(i), y, fp.getZ(i)) + down * 0.6;
    const up = (normals.getY(i) + normals.getY(i + 1) + normals.getY(i + 2)) / 3;
    // Cone faces all tilt up a little, so only the flattest get snow, in patches.
    const snowy = type.snow ? Math.max(0, Math.min(1, (up - 0.62) * 5 + noiseAt(y, fp.getX(i), 1) * 1.6)) * type.snow : 0;
    needleColor(c, type, shade, snowy);
    for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], (i + k) * 3);
  }
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return flat;
}

/** Instanced branch tips: small flattened cones leaning out and down. */
function tuftMesh(tufts, type) {
  const geo = placed(new THREE.ConeGeometry(0.35, 1.3, 6), { rx: Math.PI / 2, s: [1, 0.45, 1] });
  const mat = new THREE.MeshLambertMaterial({ flatShading: true });
  const mesh = new THREE.InstancedMesh(geo, mat, tufts.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const c = new THREE.Color();
  tufts.forEach((t, i) => {
    // Cone points along +Z after the rotation above; aim it outward.
    e.set(0.5, Math.PI / 2 - t.a, 0, 'YXZ');
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(Math.cos(t.a) * t.r, t.y, Math.sin(t.a) * t.r), q, new THREE.Vector3(t.s, t.s, t.s));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, needleColor(c, type, (i % 7) / 14, type.snow * ((i * 13) % 3 === 0 ? 0.7 : 0)));
  });
  mesh.castShadow = true;
  return mesh;
}
