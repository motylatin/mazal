import * as THREE from '../../vendor/three/three.module.js';
import { POINTS } from '../levels.js';
import { numberDisk } from '../textures.js';
import { Booth, Target, ease, mat } from './base.js';

/** Eyes and antenna bulb brighter than white so the bloom picks them out (shared/glow.js). GUESS. */
const EYE_GLOW = 1.7;
/** Glow of the button to hit next: enough to stand out, low enough that its number stays readable. */
const LIT_BUTTON_GLOW = 0.3;

const BUTTONS = 5;
const ROUNDS = 3;
const COLORS = ['#ff4b5c', '#ff9f1c', '#4fd67a', '#3aa0ff', '#9b6bff'];
/** Button spots on the robot's chest, belly and hands (robot-local). */
const SPOTS = [
  [-0.5, 0.45], [0.5, 0.45], [0, 0], [-0.5, -0.45], [0.5, -0.45],
];

/**
 * Grand Finale: a giant clockwork robot. Its numbered buttons must be hit in
 * order (the next one glows). Each round shuffles the numbers; in the last
 * round the robot sways. A wrong button just makes a friendly boing.
 */
export class Robot extends Booth {
  constructor(stage, env) {
    super(stage, env);
    this.round = 0;
    this.next = 1;
    this.dance = 0;
    this.finished = false;
    this.build();
    this.layoutButtons();
  }

