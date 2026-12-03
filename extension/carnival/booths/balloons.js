import * as THREE from '../../vendor/three/three.module.js';
import { POINTS } from '../levels.js';
import { Booth, CANDY, FreezeClock, Target, mat, pick, rand } from './base.js';

const COLS = 6;
const ROWS = [1.5, 2.3, 3.1];
const STAR_CHANCE = 0.12;

/**
 * Balloon Wall: rows of balloons bob and drift in front of a pegboard.
 * Popped balloons burst into confetti and float back up a few seconds later.
 * Gold "star" balloons are worth more.
 */
export class BalloonWall extends Booth {
  constructor(stage, env) {
    super(stage, env);
    const board = new THREE.Mesh(new THREE.BoxGeometry(7.4, 3.0, 0.08), mat(0xf3e2c4));
    board.position.set(0, 2.3, -0.42);
    board.receiveShadow = true;
    this.group.add(board);
    const pegMat = mat(0xb08a5a);
    for (let x = -3.4; x <= 3.4; x += 0.4) {
      for (let y = 0.95; y <= 3.7; y += 0.4) {
        const peg = new THREE.Mesh(new THREE.CircleGeometry(0.03, 8), pegMat);
        peg.position.set(x, y, -0.37);
        this.group.add(peg);
      }
    }
    this.balloons = [];
    ROWS.forEach((y, r) => {
      for (let i = 0; i < COLS; i++) {
        const x = -2.75 + i * 1.1 + (r % 2 ? 0.3 : -0.1);
        this.balloons.push(this.makeBalloon(x, y));
      }
    });
    this.clock = new FreezeClock(this, { y: 3.75 });
  }

  makeBalloon(x, y) {
    const holder = new THREE.Group();
    holder.position.set(x, y, 0);
    const color = pick(CANDY);
    const skin = new THREE.MeshPhysicalMaterial({ color, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.2 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 18), skin);
    body.scale.set(1, 1.2, 1);
    body.castShadow = true;
    const knot = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.08, 10), skin);
    knot.position.y = -0.34;
    const stringGeo = new THREE.BufferGeometry().setFromPoints([0, 1, 2, 3, 4, 5].map((i) => new THREE.Vector3(Math.sin(i) * 0.03, -0.36 - i * 0.09, 0)));
    const string = new THREE.Line(stringGeo, new THREE.LineBasicMaterial({ color: 0xffffff }));
    const shine = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
    shine.position.set(-0.09, 0.14, 0.2);
    holder.add(body, knot, string, shine);
    this.group.add(holder);
    const b = { holder, skin, color, home: new THREE.Vector3(x, y, 0), phase: rand(0, 6), respawn: 0, grow: 1, star: false };
    b.target = new Target(holder, 0.36, { balloon: b });
    this.targets.push(b.target);
    this.setStar(b, Math.random() < STAR_CHANCE);
    return b;
  }

  setStar(b, star) {
    b.star = star;
    b.skin.color.set(star ? 0xffd23f : b.color);
    b.skin.emissive.set(star ? 0x553300 : 0x000000);
  }

  update(dt, { frozen }) {
    if (!frozen) this.time += dt;
    this.clock.update(dt, frozen);
    for (const b of this.balloons) {
      const t = this.time + b.phase;
      b.holder.position.set(
        b.home.x + Math.sin(t * 0.55) * 0.28,
        b.home.y + Math.sin(t * 1.9) * 0.09,
        b.home.z + Math.sin(t * 0.8) * 0.08,
      );
      b.holder.rotation.z = Math.sin(t * 1.3) * 0.12;
      if (b.respawn > 0) {
        b.respawn -= dt;
        if (b.respawn <= 0) {
          b.color = pick(CANDY);
          this.setStar(b, Math.random() < STAR_CHANCE);
          b.holder.visible = true;
          b.grow = 0;
          b.target.active = true;
        }
      }
      if (b.grow < 1) {
        b.grow = Math.min(1, b.grow + dt * 3);
        // Inflates with a little overshoot.
        b.holder.scale.setScalar(0.01 + b.grow + Math.sin(b.grow * Math.PI) * 0.2);
      }
    }
  }

  hit(target) {
    if (target === this.clock.target) return this.clock.onHit();
    const b = target.balloon;
    b.target.active = false;
    b.holder.visible = false;
    b.respawn = rand(2.5, 4);
    this.env.audio.pop();
    const at = target.center();
    this.env.confetti(at, b.star ? [0xffd23f, 0xffffff, 0xffb347] : [b.skin.color.getHex(), 0xffffff, pick(CANDY)]);
    return b.star ? { points: POINTS.starBalloon, label: '⭐ Star balloon!', cls: 'gold' } : { points: POINTS.balloon };
  }
}
