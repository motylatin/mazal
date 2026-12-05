import * as THREE from '../vendor/three/three.module.js';
import { Glow } from '../shared/glow.js';
import { Juice } from '../shared/juice.js';
import { Particles } from '../shared/particles.js';
import { loadPhysics } from '../shared/physics.js';
import * as TWEEN from '../vendor/tween/tween.esm.js';
import { CarnivalAudio } from './audio.js';
import { BalloonWall } from './booths/balloons.js';
import { CanTower } from './booths/cans.js';
import { DuckPond } from './booths/ducks.js';
import { PuppetTheater } from './booths/puppets.js';
import { Robot } from './booths/robot.js';
import { Burst, Confetti, Firework, StarTrail } from './fx.js';
import { BALLS, BOOTHS, FREEZE_SECONDS, PLUSH, RAINBOW_RADIUS, RAINBOW_STREAK } from './levels.js';
import {
  GRAVITY, ScoreKeeper, flightTime, isBoothUnlocked, launchVelocity, starsFor, throwPower,
  totalStars, unlockedBalls, unlockedPlush, weakDrop,
} from './rules.js';
import { BACK_Z, buildFairground } from './scene.js';
import { BALL_DESIGNS, ballTexture, rainbowTexture } from './textures.js';

/**
 * Carnival Pop!: a kid-friendly fairground throwing game (ages 5-10).
 *
 * Aim with the camera cursor or the mouse. Pinch (thumb + index) or press
 * the mouse button to start a throw and let go to throw; holding longer
 * throws harder. Five booths, each unlocked by one star on the one before.
 *
 * Camera input arrives as `camerabrowser:gesture` events from content.js.
 * The cursor's `mode` turns to 'pinch' while the fingers touch, which is
 * what charges a throw. content.js also fires synthetic clicks for pinches;
 * those are untrusted events and are ignored for throwing (but still press
 * menu buttons).
 */

window.__cameraBrowserPractice = true;
window.__cameraBrowserNoSliceAnimation = true;
chrome.tabs.getCurrent().then((tab) => (window.__cameraBrowserTabId = tab?.id));

const BOOTH_CLASSES = { cans: CanTower, ducks: DuckPond, balloons: BalloonWall, puppets: PuppetTheater, robot: Robot };
const BALL_R = 0.13;
const THROW_FROM = new THREE.Vector3(0.35, 1.3, 5.2);
const AIM_ASSIST_PX = 70; // GUESS: snap distance to the nearest target, for small hands
const LEFTOVER_BALL_BONUS = 10;

const $ = (id) => document.getElementById(id);
/** Bloom on the light bulbs, robot eyes and sparkles (see shared/glow.js). GUESS values, tuned by eye. */
const GLOW = { strength: 0.4, radius: 0.4, threshold: 1 };

// ---------- three.js ----------

const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 120);
const CAMERA_Z = 10;
camera.position.set(0, 2.5, CAMERA_Z);
camera.lookAt(0, 2.0, 0);
const fair = buildFairground(scene);
const glow = new Glow(renderer, scene, camera, GLOW);
const juice = new Juice(TWEEN);
const particles = new Particles(scene);
const view = { w: 1, h: 1 };

function resize() {
  view.w = window.innerWidth;
  view.h = window.innerHeight;
  renderer.setSize(view.w, view.h, false);
  glow.setSize(view.w, view.h);
  camera.aspect = view.w / view.h;
  // Narrow windows: pull the camera back so the whole booth stays in view.
  camera.position.z = camera.aspect < 1.5 ? CAMERA_Z * Math.min(1.7, 1.5 / camera.aspect) : CAMERA_Z;
  camera.updateProjectionMatrix();
}

const tmpV = new THREE.Vector3();
function toScreen(v) {
  tmpV.copy(v).project(camera);
  return { x: ((tmpV.x + 1) / 2) * view.w, y: ((1 - tmpV.y) / 2) * view.h, behind: tmpV.z > 1 };
}

// ---------- services the booths use ----------

const audio = new CarnivalAudio();
let effects = [];
const trail = new StarTrail(scene);