  build() {
    // Brushed rather than polished: a mirror-like chest threw the lamp's glare straight at the player.
    const tin = mat(0xc4d0de, { metalness: 0.3, roughness: 0.6 });
    const dark = mat(0x4a5670, { metalness: 0.6, roughness: 0.4 });
    const bot = new THREE.Group();
    bot.position.set(0, 0, -0.05);
    this.group.add(bot);
    this.bot = bot;

    const torso = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.7, 0.7), tin);
    torso.position.y = 2.25;
    torso.castShadow = true;
    const head = new THREE.Group();
    head.position.y = 3.5;
    const skull = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.75, 0.6), tin);
    const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7fffd4).multiplyScalar(EYE_GLOW) });
    this.eyes = [-0.25, 0.25].map((x) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), eyeMat);
      eye.position.set(x, 0.08, 0.3);
      head.add(eye);
      return eye;
    });
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.05), dark);
    mouth.position.set(0, -0.18, 0.31);
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.35), dark);
    antenna.position.y = 0.55;
    this.bulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff4b5c }));
    this.bulb.position.y = 0.75;
    head.add(skull, mouth, antenna, this.bulb);
    this.head = head;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.25, 12), dark);
    neck.position.y = 3.15;

    this.arms = [-1, 1].map((s) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(s * 1.15, 2.9, 0);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.1, 12), dark);
      arm.position.y = -0.55;
      const hand = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.06, 8, 16, Math.PI * 1.5), tin);
      hand.position.y = -1.15;
      shoulder.add(arm, hand);
      shoulder.rotation.z = s * 0.25;
      return shoulder;
    });
    const hips = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.3, 0.6), dark);
    hips.position.y = 1.25;
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.1, 0.5), tin);
      leg.position.set(s * 0.45, 0.6, 0);
      bot.add(leg);
    }
    // Wind-up key on the back, turning.
    this.key = new THREE.Group();
    this.key.position.set(0, 2.4, -0.45);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3), mat(0xffd23f, { metalness: 0.8 }));
    shaft.rotation.x = Math.PI / 2;
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.05, 8, 20), mat(0xffd23f, { metalness: 0.8 }));
      wing.position.set(s * 0.22, 0, -0.15);
      this.key.add(wing);
    }
    this.key.add(shaft);
    // Gears on the belly plate, for a clockwork look.
    this.gears = [[-0.75, 1.65, 0.16], [0.75, 1.65, 0.12]].map(([x, y, r]) => {
      const gear = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.05, 10), mat(0xffd23f, { metalness: 0.8 }));
      gear.rotation.x = Math.PI / 2;
      gear.position.set(x, y, 0.36);
      bot.add(gear);
      return gear;
    });
    bot.add(torso, head, neck, hips, this.key, ...this.arms);

    this.buttons = [];
    for (let i = 0; i < BUTTONS; i++) {
      const holder = new THREE.Group();
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.12, 28), [mat(0xdddddd), mat(0xffffff), mat(0xdddddd)]);
      // Tilt the cylinder to face the camera, spinning it first so the number reads upright.
      cap.rotation.set(Math.PI / 2, Math.PI / 2, 0);
      holder.add(cap);
      bot.add(holder);
      const b = { holder, cap, number: 0, pressed: 0, done: false };
      b.target = new Target(holder, 0.34, { button: b });
      this.targets.push(b.target);
      this.buttons.push(b);
    }
  }

  /** Assigns numbers 1..5 to spots: in order in round 1, shuffled later. */
  layoutButtons() {
    const numbers = [...Array(BUTTONS)].map((_, i) => i + 1);
    if (this.round > 0) numbers.sort(() => Math.random() - 0.5);
    this.buttons.forEach((b, i) => {
      b.number = numbers[i];
      b.done = false;
      b.pressed = 0;
      b.target.active = true;
      const [x, y] = SPOTS[i];
      b.holder.position.set(x, 2.25 + y, 0.38);
      this.paint(b);
    });
    this.next = 1;
    this.refreshGlow();
  }

  paint(b) {
    const color = COLORS[b.number - 1];
    const lit = !b.done && b.number === this.next;
    b.cap.material[1].map = numberDisk(b.number, b.done ? '#7f8c9a' : color, lit);
    b.cap.material[1].emissive?.set(lit ? 0xffee88 : 0x000000);
    b.cap.material[1].emissiveIntensity = lit ? LIT_BUTTON_GLOW : 0;
    b.cap.material[1].needsUpdate = true;
    b.cap.material[0].color.set(b.done ? '#7f8c9a' : color);
  }

  refreshGlow() {
    for (const b of this.buttons) this.paint(b);
  }

  update(dt, { frozen }) {
    this.time += dt;
    const t = this.time;
    this.key.rotation.z += dt * 2;
    for (const [i, g] of this.gears.entries()) g.rotation.y += dt * (i ? -3 : 3);
    this.bulb.material.color.setHSL((t * 0.3) % 1, 0.9, 0.6).multiplyScalar(EYE_GLOW);
    if (this.dance > 0) {
      this.dance -= dt;
      this.bot.rotation.y = Math.sin(t * 10) * 0.3;
      this.arms.forEach((a, i) => (a.rotation.z = (i ? -1 : 1) * (2.2 + Math.sin(t * 14) * 0.4)));
      this.bot.position.y = Math.abs(Math.sin(t * 10)) * 0.15;
      if (this.dance <= 0 && !this.finished) this.layoutButtons();
    } else {
      this.bot.rotation.y = 0;
      this.bot.position.y = 0;
      // The arms swing gently; in the last round the whole robot sways.
      this.arms.forEach((a, i) => (a.rotation.z = (i ? -1 : 1) * (0.25 + Math.sin(t * 2 + i) * 0.15)));
      if (!frozen && this.round === ROUNDS - 1) this.bot.position.x = Math.sin(t * 0.9) * 0.9;
    }
    this.head.rotation.z = Math.sin(t * 1.5) * 0.06;
    for (const b of this.buttons) {
      const lit = !b.done && b.number === this.next && this.dance <= 0;
      const pulse = lit ? 1 + Math.sin(t * 8) * 0.12 : 1;
      b.holder.scale.setScalar(pulse);
      b.pressed = Math.max(0, b.pressed - dt * 3);
      b.cap.position.z = -ease(b.pressed) * 0.08;
    }
  }

  isCleared() {
    return this.finished;
  }

  isFinal(target) {
    return this.round === ROUNDS - 1 && target.button?.number === BUTTONS && this.next === BUTTONS;
  }

  hit(target) {
    const b = target.button;
    b.pressed = 1;
    if (b.number !== this.next || this.dance > 0) {
      this.env.audio.boing();
      for (const e of this.eyes) e.scale.setScalar(1.4);
      setTimeout(() => this.eyes.forEach((e) => e.scale.setScalar(1)), 300);
      return { points: 0, label: `Find number ${this.next}!`, cls: 'hint' };
    }
    b.done = true;
    b.target.active = false;
    this.env.audio.beep(this.next);
    this.next += 1;
    this.refreshGlow();
    if (this.next > BUTTONS) {
      this.round += 1;
      this.dance = 1.8;
      this.env.audio.cheer();
      if (this.round >= ROUNDS) {
        this.finished = true;
        this.dance = 99;
        return { points: POINTS.button, label: '🤖 You beat the robot!', cls: 'gold' };
      }
      this.env.banner(this.round === ROUNDS - 1 ? 'Last round: he\'s dancing!' : `Round ${this.round + 1}: new order!`);
      return { points: POINTS.button, label: 'Round done!', cls: 'gold' };
    }
    return { points: POINTS.button };
  }
}

