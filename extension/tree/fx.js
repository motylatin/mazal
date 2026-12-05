import * as THREE from '../vendor/three/three.module.js';

/**
 * Short-lived effects. Each has `update(dt) -> boolean` (false when done,
 * after which it has removed itself from the scene).
 */

const FESTIVE = [0xe8304a, 0xf2c14e, 0x2fae5a, 0x4fb4ff, 0xffffff, 0xff8fd1];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const rand = (a, b) => a + Math.random() * (b - a);

/** Tumbling paper confetti, one InstancedMesh per burst. */
export class Confetti {
  constructor(scene, at, { count = 80, speed = 6, colors = FESTIVE } = {}) {
    this.scene = scene;
    this.mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.16, 0.09),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true }),
      count,
    );
    this.mesh.frustumCulled = false;
    const color = new THREE.Color();
    this.parts = Array.from({ length: count }, (_, i) => {
      this.mesh.setColorAt(i, color.set(pick(colors)));
      return {
        p: at.clone(),
        v: new THREE.Vector3(rand(-1, 1), rand(0.2, 1.4), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.4, 1)),
        r: new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6)),
        w: rand(-10, 10),
      };
    });
    this.age = 0;
    this.life = 3;
    this.dummy = new THREE.Object3D();
    scene.add(this.mesh);
  }

  update(dt) {
    this.age += dt;
    this.parts.forEach((q, i) => {
      q.v.y -= 6 * dt;
      q.v.multiplyScalar(1 - 1.6 * dt);
      q.p.addScaledVector(q.v, dt);
      q.r.x += q.w * dt;
      q.r.z += q.w * 0.7 * dt;
      this.dummy.position.copy(q.p);
      this.dummy.rotation.copy(q.r);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.material.opacity = Math.min(1, (this.life - this.age) * 2);
    if (this.age < this.life) return true;
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    return false;
  }
}

/** Glowing points flying out from a spot: sparkles and firework bursts. */
export class Burst {
  constructor(scene, at, { count = 100, speed = 5, color = pick(FESTIVE), size = 0.25, life = 1.4, gravity = 3 } = {}) {
    this.scene = scene;
    this.life = life;
    this.age = 0;
    this.gravity = gravity;
    const pos = new Float32Array(count * 3);
    this.vel = Array.from({ length: count }, (_, i) => {
      pos.set([at.x, at.y, at.z], i * 3);
      return new THREE.Vector3().randomDirection().multiplyScalar(speed * rand(0.6, 1));
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      color, size, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  update(dt) {
    this.age += dt;
    const pos = this.points.geometry.attributes.position;
    this.vel.forEach((v, i) => {
      v.y -= this.gravity * dt;
      v.multiplyScalar(1 - 1.3 * dt);
      pos.setXYZ(i, pos.getX(i) + v.x * dt, pos.getY(i) + v.y * dt, pos.getZ(i) + v.z * dt);
    });
    pos.needsUpdate = true;
    this.points.material.opacity = Math.max(0, 1 - this.age / this.life);
    if (this.age < this.life) return true;
    this.scene.remove(this.points);
    this.points.geometry.dispose();
    this.points.material.dispose();
    return false;
  }
}

/** A rocket that climbs from `from` and bursts in two colours. */
export class Firework {
  constructor(scene, from, { onBurst, height = rand(9, 14) } = {}) {
    this.scene = scene;
    this.p = from.clone();
    this.v = new THREE.Vector3(rand(-1, 1), height, rand(-1, 1));
    this.fuse = rand(0.8, 1.1);
    this.rocket = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff3b0 }));
    this.rocket.position.copy(this.p);
    scene.add(this.rocket);
    this.children = [];
    this.onBurst = onBurst;
  }

  update(dt) {
    if (this.rocket) {
      this.fuse -= dt;
      this.v.y -= 6 * dt;
      this.p.addScaledVector(this.v, dt);
      this.rocket.position.copy(this.p);
      if (this.fuse <= 0) {
        this.scene.remove(this.rocket);
        this.rocket.geometry.dispose();
        this.rocket.material.dispose();
        this.rocket = null;
        this.children.push(new Burst(this.scene, this.p, { count: 160, speed: 7, size: 0.35, life: 1.8 }));
        this.children.push(new Burst(this.scene, this.p, { color: 0xffffff, count: 50, speed: 3, size: 0.2 }));
        this.onBurst?.();
      }
      return true;
    }
    this.children = this.children.filter((c) => c.update(dt));
    return this.children.length > 0;
  }
}

/**
 * Cartoon explosion: chunky puffs that balloon out and pop, a white flash
 * ring and a spray of star sparks. No fire or debris, to keep it friendly.
 */
export class CartoonBoom {
  constructor(scene, at) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.position.copy(at);
    this.age = 0;
    this.life = 1.1;
    const puffGeo = new THREE.IcosahedronGeometry(1, 1);
    this.puffs = [0xffd23f, 0xff9f1c, 0xff6b3d, 0xffffff, 0xffd23f, 0xff9f1c, 0xfff1a8].map((color, i) => {
      const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color, transparent: true }));
      const dir = new THREE.Vector3().randomDirection();
      dir.y = Math.abs(dir.y);
      m.userData = { dir, size: rand(0.6, 1.1) * (i === 3 ? 1.4 : 1), delay: i * 0.025 };
      this.group.add(m);
      return m;
    });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, side: THREE.DoubleSide }));
    this.ring.rotation.x = -Math.PI / 2;
    this.group.add(this.ring);
    scene.add(this.group);
    this.sparks = new Burst(scene, at, { color: 0xffe066, count: 90, speed: 8, size: 0.3, life: 0.9, gravity: 4 });
  }

  update(dt) {
    this.age += dt;
    const t = this.age / this.life;
    for (const p of this.puffs) {
      const { dir, size, delay } = p.userData;
      const k = Math.max(0, (this.age - delay) / this.life);
      // Quick balloon out, then shrink away.
      const grow = k < 0.3 ? Math.sin((k / 0.3) * Math.PI * 0.5) : 1 - (k - 0.3) / 0.7;
      p.scale.setScalar(Math.max(0.001, grow * size));
      p.position.copy(dir).multiplyScalar(k * 1.6);
      p.material.opacity = Math.min(1, 2 - 2 * k);
    }
    this.ring.scale.setScalar(1 + t * 5);
    this.ring.material.opacity = Math.max(0, 1 - t * 2);
    const sparks = this.sparks?.update(dt);
    if (!sparks) this.sparks = null;
    if (this.age < this.life || this.sparks) return true;
    this.scene.remove(this.group);
    this.puffs[0].geometry.dispose();
    for (const p of this.puffs) p.material.dispose();
    this.ring.geometry.dispose();
    this.ring.material.dispose();
    return false;
  }
}

/** Generic tween: calls `step(k)` with 0..1 over `seconds`, then `done()`. */
export class Tween {
  constructor(seconds, step, done) {
    this.seconds = seconds;
    this.step = step;
    this.done = done;
    this.t = 0;
  }

  update(dt) {
    this.t += dt;
    const k = Math.min(1, this.t / this.seconds);
    this.step(k);
    if (k < 1) return true;
    this.done?.();
    return false;
  }
}