const env = {
  audio,
  /** Rapier for booths that want real physics, or null (see shared/physics.js). */
  physics: await loadPhysics(),
  addFx: (fx) => effects.push(fx),
  confetti: (at, colors) => {
    effects.push(new Confetti(scene, at, { colors }));
    // Rubber shreds and a soft pop flash on top of the paper confetti.
    particles.shreds(at, colors.slice(0, 1), { count: 18 });
    particles.puff(at, colors[0], { count: 5, size: 1, life: 0.25 });
  },
  sparkle: (at) => effects.push(new Burst(scene, at, { color: 0xffe066, count: 60, speed: 2, life: 0.9, gravity: 0 })),
  freeze: () => {
    state.frozenFor = FREEZE_SECONDS;
    audio.freeze();
    banner('❄ Freeze! Everything stops for 5 seconds');
  },
  banner: (text) => banner(text),
};

// ---------- progress (stars, prizes, options) ----------

const progress = { stars: {}, ball: 'classic', guide: true, sound: true };

async function loadProgress() {
  try {
    const { carnivalProgress } = await chrome.storage.local.get('carnivalProgress');
    Object.assign(progress, carnivalProgress);
  } catch {
    // Opened outside the extension: play without saving.
  }
  audio.setMuted(!progress.sound);
}

function saveProgress() {
  chrome.storage?.local.set({ carnivalProgress: progress }).catch(() => {});
}

// ---------- game state ----------

const state = {
  mode: 'menu', // menu | playing | results
  boothIndex: 0,
  booth: null,
  keeper: null,
  ballsLeft: 0,
  balls: [], // in flight
  frozenFor: 0,
  timeScale: 1,
  paused: false,
  endIn: null,
};

const aim = { x: 0, y: 0, has: false, source: 'mouse', point: new THREE.Vector3(0, 2, 0), locked: null };
const charge = { start: null };

function boothInfo() {
  return BOOTHS[state.boothIndex];
}

function startBooth(index) {
  audio.resume();
  if (progress.sound) audio.startMusic();
  state.booth?.dispose();
  state.boothIndex = index;
  const info = boothInfo();
  fair.setTheme(info);
  state.booth = new BOOTH_CLASSES[info.id](fair.stage, env);
  state.keeper = new ScoreKeeper(RAINBOW_STREAK);
  state.ballsLeft = info.balls;
  for (const b of state.balls) scene.remove(b.mesh);
  state.balls = [];
  state.frozenFor = 0;
  state.endIn = null;
  charge.start = null;
  setMode('playing');
  $('hud-booth').textContent = `${info.emoji} ${info.name}`;
  const ticks = document.querySelectorAll('.meter .tick');
  info.stars.forEach((s, i) => {
    ticks[i].style.setProperty('--x', `${(s / info.stars[2]) * 100}%`);
    ticks[i].classList.remove('got');
  });
  updateHud();
  banner(info.hint, 3500);
}

function setMode(mode) {
  state.mode = mode;
  document.body.classList.toggle('menu', mode !== 'playing');
  $('hud').hidden = mode !== 'playing';
  $('reticle').hidden = mode !== 'playing';
  for (const p of document.querySelectorAll('.panel')) p.hidden = p.dataset.panel !== mode;
  // In menus the extension's own cursor is used to press buttons; while
  // playing the game draws its reticle instead.
  window.__cameraBrowserHideCursor = mode === 'playing' && !state.paused;
  if (mode === 'menu') renderMenu();
  if (mode !== 'playing') {
    document.body.classList.remove('frozen', 'slowmo');
    aimGuide.visible = false;
  }
}

function toMenu() {
  state.booth?.dispose();
  state.booth = null;
  for (const b of state.balls) scene.remove(b.mesh);
  state.balls = [];
  // Show an empty booth behind the menu.
  fair.setTheme({ ...BOOTHS[0], name: 'Carnival Pop!', emoji: '🎪' });
  setMode('menu');
}

// ---------- aiming ----------

const raycaster = new THREE.Raycaster();
const aimPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.15);

