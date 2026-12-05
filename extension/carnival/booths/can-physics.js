/**
 * Real rigid-body physics for knocked-over cans (Rapier).
 *
 * Which cans fall, and the score, are still decided by CanTower's simple,
 * predictable rule (everything resting on a hit can falls), which is fairer
 * for young players than leaving it to chance. Physics decides only how they
 * fall: falling cans roll, spin, clatter off the cans still standing (which
 * are solid but fixed) and pile up on the ground.
 *
 * Coordinates are the booth group's local space (it is only translated).
 */

/** Physics steps at a fixed rate so motion does not depend on frame rate. */
const STEP = 1 / 60;
/** At most this many steps per frame, so a slow frame cannot snowball. */
const MAX_STEPS = 4;
/** GUESS: tin-can bounce and grip. */
const CAN_RESTITUTION = 0.35;
const CAN_FRICTION = 0.6;
/** A landing faster than this (m/s, downward) clangs. */
const CLANG_SPEED = 1.2;

export class CanWorld {
  /**
   * @param {object} RAPIER initialised Rapier module
   * @param {{canR: number, canH: number, shelf: {y: number, halfW: number, halfD: number},
   *   backZ: number, sideX: number}} dims
   */
  constructor(RAPIER, dims) {
    this.R = RAPIER;
    this.dims = dims;
    this.world = new RAPIER.World({ x: 0, y: -9.8, z: 0 });
    this.world.timestep = STEP;
    this.acc = 0;
    /** @type {Map<object, {body: object, falling: boolean, lastVy: number}>} */
    this.bodies = new Map();
    this.buildStatics();
  }

  /** Shelf top, ground, back wall and two side walls (all fixed). */
  buildStatics() {
    const { R, world, dims } = this;
    const fixed = (x, y, z, hx, hy, hz) => {
      const body = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, y, z));
      world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setFriction(0.8).setRestitution(0.3), body);
    };
    const { y, halfW, halfD } = dims.shelf;
    fixed(0, y - 0.06, 0, halfW, 0.06, halfD);
    fixed(0, -0.5, 0, 20, 0.5, 20);
    fixed(0, 3, dims.backZ - 0.5, 20, 6, 0.5);
    fixed(-dims.sideX - 0.5, 3, 0, 0.5, 6, 20);
    fixed(dims.sideX + 0.5, 3, 0, 0.5, 6, 20);
  }

  /** A standing can: solid, but held in place until it is knocked. */
  addStanding(key, position) {
    const body = this.world.createRigidBody(
      this.R.RigidBodyDesc.fixed().setTranslation(position.x, position.y, position.z),
    );
    this.world.createCollider(this.canCollider(), body);
    this.bodies.set(key, { body, falling: false, lastVy: 0 });
  }

  canCollider() {
    const { canR, canH } = this.dims;
    return this.R.ColliderDesc.cylinder(canH / 2, canR)
      .setRestitution(CAN_RESTITUTION)
      .setFriction(CAN_FRICTION)
      .setDensity(0.4);
  }

  /**
   * Turns a standing can into a free body with the given push.
   * @param {object} key
   * @param {{x:number,y:number,z:number}} position
   * @param {{x:number,y:number,z:number,w:number}} quaternion
   * @param {{x:number,y:number,z:number}} velocity m/s
   * @param {{x:number,y:number,z:number}} spin rad/s
   */
  drop(key, position, quaternion, velocity, spin) {
    const old = this.bodies.get(key);
    if (old) this.world.removeRigidBody(old.body);
    const body = this.world.createRigidBody(
      this.R.RigidBodyDesc.dynamic()
        .setTranslation(position.x, position.y, position.z)
        .setRotation(quaternion)
        .setLinvel(velocity.x, velocity.y, velocity.z)
        .setAngvel(spin)
        .setLinearDamping(0.1)
        .setAngularDamping(0.3)
        .setCcdEnabled(true),
    );
    this.world.createCollider(this.canCollider(), body);
    this.bodies.set(key, { body, falling: true, lastVy: velocity.y });
  }

  /**
   * Advances the world and copies falling cans' poses onto their meshes.
   * @param {number} dt seconds
   * @param {(key: object) => {position: object, quaternion: object}} meshOf
   * @returns {object[]} keys of cans that just landed hard (for clang sounds)
   */
  step(dt, meshOf) {
    this.acc = Math.min(this.acc + dt, STEP * MAX_STEPS);
    let steps = 0;
    while (this.acc >= STEP) {
      this.world.step();
      this.acc -= STEP;
      steps += 1;
    }
    const landed = [];
    if (!steps) return landed;
    for (const [key, entry] of this.bodies) {
      if (!entry.falling) continue;
      const mesh = meshOf(key);
      const t = entry.body.translation();
      const r = entry.body.rotation();
      mesh.position.set(t.x, t.y, t.z);
      mesh.quaternion.set(r.x, r.y, r.z, r.w);
      const vy = entry.body.linvel().y;
      if (entry.lastVy < -CLANG_SPEED && vy > entry.lastVy * 0.3) landed.push(key);
      entry.lastVy = vy;
    }
    return landed;
  }

  /** True once a fallen can has come to rest (or fallen asleep). */
  isResting(key) {
    const entry = this.bodies.get(key);
    if (!entry?.falling) return false;
    const v = entry.body.linvel();
    return entry.body.isSleeping() || Math.hypot(v.x, v.y, v.z) < 0.05;
  }

  free() {
    this.world.free();
    this.bodies.clear();
  }
}
