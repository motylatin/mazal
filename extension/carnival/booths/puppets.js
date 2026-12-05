import * as THREE from '../../vendor/three/three.module.js';
import { POINTS } from '../levels.js';
import { face, stripes, wood } from '../textures.js';
import { Booth, FreezeClock, Target, ease, mat, pick, rand } from './base.js';

/** Slots puppets rise from: x, the ledge top they hide behind. */
const SLOTS = [
  { x: -2.8, ledge: 1.55 }, { x: -1.4, ledge: 1.55 }, { x: 0, ledge: 1.55 }, { x: 1.4, ledge: 1.55 }, { x: 2.8, ledge: 1.55 },
  { x: -1.9, ledge: 2.75 }, { x: 1.9, ledge: 2.75 },
];
// v12: 1.9 s hid too fast for Moty's kids; 2.6 s with a slower sink. GUESS.
const UP_SECONDS = 2.6;
/** Rise and sink durations; a slower sink gives a last chance to bop. */
const RISE_SECONDS = 0.25;
const SINK_SECONDS = 0.4;
const TEDDY_CHANCE = 0.25;
const SKINS = ['#ffd2b0', '#f1b48a', '#c98a5e', '#8d5a3b', '#b6f0c2', '#c6d8ff'];
const HATS = [['#ff4b5c', '#ffffff'], ['#3aa0ff', '#ffe066'], ['#9b6bff', '#ffffff'], ['#4fd67a', '#ffffff']];

/**
 * Puppet Theater: puppets pop up from behind the stage for a moment. Bop
 * them for points (they spin, squeak and pull a silly face). Teddy is a
 * friend: hitting him costs a few points and he says ouch, nothing worse.
 */
export class PuppetTheater extends Booth {
  constructor(stage, env) {
    super(stage, env);
    this.buildStage();
    this.slots = SLOTS.map((s) => ({ ...s, puppet: null }));
    this.spawnIn = 0.8;
    this.clock = new FreezeClock(this, { y: 3.75 });
  }