/**
 * Turns the screen cursor into a world aim point: the nearest active target
 * within AIM_ASSIST_PX of the cursor (so little hands don't have to be exact),
 * or else the point on a plane just in front of the targets.
 */
function updateAimPoint() {
  aim.locked = null;
  if (!state.booth) return;
  let best = AIM_ASSIST_PX;
  for (const t of state.booth.activeTargets()) {
    const c = t.center();
    const s = toScreen(c);
    const d = Math.hypot(s.x - aim.x, s.y - aim.y);
    if (d < best) {
      best = d;
      aim.locked = t;
      aim.point.copy(c);
    }
  }
  if (aim.locked) return;
  const ndc = new THREE.Vector2((aim.x / view.w) * 2 - 1, -(aim.y / view.h) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  raycaster.ray.intersectPlane(aimPlane, aim.point);
}

/** Where a throw of this power actually goes (weak throws dip below the aim). */
function throwTarget(power) {
  return aim.point.clone().setY(aim.point.y - weakDrop(power));
}

// Dotted arc showing where the ball will fly.
const GUIDE_DOTS = 28;
const aimGuide = new THREE.Points(
  new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(GUIDE_DOTS * 3), 3)),
  new THREE.PointsMaterial({ color: 0xffffff, size: 0.07, transparent: true, opacity: 0.85, depthWrite: false }),
);
aimGuide.visible = false;
scene.add(aimGuide);

function updateAimGuide(power) {
  aimGuide.visible = progress.guide && state.mode === 'playing' && aim.has;
  if (!aimGuide.visible) return;
  const target = throwTarget(power);
  const T = flightTime(power);
  const v = launchVelocity(THROW_FROM, target, T);
  const pos = aimGuide.geometry.attributes.position;
  for (let i = 0; i < GUIDE_DOTS; i++) {
    const t = (T * (i + 1)) / GUIDE_DOTS;
    pos.setXYZ(i, THROW_FROM.x + v.x * t, THROW_FROM.y + v.y * t - 0.5 * GRAVITY * t * t, THROW_FROM.z + v.z * t);
  }
  pos.needsUpdate = true;
  aimGuide.material.color.set(aim.locked ? 0x9dff8a : 0xffffff);
}

// ---------- throwing ----------

function currentPower(now = performance.now()) {
  return charge.start == null ? 0.6 : throwPower(now - charge.start);
}

function beginCharge() {
  if (state.mode !== 'playing' || state.paused || state.ballsLeft <= 0) return;
  audio.resume();
  if (progress.sound) audio.startMusic();
  charge.start = performance.now();
}

function release() {
  if (charge.start == null) return;
  const power = currentPower();
  charge.start = null;
  if (state.mode !== 'playing' || state.ballsLeft <= 0) return;
  throwBall(power);
}

function makeBallMesh(rainbow) {
  const map = rainbow ? rainbowTexture() : ballTexture(progress.ball);
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(BALL_R, 24, 16),
    new THREE.MeshStandardMaterial({ map, roughness: 0.35, emissive: rainbow ? 0x442244 : 0x000000 }),
  );
  m.castShadow = true;
  return m;
}

function throwBall(power) {
  state.ballsLeft -= 1;
  const rainbow = state.keeper.takeRainbow();
  const target = throwTarget(power);
  const v = launchVelocity(THROW_FROM, target, flightTime(power));
  const mesh = makeBallMesh(rainbow);
  mesh.position.copy(THROW_FROM);
  scene.add(mesh);
  state.balls.push({
    mesh, v: new THREE.Vector3(v.x, v.y, v.z), power, rainbow, hits: [], spent: false, age: 0, impact: null,
    spin: new THREE.Vector3(Math.random() * 10, 8 + power * 10, 0),
  });
  audio.whoosh(power);
  updateHud();
}

/**
 * One physics step for a flying ball: move, hit at most one target (plus a
 * splash for the Rainbow Ball), bounce off the back wall and stop on the
 * ground.
 */
