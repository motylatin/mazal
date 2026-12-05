import * as THREE from '../vendor/three/three.module.js';
import { Glow } from '../shared/glow.js';
import { Juice } from '../shared/juice.js';
import { Particles } from '../shared/particles.js';
import * as TWEEN from '../vendor/tween/tween.esm.js';
import { Sfx } from '../shared/sfx.js';
import { Blade } from './blade.js';
import { FallingHalves, SparkBurst } from './effects.js';
import { makeMine, makePrism, shatterPrism } from './entities.js';
import { LEVELS, LIVES, POINTS, levelParams } from './levels.js';
import { SOUNDS } from './sounds.js';

/**
 * Prism Slash: an original slicing game for practising fast, accurate hand
 * swipes. Glowing prisms are tossed up; swipe the camera cursor through them
 * and avoid the spiked mines.
 *
 * Input comes from the CameraBrowser cursor (content.js re-dispatches it as
 * `camerabrowser:gesture` events) or from the mouse, so it can be tried
 * without the camera too.
 */

// Tell content.js this is an extension practice page (no real tab actions),
// that the game draws its own blade while playing, and not to play the
// page-falling animation if the slice gesture fires here.
window.__cameraBrowserPractice = true;
window.__cameraBrowserNoSliceAnimation = true;
chrome.tabs.getCurrent().then((tab) => (window.__cameraBrowserTabId = tab?.id));

const $ = (id) => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const GRAVITY = 9;
/** Bloom on the glowing prisms and sparks (see shared/glow.js). GUESS values, tuned by eye. */
const GLOW = { strength: 0.55, radius: 0.2, threshold: 1.3 };

// ---------- three.js scene ----------

const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
camera.position.z = 12;
scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x201030, 1.4));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(3, 6, 8);
scene.add(sun);
const glow = new Glow(renderer, scene, camera, GLOW);
const juice = new Juice(TWEEN);
const particles = new Particles(scene);
const sfx = new Sfx(SOUNDS);

/** Far-away specks for depth. */
function starfield() {
  const n = 500;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([rand(-40, 40), rand(-25, 25), rand(-40, -15)], i * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ color: 0x8fb4ff, size: 0.08, transparent: true, opacity: 0.7 }));
}
const stars = starfield();
scene.add(stars);

/** Half the visible width / height of the z = 0 play plane, in world units. */
const view = { halfW: 1, halfH: 1, w: 1, h: 1 };

function resize() {
  view.w = window.innerWidth;
  view.h = window.innerHeight;
  renderer.setSize(view.w, view.h, false);
  glow.setSize(view.w, view.h);
  camera.aspect = view.w / view.h;
  camera.updateProjectionMatrix();
  view.halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
  view.halfW = view.halfH * camera.aspect;
  trail.width = view.w * devicePixelRatio;
  trail.height = view.h * devicePixelRatio;
}

/** World position (z = 0 plane) to screen pixels. */
const tmp = new THREE.Vector3();
function toScreen(v) {
  tmp.copy(v).project(camera);
  return { x: ((tmp.x + 1) / 2) * view.w, y: ((1 - tmp.y) / 2) * view.h };
}
const worldToPx = (units) => (units / view.halfH) * (view.h / 2);

// ---------- blade ----------

const trail = $('trail');
const trailCtx = trail.getContext('2d');
const blade = new Blade();
/** Hits within one swipe, for combos. */
let swipe = { hits: 0, lastHit: 0 };

function bladeInput(x, y) {
  const now = performance.now();
  const seg = blade.add(x, y, now);
  if (!seg?.cutting) return;
  if (state.mode === 'playing') cutThrough(seg, now);
  else if (menuGem && Blade.hits(seg, ...menuGemScreen())) startFromMenuGem(seg);
}

function drawTrail(now) {
  blade.prune(now);
  const ctx = trailCtx;
  const dpr = devicePixelRatio;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, view.w, view.h);
  const pts = blade.points;
  if (pts.length < 2) return;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = '#7fe8ff';
  ctx.shadowBlur = 18;
  for (let i = 1; i < pts.length; i++) {
    const age = (now - pts[i].t) / blade.trailMs;
    ctx.strokeStyle = `rgba(235,250,255,${Math.max(0, 1 - age)})`;
    ctx.lineWidth = Math.max(1, 12 * (1 - age));
    ctx.beginPath();
    ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
    ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }
}

// ---------- game state ----------

