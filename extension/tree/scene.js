import * as THREE from '../vendor/three/three.module.js';
import { canvasTexture, mergeGeometries, placed } from './geometry.js';

/**
 * Lights are drawn brighter than white (colour scale > 1) so the bloom picks
 * them out (shared/glow.js only glows channels above its threshold). Lit
 * windows only just pass it, for a soft warm glow. GUESS, tuned by eye.
 */
const GLOW_SCALE = { bulbs: 2.4, windows: 1.35, lanterns: 1.6 };

/**
 * The winter town square around the tree: evening sky, snowy plaza, a ring
 * of houses with lit windows, street lamps and falling snow. Repeated parts
 * (houses, windows, lamps, little firs) are instanced to keep draw calls low
 * on phones.
 */
export function buildTownSquare(scene, { snow: snowCfg }) {
  scene.fog = new THREE.Fog(0x2a2f5a, 40, 95);
  scene.add(sky());
  scene.add(new THREE.HemisphereLight(0x9fb4ff, 0x40384f, 1.1));
  // Moonlight casts the only shadows: a tight box round the tree keeps the
  // shadow map small enough for phones.
  const moon = new THREE.DirectionalLight(0xc8d4ff, 1.1);
  moon.position.set(-14, 26, 12);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  Object.assign(moon.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 5, far: 70 });
  moon.shadow.bias = -0.0008;
  moon.shadow.normalBias = 0.04;
  scene.add(moon);
  // Warm light from the lamps around the tree.
  const warm = new THREE.PointLight(0xffb36b, 60, 30, 1.6);
  warm.position.set(6, 6, 8);
  scene.add(warm);

  scene.add(ground());
  const town = houses();
  scene.add(town.group);
  const lamps = streetLamps();
  scene.add(lamps);
  scene.add(littleFirs());
  const snow = new Snowfall(snowCfg);
  scene.add(snow.points);
  const smoke = new ChimneySmoke(town.chimneys);
  scene.add(smoke.points);
  return {
    update(dt) {
      snow.update(dt);
      smoke.update(dt);
      town.twinkle(dt);
    },
  };
}

function sky() {
  const geo = new THREE.SphereGeometry(110, 32, 16);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const top = new THREE.Color(0x0b1033);
  const mid = new THREE.Color(0x3a3a7a);
  const low = new THREE.Color(0xd77a6a); // last of the sunset at the horizon
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 110;
    if (y > 0.25) c.copy(mid).lerp(top, Math.min(1, (y - 0.25) / 0.6));
    else c.copy(low).lerp(mid, Math.max(0, (y + 0.05) / 0.3));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  // Stars
  const starPos = [];
  for (let i = 0; i < 400; i++) {
    const v = new THREE.Vector3().randomDirection();
    if (v.y < 0.2) v.y = Math.abs(v.y) + 0.2;
    v.normalize().multiplyScalar(100);
    starPos.push(v.x, v.y, v.z);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.5, fog: false, transparent: true, opacity: 0.8 }));
  const moon = new THREE.Mesh(new THREE.CircleGeometry(5, 32), new THREE.MeshBasicMaterial({ color: 0xfff6d8, fog: false }));
  moon.position.set(-50, 55, -70);
  moon.lookAt(0, 0, 0);
  const g = new THREE.Group();
  g.add(dome, stars, moon);
  return g;
}

function ground() {
  const g = new THREE.Group();
  const snowTex = canvasTexture(256, (c, s) => {
    c.fillStyle = '#eef3ff';
    c.fillRect(0, 0, s, s);
    for (let i = 0; i < 900; i++) {
      c.fillStyle = `rgba(${170 + Math.random() * 60},${190 + Math.random() * 50},255,${Math.random() * 0.25})`;
      c.beginPath();
      c.arc(Math.random() * s, Math.random() * s, Math.random() * 3 + 0.5, 0, Math.PI * 2);
      c.fill();
    }
  }, { repeat: [14, 14] });
  const snow = new THREE.Mesh(new THREE.CircleGeometry(100, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: snowTex }));
  snow.receiveShadow = true;
  g.add(snow);
  // Cleared stone ring of the plaza, dusted with snow.
  const stoneTex = canvasTexture(256, (c, s) => {
    c.fillStyle = '#8c8aa0';
    c.fillRect(0, 0, s, s);
    const n = 8;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const l = 50 + Math.random() * 18;
        c.fillStyle = `hsl(240, 10%, ${l}%)`;
        c.fillRect(x * (s / n) + 2 + ((y % 2) * s) / n / 2, y * (s / n) + 2, s / n - 4, s / n - 4);
      }
    }
    c.fillStyle = 'rgba(240,245,255,.55)';
    for (let i = 0; i < 300; i++) c.fillRect(Math.random() * s, Math.random() * s, Math.random() * 12, Math.random() * 6);
  }, { repeat: [10, 3] });
  const plaza = new THREE.Mesh(new THREE.RingGeometry(10.5, 14, 64, 1).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: stoneTex }));
  plaza.position.y = 0.01;
  plaza.receiveShadow = true;
  g.add(plaza);
  return g;
}

