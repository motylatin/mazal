import * as THREE from '../../vendor/three/three.module.js';
import { POINTS } from '../levels.js';
import { canLabel, wood } from '../textures.js';
import { Booth, CANDY, Target, mat, rand } from './base.js';
import { CanWorld } from './can-physics.js';

const R = 0.17; // can radius (big, for small kids)
const H = 0.36;
const SHELF_Y = 1.3;
const SHELF_HALF_W = 2.6;
const SHELF_HALF_D = 0.4;
const GRAVITY = 9.8;
/** Back wall and side walls the cans bounce off (booth-local, matches the booth's walls). */
const BACK_Z = -0.45;
/** The backdrop itself, for the physics world (cans are solid there, so no clamping gap). */
const BACKDROP_Z = -0.6;
const SIDE_X = 3.7;

/** Rows from the bottom up, as can counts; towers are centred at the x values. */
const LAYOUTS = [
  [{ x: 0, rows: [3, 2, 1] }],
  [{ x: -1.25, rows: [3, 2, 1] }, { x: 1.25, rows: [2, 1] }],
  [{ x: 0, rows: [4, 3, 2, 1] }],
  [{ x: -1.5, rows: [2, 1] }, { x: 0, rows: [3, 2, 1] }, { x: 1.5, rows: [2, 1] }],
];

/**
 * Can Tower: knock pyramids of tin cans off a shelf. When a can is hit, every
 * can resting on it falls too (and scores), so aiming low pays off. Falling
 * cans tumble with real rigid-body physics (CanWorld, Rapier) when it is
 * available, else with a small hand-rolled step: gravity, bounces off the
 * shelf and the ground, and spin. When a tower is cleared a new one appears.
 */
export class CanTower extends Booth {
  constructor(stage, env) {
    super(stage, env);
    /** Rapier, or null to use the simple tumble (see shared/physics.js). */
    this.physics = env.physics ?? null;
    this.canWorld = null;
    this.layout = 0;
    this.cans = [];
    this.restackIn = 0;
    this.buildShelf();
    this.stack();
  }

