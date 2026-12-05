import * as THREE from '../vendor/three/three.module.js';

/**
 * Builds the things that fly: glowing prisms to slice, mines to avoid, and
 * the two halves a sliced prism breaks into.
 */

const PRISM_COLORS = [0x37e2ff, 0xff4fd8, 0x9b6bff, 0x4dff9a, 0xffa53d];
const GOLD = 0xffd54a;

const SHAPES = [
  () => new THREE.IcosahedronGeometry(0.62, 0),
  () => new THREE.OctahedronGeometry(0.7, 0),
  () => new THREE.DodecahedronGeometry(0.62, 0),
  () => new THREE.TetrahedronGeometry(0.8, 0),
];

/** Soft round glow texture, drawn once and shared by every halo sprite. */
const glowTexture = (() => {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
})();

/**
 * The soft halo sprite behind each prism. Fainter since v15: the bloom glow
 * (shared/glow.js) now does most of the glowing, and a strong halo on top of
 * it made a flat blob instead of light around the gem's edges.
 */
const HALO_OPACITY = 0.4;

export function makeHalo(color, scale) {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: HALO_OPACITY,
    }),
  );
  sprite.scale.setScalar(scale);
  return sprite;
}

function gemMaterial(color) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.55,
    metalness: 0.35,
    roughness: 0.2,
    flatShading: true,
  });
}

/**
 * @param {{gold?: boolean}} opts
 * @returns {THREE.Group & {userData: object}}
 */
export function makePrism({ gold = false } = {}) {
  const color = gold ? GOLD : PRISM_COLORS[Math.floor(Math.random() * PRISM_COLORS.length)];
  const geometry = SHAPES[Math.floor(Math.random() * SHAPES.length)]().toNonIndexed();
  const mesh = new THREE.Mesh(geometry, gemMaterial(color));
  const group = new THREE.Group();
  group.add(makeHalo(color, gold ? 3.2 : 2.6), mesh);
  group.userData = { kind: gold ? 'gold' : 'prism', color, mesh, radius: 0.75 };
  return group;
}

export function makeMine() {
  const group = new THREE.Group();
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(0.5, 20, 14),
    new THREE.MeshStandardMaterial({ color: 0x15151c, metalness: 0.6, roughness: 0.35 }),
  );
  group.add(shell);
  const spikeGeo = new THREE.ConeGeometry(0.12, 0.42, 8);
  const spikeMat = new THREE.MeshStandardMaterial({ color: 0x2a2a35, metalness: 0.7, roughness: 0.3 });
  const dirs = [
    [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
    [0.7, 0.7, 0], [-0.7, 0.7, 0], [0.7, -0.7, 0], [-0.7, -0.7, 0],
  ];
  for (const [x, y, z] of dirs) {
    const spike = new THREE.Mesh(spikeGeo, spikeMat);
    const dir = new THREE.Vector3(x, y, z).normalize();
    spike.position.copy(dir).multiplyScalar(0.56);
    spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    group.add(spike);
  }
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xff2440 }),
  );
  core.position.z = 0.42;
  group.add(core, makeHalo(0xff2440, 2.4));
  group.userData = { kind: 'mine', core, radius: 0.7 };
  return group;
}

/**
 * Splits a non-indexed geometry into two along a plane through its centre,
 * assigning whole triangles by which side their centre falls on. Low-poly
 * shapes come out looking cleanly cracked, with no extra geometry work.
 *
 * @param {THREE.BufferGeometry} geometry non-indexed
 * @param {THREE.Vector3} normal plane normal in the geometry's local space
 * @returns {[THREE.BufferGeometry, THREE.BufferGeometry]}
 */
export function splitGeometry(geometry, normal) {
  const pos = geometry.getAttribute('position');
  const sides = [[], []];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    const centre = a.clone().add(b).add(c).divideScalar(3);
    sides[centre.dot(normal) >= 0 ? 0 : 1].push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  }
  return sides.map((verts) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.computeVertexNormals();
    return g;
  });
}

/**
 * Breaks a prism into two halves split along the swipe.
 * @param {THREE.Group} prism
 * @param {THREE.Vector3} cutNormalWorld unit vector across the swipe (world space)
 * @returns {THREE.Mesh[]} halves, already placed where the prism was
 */
export function shatterPrism(prism, cutNormalWorld) {
  const { mesh } = prism.userData;
  const local = cutNormalWorld.clone().applyQuaternion(mesh.getWorldQuaternion(new THREE.Quaternion()).invert());
  return splitGeometry(mesh.geometry, local).map((geometry, i) => {
    const half = new THREE.Mesh(geometry, mesh.material.clone());
    half.material.transparent = true;
    mesh.getWorldPosition(half.position);
    mesh.getWorldQuaternion(half.quaternion);
    half.userData.push = i === 0 ? 1 : -1;
    return half;
  });
}
