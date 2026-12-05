import * as THREE from '../vendor/three/three.module.js';
import { Glow } from '../shared/glow.js';
import { Juice } from '../shared/juice.js';
import { Particles } from '../shared/particles.js';
import * as TWEEN from '../vendor/tween/tween.esm.js';
import { TreeAudio } from './audio.js';
import { CONFIG } from './config.js';
import { DECORATIONS, decorationById, decorationCatalog } from './decorations.js';
import { Burst, CartoonBoom, Confetti, Firework, Tween } from './fx.js';
import { ResourceKit } from './geometry.js';
import { PointerInput } from './input.js';
import { Intro } from './intro.js';
import { OrbitCamera } from './orbit.js';
import { Strollers } from './people.js';
import { PresentPile, buildBomb } from './presents.js';
import { TreeRound, kindKey, layoutPresents, parseKind } from './rules.js';
import { buildTownSquare } from './scene.js';
import { Thumbnailer } from './thumbnails.js';
import { ChristmasTree } from './tree-model.js';
import { TreeHud } from './ui.js';

/**
 * Town Square Tree: open presents, collect decorations and hang them on the
 * big tree. Some presents hide (cartoon) bombs that cost a heart.
 *
 * A round opens with townspeople carrying in presents (thieves bring the
 * bombs), then a snow gust mixes the pile. Finish flies the camera up the
 * tree before the star lights.
 *
 * This file wires the parts together: rules.js holds the round's state,
 * the scene modules draw it, input.js turns pointers into intents and
 * ui.js shows the HUD. Webcam input arrives as `camerabrowser:gesture`
 * events from content.js: the cursor moves the pointer and a pinch presses
 * it, so pinch-and-move drags exactly like a mouse.
 */

window.__cameraBrowserPractice = true;
window.__cameraBrowserNoSliceAnimation = true;
chrome.tabs?.getCurrent?.().then((tab) => (window.__cameraBrowserTabId = tab?.id)).catch(() => {});

const $ = (id) => document.getElementById(id);

// ---------- three.js ----------

const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.maxPixelRatio));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 250);
const orbit = new OrbitCamera(camera, CONFIG.camera);
const town = buildTownSquare(scene, { snow: CONFIG.snow });
let tree = null; // built by setTreeType()
const strollers = new Strollers(scene, CONFIG.strollers);
const pile = new PresentPile(scene, CONFIG.presents);
const kit = new ResourceKit();
const thumbs = new Thumbnailer();
const audio = new TreeAudio();
const glow = new Glow(renderer, scene, camera, CONFIG.glow);
const juice = new Juice(TWEEN);
const particles = new Particles(scene);
const raycaster = new THREE.Raycaster();
raycaster.camera = camera; // sprites (light halos) need it to be pickable
const view = { w: 1, h: 1 };

function resize() {
  view.w = window.innerWidth;
  view.h = window.innerHeight;
  renderer.setSize(view.w, view.h, false);
  glow.setSize(view.w, view.h);
  camera.aspect = view.w / view.h;
  camera.updateProjectionMatrix();
  orbit.fitAspect(camera.aspect);
}