const state = {
  mode: 'menu', // menu | playing | levelDone | gameOver | won
  level: 0,
  score: 0,
  sliced: 0,
  lives: LIVES,
  spawnTimer: 0,
  paused: false,
  unlocked: 1,
};
/** Live objects: { obj: THREE.Group, v: Vector3, spin: Vector3, risen: boolean } */
let flying = [];
let effects = [];

function spawnWave() {
  const lvl = levelParams(state.level, state.sliced);
  const count = randInt(...lvl.perWave);
  for (let i = 0; i < count; i++) {
    const isMine = Math.random() < lvl.mineChance;
    const obj = isMine ? makeMine() : makePrism({ gold: Math.random() < lvl.goldChance });
    const x = rand(-view.halfW * 0.6, view.halfW * 0.6);
    const y = -view.halfH - 1;
    const peak = rand(-0.1, 0.75) * view.halfH;
    obj.position.set(x, y, 0);
    const v = new THREE.Vector3(-x * 0.22 + rand(-0.8, 0.8), Math.sqrt(2 * GRAVITY * (peak - y)), 0);
    flying.push({ obj, v, spin: new THREE.Vector3(rand(-3, 3), rand(-3, 3), rand(-2, 2)), risen: false });
    scene.add(obj);
  }
}

function removeFlying(entry) {
  scene.remove(entry.obj);
  flying = flying.filter((f) => f !== entry);
}

function cutThrough(seg, now) {
  if (now - swipe.lastHit > 300) swipe = { hits: 0, lastHit: now };
  for (const entry of [...flying]) {
    const p = toScreen(entry.obj.position);
    const r = worldToPx(entry.obj.userData.radius) * 1.15;
    if (!Blade.hits(seg, p.x, p.y, r)) continue;
    if (entry.obj.userData.kind === 'mine') hitMine(entry);
    else slicePrism(entry, seg, now);
  }
}

function slicePrism(entry, seg, now) {
  const { obj } = entry;
  // Swipe direction in world space (screen y points down, world y up).
  const dir = new THREE.Vector3(seg.bx - seg.ax, -(seg.by - seg.ay), 0).normalize();
  const across = new THREE.Vector3(-dir.y, dir.x, 0);
  effects.push(new FallingHalves(scene, shatterPrism(obj, across), across, entry.v));
  effects.push(new SparkBurst(scene, obj.position, obj.userData.color, 20));
  // Streaking sparks fly out along the cut, with a soft flash of the gem's colour.
  particles.sparks(obj.position, obj.userData.color, { count: obj.userData.kind === 'gold' ? 60 : 36 });
  particles.puff(obj.position, obj.userData.color, { count: 6, size: 1.4, life: 0.3 });
  removeFlying(entry);

  const gold = obj.userData.kind === 'gold';
  swipe.hits += 1;
  swipe.lastHit = now;
  let points = gold ? POINTS.gold : POINTS.prism;
  if (swipe.hits >= 2) {
    points += POINTS.comboPerExtra;
    floatText(`Combo ×${swipe.hits}`, seg.bx, seg.by - 30, 'combo');
  }
  state.score += points;
  state.sliced += 1;
  floatText(`+${points}`, seg.bx, seg.by, gold ? 'gold' : '');
  // Each extra prism in one swipe sounds a little higher.
  sfx.play('slice', { pitch: 1 + 0.12 * (swipe.hits - 1) });
  if (gold) sfx.play('gold');
  if (swipe.hits >= 2) sfx.play('combo', { volume: 0.7, pitch: 1 + 0.1 * (swipe.hits - 2) });
  updateHud();
  juice.punch($('hud-score'), { scale: gold ? 1.6 : 1.3 });
  if (state.sliced >= LEVELS[state.level].goal) levelComplete();
}

function hitMine(entry) {
  effects.push(new SparkBurst(scene, entry.obj.position, 0xff3048, 40, 10));
  particles.sparks(entry.obj.position, 0xff6a20, { count: 80, speed: 13, life: 0.7, size: 0.32 });
  particles.puff(entry.obj.position, 0xff3048, { count: 12, size: 2.2, life: 0.5 });
  removeFlying(entry);
  shake();
  sfx.play('mine');
  juice.kick(camera.position, 'y', 0.5);
  const p = toScreen(entry.obj.position);
  floatText('Mine!', p.x, p.y, 'bad');
  loseLife();
}

