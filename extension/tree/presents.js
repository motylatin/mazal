import * as THREE from '../vendor/three/three.module.js';
import { mergeGeometries, placed } from './geometry.js';

const WRAPS = [0xe8304a, 0x2fae5a, 0x2f7ae5, 0xf2c14e, 0x9b4bd6, 0xffffff, 0xff8fd1, 0x17a2a2];
const RIBBONS = [0xf2c14e, 0xffffff, 0xe8304a, 0xc0c8d8];

const ease = (t) => 1 - (1 - t) ** 3;
const clamp01 = (t) => Math.min(1, Math.max(0, t));

/**
 * The pile of presents, drawn as four InstancedMeshes (box, box ribbon, lid,
 * lid ribbon + bow), so thirty presents cost four draw calls. Every present
 * looks the same from outside whether it holds a bomb or not: wrapping is
 * picked at random, never from its contents.
 */
export class PresentPile {
  constructor(scene, max) {
    this.scene = scene;
    this.max = max;
    const wrapMat = new THREE.MeshLambertMaterial();
    const ribbonMat = new THREE.MeshPhongMaterial({ shininess: 80 });
    this.base = new THREE.InstancedMesh(placed(new THREE.BoxGeometry(1, 0.8, 1), { y: 0.4 }), wrapMat, max);
    this.baseRibbon = new THREE.InstancedMesh(mergeGeometries([
      placed(new THREE.BoxGeometry(1.02, 0.81, 0.16), { y: 0.4 }),
      placed(new THREE.BoxGeometry(0.16, 0.81, 1.02), { y: 0.4 }),
    ]), ribbonMat, max);
    this.lid = new THREE.InstancedMesh(placed(new THREE.BoxGeometry(1.08, 0.2, 1.08), { y: 0.1 }), wrapMat, max);
    const loop = () => new THREE.TorusGeometry(0.16, 0.05, 8, 18);
    this.lidRibbon = new THREE.InstancedMesh(mergeGeometries([
      placed(new THREE.BoxGeometry(1.1, 0.21, 0.16), { y: 0.1 }),
      placed(new THREE.BoxGeometry(0.16, 0.21, 1.1), { y: 0.1 }),
      placed(loop(), { x: -0.14, y: 0.3, rz: 0.5, ry: 0.3 }),
      placed(loop(), { x: 0.14, y: 0.3, rz: -0.5, ry: -0.3 }),
      placed(new THREE.SphereGeometry(0.08, 10, 8), { y: 0.22 }),
    ]), ribbonMat, max);
    this.meshes = [this.base, this.baseRibbon, this.lid, this.lidRibbon];
    for (const m of this.meshes) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false; // flying lids leave the cached bounds
      scene.add(m);
    }
    this.items = [];
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.v = new THREE.Vector3();
    this.s = new THREE.Vector3();
    this.zero = new THREE.Matrix4().makeScale(0, 0, 0);
  }

  /** Lays out a fresh pile. @param {{x,z,size,turn}[]} layout */
  reset(layout) {
    const c = new THREE.Color();
    this.items = layout.map((p, i) => {
      this.base.setColorAt(i, c.set(WRAPS[Math.floor(Math.random() * WRAPS.length)]));
      this.lid.setColorAt(i, c);
      this.baseRibbon.setColorAt(i, c.set(RIBBONS[Math.floor(Math.random() * RIBBONS.length)]));
      this.lidRibbon.setColorAt(i, c);
      return { ...p, id: i, state: 'closed', t: 0, wobble: Math.random() * 6 };
    });
    for (const m of this.meshes) {
      m.count = this.items.length;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    for (const it of this.items) this.write(it);
    for (const m of this.meshes) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere(); // raycasting uses it, and it is cached
    }
  }

  /** Present id under a ray, or null. */
  pick(raycaster) {
    const hits = raycaster.intersectObjects([this.base, this.lid, this.lidRibbon], false);
    for (const h of hits) {
      const it = this.items[h.instanceId];
      if (it?.state === 'closed') return { id: it.id, distance: h.distance };
    }
    return null;
  }

  /** Top-centre of a present in world space. */
  topOf(id, out = new THREE.Vector3()) {
    const it = this.items[id];
    return out.set(it.x, 0.8 * it.size + 0.3, it.z);
  }

  /** Starts the opening animation; `onReveal` runs when the lid is off. */
  open(id, seconds, onReveal) {
    const it = this.items[id];
    if (!it || it.state !== 'closed') return false;
    Object.assign(it, { state: 'opening', t: 0, seconds, onReveal });
    return true;
  }

  update(dt, time) {
    for (const it of this.items) {
      if (it.state === 'gone') continue;
      if (it.state !== 'closed') {
        it.t += dt;
        if (it.state === 'opening' && it.t >= it.seconds) {
          it.state = 'open';
          it.onReveal?.();
        }
        if (it.state === 'open' && it.t > it.seconds + 0.9) it.state = 'gone';
      }
      this.write(it, time);
    }
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }

  /** Writes the instance matrices for one present at its animation phase. */
  write(it, time = 0) {
    const { m, q, v, s } = this;
    if (it.state === 'gone') {
      for (const mesh of this.meshes) mesh.setMatrixAt(it.id, this.zero);
      return;
    }
    const k = it.size;
    const p = it.seconds ? it.t / it.seconds : 0;
    // Wind-up: a quick squash and shake before the lid pops.
    let squash = 1;
    let shake = 0;
    if (it.state === 'opening') {
      squash = 1 - 0.15 * Math.sin(clamp01(p / 0.5) * Math.PI);
      shake = Math.sin(it.t * 60) * 0.06 * (1 - p);
    }
    // After the reveal the open box sinks away into the snow.
    const sink = it.state === 'open' ? ease(clamp01((it.t - it.seconds - 0.4) / 0.5)) : 0;
    q.setFromAxisAngle(v.set(0, 1, 0), it.turn).multiply(new THREE.Quaternion().setFromAxisAngle(v.set(0, 0, 1), shake));
    m.compose(v.set(it.x, 0, it.z), q, s.set(k * (1 - sink), k * squash * (1 - sink), k * (1 - sink)));
    this.base.setMatrixAt(it.id, m);
    this.baseRibbon.setMatrixAt(it.id, m);

    // Lid: sits on top; on reveal it flies up, tumbles and shrinks away.
    const fly = it.state === 'open' ? ease(clamp01((it.t - it.seconds) / 0.6)) : 0;
    const idle = it.state === 'closed' ? Math.max(0, Math.sin(time * 1.3 + it.wobble)) ** 12 * 0.08 : 0;
    const lidQ = q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(fly * 2.5, fly * 3, idle)));
    const lidScale = k * (1 - fly);
    m.compose(v.set(it.x, k * 0.8 * squash + fly * 3 + idle * 2, it.z), lidQ, s.set(lidScale, lidScale, lidScale));
    this.lid.setMatrixAt(it.id, m);
    this.lidRibbon.setMatrixAt(it.id, m);
  }
}