const ndc = new THREE.Vector2();
function rayFrom(x, y) {
  ndc.set((x / view.w) * 2 - 1, -(y / view.h) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  return raycaster;
}

const tmpV = new THREE.Vector3();
function toScreen(v) {
  tmpV.copy(v).project(camera);
  return { x: ((tmpV.x + 1) / 2) * view.w, y: ((1 - tmpV.y) / 2) * view.h };
}

// ---------- decorations ----------

const decorationsRoot = new THREE.Group();
scene.add(decorationsRoot);

function buildDecoration(kind) {
  const { type, color } = parseKind(kind);
  const def = decorationById(type);
  // Wrapped so animations can scale the outer group around 1.
  const obj = new THREE.Group();
  const model = def.build(kit, def.colors[color]);
  model.scale.multiplyScalar(CONFIG.decorationScale);
  obj.add(model);
  obj.userData.kind = kind;
  obj.userData.twinkles = [];
  obj.traverse((o) => o.userData.twinkle && obj.userData.twinkles.push(o));
  return obj;
}

const nameOf = (kind) => decorationById(parseKind(kind).type).name;
const thumbOf = (kind) => thumbs.get(kind, () => buildDecoration(kind));

/** Every kind in catalogue order, so the inventory never reshuffles. */
const ALL_KINDS = DECORATIONS.flatMap((d) => d.colors.map((_, i) => kindKey(d.id, i)));

const normalMatrix = new THREE.Matrix3();
const faceNormal = new THREE.Vector3();
/**
 * The tree surface under a screen point: the first hit whose face looks
 * back at the camera (tiers are double sided, so a ray can also meet the
 * inside of a cone first when looking from below).
 */
function surfaceAt(x, y) {
  if (!Number.isFinite(x)) return null;
  const ray = rayFrom(x, y);
  for (const hit of ray.intersectObjects(tree.surfaces, false)) {
    normalMatrix.getNormalMatrix(hit.object.matrixWorld);
    faceNormal.copy(hit.face.normal).applyMatrix3(normalMatrix).normalize();
    if (faceNormal.dot(ray.ray.direction) < 0) return { point: hit.point.clone(), normal: faceNormal.clone(), distance: hit.distance };
  }
  return null;
}

const outward = new THREE.Vector3();
/** Snaps a decoration onto the surface, upright and facing away from the trunk. */
function attach(obj, surf) {
  outward.set(surf.point.x, 0, surf.point.z);
  if (outward.lengthSq() < 0.04) outward.copy(camera.position).sub(surf.point).setY(0);
  outward.normalize();
  obj.position.copy(surf.point).addScaledVector(surf.normal, 0.03);
  obj.lookAt(tmpV.copy(obj.position).add(outward));
}

/** The closed present under a screen point, unless the tree is in front of it. */
function presentAt(x, y) {
  const present = pile.pick(rayFrom(x, y));
  if (!present) return null;
  const surf = surfaceAt(x, y);
  return !surf || present.distance < surf.distance ? present : null;
}

const box = new THREE.Box3();
/**
 * The placed decoration under a screen point. Small ones (and a wobbly
 * webcam cursor) are hard to hit exactly, so a miss falls back to the
 * nearest decoration whose centre is within `pickRadiusPx` and that faces
 * the camera (not hidden behind the tree).
 */
function placedAt(x, y, { loose = false } = {}) {
  const ray = rayFrom(x, y);
  const surf = surfaceAt(x, y);
  const hit = ray.intersectObjects(decorationsRoot.children, true)[0];
  // Only if it is in front of the tree (not peeking through from behind).
  if (hit && !(surf && surf.distance < hit.distance - 0.6)) {
    let o = hit.object;
    while (o.parent !== decorationsRoot) o = o.parent;
    return o;
  }
  if (!loose) return null;
  let best = null;
  let bestD = CONFIG.pickRadiusPx;
  for (const o of decorationsRoot.children) {
    const centre = box.setFromObject(o).getCenter(new THREE.Vector3());
    const facing = tmpV.set(o.position.x, 0, o.position.z).dot(outward.copy(camera.position).sub(o.position).setY(0));
    if (facing <= 0) continue;
    const p = toScreen(centre);
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) {
      best = o;
      bestD = d;
    }
  }
  return best;
}

// ---------- tree type ----------

const treeTypeById = (id) => CONFIG.treeTypes.find((t) => t.id === id) ?? CONFIG.treeTypes[0];

/** Swaps the tree model (only between rounds: decorations hang on its surface). */
function setTreeType(id) {
  const type = treeTypeById(id);
  if (tree?.type === type) return;
  if (tree) {
    scene.remove(tree.group);
    tree.dispose();
  }
  tree = new ChristmasTree(type);
  scene.add(tree.group);
  state.treeType = type.id;
  hud.setTreeChoice(type.id);
}

