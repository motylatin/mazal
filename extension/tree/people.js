import * as THREE from '../vendor/three/three.module.js';
import { mergeGeometries, placed, tint } from './geometry.js';

/**
 * Low-poly townspeople. Each person is five meshes (body, head, two arms,
 * two legs share one geometry) with vertex colours and one shared material,
 * so a dozen of them stay cheap. Thieves wear a striped jumper, an eye mask
 * and a flat cap, and carry a swag bag: a cartoon "burglar", nothing scary.
 */

const SKIN = [0xf1c7a5, 0xd9a07a, 0xa86f4c, 0x7a4a30, 0xffdcc0];
const COATS = [0xc4302b, 0x2f6fb5, 0x2e8b57, 0x8e4bb0, 0xe0a030, 0x2a9d8f, 0xd94f8a];
const HATS = [0xffffff, 0xf2c14e, 0xe8304a, 0x2fae5a, 0x2f7ae5];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

const material = new THREE.MeshLambertMaterial({ vertexColors: true });

/** Random look for a neighbour. */
export function neighborLook() {
  const coat = pick(COATS);
  return { thief: false, skin: pick(SKIN), coat, hat: pick(HATS.filter((h) => h !== coat)), scarf: pick(HATS), trousers: 0x3a3a4a, height: 1.05 + Math.random() * 0.2 };
}

export function thiefLook() {
  return { thief: true, skin: pick(SKIN), coat: 0x26262e, hat: 0x26262e, scarf: 0x111111, trousers: 0x1d1d24, height: 1.1 };
}

function bodyGeometry(look) {
  const parts = [];
  if (look.thief) {
    // Striped jumper: alternating rings.
    for (let i = 0; i < 6; i++) {
      const r0 = 0.36 - i * 0.012;
      parts.push(tint(placed(new THREE.CylinderGeometry(r0 - 0.012, r0, 0.16, 12), { y: 0.68 + i * 0.16 }), i % 2 ? 0xffffff : 0x1d1d24));
    }
    // Swag bag on the back.
    parts.push(tint(placed(new THREE.SphereGeometry(0.34, 10, 8), { y: 1.25, z: -0.42, s: [1, 1.1, 0.8] }), 0x9b7a4a));
    parts.push(tint(placed(new THREE.CylinderGeometry(0.06, 0.12, 0.16, 8), { y: 1.62, z: -0.42 }), 0x7a5a32));
  } else {
    parts.push(tint(placed(new THREE.CylinderGeometry(0.3, 0.44, 1.0, 12), { y: 1.1 }), look.coat));
    // Buttons and the scarf.
    for (const y of [0.95, 1.15, 1.35]) parts.push(tint(placed(new THREE.SphereGeometry(0.035, 6, 4), { y, z: 0.37 - (y - 0.95) * 0.17 }), 0xf2e6c8));
    parts.push(tint(placed(new THREE.TorusGeometry(0.24, 0.08, 6, 14), { y: 1.6, rx: Math.PI / 2 }), look.scarf));
    parts.push(tint(placed(new THREE.BoxGeometry(0.14, 0.4, 0.06), { x: 0.12, y: 1.4, z: 0.27, rx: -0.2 }), look.scarf));
  }
  return mergeGeometries(parts);
}