function loseLife() {
  state.lives -= 1;
  document.body.classList.remove('hurt');
  void document.body.offsetWidth;
  document.body.classList.add('hurt');
  updateHud();
  juice.punch($('hud-lives'), { scale: 1.6, ms: 600 });
  if (state.lives <= 0) gameOver();
}

function shake() {
  document.body.classList.remove('shake');
  void document.body.offsetWidth;
  document.body.classList.add('shake');
}

function floatText(text, x, y, kind) {
  const el = Object.assign(document.createElement('div'), { className: `float ${kind}`, textContent: text });
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  $('floats').append(el);
  el.addEventListener('animationend', () => el.remove());
}

// ---------- flow between screens ----------

function clearField() {
  for (const f of flying) scene.remove(f.obj);
  flying = [];
}

function startLevel(index) {
  clearField();
  removeMenuGem();
  Object.assign(state, { mode: 'playing', level: index, sliced: 0, lives: LIVES, spawnTimer: 0.6 });
  if (index === 0) state.score = 0;
  window.__cameraBrowserHideCursor = true;
  showPanel(null);
  updateHud();
  floatText(LEVELS[index].name, view.w / 2, view.h * 0.4, 'title');
}

function levelComplete() {
  for (const f of flying) effects.push(new SparkBurst(scene, f.obj.position, 0xffffff, 20, 3));
  clearField();
  const last = state.level === LEVELS.length - 1;
  state.unlocked = Math.max(state.unlocked, Math.min(LEVELS.length, state.level + 2));
  saveProgress();
  sfx.play('level');
  if (last) {
    state.mode = 'won';
    showPanel('won');
    $('won-score').textContent = state.score;
    addMenuGem('MENU');
  } else {
    state.mode = 'levelDone';
    $('done-title').textContent = `${LEVELS[state.level].name} cleared!`;
    $('done-score').textContent = state.score;
    showPanel('done');
    addMenuGem('NEXT');
  }
}

function gameOver() {
  clearField();
  state.mode = 'gameOver';
  sfx.play('gameOver');
  $('over-score').textContent = state.score;
  showPanel('over');
  addMenuGem('RETRY');
}

function toMenu() {
  clearField();
  state.mode = 'menu';
  renderLevelButtons();
  showPanel('menu');
  addMenuGem('START');
}

function showPanel(name) {
  for (const p of document.querySelectorAll('.panel')) p.hidden = p.dataset.panel !== name;
  if (name) window.__cameraBrowserHideCursor = false;
  $('hud').hidden = name === 'menu';
}

function primaryAction() {
  if (state.mode === 'menu') startLevel(Math.min(state.unlocked, LEVELS.length) - 1);
  else if (state.mode === 'levelDone') startLevel(state.level + 1);
  else if (state.mode === 'gameOver') startLevel(state.level);
  else if (state.mode === 'won') toMenu();
}

// ---------- the big prism you slice to start / continue ----------

let menuGem = null;

function addMenuGem(label) {
  removeMenuGem();
  menuGem = makePrism();
  menuGem.scale.setScalar(1.8);
  menuGem.position.set(0, -view.halfH * 0.55, 0);
  scene.add(menuGem);
  juice.boing(menuGem, { from: 0.3, ms: 900 });
  $('gem-label').textContent = `Slice to ${label.toLowerCase()}`;
  $('gem-label').hidden = false;
}

function removeMenuGem() {
  if (menuGem) scene.remove(menuGem);
  menuGem = null;
  $('gem-label').hidden = true;
}

function menuGemScreen() {
  const p = toScreen(menuGem.position);
  return [p.x, p.y, worldToPx(menuGem.userData.radius * 1.8) * 1.2];
}

function startFromMenuGem(seg) {
  const dir = new THREE.Vector3(seg.bx - seg.ax, -(seg.by - seg.ay), 0).normalize();
  const across = new THREE.Vector3(-dir.y, dir.x, 0);
  effects.push(new FallingHalves(scene, shatterPrism(menuGem, across), across, new THREE.Vector3()));
  effects.push(new SparkBurst(scene, menuGem.position, menuGem.userData.color, 70, 8));
  particles.sparks(menuGem.position, menuGem.userData.color, { count: 70, speed: 12 });
  removeMenuGem();
  sfx.play('slice', { pitch: 0.8 });
  setTimeout(primaryAction, 350);
}

// ---------- HUD, progress ----------