/** Presents ring just outside the current tree's hem. */
function presentRing() {
  const { gap, width } = CONFIG.presentRing;
  const inner = tree.type.baseRadius + gap;
  return { inner, outer: inner + width };
}

// ---------- state ----------

const state = {
  mode: 'start', // start | intro | playing | finale | finished | lost
  treeType: null,
  intro: null,
  round: null,
  selected: null, // kind chosen in the inventory for tap-to-place
  drag: null, // { obj, kind, placedId|null }
  preview: null, // object shown under the cursor while a kind is selected
  effects: [],
  star: null,
  paused: false,
  lastStar: null,
  muted: false,
  time: 0,
};

async function loadProgress() {
  try {
    const { treeProgress } = await chrome.storage.local.get('treeProgress');
    state.lastStar = treeProgress?.lastStar ?? null;
    state.muted = !!treeProgress?.muted;
    state.treeType = treeProgress?.treeType ?? null;
  } catch {
    // Opened outside the extension: play without saving.
  }
  audio.setMuted(state.muted);
  hud.setMuted(state.muted);
}

function saveProgress() {
  chrome.storage?.local.set({ treeProgress: { lastStar: state.lastStar, muted: state.muted, treeType: state.treeType } }).catch(() => {});
}

const playing = () => state.mode === 'playing' && state.round?.playing;

function newRound() {
  for (const fx of state.effects) fx.cancel?.();
  state.effects = [];
  decorationsRoot.clear();
  if (state.star) scene.remove(state.star.group);
  state.star = null;
  dropDrag();
  setSelected(null);
  state.intro?.finish();
  state.round = new TreeRound(CONFIG, decorationCatalog());
  const deliveries = state.round.deliveries;
  pile.reset(layoutPresents(CONFIG.presents, presentRing()), new Set(deliveries.map((d) => d.id)));
  orbit.autoSpin = 0.06;
  orbit.target.y = CONFIG.camera.target[1];
  orbit.goal.distance = CONFIG.camera.distance * 1.35;
  orbit.goal.phi = 1.15;
  state.mode = 'intro';
  hud.showPanel(null);
  hud.setPlaying(false);
  hud.setIntro(true);
  state.intro = new Intro(scene, pile, deliveries, CONFIG.intro, {
    onDrop: () => audio.thud(),
    onDone: () => {
      state.intro = null;
      gust();
    },
  });
  refreshHud();
}

/**
 * A gust of snow lifts the presents and sets them down in new spots, while
 * their contents are reshuffled, so watching the thieves can't give the
 * bombs away. Then the round begins.
 */
function gust() {
  hud.setIntro(false);
  state.mode = 'gust';
  state.round.reshuffle();
  const sizes = pile.items.map((it) => it.size);
  pile.scramble(layoutPresents(CONFIG.presents, presentRing(), Math.random, sizes), CONFIG.intro.gustSeconds);
  audio.gust(CONFIG.intro.gustSeconds);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const r = presentRing().inner + 2;
    state.effects.push(new Burst(scene, new THREE.Vector3(Math.cos(a) * r, 1.5, Math.sin(a) * r), {
      color: 0xffffff, count: 120, speed: 5, size: 0.5, life: CONFIG.intro.gustSeconds + 0.4, gravity: -0.5,
    }));
  }
  refreshHud();
  setTimeout(() => {
    if (state.mode !== 'gust') return;
    state.mode = 'playing';
    orbit.autoSpin = 0;
    orbit.goal.distance = CONFIG.camera.distance;
    orbit.goal.phi = 1.3;
    hud.setPlaying(true);
    refreshHud();
  }, CONFIG.intro.gustSeconds * 1000 + 400);
}

function refreshHud() {
  const r = state.round;
  hud.setHearts(r.hearts, CONFIG.hearts);
  hud.setPresentsLeft(pile.items.filter((p) => p.state === 'closed').length);
  hud.setInventory(ALL_KINDS.map((kind) => ({ kind, name: nameOf(kind), count: r.count(kind), thumb: r.count(kind) ? thumbOf(kind) : '' })), state.selected);
  hud.setFinishEnabled(r.canFinish && !state.drag);
  hud.setHint(hintText());
}