  buildStage() {
    const woodMat = mat(0xffffff, { map: wood('#9c5b2e') });
    const front = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.75, 0.2), woodMat);
    front.position.set(0, 1.55 - 0.375, 0.35);
    front.receiveShadow = true;
    this.group.add(front);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.08, 0.26), mat(0xffd23f, { metalness: 0.5 }));
    trim.position.set(0, 1.55, 0.35);
    this.group.add(trim);
    // Lower front panel down to the ground (hidden puppets live behind it).
    const lower = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.8, 0.2), mat(0x7a2a4a));
    lower.position.set(0, 0.4, 0.35);
    this.group.add(lower);
    for (const x of [-1.9, 1.9]) {
      const balcony = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 0.2), woodMat);
      balcony.position.set(x, 2.75 - 0.25, 0.25);
      this.group.add(balcony);
      const rim = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.06, 0.24), mat(0xffd23f, { metalness: 0.5 }));
      rim.position.set(x, 2.75, 0.25);
      this.group.add(rim);
      // The balcony's back box hides the puppet below its ledge.
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 0.5), mat(0x5a1e3a));
      box.position.set(x, 2.1, -0.05);
      this.group.add(box);
    }
    const curtainMat = mat(0xc4203a, { roughness: 0.8 });
    for (const s of [-1, 1]) {
      // Gathered curtain: a row of thin cylinders reads as folds.
      for (let i = 0; i < 6; i++) {
        const fold = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 3.4, 10), curtainMat);
        fold.position.set(s * (3.75 - i * 0.12), 2.2, 0.15 + (i % 2) * 0.05);
        this.group.add(fold);
      }
    }
    const pelmet = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.4, 0.2), mat(0xffffff, { map: stripes('#c4203a', '#ffd23f', 24) }));
    pelmet.position.set(0, 3.95, 0.3);
    this.group.add(pelmet);
  }

  makePuppet(teddy) {
    const root = new THREE.Group();
    const spin = new THREE.Group();
    root.add(spin);
    let headMat;
    if (teddy) {
      const fur = mat(0x9a6334, { roughness: 0.9 });
      headMat = [mat(0xffffff, { map: face('#9a6334', 'teddy'), roughness: 0.9 })];
      for (const s of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), fur);
        ear.position.set(s * 0.24, 0.27, 0);
        spin.add(ear);
      }
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), fur);
      body.scale.set(1, 1.1, 0.8);
      body.position.y = -0.48;
      spin.add(body);
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.03, 8, 16), mat(0xff4b5c));
      bow.position.set(0, -0.22, 0.2);
      spin.add(bow);
    } else {
      const skin = pick(SKINS);
      headMat = [mat(0xffffff, { map: face(skin, 'happy') }), mat(0xffffff, { map: face(skin, 'silly') })];
      const [a, b] = pick(HATS);
      const hat = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 16), mat(0xffffff, { map: stripes(a, b, 8) }));
      hat.position.y = 0.42;
      hat.rotation.z = rand(-0.25, 0.25);
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), mat(0xffffff));
      pom.position.set(0, 0.22, 0);
      hat.add(pom);
      const robe = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.7, 16), mat(new THREE.Color(a)));
      robe.position.y = -0.52;
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 8, 18), mat(0xffffff));
      collar.rotation.x = Math.PI / 2;
      collar.position.y = -0.2;
      spin.add(hat, robe, collar);
    }
    // Face texture is painted around the sphere's middle; rotate so it faces the camera.
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 18), headMat[0]);
    head.rotation.y = -Math.PI / 2;
    head.castShadow = true;
    spin.add(head);
    this.group.add(root);
    return { root, spin, head, headMat, teddy, t: 0, hitAt: null, ouch: 0 };
  }

  spawn() {
    const free = this.slots.filter((s) => !s.puppet);
    if (!free.length) return;
    const slot = pick(free);
    const p = this.makePuppet(Math.random() < TEDDY_CHANCE);
    p.slot = slot;
    p.root.position.set(slot.x, slot.ledge - 0.7, slot.ledge > 2 ? -0.05 : 0.15);
    p.target = new Target(p.root, 0.42, { puppet: p });
    p.target.offset.set(0, 0.0, 0);
    p.target.active = false;
    this.targets.push(p.target);
    slot.puppet = p;
    this.env.audio.beep(p.teddy ? -2 : 2);
  }

  remove(p) {
    p.slot.puppet = null;
    this.targets = this.targets.filter((t) => t !== p.target);
    this.group.remove(p.root);
    p.root.traverse((o) => o.geometry?.dispose());
  }

  update(dt, { frozen }) {
    this.time += dt;
    this.clock.update(dt, frozen);
    if (!frozen) {
      this.spawnIn -= dt;
      if (this.spawnIn <= 0) {
        this.spawn();
        this.spawnIn = rand(0.7, 1.3);
      }
    }
    for (const s of this.slots) {
      const p = s.puppet;
      if (!p) continue;
      if (!frozen || p.hitAt != null) p.t += dt;
      // Rise, stay up, sink. A bopped puppet sinks quickly after its spin.
      const up = p.hitAt != null
        ? 1 - ease((p.t - p.hitAt - 0.6) / 0.25)
        : Math.min(ease(p.t / RISE_SECONDS), 1 - ease((p.t - UP_SECONDS) / SINK_SECONDS));
      p.root.position.y = s.ledge - 0.7 + up * 0.95;
      p.target.active = p.hitAt == null && up > 0.5;
      if (p.hitAt != null && !p.teddy) {
        // Spin twice, fast then slowing.
        p.spin.rotation.y = ease((p.t - p.hitAt) / 0.6) * Math.PI * 4;
      } else if (p.teddy) {
        // Teddy waves hello; after a hit he wobbles and rubs his head.
        p.spin.rotation.z = p.hitAt != null ? Math.sin((p.t - p.hitAt) * 25) * 0.2 * (1 - (p.t - p.hitAt)) : Math.sin(p.t * 4) * 0.15;
      } else {
        p.spin.rotation.z = Math.sin(p.t * 6) * 0.08;
      }
      const done = p.hitAt != null ? p.t > p.hitAt + 0.9 : p.t > UP_SECONDS + SINK_SECONDS + 0.05;
      if (done) this.remove(p);
    }
  }

  hit(target) {
    if (target === this.clock.target) return this.clock.onHit();
    const p = target.puppet;
    p.hitAt = p.t;
    p.target.active = false;
    if (p.teddy) {
      this.env.audio.boing();
      return { points: POINTS.teddy, friendly: true, label: 'Ouch! Be nice to Teddy 🧸', cls: 'friendly' };
    }
    p.head.material = p.headMat[1];
    this.env.audio.squeak();
    return { points: POINTS.puppet };
  }
}