function headGeometry(look) {
  const parts = [
    tint(new THREE.SphereGeometry(0.27, 14, 10), look.skin),
    tint(placed(new THREE.SphereGeometry(0.05, 6, 4), { y: -0.02, z: 0.27 }), look.thief ? look.skin : 0xff9a8a),
  ];
  if (look.thief) {
    parts.push(tint(placed(new THREE.BoxGeometry(0.5, 0.12, 0.1), { y: 0.06, z: 0.21 }), 0x111111));
    for (const x of [-0.09, 0.09]) parts.push(tint(placed(new THREE.SphereGeometry(0.035, 6, 4), { x, y: 0.06, z: 0.27 }), 0xffffff));
    parts.push(tint(placed(new THREE.CylinderGeometry(0.29, 0.29, 0.12, 14), { y: 0.2 }), look.hat));
    parts.push(tint(placed(new THREE.BoxGeometry(0.36, 0.04, 0.2), { y: 0.15, z: 0.27 }), look.hat));
    // Stubble-dark grin.
    parts.push(tint(placed(new THREE.BoxGeometry(0.14, 0.03, 0.03), { y: -0.12, z: 0.25 }), 0x5a3020));
  } else {
    for (const x of [-0.09, 0.09]) parts.push(tint(placed(new THREE.SphereGeometry(0.035, 6, 4), { x, y: 0.06, z: 0.25 }), 0x1a1a1a));
    for (const x of [-0.16, 0.16]) parts.push(tint(placed(new THREE.SphereGeometry(0.05, 6, 4), { x, y: -0.06, z: 0.21, s: [1, 0.7, 0.5] }), 0xff9a9a));
    parts.push(tint(placed(new THREE.SphereGeometry(0.29, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), { y: 0.04 }), look.hat));
    parts.push(tint(placed(new THREE.TorusGeometry(0.27, 0.05, 6, 16), { y: 0.06, rx: Math.PI / 2 }), 0xffffff));
    parts.push(tint(placed(new THREE.SphereGeometry(0.09, 8, 6), { y: 0.36 }), 0xffffff));
  }
  return mergeGeometries(parts);
}

const limb = (len, r, color, end, endColor) => mergeGeometries([
  tint(placed(new THREE.CylinderGeometry(r, r * 0.9, len, 8), { y: -len / 2 }), color),
  tint(placed(end, { y: -len - 0.02 }), endColor),
]);

/**
 * One person with a little action queue: walk, pause, crouch, look around.
 * Actions run in order; `update(dt)` animates the walk cycle and poses.
 */
export class Person {
  constructor(scene, look) {
    this.scene = scene;
    this.look = look;
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.root.scale.setScalar(look.height);
    const torso = new THREE.Mesh(bodyGeometry(look), material);
    this.head = new THREE.Mesh(headGeometry(look), material);
    this.head.position.y = 1.9;
    const arm = limb(0.62, 0.08, look.coat, new THREE.SphereGeometry(0.09, 8, 6), look.thief ? 0x111111 : look.hat);
    const leg = limb(0.52, 0.1, look.trousers, placed(new THREE.BoxGeometry(0.18, 0.14, 0.32), { z: 0.06 }), 0x2a1a12);
    this.arms = [-1, 1].map((side) => {
      const a = new THREE.Mesh(arm, material);
      a.position.set(side * 0.42, 1.52, 0);
      return a;
    });
    this.legs = [-1, 1].map((side) => {
      const l = new THREE.Mesh(leg, material);
      l.position.set(side * 0.15, 0.62, 0);
      return l;
    });
    this.body.add(torso, this.head, ...this.arms);
    this.root.add(...this.legs);
    for (const m of [torso, this.head, ...this.arms, ...this.legs]) m.castShadow = true;
    this.carried = null;
    this.queue = [];
    this.phase = Math.random() * 6;
    this.time = 0;
    scene.add(this.root);
  }

  get busy() {
    return this.queue.length > 0;
  }

  setPosition(x, z) {
    this.root.position.set(x, 0, z);
    return this;
  }

  /** Holds an object in front with both arms. */
  carry(obj) {
    this.carried = obj;
    obj.position.set(0, 0.9, 0.5);
    // Carried boxes are held at a size the arms can manage.
    obj.scale.multiplyScalar(0.7 / this.look.height);
    this.body.add(obj);
    return this;
  }

  drop() {
    if (this.carried) this.body.remove(this.carried);
    this.carried = null;
  }

  /** @param {'walk'|'sneak'|'run'} gait */
  walkTo(x, z, speed, gait = 'walk') {
    this.queue.push({ type: 'walk', x, z, speed, gait });
    return this;
  }

  /** @param {'idle'|'crouch'|'look'|'wave'} pose */
  wait(seconds, pose = 'idle', then = null) {
    this.queue.push({ type: 'wait', seconds, pose, then, t: 0 });
    return this;
  }

  then(fn) {
    this.queue.push({ type: 'call', fn });
    return this;
  }

  dispose() {
    this.scene.remove(this.root);
    for (const m of [this.body.children[0], this.head, this.arms[0], this.legs[0]]) m.geometry.dispose();
  }