function hintText() {
  const r = state.round;
  if (state.mode === 'intro') return 'Here come the neighbours with presents… but who are those sneaky ones?';
  if (state.mode === 'gust') return 'Whoosh! A gust of snow mixed up the presents!';
  if (state.mode === 'finale') return '';
  if (state.mode === 'finished') return 'What a tree! Drag to look around, or play again.';
  if (state.mode === 'lost') return 'Out of hearts!';
  if (state.drag?.placedId) return 'Drop it on the tree to move it, or off the tree to put it back.';
  if (state.drag) return 'Drop it anywhere on the tree.';
  if (state.selected) return `Tap the tree to hang the ${nameOf(state.selected).toLowerCase()}. Tap it below again to cancel.`;
  const stock = ALL_KINDS.some((k) => r.count(k) > 0);
  if (stock) return 'Drag a decoration onto the tree, or tap it and then tap the tree. Drag the sky to walk around.';
  if (r.placed.size) return 'Open more presents, or press Finish when your tree is ready.';
  return 'Tap a present to open it. Careful: some hide bombs!';
}

function setSelected(kind) {
  state.selected = kind;
  if (state.preview) scene.remove(state.preview);
  state.preview = null;
  if (kind) {
    state.preview = buildDecoration(kind);
    state.preview.visible = false;
    scene.add(state.preview);
  }
}

// ---------- opening presents ----------

function openPresent(id) {
  if (!pile.open(id, CONFIG.openSeconds, () => reveal(id))) return;
  audio.unwrap();
}

function reveal(id) {
  const result = state.round.open(id);
  if (!result) return;
  const from = pile.topOf(id);
  if (result.bomb) revealBomb(from, result.lost);
  else revealDecoration(from, result.kind);
  hud.setPresentsLeft(pile.items.filter((p) => p.state === 'closed').length);
}

function revealDecoration(from, kind) {
  audio.sparkle();
  const obj = buildDecoration(kind);
  obj.position.copy(from);
  scene.add(obj);
  state.effects.push(new Burst(scene, from.clone().setY(from.y + 0.8), { color: 0xffe066, count: 40, speed: 3, size: 0.2, life: 0.8, gravity: 0 }));
  particles.sparks(from.clone().setY(from.y + 0.8), 0xffe9a0, { count: 30, speed: 5, life: 0.6, size: 0.25, gravity: 3 });
  const p = toScreen(from);
  hud.float(`+ ${nameOf(kind)}`, p.x, p.y - 30, 'good');
  const fx = new Tween(1.1, (k) => {
    // Pop up big, spin, then shrink away towards the inventory bar.
    obj.position.y = from.y + Math.sin(Math.min(k, 0.6) / 0.6 * Math.PI * 0.5) * 2;
    obj.rotation.y = k * Math.PI * 3;
    obj.scale.setScalar(k < 0.7 ? 2.2 * Math.min(1, k * 4) : 2.2 * (1 - (k - 0.7) / 0.3));
  }, () => {
    scene.remove(obj);
    refreshHud();
    hud.bump(kind);
  });
  fx.cancel = () => scene.remove(obj);
  state.effects.push(fx);
}