/** Instanced houses: walls, roofs, snow on the roofs, windows and doors. */
function houses() {
  const g = new THREE.Group();
  const count = 14;
  const radius = 30;
  const wallGeo = placed(new THREE.BoxGeometry(1, 1, 1), { y: 0.5 });
  const roofGeo = (() => {
    const s = new THREE.Shape();
    s.moveTo(-0.6, 0); s.lineTo(0, 0.5); s.lineTo(0.6, 0); s.lineTo(-0.6, 0);
    return placed(new THREE.ExtrudeGeometry(s, { depth: 1.1, bevelEnabled: false }), { z: -0.55 });
  })();
  const snowGeo = mergeGeometries([
    placed(new THREE.BoxGeometry(0.82, 0.06, 1.14), { x: -0.29, y: 0.27, rz: Math.atan2(0.5, 0.6) }),
    placed(new THREE.BoxGeometry(0.82, 0.06, 1.14), { x: 0.29, y: 0.27, rz: -Math.atan2(0.5, 0.6) }),
  ]);
  const walls = new THREE.InstancedMesh(wallGeo, new THREE.MeshLambertMaterial(), count);
  const roofs = new THREE.InstancedMesh(roofGeo, new THREE.MeshLambertMaterial(), count);
  const snows = new THREE.InstancedMesh(snowGeo, new THREE.MeshLambertMaterial({ color: 0xf4f8ff }), count);
  const wallColors = [0xb94a3c, 0xd9a05b, 0x6a8caf, 0xe8d9b5, 0x7b9e6b, 0xc97b8a, 0x8a6fae];
  const roofColors = [0x4a2f2a, 0x3a3f5a, 0x5a2a2a];
  const windowSpots = [];
  const doorSpots = [];
  const homes = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + 0.1;
    const w = 6 + (i % 3) * 1.4;
    const h = 5 + ((i * 7) % 4) * 1.2;
    const d = 6;
    const pos = new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius);
    // Face the square: local +Z toward the centre.
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-pos.x, -pos.z));
    walls.setMatrixAt(i, m.compose(pos, q, new THREE.Vector3(w, h, d)));
    walls.setColorAt(i, c.set(wallColors[i % wallColors.length]));
    const roofPos = pos.clone().setY(h);
    roofs.setMatrixAt(i, m.compose(roofPos, q, new THREE.Vector3(w, h * 0.7, d)));
    roofs.setColorAt(i, c.set(roofColors[i % roofColors.length]));
    snows.setMatrixAt(i, m.compose(roofPos, q, new THREE.Vector3(w, h * 0.7, d)));
    const floors = Math.floor((h - 1) / 2);
    const cols = Math.max(2, Math.floor(w / 2));
    for (let f = 0; f < floors; f++) {
      for (let k = 0; k < cols; k++) {
        if (f === 0 && k === Math.floor(cols / 2)) continue; // door goes here
        const lx = (k - (cols - 1) / 2) * (w / cols);
        const ly = 1.6 + f * 2;
        windowSpots.push({ pos, q: q.clone(), lx, ly, z: d / 2 + 0.02, lit: (i * 31 + f * 7 + k * 13) % 5 !== 0 });
      }
    }
    doorSpots.push({ pos, q: q.clone(), lx: 0, ly: 0.9, z: d / 2 + 0.02 });
    homes.push({ pos, q: q.clone(), w, h, d });
  }
  const winGeo = new THREE.PlaneGeometry(0.9, 1.1);
  const windows = new THREE.InstancedMesh(
    winGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(GLOW_SCALE.windows) }),
    windowSpots.length,
  );
  const local = new THREE.Vector3();
  windowSpots.forEach((s, i) => {
    local.set(s.lx, s.ly, s.z).applyQuaternion(s.q).add(s.pos);
    windows.setMatrixAt(i, m.compose(local, s.q, new THREE.Vector3(1, 1, 1)));
    windows.setColorAt(i, c.set(s.lit ? (i % 3 ? 0xffc46b : 0xffe0a0) : 0x2a2f48));
  });
  const doors = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.1, 1.8), new THREE.MeshLambertMaterial({ color: 0x4a2a1a }), doorSpots.length);
  doorSpots.forEach((s, i) => {
    local.set(s.lx, s.ly, s.z).applyQuaternion(s.q).add(s.pos);
    doors.setMatrixAt(i, m.compose(local, s.q, new THREE.Vector3(1, 1, 1)));
  });
  g.add(walls, roofs, snows, windows, doors);
  const extras = houseExtras(homes);
  g.add(...extras.meshes);
  return { group: g, chimneys: extras.chimneys, twinkle: extras.twinkle };
}