function stepBall(ball, dt) {
  ball.age += dt;
  ball.v.y -= GRAVITY * dt;
  ball.mesh.position.addScaledVector(ball.v, dt);
  ball.mesh.rotation.x -= ball.spin.y * dt;
  const p = ball.mesh.position;
  if (!ball.spent) {
    for (const t of state.booth.activeTargets()) {
      if (t.center(tmpV).distanceTo(p) > t.radius + BALL_R) continue;
      onImpact(ball, t);
      break;
    }
  }
  if (p.z < BACK_Z + BALL_R && ball.v.z < 0) {
    p.z = BACK_Z + BALL_R;
    ball.v.z = Math.abs(ball.v.z) * 0.3;
    ball.spent = true;
  }
  if (p.y < BALL_R) {
    p.y = BALL_R;
    ball.v.y = Math.abs(ball.v.y) * 0.4;
    ball.v.x *= 0.6;
    ball.v.z *= 0.6;
    if (ball.v.y < 0.6 || ball.age > 2.5) ball.done = true;
  }
  if (ball.age > 3.5) ball.done = true;
}

function onImpact(ball, target) {
  ball.spent = true;
  ball.impact = target.center().clone();
  const shot = { power: ball.power, dir: ball.v.clone().normalize(), point: ball.impact };
  const results = [state.booth.hit(target, shot)];
  particles.sparks(ball.impact, 0xfff3b0, { count: 14, speed: 4, life: 0.35, size: 0.16, gravity: 4 });
  // A small camera bump makes the hit feel solid; harder throws bump more.
  juice.kick(camera.position, 'y', -0.04 - 0.06 * ball.power, 380);
  if (ball.rainbow) {
    effects.push(new Burst(scene, ball.impact, { color: 0xffffff, count: 80, speed: 3, life: 0.8, gravity: 0 }));
    for (const c of [0xff4b5c, 0xffe066, 0x4fd67a, 0x3aa0ff, 0x9b6bff]) {
      effects.push(new Burst(scene, ball.impact, { color: c, count: 30, speed: 2.5, life: 0.9, gravity: 0 }));
    }
    for (const t of state.booth.activeTargets()) {
      if (t !== target && t.center(tmpV).distanceTo(ball.impact) < RAINBOW_RADIUS) results.push(state.booth.hit(t, shot));
    }
    audio.sparkle();
  }
  ball.hits.push(...results);
  for (const r of results) if (r.label) floatText(ball.impact, r.label, r.cls ?? 'gold', -40);
  // Bounce back off the target and drop.
  ball.v.set(ball.v.x * 0.3, 1.2, Math.abs(ball.v.z) * 0.25);
}

/** Scores a finished throw: points, combo, Rainbow Ball, HUD. */
function finishBall(ball) {
  scene.remove(ball.mesh);
  ball.mesh.geometry.dispose();
  ball.mesh.material.dispose();
  if (state.mode !== 'playing') return;
  const res = state.keeper.register(ball.hits);
  const at = ball.impact ?? ball.mesh.position;
  if (res.gained > 0) floatText(at, `+${res.gained}`, 'gold', 0);
  if (res.multiplier > 1) floatText(at, `Combo x${res.multiplier}!`, 'combo', 36);
  if (!ball.hits.length && Math.random() < 0.5) floatText(at, pickOne(['So close!', 'Almost!', 'Nice try!']), 'miss', 0);
  if (res.earnedRainbow) {
    audio.sparkle();
    banner('🌈 Rainbow Ball! Your next ball splashes everything nearby');
  }
  updateHud();
}

const pickOne = (a) => a[Math.floor(Math.random() * a.length)];

// ---------- end of a booth ----------

function checkEnd(dt) {
  if (state.endIn != null) {
    state.endIn -= dt;
    if (state.endIn <= 0) showResults();
    return;
  }
  const cleared = state.booth.isCleared();
  if ((cleared || state.ballsLeft <= 0) && !state.balls.length) {
    if (cleared && state.ballsLeft > 0) {
      const bonus = state.ballsLeft * LEFTOVER_BALL_BONUS;
      state.keeper.score += bonus;
      banner(`Bonus +${bonus} for ${state.ballsLeft} spare balls!`);
      state.ballsLeft = 0;
      updateHud();
    }
    state.endIn = cleared ? 2.2 : 1.2;
  }
}