function revealBomb(from, lost) {
  audio.fuse(CONFIG.fuseSeconds);
  const bomb = buildBomb();
  bomb.position.copy(from);
  scene.add(bomb);
  const p = toScreen(from);
  hud.float('Uh-oh!', p.x, p.y - 30, 'bad');
  const fx = new Tween(CONFIG.fuseSeconds, (k) => {
    bomb.position.y = from.y + 0.8 * Math.sin(Math.min(1, k * 2) * Math.PI * 0.5);
    bomb.rotation.z = Math.sin(k * 40) * 0.12;
    bomb.scale.setScalar(1 + 0.25 * k + Math.sin(k * 30) * 0.05);
    bomb.userData.spark.visible = Math.sin(k * 80) > -0.3;
    bomb.lookAt(camera.position.x, bomb.position.y, camera.position.z);
  }, () => {
    scene.remove(bomb);
    audio.boom();
    orbit.shake(0.45);
    juice.punch(document.getElementById('hearts'), { scale: 1.5, ms: 600 });
    state.effects.push(new CartoonBoom(scene, bomb.position.clone()));
    const q = toScreen(bomb.position);
    hud.float('BOOM!', q.x, q.y, 'boom');
    hud.float('−1 ❤️', q.x, q.y + 50, 'bad');
    refreshHud();
    if (lost) setTimeout(gameOver, 900);
  });
  fx.cancel = () => scene.remove(bomb);
  state.effects.push(fx);
}

function gameOver() {
  if (state.round.status !== 'lost') return;
  state.mode = 'lost';
  dropDrag();
  setSelected(null);
  audio.gameOver();
  hud.setPlaying(false);
  hud.showPanel('lost', { 'lost-text': `You hung ${state.round.placed.size} decoration${state.round.placed.size === 1 ? '' : 's'} before the last bomb.` });
  refreshHud();
}

// ---------- placing and moving ----------

function placeNew(kind, surf) {
  const id = state.round.place(kind);
  if (!id) return false;
  const obj = buildDecoration(kind);
  obj.userData.placedId = id;
  attach(obj, surf);
  decorationsRoot.add(obj);
  popIn(obj);
  audio.place();
  if (state.selected === kind && state.round.count(kind) === 0) setSelected(null);
  refreshHud();
  return true;
}

function popIn(obj) {
  juice.boing(obj);
  state.effects.push(new Burst(scene, obj.position.clone(), { color: 0xfff3b0, count: 18, speed: 1.6, size: 0.15, life: 0.5, gravity: 0 }));
}

function startDrag(obj, kind, placedId, x, y) {
  setSelected(null);
  state.drag = { obj, kind, placedId };
  if (!obj.parent) scene.add(obj);
  dragTo(x, y);
  refreshHud();
}

function dragTo(x, y) {
  const d = state.drag;
  if (!d) return;
  const surf = surfaceAt(x, y);
  d.surf = surf;
  if (surf) {
    attach(d.obj, surf);
    d.obj.scale.setScalar(1.15);
    d.obj.visible = true;
  } else if (Number.isFinite(x)) {
    // Off the tree: float in front of the camera, smaller, as a hint that
    // letting go here takes it off.
    const ray = rayFrom(x, y);
    d.obj.position.copy(ray.ray.origin).addScaledVector(ray.ray.direction, 8);
    d.obj.lookAt(camera.position);
    d.obj.scale.setScalar(0.7);
    d.obj.visible = true;
  }
}

function drop(x, y) {
  const d = state.drag;
  if (!d) return;
  state.drag = null;
  const surf = Number.isFinite(x) ? surfaceAt(x, y) : null;
  if (d.placedId) {
    if (surf && playing()) {
      attach(d.obj, surf);
      d.obj.scale.setScalar(1);
      if (d.obj.parent !== decorationsRoot) decorationsRoot.add(d.obj);
      popIn(d.obj);
      audio.place();
    } else {
      state.round.remove(d.placedId);
      shrinkAway(d.obj);
      audio.remove();
      hud.bump(d.kind);
    }
  } else {
    d.obj.parent?.remove(d.obj);
    if (surf && playing()) placeNew(d.kind, surf);
  }
  refreshHud();
}

function shrinkAway(obj) {
  const s = obj.scale.x;
  state.effects.push(new Tween(0.25, (k) => obj.scale.setScalar(s * (1 - k)), () => obj.parent?.remove(obj)));
}

/** Abandons any drag (round reset / game over) without changing the rules state. */
function dropDrag() {
  const d = state.drag;
  state.drag = null;
  if (!d) return;
  if (d.placedId && state.round?.placed.has(d.placedId)) {
    d.obj.scale.setScalar(1);
    if (d.surf) attach(d.obj, d.surf);
  } else {
    d.obj.parent?.remove(d.obj);
  }
}

