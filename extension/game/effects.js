import * as THREE from '../vendor/three/three.module.js';

/**
 * Short-lived visual effects: spark bursts and the falling halves of sliced
 * prisms. Each effect updates itself and reports when it is finished so the
 * game can drop it.
 */

const GRAVITY = -9;

/** A burst of additive sparks flying out from a point. */
export class SparkBurst {
  /**
   * @param {THREE.Scene} scene
   * @param {THREE.Vector3} at
   * @param {number} color
   * @param {number} count
   * @param {number} [power] initial speed
   */
  constructor(scene, at, color, count = 40, power = 6) {
    this.scene = scene;
    this.life = 0.9;
    this.age = 0;
    const positions = new Float32Array(count * 3);
    this.velocities = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions.set([at.x, at.y, at.z], i * 3);
      const dir = new THREE.Vector3().randomDirection();
      const speed = power * (0.35 + Math.random() * 0.65);
      this.velocities.set([dir.x * speed, dir.y * speed + 2, dir.z * speed * 0.3], i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.points = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        color,
        size: 0.16,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    scene.add(this.points);
  }

  /** @returns {boolean} false once finished */
  update(dt) {
    this.age += dt;
    const pos = this.points.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      this.velocities[i * 3 + 1] += GRAVITY * 0.6 * dt;
      pos.array[i * 3] += this.velocities[i * 3] * dt;
      pos.array[i * 3 + 1] += this.velocities[i * 3 + 1] * dt;
      pos.array[i * 3 + 2] += this.velocities[i * 3 + 2] * dt;
    }
    pos.needsUpdate = true;
    this.points.material.opacity = Math.max(0, 1 - this.age / this.life);
    if (this.age < this.life) return true;
    this.dispose();
    return false;
  }

  dispose() {
    this.scene.remove(this.points);
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}

/** The two halves of a sliced prism, pushed apart and falling. */
export class FallingHalves {
  /**
   * @param {THREE.Scene} scene
   * @param {THREE.Mesh[]} halves from shatterPrism
   * @param {THREE.Vector3} apart unit vector to push the halves along
   * @param {THREE.Vector3} inherited velocity of the prism when cut
   */
  constructor(scene, halves, apart, inherited) {
    this.scene = scene;
    this.halves = halves.map((mesh) => {
      scene.add(mesh);
      const v = inherited.clone().multiplyScalar(0.5).addScaledVector(apart, 2.4 * mesh.userData.push);
      const spin = new THREE.Vector3().randomDirection().multiplyScalar(6);
      return { mesh, v, spin };
    });
    this.age = 0;
    this.life = 1.4;
  }

  update(dt) {
    this.age += dt;
    for (const h of this.halves) {
      h.v.y += GRAVITY * dt;
      h.mesh.position.addScaledVector(h.v, dt);
      h.mesh.rotation.x += h.spin.x * dt;
      h.mesh.rotation.y += h.spin.y * dt;
      h.mesh.material.opacity = Math.max(0, 1 - this.age / this.life);
    }
    if (this.age < this.life) return true;
    for (const h of this.halves) {
      this.scene.remove(h.mesh);
      h.mesh.geometry.dispose();
      h.mesh.material.dispose();
    }
    return false;
  }
}