function showResults() {
  state.endIn = null;
  const info = boothInfo();
  const score = state.keeper.score;
  const stars = starsFor(score, info.stars);
  const before = totalStars(progress.stars);
  const plushBefore = unlockedPlush(before).length;
  const ballsBefore = unlockedBalls(before).length;
  progress.stars[info.id] = Math.max(progress.stars[info.id] ?? 0, stars);
  const after = totalStars(progress.stars);
  saveProgress();

  setMode('results');
  $('res-stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'got' : ''}" style="animation-delay:${0.3 + i * 0.35}s">⭐</span>`).join('');
  const nextIndex = state.boothIndex + 1;
  if (stars > 0) {
    $('res-title').textContent = pickOne(['Hooray!', 'Amazing!', 'You did it!', 'Super throw!']);
    $('res-text').textContent = `You scored ${score} points.` + (stars < 3 ? ` Get ${info.stars[stars]} for the next star!` : ' Three stars, wow!');
    celebrate();
  } else {
    $('res-title').textContent = 'Try again!';
    $('res-text').textContent = `You scored ${score} points. Get ${info.stars[0]} for a star. You can do it!`;
  }
  const newPlush = unlockedPlush(after).slice(plushBefore);
  const newBalls = unlockedBalls(after).length > ballsBefore;
  const prizeText = [
    ...newPlush.map((p) => `New prize: ${p.emoji} ${p.name}!`),
    newBalls ? 'New ball design on the Prize Shelf!' : '',
  ].filter(Boolean).join(' ');
  $('res-prize').hidden = !prizeText;
  $('res-prize').textContent = prizeText;
  const canNext = nextIndex < BOOTHS.length && isBoothUnlocked(nextIndex, progress.stars);
  $('btn-next').hidden = !canNext;
  $('btn-next').textContent = canNext ? `Next: ${BOOTHS[nextIndex].emoji} ${BOOTHS[nextIndex].name}` : '';
  $('btn-again').textContent = stars > 0 ? 'Play again' : 'Try again';
}

function celebrate() {
  audio.cheer();
  for (let i = 0; i < 7; i++) {
    setTimeout(() => {
      const from = new THREE.Vector3((Math.random() - 0.5) * 8, 0.5, -1 - Math.random() * 3);
      effects.push(new Firework(scene, from, { onBurst: () => audio.firework() }));
    }, i * 380);
  }
  effects.push(new Confetti(scene, new THREE.Vector3(0, 4, 2), { count: 160, speed: 4 }));
}

// ---------- HUD, text, banners ----------

function updateHud() {
  if (!state.keeper) return;
  const info = boothInfo();
  const score = state.keeper.score;
  if ($('hud-score').textContent !== String(score) && score > 0) juice.punch($('hud-score'));
  $('hud-score').textContent = score;
  $('hud-fill').style.width = `${Math.min(100, (score / info.stars[2]) * 100)}%`;
  document.querySelectorAll('.meter .tick').forEach((t, i) => {
    const got = score >= info.stars[i];
    if (got && !t.classList.contains('got')) audio.bell();
    t.classList.toggle('got', got);
  });
  const balls = $('hud-balls');
  balls.innerHTML = '';
  for (let i = 0; i < info.balls; i++) {
    const dot = document.createElement('i');
    if (i >= state.ballsLeft) dot.className = 'used';
    balls.append(dot);
  }
  const streak = state.keeper.streak;
  $('hud-combo').hidden = streak < 2;
  $('hud-combo').textContent = `Combo x${Math.min(streak, 5)}`;
  $('hud-rainbow').hidden = !state.keeper.rainbowReady;
}

function floatText(world, text, cls, dy = 0) {
  const s = toScreen(world);
  const el = document.createElement('div');
  el.className = `float ${cls}`;
  el.textContent = text;
  el.style.left = `${Math.min(Math.max(s.x, 80), view.w - 80)}px`;
  el.style.top = `${s.y + dy}px`;
  $('floats').append(el);
  el.addEventListener('animationend', () => el.remove());
}

let bannerTimer = null;
function banner(text, ms = 2200) {
  const el = $('banner');
  el.textContent = text;
  el.hidden = false;
  // Restart the entrance animation.
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = '';
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => (el.hidden = true), ms);
}