function updatePreview(x, y) {
  if (!state.preview) return;
  const surf = playing() && !state.drag ? surfaceAt(x, y) : null;
  state.preview.visible = !!surf;
  if (surf) attach(state.preview, surf);
}

// ---------- finishing ----------

function finish() {
  if (!state.round?.canFinish || state.drag) return;
  const color = state.round.finish(CONFIG.starColors, state.lastStar);
  state.lastStar = color;
  saveProgress();
  state.mode = 'finale';
  setSelected(null);
  hud.setPlaying(false);
  hud.setFinale(true);
  refreshHud();
  audio.rise(CONFIG.finale.flySeconds);
  placeStar();
  // Start low and close at the foot of the tree, rise up its full height
  // while pulling back, and only then light the star.
  const theta = orbit.now.theta;
  const { from, to } = CONFIG.finale;
  orbit.autoSpin = 0;
  orbit.fly(
    { theta, phi: from.phi, distance: from.distance, targetY: from.targetY },
    { theta: theta + to.turn, phi: to.phi, distance: to.distance, targetY: tree.topY * to.targetShare },
    CONFIG.finale.flySeconds,
    () => lightStar(color),
  );
}

function starGeometry() {
  return kit.get('geo:star', () => {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.42 : 1;
      const a = (i * Math.PI) / 5 + Math.PI / 2;
      s[i ? 'lineTo' : 'moveTo'](r * Math.cos(a), r * Math.sin(a));
    }
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 2 });
    geo.center();
    return geo;
  });
}

/** The star sits on the top, dull and unlit, while the camera rises. */
function placeStar() {
  const group = new THREE.Group();
  const star = new THREE.Mesh(starGeometry(), new THREE.MeshPhongMaterial({ color: 0x9a9284, shininess: 60 }));
  star.castShadow = true;
  group.add(star);
  group.position.set(0, tree.topY + 0.75, 0);
  scene.add(group);
  state.star = { group, star };
}

/** The star lights up in its colour, with a glow, sparkles and fireworks. */
function lightStar(color) {
  if (!state.star || state.mode !== 'finale') return;
  state.mode = 'finished';
  hud.setFinale(false);
  audio.finish();
  const { group, star } = state.star;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: kit.get('tex:halo-big', () => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d');
      const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grd.addColorStop(0, 'rgba(255,255,255,.9)');
      grd.addColorStop(0.4, 'rgba(255,255,255,.3)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(c);
    }),
    color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  const light = new THREE.PointLight(color, 0, 20, 1.5);
  group.add(glow, light);
  const dull = new THREE.Color(0x9a9284);
  const lit = new THREE.Color(color);
  state.effects.push(new Tween(0.7, (k) => {
    // A quick flicker, then full glow: like a bulb catching.
    const on = k < 0.35 ? (Math.sin(k * 60) > 0 ? k * 2 : 0.1) : Math.min(1, (k - 0.2) * 1.4);
    star.material.color.copy(dull).lerp(lit, on);
    star.material.emissive.copy(lit).multiplyScalar(CONFIG.glow.starEmissive * on);
    star.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.35);
    glow.scale.setScalar(5 * on);
    light.intensity = 45 * on;
  }, () => {
    const top = group.position.clone();
    state.effects.push(new Burst(scene, top, { color, count: 160, speed: 6, size: 0.35, life: 1.6, gravity: 1 }));
    particles.sparks(top, color, { count: 120, speed: 10, life: 1.2, size: 0.45, gravity: 2 });
    state.effects.push(new Burst(scene, top, { color: 0xffffff, count: 60, speed: 3, size: 0.25, life: 1.2, gravity: 0 }));
    state.effects.push(new Confetti(scene, top, { count: 120, speed: 9 }));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      setTimeout(() => {
        if (state.mode !== 'finished') return;
        state.effects.push(new Firework(scene, new THREE.Vector3(Math.cos(a) * 13, 0.5, Math.sin(a) * 13), { onBurst: () => audio.firework() }));
      }, 300 + i * 450);
    }
    orbit.autoSpin = 0.18;
    refreshHud();
    setTimeout(() => {
      if (state.mode !== 'finished') return;
      const n = state.round.placed.size;
      hud.showPanel('finished', { 'finished-text': `${n} decoration${n === 1 ? '' : 's'} on the tree. The whole town loves it!` });
    }, 1800);
  }));
}