  buildShelf() {
    const top = new THREE.Mesh(new THREE.BoxGeometry(SHELF_HALF_W * 2, 0.12, SHELF_HALF_D * 2), mat(0xffffff, { map: wood('#b8753c') }));
    top.position.set(0, SHELF_Y - 0.06, 0);
    top.receiveShadow = true;
    top.castShadow = true;
    this.group.add(top);
    const legMat = mat(0x7a4a24);
    for (const x of [-2.3, 2.3]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, SHELF_Y, 0.14), legMat);
      leg.position.set(x, SHELF_Y / 2, 0);
      this.group.add(leg);
    }
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(SHELF_HALF_W * 2, 0.5, 0.04), mat(0xff4b5c));
    skirt.position.set(0, SHELF_Y - 0.37, SHELF_HALF_D);
    this.group.add(skirt);
  }

  makeCan() {
    const color = CANDY[Math.floor(Math.random() * CANDY.length)];
    const metal = mat(0xc9ced6, { metalness: 0.8, roughness: 0.3 });
    const label = mat(0xffffff, { map: canLabel(`#${color.toString(16).padStart(6, '0')}`), metalness: 0.3, roughness: 0.4 });
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 24), [label, metal, metal]);
    mesh.castShadow = true;
    return mesh;
  }

  /** Builds the next layout and links each can to the cans holding it up. */
  stack() {
    for (const c of this.cans) this.group.remove(c.mesh);
    this.targets = this.targets.filter((t) => !t.can);
    this.cans = [];
    this.canWorld?.free();
    this.canWorld = this.physics
      ? new CanWorld(this.physics, {
        canR: R, canH: H, shelf: { y: SHELF_Y, halfW: SHELF_HALF_W, halfD: SHELF_HALF_D }, backZ: BACKDROP_Z, sideX: SIDE_X,
      })
      : null;
    const towers = LAYOUTS[this.layout % LAYOUTS.length];
    this.layout += 1;
    for (const tower of towers) {
      let below = [];
      tower.rows.forEach((count, row) => {
        const current = [];
        for (let i = 0; i < count; i++) {
          const x = tower.x + (i - (count - 1) / 2) * (R * 2 + 0.02);
          const y = SHELF_Y + H / 2 + row * H;
          const mesh = this.makeCan();
          mesh.position.set(x, y, 0);
          mesh.scale.setScalar(0.01);
          this.group.add(mesh);
          const can = {
            mesh, state: 'standing', v: new THREE.Vector3(), w: new THREE.Vector3(), grow: 0,
            delay: row * 0.08 + i * 0.03,
            supports: below.filter((b) => Math.abs(b.mesh.position.x - x) < R * 2.2),
          };
          can.target = new Target(mesh, R + 0.06, { can });
          this.targets.push(can.target);
          this.cans.push(can);
          this.canWorld?.addStanding(can, mesh.position);
          current.push(can);
        }
        below = current;
      });
    }
  }

  standing() {
    return this.cans.filter((c) => c.state === 'standing');
  }

  /** Cans that would fall if `can` goes: everything resting on it, transitively. */
  dependants(can) {
    const out = new Set([can]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const c of this.cans) {
        if (c.state !== 'standing' || out.has(c)) continue;
        if (c.supports.some((s) => out.has(s))) {
          out.add(c);
          grew = true;
        }
      }
    }
    return [...out];
  }

  hit(target, shot) {
    const fallers = this.dependants(target.can);
    // A strong throw also topples the cans right beside the one it hits.
    if (shot.power > 0.75) {
      for (const c of this.standing()) {
        if (fallers.includes(c)) continue;
        const d = c.mesh.position.distanceTo(target.can.mesh.position);
        if (d < R * 2.3 && Math.abs(c.mesh.position.y - target.can.mesh.position.y) < 0.05) {
          for (const f of this.dependants(c)) if (!fallers.includes(f)) fallers.push(f);
        }
      }
    }
    for (const c of fallers) {
      const isHit = c === target.can;
      c.state = 'falling';
      c.target.active = false;
      const push = isHit ? 2 + 3 * shot.power : rand(0.4, 1.4);
      c.v.set(shot.dir.x * push + rand(-0.6, 0.6), rand(0.5, 2), -Math.abs(shot.dir.z) * push * 0.8 - rand(0, 0.5));
      c.w.set(rand(-10, 10), rand(-4, 4), rand(-10, 10));
      if (this.canWorld) {
        // With real collisions a straight-back push just pins cans against
        // the backdrop (there is no room behind the shelf), so pop them up
        // and out instead: they tumble across the shelf and off its edges.
        c.v.set(
          isHit ? shot.dir.x * push * 0.5 + rand(-0.8, 0.8) : rand(-2.2, 2.2),
          isHit ? 2.2 + shot.power : rand(2, 3.2),
          isHit ? -0.8 - 0.6 * shot.power : rand(-0.4, 1.2),
        );
        // Finish growing at once: the body is full size from the start.
        c.grow = 1;
        c.mesh.scale.setScalar(1);
        this.canWorld.drop(c, c.mesh.position, c.mesh.quaternion, c.v, c.w);
      }
    }
    this.env.audio.clang();
    if (fallers.length > 2) setTimeout(() => this.env.audio.clang(), 120);
    if (!this.standing().length) this.restackIn = 1.6;
    const label = fallers.length > 1 ? `${fallers.length} cans!` : null;
    return { points: POINTS.can * fallers.length, label };
  }

  update(dt) {
    this.time += dt;
    for (const c of this.cans) {
      if (c.grow < 1) {
        c.delay -= dt;
        if (c.delay <= 0) {
          c.grow = Math.min(1, c.grow + dt * 5);
          c.mesh.scale.setScalar(Math.max(0.01, 1 - (1 - c.grow) ** 3 + Math.sin(c.grow * Math.PI) * 0.15));
        }
      }
      if (c.state === 'falling' && !this.canWorld) this.tumble(c, dt);
    }
    if (this.canWorld) this.stepPhysics(dt);
    if (this.restackIn > 0) {
      this.restackIn -= dt;
      if (this.restackIn <= 0) {
        this.stack();
        this.env.audio.bell();
        this.env.banner('New tower!');
      }
    }
  }

  /** Rapier motion for falling cans; one clang per frame however many cans land. */
  stepPhysics(dt) {
    const landed = this.canWorld.step(dt, (c) => c.mesh);
    if (landed.length) this.env.audio.clang();
    for (const c of this.cans) {
      if (c.state === 'falling' && this.canWorld.isResting(c)) c.state = 'down';
    }
  }

  dispose() {
    this.canWorld?.free();
    this.canWorld = null;
    super.dispose();
  }

  /** Simple rigid-ish motion (no physics engine): gravity, drag, bounce off shelf / ground / wall. */
  tumble(c, dt) {
    const p = c.mesh.position;
    c.v.y -= GRAVITY * dt;
    p.addScaledVector(c.v, dt);
    c.mesh.rotation.x += c.w.x * dt;
    c.mesh.rotation.y += c.w.y * dt;
    c.mesh.rotation.z += c.w.z * dt;
    const onShelf = Math.abs(p.x) < SHELF_HALF_W && Math.abs(p.z) < SHELF_HALF_D;
    const floor = onShelf && p.y > SHELF_Y - 0.05 ? SHELF_Y + R : R;
    if (p.y < floor) {
      p.y = floor;
      if (Math.abs(c.v.y) > 0.8) this.env.audio.clang();
      c.v.y = Math.abs(c.v.y) * 0.35;
      c.v.x *= 0.7;
      c.v.z *= 0.7;
      c.w.multiplyScalar(0.6);
    }
    if (p.z < BACK_Z) {
      p.z = BACK_Z;
      c.v.z = Math.abs(c.v.z) * 0.4;
    }
    if (Math.abs(p.x) > SIDE_X) {
      p.x = Math.sign(p.x) * SIDE_X;
      c.v.x *= -0.4;
    }
    if (p.y <= R + 0.001 && c.v.lengthSq() < 0.05) c.state = 'down';
  }
}
