import * as THREE from '../../vendor/three/three.module.js';
import { POINTS } from '../levels.js';
import { wood } from '../textures.js';
import { Booth, FreezeClock, Target, mat, rand } from './base.js';

const HALF_SPAN = 3.75; // ducks wrap around behind the booth's side walls
const RAILS = [
  { y: 1.25, speed: 0.75, count: 4 },
  { y: 2.05, speed: -1.0, count: 3 },
  { y: 2.85, speed: 1.3, count: 3 },
];
const GOLDEN_CHANCE = 0.08;

/**
 * Duck Pond: wooden ducks glide left and right on three water rails.
 * Hit ducks flip back and pop up again a moment later. Now and then a duck
 * comes back golden (worth extra). A Freeze Clock floats by sometimes.
 */
export class DuckPond extends Booth {
  constructor(stage, env) {
    super(stage, env);
    this.ducks = [];
    this.goldMat = mat(0xffd23f, { metalness: 0.9, roughness: 0.25, emissive: 0x664400, emissiveIntensity: 0.5 });
    this.yellowMat = mat(0xffe14d);
    const waveMat = mat(0x2d8fe0, { roughness: 0.3 });
    const railMat = mat(0xffffff, { map: wood('#a86b38') });
    RAILS.forEach((rail) => {
      const water = new THREE.Mesh(new THREE.BoxGeometry(HALF_SPAN * 2 + 0.4, 0.22, 0.12), waveMat);
      water.position.set(0, rail.y + 0.02, 0.28);
      this.group.add(water);
      // Wave crests along the top of the water strip.
      for (let x = -HALF_SPAN; x <= HALF_SPAN; x += 0.32) {
        const crest = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), waveMat);
        crest.position.set(x, rail.y + 0.12, 0.28);
        crest.scale.set(1.4, 0.8, 0.6);
        this.group.add(crest);
      }
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(HALF_SPAN * 2 + 0.4, 0.06, 0.5), railMat);
      shelf.position.set(0, rail.y - 0.1, 0.05);
      this.group.add(shelf);
      for (let i = 0; i < rail.count; i++) {
        const duck = this.makeDuck(Math.sign(rail.speed));
        const spacing = (HALF_SPAN * 2) / rail.count;
        duck.pivot.position.set(-HALF_SPAN + i * spacing + rand(0, 0.4), rail.y - 0.07, 0.05);
        this.group.add(duck.pivot);
        duck.rail = rail;
        duck.target = new Target(duck.pivot, 0.36, { duck });
        duck.target.offset.set(0, 0.3, 0);
        this.targets.push(duck.target);
        this.ducks.push(duck);
      }
    });
    this.clock = new FreezeClock(this, { y: 3.55 });
  }

  /** Cartoon duck on a pivot at its base, so it can flip backwards. */
  makeDuck(facing) {
    const pivot = new THREE.Group();
    const body = new THREE.Group();
    pivot.add(body);
    const m = this.yellowMat;
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 14), m);
    torso.scale.set(1.35, 0.9, 0.8);
    torso.position.y = 0.2;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 12), m);
    head.position.set(0.17, 0.46, 0);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 12), mat(0xff8c1a));
    beak.rotation.z = -Math.PI / 2;
    beak.position.set(0.34, 0.44, 0);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 10), m);
    tail.rotation.z = Math.PI / 2 + 0.6;
    tail.position.set(-0.3, 0.3, 0);
    const eyeMat = mat(0x111111);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), eyeMat);
    eye.position.set(0.24, 0.5, 0.1);
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), m);
    wing.scale.set(1.3, 0.7, 0.4);
    wing.position.set(-0.02, 0.24, 0.16);
    for (const part of [torso, head, beak, tail, eye, wing]) {
      part.castShadow = true;
      body.add(part);
    }
    body.scale.x = facing;
    return { pivot, body, parts: [torso, head, tail, wing], flip: 0, down: 0, golden: false };
  }

  setGolden(duck, golden) {
    duck.golden = golden;
    for (const p of duck.parts) p.material = golden ? this.goldMat : this.yellowMat;
  }

  update(dt, { frozen }) {
    this.time += dt;
    this.clock.update(dt, frozen);
    for (const d of this.ducks) {
      if (!frozen) {
        d.pivot.position.x += d.rail.speed * dt;
        if (d.pivot.position.x > HALF_SPAN) d.pivot.position.x -= HALF_SPAN * 2;
        if (d.pivot.position.x < -HALF_SPAN) d.pivot.position.x += HALF_SPAN * 2;
        // A little paddling bob.
        d.body.position.y = Math.abs(Math.sin(this.time * 5 + d.pivot.position.x)) * 0.03;
      }
      if (d.down > 0) {
        d.flip = Math.min(1, d.flip + dt * 5);
        d.down -= dt;
        if (d.down <= 0) {
          if (Math.random() < GOLDEN_CHANCE * 2.5) this.setGolden(d, true);
          d.target.active = true;
        }
      } else if (d.flip > 0) {
        d.flip = Math.max(0, d.flip - dt * 4);
      }
      d.pivot.rotation.x = -d.flip * (Math.PI / 2);
    }
    if (this.time > 1 && !this.ducks.some((d) => d.golden) && Math.random() < GOLDEN_CHANCE * dt) {
      const d = this.ducks.find((x) => x.target.active);
      if (d) this.setGolden(d, true);
    }
  }

  hit(target) {
    if (target === this.clock.target) return this.clock.onHit();
    const d = target.duck;
    d.down = 2.2;
    d.target.active = false;
    this.env.audio.knock();
    if (d.golden) {
      this.setGolden(d, false);
      this.env.audio.sparkle();
      this.env.sparkle(target.center());
      return { points: POINTS.goldenDuck, label: '✨ Golden Duck!', cls: 'gold' };
    }
    return { points: POINTS.duck };
  }
}
