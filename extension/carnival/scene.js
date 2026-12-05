import * as THREE from '../vendor/three/three.module.js';
import { stripes, wood } from './textures.js';

/**
 * Light bulbs are drawn brighter than white (colour scale > 1) so the bloom
 * picks them out (shared/glow.js only glows channels above its threshold).
 * GUESS, tuned by eye.
 */
const BULB_GLOW = 1.9;
/** The warm lamp hanging just in front of the booth; booths can scale it with `warmLight` in levels.js. */
const WARM_LIGHT = 8;

/**
 * The fairground around the booth: dusk sky, grass, background tents, a
 * slowly turning big wheel, the booth frame (striped awning, posts, counter)
 * and twinkling string lights. Booth-specific targets are added by the booth
 * modules into `booth.stage`.
 *
 * Layout (metres): the booth's back wall is at z = -0.6, targets stand around
 * z = 0, the counter's front is at z = 3, and the camera is at z = 10.
 */

export const COUNTER_Z = 3;
export const COUNTER_TOP = 1.0;
export const BACK_Z = -0.6;

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });

function skyTexture() {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#1b1f5e');
  g.addColorStop(0.55, '#7a4fb8');
  g.addColorStop(0.85, '#ff9e7a');
  g.addColorStop(1, '#ffd9a0');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A striped circus tent: cylinder walls with a cone roof and a flag. */
function tent(a, b, radius = 2.2) {
  const g = new THREE.Group();
  const tex = stripes(a, b, 16).clone();
  tex.wrapS = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  const walls = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 2.2, 24, 1, true), mat(0xffffff, { map: tex, side: THREE.DoubleSide }));
  walls.position.y = 1.1;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(radius * 1.15, 2.2, 24), mat(0xffffff, { map: tex }));
  roof.position.y = 3.3;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9), mat(0x885533));
  pole.position.y = 4.8;
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.3), mat(a, { side: THREE.DoubleSide }));
  flag.position.set(0.25, 5.05, 0);
  g.add(walls, roof, pole, flag);
  g.userData.flag = flag;
  return g;
}

function bigWheel() {
  const g = new THREE.Group();
  const wheel = new THREE.Group();
  const rimMat = mat(0xffffff, { emissive: 0x442266, emissiveIntensity: 0.4 });
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(5, 0.1, 8, 64), rimMat));
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.05, 6, 64), rimMat));
  const cars = [];
  const colors = [0xff4b5c, 0xffd23f, 0x4fd67a, 0x3aa0ff, 0x9b6bff, 0xff8fd1];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 5), rimMat);
    spoke.rotation.z = a;
    spoke.position.set(Math.sin(-a) * 2.5, Math.cos(a) * 2.5, 0);
    wheel.add(spoke);
    const car = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.5), mat(colors[i % colors.length]));
    car.position.set(Math.cos(a) * 5, Math.sin(a) * 5 - 0.35, 0);
    wheel.add(car);
    cars.push(car);
  }
  const legMat = mat(0xdddddd);
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 6.6), legMat);
    leg.position.set(s * 1.6, -2.7, 0);
    leg.rotation.z = s * 0.3;
    g.add(leg);
  }
  g.add(wheel);
  g.userData = { wheel, cars };
  return g;
}

/**
 * A sagging string of bulbs between two points. Bulbs are one InstancedMesh
 * so twinkling them is cheap.
 */
function stringLights(from, to, count, sag) {
  const curve = new THREE.QuadraticBezierCurve3(
    from,
    new THREE.Vector3((from.x + to.x) / 2, (from.y + to.y) / 2 - sag * 2, (from.z + to.z) / 2),
    to,
  );
  const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.008, 4), mat(0x222222));
  const bulbs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.06, 10, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(BULB_GLOW) }),
    count,
  );
  const colors = [0xffe066, 0xff6f91, 0x7fd4ff, 0x9dff8a, 0xffb347];
  const m = new THREE.Matrix4();
  const base = [];
  for (let i = 0; i < count; i++) {
    const p = curve.getPoint((i + 0.5) / count);
    m.makeTranslation(p.x, p.y - 0.06, p.z);
    bulbs.setMatrixAt(i, m);
    const c = new THREE.Color(colors[i % colors.length]);
    base.push(c);
    bulbs.setColorAt(i, c);
  }
  const g = new THREE.Group();
  g.add(wire, bulbs);
  g.userData = { bulbs, base };
  return g;
}