  update(dt) {
    this.time += dt;
    const a = this.queue[0];
    let gait = null;
    let pose = 'idle';
    if (a?.type === 'call') {
      this.queue.shift();
      a.fn(this);
    } else if (a?.type === 'walk') {
      const p = this.root.position;
      const dx = a.x - p.x;
      const dz = a.z - p.z;
      const dist = Math.hypot(dx, dz);
      const step = a.speed * dt;
      if (dist <= step) {
        p.set(a.x, 0, a.z);
        this.queue.shift();
      } else {
        p.x += (dx / dist) * step;
        p.z += (dz / dist) * step;
        // Turn smoothly towards where they are going.
        const want = Math.atan2(dx, dz);
        const diff = ((want - this.root.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        this.root.rotation.y += diff * Math.min(1, dt * 10);
        gait = a.gait;
        this.phase += step * (a.gait === 'sneak' ? 2.2 : 3);
      }
    } else if (a?.type === 'wait') {
      a.t += dt;
      pose = a.pose;
      if (a.t >= a.seconds) {
        this.queue.shift();
        a.then?.(this);
      }
    }
    this.pose(gait, pose);
  }

  pose(gait, pose) {
    const s = Math.sin(this.phase);
    const swing = gait ? (gait === 'run' ? 1 : gait === 'sneak' ? 0.9 : 0.6) : 0;
    this.legs[0].rotation.x = s * swing;
    this.legs[1].rotation.x = -s * swing;
    let lean = gait === 'sneak' ? 0.35 : gait === 'run' ? 0.2 : 0;
    let lower = gait ? Math.abs(Math.cos(this.phase)) * 0.06 : 0;
    let headTurn = 0;
    if (gait === 'sneak') headTurn = Math.sin(this.time * 3) * 0.6;
    if (pose === 'crouch') {
      lean = 0.7;
      lower = -0.2;
    }
    if (pose === 'look') headTurn = Math.sin(this.time * 6) * 0.9;
    this.body.rotation.x = lean;
    this.body.position.y = lower;
    this.head.rotation.y = headTurn;
    if (this.carried) {
      for (const arm of this.arms) arm.rotation.x = -1.2;
    } else if (pose === 'wave') {
      this.arms[0].rotation.x = s * swing * 0.8;
      this.arms[1].rotation.set(0, 0, 2.6 + Math.sin(this.time * 10) * 0.4);
    } else if (gait === 'sneak') {
      // Tiptoe arms: held up like little paws.
      for (const arm of this.arms) arm.rotation.set(-1.4, 0, 0);
    } else {
      this.arms[0].rotation.set(-s * swing * 0.8, 0, 0);
      this.arms[1].rotation.set(s * swing * 0.8, 0, 0);
      if (pose === 'crouch') for (const arm of this.arms) arm.rotation.x = -0.9;
    }
  }
}

/**
 * Townspeople strolling round the square during play, now and then
 * stopping to admire the tree or wave.
 */
export class Strollers {
  constructor(scene, count, { inner = 12, outer = 18 } = {}) {
    this.ring = { inner, outer };
    this.people = Array.from({ length: count }, () => {
      const a = Math.random() * Math.PI * 2;
      const r = inner + Math.random() * (outer - inner);
      return new Person(scene, neighborLook()).setPosition(Math.cos(a) * r, Math.sin(a) * r);
    });
  }

  update(dt) {
    for (const p of this.people) {
      if (!p.busy) this.plan(p);
      p.update(dt);
    }
  }

  /** Next leg of a stroll: a short arc round the square, then maybe a pause. */
  plan(p) {
    const { x, z } = p.root.position;
    const a = Math.atan2(z, x) + (Math.random() < 0.5 ? -1 : 1) * (0.3 + Math.random() * 0.6);
    const r = this.ring.inner + Math.random() * (this.ring.outer - this.ring.inner);
    p.walkTo(Math.cos(a) * r, Math.sin(a) * r, 1.2 + Math.random() * 0.6);
    if (Math.random() < 0.4) {
      p.then((q) => q.root.lookAt(0, 0, 0)).wait(1.5 + Math.random() * 2, Math.random() < 0.3 ? 'wave' : 'idle');
    }
  }
}