function renderReticle(now) {
  const r = $('reticle');
  r.style.transform = `translate(${aim.x}px, ${aim.y}px)`;
  const charging = charge.start != null;
  r.classList.toggle('charging', charging);
  r.classList.toggle('locked', !!aim.locked);
  r.style.setProperty('--p', charging ? ((currentPower(now) - 0.35) / 0.65).toFixed(3) : 0);
  r.hidden = state.mode !== 'playing' || !aim.has;
}

// ---------- menu ----------

function renderMenu() {
  const total = totalStars(progress.stars);
  $('total-stars').textContent = `⭐ ${total} / ${BOOTHS.length * 3}`;
  const booths = $('booths');
  booths.innerHTML = '';
  BOOTHS.forEach((b, i) => {
    const open = isBoothUnlocked(i, progress.stars);
    const got = progress.stars[b.id] ?? 0;
    const btn = document.createElement('button');
    btn.className = 'booth';
    btn.style.setProperty('--c', b.wall);
    btn.disabled = !open;
    btn.innerHTML = `<span class="emoji">${open ? b.emoji : '🔒'}</span><span class="name">${b.name}</span>`
      + (open ? `<span class="stars">${'★'.repeat(got)}${'☆'.repeat(3 - got)}</span>`
        : `<span class="lock">Win a ⭐ at ${BOOTHS[i - 1].name}</span>`);
    btn.addEventListener('click', () => startBooth(i));
    booths.append(btn);
  });
  $('plush').innerHTML = PLUSH.map((p) => (total >= p.stars
    ? `<span title="${p.name}">${p.emoji}</span>`
    : `<span class="locked" title="${p.stars} stars">${p.emoji}</span>`)).join('');
  const picks = $('ball-picks');
  picks.innerHTML = '';
  const open = unlockedBalls(total);
  for (const b of BALLS) {
    const btn = document.createElement('button');
    btn.title = open.includes(b.id) ? BALL_DESIGNS[b.id].name : `${b.stars} stars`;
    btn.disabled = !open.includes(b.id);
    btn.classList.toggle('on', progress.ball === b.id);
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 64;
    BALL_DESIGNS[b.id].paint(c.getContext('2d'), 128, 64);
    btn.append(c);
    btn.addEventListener('click', () => {
      progress.ball = b.id;
      saveProgress();
      renderMenu();
    });
    picks.append(btn);
  }
  $('opt-guide').checked = progress.guide;
  $('opt-sound').checked = progress.sound;
}

function setSound(on) {
  progress.sound = on;
  audio.setMuted(!on);
  if (on) {
    audio.resume();
    audio.startMusic();
  } else {
    audio.stopMusic();
  }
  $('btn-sound').textContent = on ? '🔊' : '🔇';
  saveProgress();
}

// ---------- main loop ----------