/**
 * Scalloped valance hanging from the awning: a row of half discs.
 */
function scallops(width, y, z, a, b) {
  const g = new THREE.Group();
  const n = 16;
  const r = width / n / 2;
  for (let i = 0; i < n; i++) {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 16, Math.PI, Math.PI), mat(i % 2 ? b : a, { side: THREE.DoubleSide }));
    disc.position.set(-width / 2 + r + i * 2 * r, y, z);
    g.add(disc);
  }
  return g;
}

export function buildFairground(scene) {
  scene.background = skyTexture();
  scene.fog = new THREE.Fog(0x6a4aa0, 18, 45);

  scene.add(new THREE.HemisphereLight(0xffe8d0, 0x3a2a5a, 1.3));
  const sun = new THREE.DirectionalLight(0xfff1dd, 2.0);
  sun.position.set(3, 8, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -1, near: 1, far: 20 });
  scene.add(sun);
  const warm = new THREE.PointLight(0xffb36b, WARM_LIGHT, 9);
  warm.position.set(0, 3.6, 1.8);
  scene.add(warm);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), mat(0x4f9a4a, { roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const path = new THREE.Mesh(new THREE.PlaneGeometry(9, 14), mat(0xd9b07a, { roughness: 1 }));
  path.rotation.x = -Math.PI / 2;
  path.position.set(0, 0.01, 5);
  scene.add(path);

  // Background attractions.
  const tents = [
    [tent('#ff4b5c', '#ffffff'), -11, -12],
    [tent('#3aa0ff', '#ffe066', 2.8), 10, -14],
    [tent('#9b6bff', '#ffffff', 1.8), 6.5, -8],
    [tent('#4fd67a', '#ffffff', 1.6), -6.5, -7],
  ];
  for (const [t, x, z] of tents) {
    t.position.set(x, 0, z);
    scene.add(t);
  }
  const wheel = bigWheel();
  wheel.position.set(-2, 6.4, -20);
  scene.add(wheel);

  // ---------- booth frame ----------
  const booth = new THREE.Group();
  scene.add(booth);

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(8, 4.4, 0.2), mat(0x2f6fd6));
  backWall.position.set(0, 2.2, BACK_Z - 0.1);
  backWall.receiveShadow = true;
  booth.add(backWall);

  const postTex = stripes('#ffffff', '#ff4b5c', 14).clone();
  postTex.wrapS = postTex.wrapT = THREE.RepeatWrapping;
  postTex.rotation = Math.PI / 4;
  postTex.repeat.set(1, 4);
  postTex.needsUpdate = true;
  for (const x of [-3.9, 3.9]) {
    for (const z of [BACK_Z, COUNTER_Z]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 4.6, 16), mat(0xffffff, { map: postTex }));
      post.position.set(x, 2.3, z);
      post.castShadow = true;
      booth.add(post);
    }
  }
  const sideMat = mat(0x2f6fd6);
  for (const x of [-3.95, 3.95]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.1, 4.4, COUNTER_Z - BACK_Z), sideMat);
    side.position.set(x, 2.2, (COUNTER_Z + BACK_Z) / 2);
    booth.add(side);
  }

  const awningMat = mat(0xffffff, { side: THREE.DoubleSide });
  const awning = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 4.4), awningMat);
  awning.position.set(0, 4.75, (COUNTER_Z + BACK_Z) / 2 + 0.3);
  awning.rotation.x = -Math.PI / 2 + 0.28;
  booth.add(awning);
  let valance = null;

  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 0.55), new THREE.MeshBasicMaterial({ transparent: true }));
  // High enough that it only hides what is above the targets.
  sign.position.set(0, 3.74, COUNTER_Z + 0.45);
  booth.add(sign);

  const counterTex = wood('#c98a4b');
  const counter = new THREE.Mesh(new THREE.BoxGeometry(8, COUNTER_TOP, 0.7), mat(0xffffff, { map: counterTex }));
  counter.position.set(0, COUNTER_TOP / 2, COUNTER_Z + 0.2);
  counter.receiveShadow = true;
  booth.add(counter);
  const counterFront = new THREE.Mesh(new THREE.PlaneGeometry(8, 0.9), mat(0xffffff, { map: stripes('#ff4b5c', '#ffffff', 20) }));
  counterFront.position.set(0, COUNTER_TOP / 2, COUNTER_Z + 0.56);
  booth.add(counterFront);
  // A bucket of balls on the counter, for looks.
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.4, 20), mat(0x3aa0ff, { metalness: 0.4 }));
  bucket.position.set(3.1, COUNTER_TOP + 0.2, COUNTER_Z + 0.2);
  booth.add(bucket);
  for (let i = 0; i < 5; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), mat([0xff4b5c, 0xffd23f, 0x4fd67a][i % 3]));
    b.position.set(3.1 + Math.cos(i * 1.3) * 0.12, COUNTER_TOP + 0.42, COUNTER_Z + 0.2 + Math.sin(i * 1.3) * 0.12);
    booth.add(b);
  }

  const lights = [
    stringLights(new THREE.Vector3(-3.9, 4.5, COUNTER_Z), new THREE.Vector3(3.9, 4.5, COUNTER_Z), 22, 0.25),
    stringLights(new THREE.Vector3(-3.9, 4.0, BACK_Z + 0.05), new THREE.Vector3(3.9, 4.0, BACK_Z + 0.05), 18, 0.2),
    stringLights(new THREE.Vector3(-3.9, 4.6, COUNTER_Z), new THREE.Vector3(-11, 4.6, -10), 24, 0.6),
    stringLights(new THREE.Vector3(3.9, 4.6, COUNTER_Z), new THREE.Vector3(10, 5, -12), 24, 0.6),
  ];
  for (const l of lights) scene.add(l);

  // The stage is where booth modules put their targets.
  const stage = new THREE.Group();
  scene.add(stage);

  /** Recolours the booth and paints its name on the sign. */
  function setTheme(info) {
    warm.intensity = WARM_LIGHT * (info.warmLight ?? 1);
    backWall.material.color.set(info.wall);
    sideMat.color.set(info.wall);
    const tex = stripes(info.awning[0], info.awning[1], 14);
    awningMat.map = tex;
    awningMat.needsUpdate = true;
    if (valance) booth.remove(valance);
    // Hangs off the awning's front edge (y 4.14, z 3.61 after its tilt).
    valance = scallops(8.4, 4.12, COUNTER_Z + 0.64, info.awning[0], info.awning[1]);
    booth.add(valance);
    sign.material.map?.dispose();
    sign.material.map = signTexture(`${info.emoji} ${info.name} ${info.emoji}`);
    sign.material.needsUpdate = true;
  }

  let t = 0;
  function update(dt) {
    t += dt;
    wheel.userData.wheel.rotation.z += dt * 0.12;
    for (const car of wheel.userData.cars) car.rotation.z = -wheel.userData.wheel.rotation.z;
    for (const [tnt] of tents) tnt.userData.flag.rotation.y = Math.sin(t * 3 + tnt.position.x) * 0.4;
    // Chasing twinkle: brightness wave travelling along each string.
    const c = new THREE.Color();
    for (const l of lights) {
      const { bulbs, base } = l.userData;
      for (let i = 0; i < base.length; i++) {
        const k = 0.55 + 0.45 * Math.max(0, Math.sin(t * 3 - i * 0.7));
        bulbs.setColorAt(i, c.copy(base[i]).multiplyScalar(k));
      }
      bulbs.instanceColor.needsUpdate = true;
    }
  }

  return { stage, setTheme, update };
}

function signTexture(text) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 196;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff3c4';
  roundRect(ctx, 8, 8, 1008, 180, 60);
  ctx.fill();
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#ff4b5c';
  ctx.stroke();
  ctx.fillStyle = '#7a2a8a';
  ctx.font = 'bold 96px "Comic Sans MS", "Chalkboard SE", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 512, 104, 960);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
