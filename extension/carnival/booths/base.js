import * as THREE from '../../vendor/three/three.module.js';
import { clockFace } from '../textures.js';

/**
 * Shared pieces for booths.
 *
 * A booth owns a group of meshes on the stage and a list of `Target`s the
 * ball can hit. The game loop calls:
 *   update(dt, {frozen})  every frame (frozen = Freeze Clock active)
 *   hit(target, shot)     when the ball touches an active target; returns
 *                         {points, friendly?, label?, cls?} for scoring
 *   isCleared()           true ends the round early (Grand Finale)
 *   isFinal(target)       true if hitting it would finish the booth (slow-mo)
 */

export const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...extra });

export class Target {
  /**
   * @param {THREE.Object3D} object what moves with the target
   * @param {number} radius hit sphere radius (generous, for kids)
   * @param {object} [data] booth-specific fields
   */
  constructor(object, radius, data = {}) {
    this.object = object;
    this.radius = radius;
    this.offset = new THREE.Vector3();
    this.active = true;
    Object.assign(this, data);
  }

  center(out = new THREE.Vector3()) {
    return this.object.localToWorld(out.copy(this.offset));
  }
}

export class Booth {
  /**
   * @param {THREE.Group} stage
   * @param {{audio, addFx, float, freeze}} env game services
   */
  constructor(stage, env) {
    this.stage = stage;
    this.env = env;
    this.group = new THREE.Group();
    stage.add(this.group);
    this.targets = [];
    this.time = 0;
  }

  update() {}
  hit() { return { points: 0 }; }
  isCleared() { return false; }
  isFinal() { return false; }

  activeTargets() {
    return this.targets.filter((t) => t.active);
  }

  dispose() {
    this.stage.remove(this.group);
    this.group.traverse((o) => {
      o.geometry?.dispose();
      const m = o.material;
      if (Array.isArray(m)) m.forEach((x) => x.dispose());
      else m?.dispose();
    });
  }
}

/**
 * The Freeze Clock bonus: now and then a clock floats across the top of the
 * booth. Hitting it stops moving targets for a few seconds.
 */
export class FreezeClock {
  constructor(booth, { y = 3.4, every = [9, 14] } = {}) {
    this.booth = booth;
    this.y = y;
    this.every = every;
    this.wait = rand(...every) * 0.6;
    const g = new THREE.Group();
    const disk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.3, 0.08, 28),
      [mat(0x3aa0ff), mat(0xffffff, { map: clockFace(), emissive: 0x224466, emissiveIntensity: 0.3 }), mat(0x3aa0ff)],
    );
    disk.rotation.x = Math.PI / 2;
    g.add(disk);
    for (const s of [-1, 1]) {
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xffd23f, { metalness: 0.6 }));
      bell.position.set(s * 0.2, 0.3, 0);
      bell.rotation.z = -s * 0.5;
      g.add(bell);
    }
    g.visible = false;
    booth.group.add(g);
    this.mesh = g;
    this.target = new Target(g, 0.42, { kind: 'freeze' });
    this.target.active = false;
    booth.targets.push(this.target);
  }

  update(dt, frozen) {
    if (!this.target.active) {
      if (frozen) return;
      this.wait -= dt;
      if (this.wait <= 0) {
        this.dir = Math.random() < 0.5 ? 1 : -1;
        this.mesh.position.set(-this.dir * 3.6, this.y, 0.3);
        this.mesh.visible = true;
        this.target.active = true;
      }
      return;
    }
    this.mesh.position.x += this.dir * 0.9 * dt;
    this.mesh.position.y = this.y + Math.sin(this.mesh.position.x * 3) * 0.12;
    this.mesh.rotation.z = Math.sin(this.mesh.position.x * 6) * 0.25;
    if (Math.abs(this.mesh.position.x) > 3.7) this.hide();
  }

  hide() {
    this.target.active = false;
    this.mesh.visible = false;
    this.wait = rand(...this.every);
  }

  /** Call from the booth's hit() when the target is this clock. */
  onHit() {
    this.hide();
    this.booth.env.freeze();
    return { points: 5, label: '❄ Freeze!', cls: 'freeze' };
  }
}

export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const CANDY = [0xff4b5c, 0xffd23f, 0x4fd67a, 0x3aa0ff, 0x9b6bff, 0xff8fd1, 0xff9f1c];
export const ease = (t) => 1 - (1 - Math.min(Math.max(t, 0), 1)) ** 3;