/**
 * Festive touches on every house: a chimney, a door wreath and a string of
 * coloured bulbs along the eaves that slowly changes colour.
 */
function houseExtras(homes) {
  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const chimneys = [];
  const chimneyMesh = new THREE.InstancedMesh(
    mergeGeometries([placed(new THREE.BoxGeometry(0.9, 2.2, 0.9), { y: 1.1 }), placed(new THREE.BoxGeometry(1.1, 0.2, 1.1), { y: 2.25 })]),
    new THREE.MeshLambertMaterial({ color: 0x7a3a2a }), homes.length,
  );
  const wreathMesh = new THREE.InstancedMesh(
    mergeGeometries([new THREE.TorusGeometry(0.32, 0.11, 6, 14)]),
    new THREE.MeshLambertMaterial({ color: 0x1f6b3a }), homes.length,
  );
  const bowMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 6, 4), new THREE.MeshBasicMaterial({ color: 0xd42a3c }), homes.length);
  const bulbs = [];
  homes.forEach((home, i) => {
    const { pos, q, w, h, d } = home;
    // Chimney on the back half of the roof.
    v.set(w * 0.25, h, -d * 0.15).applyQuaternion(q).add(pos);
    chimneyMesh.setMatrixAt(i, m.compose(v, q, one));
    chimneys.push(v.clone().setY(h + 2.4));
    v.set(0, 1.5, d / 2 + 0.06).applyQuaternion(q).add(pos);
    wreathMesh.setMatrixAt(i, m.compose(v, q, one));
    v.set(0, 1.2, d / 2 + 0.12).applyQuaternion(q).add(pos);
    bowMesh.setMatrixAt(i, m.compose(v, q, one));
    // Bulbs hang in shallow loops under the front eave.
    const n = Math.round(w * 2);
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const sag = Math.sin(((t * n) % 2) / 2 * Math.PI) * 0.25;
      bulbs.push(v.set((t - 0.5) * w * 1.1, h - 0.1 - sag, d / 2 + 0.35).applyQuaternion(q).add(pos).clone());
    }
  });
  const bulbMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.11, 6, 4),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(GLOW_SCALE.bulbs) }),
    bulbs.length,
  );
  const palette = [0xff4b5c, 0xffd23f, 0x4fd67a, 0x4fb4ff, 0xff8fd1].map((x) => new THREE.Color(x));
  bulbs.forEach((b, i) => {
    bulbMesh.setMatrixAt(i, m.makeTranslation(b.x, b.y, b.z));
    bulbMesh.setColorAt(i, palette[i % palette.length]);
  });
  let t = 0;
  let step = 0;
  return {
    meshes: [chimneyMesh, wreathMesh, bowMesh, bulbMesh],
    chimneys,
    twinkle(dt) {
      t += dt;
      if (t < 0.8) return;
      t = 0;
      step += 1;
      bulbs.forEach((_, i) => bulbMesh.setColorAt(i, palette[(i + step) % palette.length]));
      bulbMesh.instanceColor.needsUpdate = true;
    },
  };
}

/** Soft smoke puffs rising from the chimneys and drifting with the wind. */
class ChimneySmoke {
  constructor(chimneys) {
    this.sources = chimneys.filter((_, i) => i % 2 === 0);
    this.perSource = 14;
    const count = this.sources.length * this.perSource;
    this.age = new Float32Array(count).map(() => Math.random() * 4);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const tex = canvasTexture(64, (c, s) => {
      const grd = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      grd.addColorStop(0, 'rgba(220,220,235,.55)');
      grd.addColorStop(1, 'rgba(220,220,235,0)');
      c.fillStyle = grd;
      c.fillRect(0, 0, s, s);
    });
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 2.2, map: tex, transparent: true, depthWrite: false }));
    this.points.frustumCulled = false;
  }

  update(dt) {
    const pos = this.points.geometry.attributes.position;
    for (let i = 0; i < this.age.length; i++) {
      this.age[i] = (this.age[i] + dt) % 4;
      const a = this.age[i];
      const src = this.sources[Math.floor(i / this.perSource)];
      pos.setXYZ(i, src.x + a * 0.6, src.y + a * 1.1, src.z + Math.sin(a + i) * 0.2);
    }
    pos.needsUpdate = true;
  }
}