function updateHud() {
  const lvl = LEVELS[state.level];
  $('hud-level').textContent = `Level ${state.level + 1}: ${lvl.name}`;
  $('hud-progress').textContent = `${Math.min(state.sliced, lvl.goal)} / ${lvl.goal}`;
  $('hud-score').textContent = state.score;
  $('hud-lives').textContent = '◆'.repeat(Math.max(0, state.lives)) + '◇'.repeat(Math.max(0, LIVES - state.lives));
}

function renderLevelButtons() {
  const wrap = $('levels');
  wrap.replaceChildren(
    ...LEVELS.map((lvl, i) => {
      const b = Object.assign(document.createElement('button'), {
        className: 'level',
        textContent: `${i >= state.unlocked ? '🔒 ' : ''}${i + 1}. ${lvl.name}`,
        disabled: i >= state.unlocked,
      });
      b.addEventListener('click', () => startLevel(i));
      return b;
    }),
  );
}

async function loadProgress() {
  try {
    const { gameProgress, prismSound = true } = await chrome.storage.local.get(['gameProgress', 'prismSound']);
    $('sound').checked = prismSound;
    sfx.setMuted(!prismSound);
    state.unlocked = Math.max(1, Math.min(LEVELS.length, gameProgress?.unlocked ?? 1));
  } catch {
    state.unlocked = 1;
  }
}

function saveProgress() {
  chrome.storage.local.set({ gameProgress: { unlocked: state.unlocked } }).catch(() => {});
}

// ---------- main loop ----------

const clock = new THREE.Clock();

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const now = performance.now();
  const playing = state.mode === 'playing' && !state.paused;

  if (playing) {
    const lvl = levelParams(state.level, state.sliced);
    const gdt = dt * lvl.speed;
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      spawnWave();
      state.spawnTimer = lvl.spawnEvery * rand(0.8, 1.2);
    }
    for (const entry of [...flying]) {
      entry.v.y -= GRAVITY * gdt;
      entry.obj.position.addScaledVector(entry.v, gdt);
      entry.obj.rotation.x += entry.spin.x * gdt;
      entry.obj.rotation.y += entry.spin.y * gdt;
      if (entry.obj.position.y > -view.halfH) entry.risen = true;
      if (entry.risen && entry.obj.position.y < -view.halfH - 1.5) {
        removeFlying(entry);
        if (entry.obj.userData.kind !== 'mine' && state.mode === 'playing') {
          floatText('Missed', toScreen(entry.obj.position).x, view.h - 40, 'bad');
          sfx.play('miss');
          loseLife();
        }
      }
      if (entry.obj.userData.kind === 'mine') {
        entry.obj.userData.core.material.color.setHSL(0.98, 1, 0.45 + 0.15 * Math.sin(now / 90));
      }
    }
  }
  if (menuGem) {
    menuGem.rotation.y += dt * 0.8;
    menuGem.rotation.x += dt * 0.3;
    menuGem.position.y = -view.halfH * 0.55 + Math.sin(now / 600) * 0.25;
  }
  if (!state.paused) {
    effects = effects.filter((e) => e.update(dt));
    particles.update(dt);
  }
  stars.rotation.z += dt * 0.01;

  juice.update();
  glow.render(dt);
  drawTrail(now);
  requestAnimationFrame(frame);
}

// ---------- input ----------

window.addEventListener('camerabrowser:gesture', ({ detail: e }) => {
  if (e.type === 'cursor' && e.visible && !e.paused) bladeInput(e.x * view.w, e.y * view.h);
  // Cursor events carry the pause flag too, so a missed 'paused' event
  // can never leave the game stuck.
  if (e.type === 'paused' || e.type === 'cursor') {
    state.paused = !!e.paused;
    $('paused').hidden = !e.paused;
  }
});
window.addEventListener('pointermove', (e) => bladeInput(e.clientX, e.clientY));
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') toMenu();
  if (e.key === 'Enter' && state.mode !== 'playing') primaryAction();
});
$('sound').addEventListener('change', () => {
  sfx.setMuted(!$('sound').checked);
  chrome.storage.local.set({ prismSound: $('sound').checked }).catch(() => {});
});
$('btn-next').addEventListener('click', primaryAction);
$('btn-retry').addEventListener('click', primaryAction);
$('btn-won').addEventListener('click', primaryAction);
for (const b of document.querySelectorAll('[data-action="menu"]')) b.addEventListener('click', toMenu);
window.addEventListener('resize', resize);

resize();
await loadProgress();
toMenu();
frame();