// ---------- input ----------

const input = new PointerInput(canvas, {
  press(x, y) {
    if (!playing()) return false;
    // Loose picking only when the press can't mean anything else.
    const loose = !state.selected && !presentAt(x, y);
    const obj = placedAt(x, y, { loose });
    if (!obj) return false;
    startDrag(obj, obj.userData.kind, obj.userData.placedId, x, y);
    return true;
  },
  tap(x, y) {
    if (!playing()) return;
    audio.resume();
    const present = presentAt(x, y);
    if (present) openPresent(present.id);
    else if (state.selected) {
      const surf = surfaceAt(x, y);
      if (surf) placeNew(state.selected, surf);
    }
  },
  dragMove: (x, y) => dragTo(x, y),
  drop: (x, y) => drop(x, y),
  orbit: (dx, dy) => orbit.rotate(dx, dy),
  zoom: (f) => orbit.zoom(f),
  hover(x, y) {
    updatePreview(x, y);
    canvas.style.cursor = playing() && (presentAt(x, y) || placedAt(x, y, { loose: !state.selected })) ? 'pointer' : '';
  },
}, { tapSlopPx: CONFIG.tapSlopPx });

const hud = new TreeHud({
  select(kind) {
    if (!playing()) return;
    audio.resume();
    audio.select();
    setSelected(state.selected === kind ? null : kind);
    refreshHud();
  },
  dragStart(kind, pointerId, x, y) {
    if (!playing() || state.round.count(kind) < 1) return;
    audio.resume();
    startDrag(buildDecoration(kind), kind, null, x, y);
    input.adopt(pointerId, x, y);
  },
  finish,
  restart: () => {
    audio.resume();
    newRound();
  },
  start: () => {
    audio.resume();
    audio.startMusic();
    newRound();
  },
  chooseTree(id) {
    audio.resume();
    audio.select();
    setTreeType(id);
    pile.reset(layoutPresents(CONFIG.presents, presentRing()));
    saveProgress();
  },
  changeTree() {
    // Back to the title panel to pick another tree before the next round.
    for (const fx of state.effects) fx.cancel?.();
    state.effects = [];
    decorationsRoot.clear();
    if (state.star) scene.remove(state.star.group);
    state.star = null;
    state.mode = 'start';
    orbit.autoSpin = 0;
    orbit.target.y = CONFIG.camera.target[1];
    orbit.goal.distance = CONFIG.camera.distance;
    state.round = new TreeRound(CONFIG, decorationCatalog());
    pile.reset(layoutPresents(CONFIG.presents, presentRing()));
    hud.setPlaying(false);
    hud.showPanel('start');
    refreshHud();
  },
  skipIntro: () => state.intro?.skip(),
  mute() {
    state.muted = !state.muted;
    audio.setMuted(state.muted);
    if (!state.muted) audio.resume();
    hud.setMuted(state.muted);
    saveProgress();
  },
  turn: (dir) => orbit.step(dir),
  zoom: (dir) => zoomStep(dir),
}, { tapSlopPx: CONFIG.tapSlopPx });

/**
 * Pause follows the camera's own pause (open palm hold), including the
 * `paused` flag on every cursor event so a missed event never sticks.
 */
function setPaused(paused) {
  if (paused === state.paused) return;
  state.paused = paused;
  hud.setPaused(paused);
  input.enabled = !paused;
  if (paused && cameraPressed) {
    input.cancel('camera');
    cameraPressed = false;
  }
}