/** Instanced lamp posts with glowing lanterns. */
function streetLamps() {
  const g = new THREE.Group();
  const count = 8;
  const radius = 15.5;
  const postGeo = mergeGeometries([
    placed(new THREE.CylinderGeometry(0.12, 0.18, 4, 8), { y: 2 }),
    placed(new THREE.CylinderGeometry(0.3, 0.35, 0.3, 8), { y: 0.15 }),
    placed(new THREE.ConeGeometry(0.45, 0.35, 4), { y: 4.75, ry: Math.PI / 4 }),
  ]);
  const posts = new THREE.InstancedMesh(postGeo, new THREE.MeshLambertMaterial({ color: 0x1d2230 }), count);
  const lanterns = new THREE.InstancedMesh(placed(new THREE.BoxGeometry(0.5, 0.6, 0.5), { y: 4.3 }), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd38a).multiplyScalar(GLOW_SCALE.lanterns) }), count);
  const glowMat = new THREE.SpriteMaterial({
    map: canvasTexture(64, (c, s) => {
      const grd = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      grd.addColorStop(0, 'rgba(255,210,140,.9)');
      grd.addColorStop(1, 'rgba(255,180,90,0)');
      c.fillStyle = grd;
      c.fillRect(0, 0, s, s);
    }),
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const m = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.PI / count;
    const p = new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius);
    m.makeTranslation(p.x, 0, p.z);
    posts.setMatrixAt(i, m);
    lanterns.setMatrixAt(i, m);
    const glow = new THREE.Sprite(glowMat);
    glow.position.set(p.x, 4.3, p.z);
    glow.scale.setScalar(3.2);
    g.add(glow);
  }
  posts.castShadow = true;
  g.add(posts, lanterns);
  return g;
}

/** Small snowy firs between the houses. */
function littleFirs() {
  const geo = mergeGeometries([
    placed(new THREE.ConeGeometry(1.2, 2.4, 8), { y: 2 }),
    placed(new THREE.ConeGeometry(0.9, 2, 8), { y: 3.2 }),
  ]);
  const caps = mergeGeometries([placed(new THREE.ConeGeometry(0.55, 0.9, 8), { y: 3.85 })]);
  const count = 14;
  const firs = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0x1f4d34 }), count);
  const tops = new THREE.InstancedMesh(caps, new THREE.MeshLambertMaterial({ color: 0xf4f8ff }), count);
  const m = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    const a = ((i + 0.5) / count) * Math.PI * 2 + 0.1;
    const r = 24 + (i % 2) * 2;
    const s = 0.8 + ((i * 37) % 5) / 10;
    m.compose(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
    firs.setMatrixAt(i, m);
    tops.setMatrixAt(i, m);
  }
  const g = new THREE.Group();
  g.add(firs, tops);
  return g;
}

/** Falling snow as one Points cloud, recycled at the top when it lands. */
class Snowfall {
  constructor({ count, area, height, speed }) {
    this.area = area;
    this.height = height;
    this.speed = speed;
    const pos = new Float32Array(count * 3);
    this.phase = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * area;
      pos[i * 3 + 1] = Math.random() * height;
      pos[i * 3 + 2] = (Math.random() - 0.5) * area;
      this.phase[i] = Math.random() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const tex = canvasTexture(32, (c, s) => {
      const grd = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = grd;
      c.fillRect(0, 0, s, s);
    });
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.28, map: tex, transparent: true, depthWrite: false }));
    this.points.frustumCulled = false;
    this.t = 0;
  }

  update(dt) {
    this.t += dt;
    const pos = this.points.geometry.attributes.position;
    const arr = pos.array;
    for (let i = 0; i < this.phase.length; i++) {
      const k = i * 3;
      arr[k + 1] -= this.speed * dt * (0.7 + (i % 5) * 0.1);
      arr[k] += Math.sin(this.t + this.phase[i]) * dt * 0.4;
      if (arr[k + 1] < 0) arr[k + 1] += this.height;
    }
    pos.needsUpdate = true;
  }
}
