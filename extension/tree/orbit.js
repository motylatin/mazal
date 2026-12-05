import * as THREE from '../vendor/three/three.module.js';

/**
 * Orbits the camera around the tree. Input code calls `rotate`, `zoom` and
 * `step`; `update` eases towards the goal each frame so motion from mouse,
 * touch, buttons and the webcam all feels the same. (three's OrbitControls
 * lives in its examples folder, which the extension does not vendor, and it
 * would also grab pointer events this game needs for dragging decorations.)
 */
export class OrbitCamera {
  /** @param {THREE.PerspectiveCamera} camera */
  constructor(camera, cfg) {
    this.camera = camera;
    this.cfg = cfg;
    this.target = new THREE.Vector3(...cfg.target);
    this.goal = { theta: 0.35, phi: 1.3, distance: cfg.distance };
    this.now = { ...this.goal };
    this.autoSpin = 0;
    this.shakeLeft = 0;
    this.offset = new THREE.Vector3();
  }

  /** Drag by pixels. */
  rotate(dxPx, dyPx) {
    if (this.flight) return;
    this.goal.theta -= dxPx * this.cfg.orbitSpeed;
    this.goal.phi = THREE.MathUtils.clamp(this.goal.phi - dyPx * this.cfg.orbitSpeed, this.cfg.minPolar, this.cfg.maxPolar);
  }

  /** Turn by a fixed step (buttons, keys). */
  step(direction) {
    if (this.flight) return;
    this.goal.theta += direction * this.cfg.buttonStep;
  }

  /** factor > 1 moves away, < 1 moves closer. */
  zoom(factor) {
    if (this.flight) return;
    this.goal.distance = THREE.MathUtils.clamp(this.goal.distance * factor, this.cfg.minDistance, this.cfg.maxDistance);
  }

  /** Narrow (portrait) screens need more distance to fit the tree. */
  fitAspect(aspect) {
    this.aspectBoost = aspect < 1 ? Math.min(1.6, 1 / aspect ** 0.7) : 1;
  }

  /**
   * Scripted camera move (the finale): eases from `from` to `to`, each
   * `{ theta, phi, distance, targetY }`, then hands control back with the
   * goal left at `to`. User input is ignored meanwhile (see `flying`).
   */
  fly(from, to, seconds, onDone) {
    this.flight = { from, to, seconds, t: 0, onDone };
  }

  get flying() {
    return !!this.flight;
  }

  shake(seconds = 0.4) {
    this.shakeLeft = seconds;
  }

  update(dt) {
    if (this.flight) {
      const f = this.flight;
      f.t += dt;
      const p = Math.min(1, f.t / f.seconds);
      const e = p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2; // ease in-out
      for (const key of ['theta', 'phi', 'distance']) this.now[key] = this.goal[key] = THREE.MathUtils.lerp(f.from[key], f.to[key], e);
      this.target.y = THREE.MathUtils.lerp(f.from.targetY, f.to.targetY, e);
      if (p >= 1) {
        this.flight = null;
        f.onDone?.();
      }
    }
    this.goal.theta += this.autoSpin * dt;
    const k = 1 - Math.exp(-dt * 10);
    for (const key of ['theta', 'phi', 'distance']) this.now[key] += (this.goal[key] - this.now[key]) * k;
    const { theta, phi } = this.now;
    const distance = this.now.distance * (this.aspectBoost ?? 1);
    this.offset.setFromSphericalCoords(distance, phi, theta);
    this.camera.position.copy(this.target).add(this.offset);
    // Keep the camera above the snow even when zoomed in low.
    this.camera.position.y = Math.max(0.6, this.camera.position.y);
    this.camera.lookAt(this.target);
    if (this.shakeLeft > 0) {
      this.shakeLeft -= dt;
      const a = this.shakeLeft * 0.5;
      this.camera.position.x += (Math.random() - 0.5) * a;
      this.camera.position.y += (Math.random() - 0.5) * a;
    }
  }
}
