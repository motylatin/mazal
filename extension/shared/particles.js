import * as THREE from '../vendor/three/three.module.js';
import { BatchedRenderer, ParticleSystem, RenderMode } from '../vendor/quarks/three.quarks.esm.js';
import {
  ApplyForce, Bezier, ColorOverLife, ConstantColor, ConstantValue, Gradient, IntervalValue,
  PiecewiseBezier, RotationOverLife, SizeOverLife, SpeedOverLife, SphereEmitter, Vector3, Vector4,
} from '../vendor/quarks/quarks.core.esm.js';

/**
 * One-shot particle bursts built on three.quarks: streaking sparks that
 * stretch along their motion, soft glowing puffs and spinning confetti.
 * All systems share one BatchedRenderer, so many bursts cost few draw calls.
 *
 * Each burst is a non-looping system that removes itself once its last
 * particle dies; call `update(dt)` every frame.
 */
export class Particles {
  /** @param {THREE.Scene} scene */
  constructor(scene) {
    this.scene = scene;
    this.batch = new BatchedRenderer();
    scene.add(this.batch);
    this.dot = softDot();
    this.materials = new Map();
  }

  /** @param {number} dt seconds */
  update(dt) {
    this.batch.update(dt);
  }

  /**
   * Fast sparks that streak along their path, slowing and fading (slices, hits).
   * @param {THREE.Vector3} at
   * @param {number} color hex
   * @param {{count?: number, speed?: number, life?: number, size?: number, gravity?: number}} [o]
   */
  sparks(at, color, { count = 40, speed = 9, life = 0.5, size = 0.28, gravity = 6 } = {}) {
    this.burst(at, {
      count, color, life: [life * 0.5, life], speed: [speed * 0.4, speed], size: [size * 0.6, size],
      material: this.material('additive'),
      // Brighter than white so the glow (shared/glow.js) blooms them.
      brightness: 2.2,
      renderMode: RenderMode.StretchedBillBoard,
      speedFactor: 0.06,
      behaviors: [
        gravityForce(gravity),
        new SpeedOverLife(curve(1, 0.6, 0.3, 0.1)),
        fadeOut(),
      ],
    });
  }

  /**
   * A soft glowing puff that swells and fades (pops, impacts).
   * @param {THREE.Vector3} at
   * @param {number} color hex
   * @param {{count?: number, size?: number, life?: number}} [o]
   */
  puff(at, color, { count = 10, size = 0.9, life = 0.45 } = {}) {
    this.burst(at, {
      count, color, life: [life * 0.7, life], speed: [0.3, 1.2], size: [size * 0.6, size],
      material: this.material('additive'),
      behaviors: [new SizeOverLife(curve(0.4, 1, 1.1, 1.2)), fadeOut()],
    });
  }

  /**
   * Flat bits that flutter down while spinning (balloon rubber, paper).
   * @param {THREE.Vector3} at
   * @param {number[]} colors hex colours, one small system each
   * @param {{count?: number, speed?: number}} [o]
   */
  shreds(at, colors, { count = 36, speed = 4 } = {}) {
    for (const color of colors) {
      this.burst(at, {
        count: Math.ceil(count / colors.length), color, life: [0.9, 1.6], speed: [speed * 0.4, speed],
        size: [0.06, 0.13], material: this.material('flat'),
        startRotation: new IntervalValue(0, Math.PI * 2),
        behaviors: [
          gravityForce(5),
          new SpeedOverLife(curve(1, 0.5, 0.25, 0.2)),
          new RotationOverLife(new IntervalValue(-8, 8)),
          fadeOut(0.7),
        ],
      });
    }
  }

  burst(at, { count, color, life, speed, size, material, behaviors, renderMode, speedFactor, startRotation, brightness = 1 }) {
    const c = new THREE.Color(color).multiplyScalar(brightness);
    const system = new ParticleSystem({
      duration: 0.1,
      looping: false,
      autoDestroy: true,
      worldSpace: true,
      startLife: new IntervalValue(...life),
      startSpeed: new IntervalValue(...speed),
      startSize: new IntervalValue(...size),
      startRotation: startRotation ?? new ConstantValue(0),
      startColor: new ConstantColor(new Vector4(c.r, c.g, c.b, 1)),
      emissionOverTime: new ConstantValue(0),
      emissionBursts: [{ time: 0, count: new ConstantValue(count), cycle: 1, interval: 0.01, probability: 1 }],
      shape: new SphereEmitter({ radius: 0.15, thickness: 1 }),
      material,
      renderMode: renderMode ?? RenderMode.BillBoard,
      speedFactor,
      behaviors,
    });
    system.emitter.position.copy(at);
    this.scene.add(system.emitter);
    this.batch.addSystem(system);
  }

  /** Shared materials: 'additive' glowing dots, or 'flat' opaque paper bits. */
  material(kind) {
    if (!this.materials.has(kind)) {
      this.materials.set(kind, kind === 'additive'
        ? new THREE.MeshBasicMaterial({ map: this.dot, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
        : new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide }));
    }
    return this.materials.get(kind);
  }
}

/** A falling force; quarks has no global gravity. */
function gravityForce(g) {
  return new ApplyForce(new Vector3(0, -1, 0), new ConstantValue(g));
}

/** One cubic Bezier from 0 to 1 over a particle's life. */
function curve(a, b, c, d) {
  return new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
}

/** Full opacity until `holdUntil` of the particle's life, then fade to nothing. */
function fadeOut(holdUntil = 0.3) {
  const white = new Vector3(1, 1, 1);
  return new ColorOverLife(new Gradient([[white, 0], [white, 1]], [[1, 0], [1, holdUntil], [0, 1]]));
}

/** Soft round sprite texture, drawn once. */
function softDot() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,.6)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}