let cameraPressed = false;
let lastMode = null;
let lastCam = { x: 0, y: 0 };
window.addEventListener('camerabrowser:gesture', ({ detail: e }) => {
  if (e.type === 'paused') setPaused(e.paused);
  if (e.type === 'scroll') orbit.zoom(Math.exp(e.dy * 1.5));
  if (e.type !== 'cursor') return;
  setPaused(!!e.paused);
  if (!e.visible || e.paused) {
    // Hand lost mid-drag: drop it where it is rather than leave it hanging.
    if (cameraPressed) input.up('camera', lastCam.x, lastCam.y);
    cameraPressed = false;
    lastMode = null;
    return;
  }
  const x = e.x * view.w;
  const y = e.y * view.h;
  lastCam = { x, y };
  const pinching = e.mode === 'pinch';
  if (pinching && lastMode !== 'pinch') {
    // Only presses that land on the 3D view; content.js clicks HUD buttons itself.
    if (document.elementFromPoint(x, y) === canvas) {
      input.down('camera', x, y);
      cameraPressed = true;
    }
  } else if (!pinching && lastMode === 'pinch' && cameraPressed) {
    input.up('camera', x, y);
    cameraPressed = false;
  } else {
    input.move('camera', x, y);
  }
  lastMode = e.mode;
});

/** -1 zooms in one step, +1 out. */
const zoomStep = (dir) => orbit.zoom(1 + dir * CONFIG.camera.zoomStep);

window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') orbit.step(1);
  else if (e.key === 'ArrowRight') orbit.step(-1);
  else if (e.key === '+' || e.key === '=') zoomStep(-1);
  else if (e.key === '-') zoomStep(1);
  else if (e.key === 'Escape' && state.selected) {
    setSelected(null);
    refreshHud();
  }
});
$('btn-resume').addEventListener('click', () => chrome.runtime.sendMessage({ type: 'toggle-pause' }).catch(() => {}));
window.addEventListener('resize', resize);

// ---------- main loop ----------

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  state.time += dt;
  if (state.mode === 'start') orbit.goal.theta += dt * 0.08; // slow showcase behind the title
  orbit.update(dt);
  town.update(dt);
  strollers.update(dt);
  state.intro?.update(dt);
  pile.update(dt, state.time);
  // Effects may start new effects as they finish, so swap the list first.
  const running = state.effects;
  state.effects = [];
  state.effects = running.filter((fx) => fx.update(dt)).concat(state.effects);
  // Fairy lights twinkle: each halo breathes at its own pace.
  decorationsRoot.children.forEach((obj, i) => {
    obj.userData.twinkles?.forEach((s, j) => s.scale.setScalar(0.5 * (0.75 + 0.35 * Math.sin(state.time * 3 + i * 1.7 + j * 2.3))));
  });
  if (state.star) {
    // Turn the star's face to the camera, with a gentle sway.
    const { group, star } = state.star;
    group.lookAt(camera.position.x, group.position.y, camera.position.z);
    star.rotation.z = Math.sin(state.time * 1.5) * 0.08;
  }
  particles.update(dt);
  juice.update();
  glow.render(dt);
  requestAnimationFrame(frame);
}

resize();
await loadProgress();
setTreeType(state.treeType);
hud.buildTreePicker(CONFIG.treeTypes.map((t) => ({ id: t.id, name: t.name, thumb: thumbs.get(`tree:${t.id}`, () => new ChristmasTree(t).group) })));
hud.setTreeChoice(state.treeType);
// A dressed-up scene behind the title panel; the round starts with Start.
state.round = new TreeRound(CONFIG, decorationCatalog());
pile.reset(layoutPresents(CONFIG.presents, presentRing()));
hud.setPlaying(false);
refreshHud();
hud.showPanel('start');
requestAnimationFrame(frame);

// Handy for automated checks and debugging from the console.
window.__tree = { state, orbit, pile, get tree() { return tree; }, camera, toScreen, newRound, finish, openPresent, decorations: decorationsRoot, placedAt, surfaceAt };