let last = performance.now();
function frame(now) {
  const realDt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const playing = state.mode === 'playing' && !state.paused;

  // Slow motion while a ball closes in on the deciding target.
  let wantSlow = false;
  if (playing && state.booth) {
    for (const b of state.balls) {
      if (b.spent) continue;
      for (const t of state.booth.activeTargets()) {
        const near = t.center(tmpV).distanceTo(b.mesh.position) < 1.3;
        if (near && (state.ballsLeft === 0 || state.booth.isFinal(t))) wantSlow = true;
      }
    }
  }
  state.timeScale += ((wantSlow ? 0.3 : 1) - state.timeScale) * Math.min(1, realDt * 10);
  document.body.classList.toggle('slowmo', wantSlow);
  const dt = realDt * state.timeScale;

  fair.update(realDt);
  if (playing && state.booth) {
    if (state.frozenFor > 0) state.frozenFor = Math.max(0, state.frozenFor - dt);
    const frozen = state.frozenFor > 0;
    document.body.classList.toggle('frozen', frozen);
    $('hud-freeze').hidden = !frozen;
    $('hud-freeze').querySelector('span').textContent = Math.ceil(state.frozenFor);
    state.booth.update(dt, { frozen });
    for (const b of state.balls) {
      const steps = 4; // substeps so fast balls can't skip through a target
      for (let i = 0; i < steps && !b.done; i++) stepBall(b, dt / steps);
    }
    const flying = state.balls.find((b) => !b.spent);
    trail.update(dt, flying?.mesh.position, flying?.rainbow ? 0xff8fd1 : 0xfff07a);
    for (const b of state.balls.filter((x) => x.done)) finishBall(b);
    state.balls = state.balls.filter((b) => !b.done);
    updateAimPoint();
    updateAimGuide(currentPower(now));
    checkEnd(dt);
  } else {
    trail.update(realDt, null);
    if (state.booth && state.mode === 'results') state.booth.update(realDt, { frozen: false });
  }
  effects = effects.filter((e) => e.update(state.mode === 'playing' ? dt : realDt));
  renderReticle(now);
  particles.update(state.mode === 'playing' ? dt : realDt);
  juice.update();
  glow.render(realDt);
  requestAnimationFrame(frame);
}

// ---------- input ----------

function setAim(x, y, source) {
  aim.x = x;
  aim.y = y;
  aim.has = true;
  aim.source = source;
}

let lastMode = null;
/**
 * Pause state follows the camera's: 'paused' events, and the `paused` flag
 * every cursor event carries (so a missed event can never leave the game
 * stuck). While paused the extension's own cursor is shown, so its ring
 * shows the open-palm hold that resumes.
 */
function setPaused(paused) {
  if (paused === state.paused) return;
  state.paused = paused;
  $('paused').hidden = !paused;
  if (paused) charge.start = null;
  window.__cameraBrowserHideCursor = state.mode === 'playing' && !paused;
}

window.addEventListener('camerabrowser:gesture', ({ detail: e }) => {
  if (e.type === 'paused') setPaused(e.paused);
  if (e.type !== 'cursor') return;
  setPaused(!!e.paused);
  if (!e.visible || e.paused) {
    // Hand lost mid-throw: throw anyway rather than swallow it.
    if (lastMode === 'pinch') release();
    lastMode = null;
    return;
  }
  setAim(e.x * view.w, e.y * view.h, 'camera');
  if (e.mode === 'pinch' && lastMode !== 'pinch') beginCharge();
  if (e.mode !== 'pinch' && lastMode === 'pinch') release();
  lastMode = e.mode;
});

canvas.addEventListener('pointermove', (e) => {
  if (e.isTrusted) setAim(e.clientX, e.clientY, 'mouse');
});
canvas.addEventListener('pointerdown', (e) => {
  if (!e.isTrusted || e.button !== 0) return;
  setAim(e.clientX, e.clientY, 'mouse');
  beginCharge();
});
window.addEventListener('pointerup', (e) => {
  if (e.isTrusted && aim.source === 'mouse') release();
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') toMenu();
});

$('btn-home').addEventListener('click', toMenu);
$('btn-resume').addEventListener('click', () => chrome.runtime.sendMessage({ type: 'toggle-pause' }).catch(() => {}));
$('btn-booths').addEventListener('click', toMenu);
$('btn-again').addEventListener('click', () => startBooth(state.boothIndex));
$('btn-next').addEventListener('click', () => startBooth(state.boothIndex + 1));
$('btn-sound').addEventListener('click', () => setSound(!progress.sound));
$('opt-sound').addEventListener('change', (e) => setSound(e.target.checked));
$('opt-guide').addEventListener('change', (e) => {
  progress.guide = e.target.checked;
  saveProgress();
});
window.addEventListener('resize', resize);
// Any first interaction unlocks audio (browsers block it until then).
window.addEventListener('pointerdown', () => audio.resume(), { once: true });

resize();
await loadProgress();
$('btn-sound').textContent = progress.sound ? '🔊' : '🔇';
toMenu();
requestAnimationFrame(frame);

// Handy for automated checks and debugging from the console.
window.__carnival = { state, progress, startBooth, aim };