/**
 * A round, cartoon bomb with a fizzing fuse and a worried face: scary
 * enough to read as "bomb", friendly enough for kids.
 */
export function buildBomb() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), new THREE.MeshPhongMaterial({ color: 0x22232e, shininess: 90, specular: 0x8888aa }));
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.18, 12), new THREE.MeshPhongMaterial({ color: 0x55586a }));
  neck.position.y = 0.5;
  const fuse = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.55, 0), new THREE.Vector3(0.05, 0.8, 0), new THREE.Vector3(0.22, 0.85, 0)), 10, 0.035, 6),
    new THREE.MeshLambertMaterial({ color: 0xc9a46a }),
  );
  const spark = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 0), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
  spark.position.set(0.22, 0.86, 0);
  const eyeGeo = new THREE.SphereGeometry(0.09, 10, 8);
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
  for (const x of [-0.16, 0.16]) {
    const eye = new THREE.Mesh(eyeGeo, white);
    eye.position.set(x, 0.1, 0.44);
    eye.scale.set(1, 1.3, 0.5);
    const pupil = new THREE.Mesh(eyeGeo, pupilMat);
    pupil.scale.setScalar(0.45);
    pupil.position.set(x, 0.08, 0.5);
    g.add(eye, pupil);
  }
  const shine = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), white);
  shine.position.set(-0.22, 0.28, 0.35);
  shine.scale.set(1, 0.6, 0.4);
  g.add(body, neck, fuse, spark, shine);
  g.userData.spark = spark;
  return g;
}
