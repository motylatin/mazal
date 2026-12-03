import * as THREE from '../vendor/three/three.module.js';

/**
 * Short-lived particle effects. Each has `update(dt) -> boolean` (false when
 * finished, after which it has removed itself from the scene).
 */

const CANDY = [0xff4b5c, 0xffd23f, 0x4fd67a, 0x3aa0ff, 0x9b6bff, 0xff8fd1, 0xff9f1c];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const rand = (a, b) => a + Math.random() * (b - a);

/** Paper confetti: an instanced batch of tumbling little squares. */
export class Confetti {
  constructor(scene, at, { count = 60, speed = 3, colors = CANDY } = {}) {
    this.scene = scene;
    const geo = new THREE.PlaneGeometry(0.06, 0.035);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true });
    this.mesh = new THREE.InstancedMesh(geo, mat, count);
    this.parts = [];
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const dir = new THREE.Vector3(rand(-1, 1), rand(-0.2, 1.2), rand(-0.5, 1)).normalize();
      this.parts.push({
        p: at.clone(),
        v: dir.multiplyScalar(speed * rand(0.4, 1)),
        r: new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6)),
        w: new THREE.Vector3(rand(-12, 12), rand(-12, 12), rand(-12, 12)),
      });
      this.mesh.setColorAt(i, color.set(pick(colors)));
    }
    this.life = 2.2;
    this.age = 0;
    this.dummy = new THREE.Object3D();
    scene.add(this.mesh);
  }

  update(dt) {
    this.age += dt;
    for (const [i, q] of this.parts.entries()) {
      q.v.y -= 4 * dt; // light paper falls slowly
      q.v.multiplyScalar(1 - 1.8 * dt); // air drag
      q.p.addScaledVector(q.v, dt);
      q.r.x += q.w.x * dt;
      q.r.y += q.w.y * dt;
      q.r.z += q.w.z * dt;
      this.dummy.position.copy(q.p);
      this.dummy.rotation.copy(q.r);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.material.opacity = Math.min(1, (this.life - this.age) * 2);
    if (this.age < this.life) return true;
    this.dispose();
    return false;
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** A glowing burst of points, for fireworks and the Rainbow Ball splash. */
export class Burst {
  constructor(scene, at, { count = 120, speed = 4, color = pick(CANDY), size = 0.09, life = 1.6, gravity = 2 } = {}) {
    this.scene = scene;
    this.life = life;
    this.age = 0;
    this.gravity = gravity;
    const pos = new Float32Array(count * 3);
    this.vel = [];
    for (let i = 0; i < count; i++) {
      pos.set([at.x, at.y, at.z], i * 3);
      const v = new THREE.Vector3().randomDirection().multiplyScalar(speed * rand(0.7, 1));
      this.vel.push(v);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      color, size, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    scene.add(this.points);
  }

  update(dt) {
    this.age += dt;
    const pos = this.points.geometry.attributes.position;
    for (let i = 0; i < this.vel.length; i++) {
      const v = this.vel[i];
      v.y -= this.gravity * dt;
      v.multiplyScalar(1 - 1.2 * dt);
      pos.setXYZ(i, pos.getX(i) + v.x * dt, pos.getY(i) + v.y * dt, pos.getZ(i) + v.z * dt);
    }
    pos.needsUpdate = true;
    this.points.material.opacity = Math.max(0, 1 - this.age / this.life);
    if (this.age < this.life) return true;
    this.scene.remove(this.points);
    this.points.geometry.dispose();
    this.points.material.dispose();
    return false;
  }
}

/** A rocket that climbs, then bursts in two colours. */
export class Firework {
  constructor(scene, from, { onBurst } = {}) {
    this.scene = scene;
    this.p = from.clone();
    this.v = new THREE.Vector3(rand(-0.6, 0.6), rand(6, 7.5), rand(-0.5, 0.2));
    this.fuse = rand(0.55, 0.8);
    this.rocket = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xfff3b0 }),
    );
    this.rocket.position.copy(this.p);
    scene.add(this.rocket);
    this.children = [];
    this.onBurst = onBurst;
  }

  update(dt) {
    if (this.rocket) {
      this.fuse -= dt;
      this.v.y -= 5 * dt;
      this.p.addScaledVector(this.v, dt);
      this.rocket.position.copy(this.p);
      if (this.fuse <= 0) {
        this.scene.remove(this.rocket);
        this.rocket.geometry.dispose();
        this.rocket = null;
        const a = pick(CANDY);
        this.children.push(new Burst(this.scene, this.p, { color: a, count: 140, speed: 3.6 }));
        this.children.push(new Burst(this.scene, this.p, { color: 0xffffff, count: 40, speed: 1.8, size: 0.06 }));
        this.onBurst?.();
      }
      return true;
    }
    this.children = this.children.filter((c) => c.update(dt));
    return this.children.length > 0;
  }
}

/** Little star sprites dropped behind a flying ball. */
export class StarTrail {
  constructor(scene) {
    this.scene = scene;
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.035 : 0.08;
      const a = (i * Math.PI) / 5 + Math.PI / 2;
      const fn = i ? 'lineTo' : 'moveTo';
      shape[fn](r * Math.cos(a), r * Math.sin(a));
    }
    this.geo = new THREE.ShapeGeometry(shape);
    this.stars = [];
    this.since = 0;
  }

  emit(at, color = 0xfff07a) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    const m = new THREE.Mesh(this.geo, mat);
    m.position.copy(at);
    m.rotation.z = Math.random() * Math.PI;
    this.scene.add(m);
    this.stars.push({ m, age: 0, spin: rand(-6, 6) });
  }

  /** Call every frame; emits while `ballPos` is given. */
  update(dt, ballPos, color) {
    this.since += dt;
    if (ballPos && this.since > 0.025) {
      this.since = 0;
      this.emit(ballPos, color);
    }
    for (const s of this.stars) {
      s.age += dt;
      s.m.rotation.z += s.spin * dt;
      const k = Math.max(0, 1 - s.age / 0.5);
      s.m.scale.setScalar(k);
      s.m.material.opacity = k;
    }
    for (const s of this.stars.filter((x) => x.age >= 0.5)) {
      this.scene.remove(s.m);
      s.m.material.dispose();
    }
    this.stars = this.stars.filter((x) => x.age < 0.5);
  }
}
