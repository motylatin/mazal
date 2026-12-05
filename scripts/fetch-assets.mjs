// Copies the MediaPipe runtime, three.js (+ the post-processing addons the
// games use), tween.js and ZzFX out of node_modules, and downloads the two
// MediaPipe models into extension/vendor/.
//
// Why vendor them: Manifest V3 forbids loading remotely hosted code, so the
// wasm runtime must ship inside the extension. The models are data, but
// bundling them too keeps the extension fully offline after setup.
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const modules = join(root, 'node_modules');
const vendor = join(root, 'extension', 'vendor');

// [package dir, file inside it, destination under extension/vendor]
const COPIES = [
  ['@mediapipe/tasks-vision', 'vision_bundle.mjs', 'vision_bundle.mjs'],
  ['@mediapipe/tasks-vision', 'wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.js'],
  ['@mediapipe/tasks-vision', 'wasm/vision_wasm_internal.wasm', 'wasm/vision_wasm_internal.wasm'],
  // three.js for the slicing game (bundled: MV3 forbids remote code).
  ['three', 'build/three.module.js', 'three/three.module.js'],
  ['three', 'build/three.core.js', 'three/three.core.js'],
  // Game juice: tweens and procedural sound effects.
  ['@tweenjs/tween.js', 'dist/tween.esm.js', 'tween/tween.esm.js'],
  ['@tweenjs/tween.js', 'LICENSE', 'tween/LICENSE'],
  ['zzfx', 'LICENSE', 'zzfx/LICENSE'],
  // Physics (Carnival Can Tower). The -compat build inlines its wasm, which
  // the MV3 CSP allows through 'wasm-unsafe-eval'.
  ['@dimforge/rapier3d-compat', 'dist/rapier.mjs', 'rapier/rapier.mjs'],
  ['@dimforge/rapier3d-compat', 'LICENSE', 'rapier/LICENSE'],
  // Particle engine core (three.quarks below imports it).
  ['quarks.core', 'dist/quarks.core.esm.js', 'quarks/quarks.core.esm.js'],
  ['three.quarks', 'LICENSE', 'quarks/LICENSE'],
  // Generated music. The UMD build sets `self.Tone` when imported for its
  // side effect; the ESM build has bare imports pages cannot resolve.
  ['tone', 'build/Tone.js', 'tone/Tone.js'],
  ['tone', 'build/Tone.js.LICENSE.txt', 'tone/LICENSE.txt'],
  // three.js bloom addons that do not import 'three' (see THREE_ADDONS).
  ...['postprocessing/MaskPass.js', 'shaders/CopyShader.js', 'shaders/OutputShader.js'].map((file) => [
    'three',
    `examples/jsm/${file}`,
    `three/addons/${file}`,
  ]),
];

// three.js addons for the bloom glow that import the bare specifier 'three',
// which extension pages cannot resolve (an import map would be an inline
// script, which the MV3 CSP blocks), so it is rewritten to a relative path.
const THREE_ADDONS = [
  'postprocessing/EffectComposer.js',
  'postprocessing/OutputPass.js',
  'postprocessing/Pass.js',
  'postprocessing/RenderPass.js',
  'postprocessing/ShaderPass.js',
  'postprocessing/UnrealBloomPass.js',
  'shaders/LuminosityHighPassShader.js',
];

/**
 * Source patches: [package dir, file, destination, [[find, replace], ...]].
 * Every `find` must occur, so a library update that changes the code fails
 * setup loudly instead of shipping an unpatched file.
 */
const PATCHES = [
  // ZzFX creates an AudioContext when the module loads. Before a user
  // gesture Chrome logs a warning for that, and the games route sound through
  // their own context anyway (lib/sfx.js only uses ZZFX.buildSamples).
  ['zzfx', 'ZzFX.js', 'zzfx/ZzFX.js', [['audioContext: new AudioContext,', 'audioContext: null,']]],
  // three.quarks particles: bare 'three' and 'quarks.core' imports.
  [
    'three.quarks',
    'dist/three.quarks.esm.js',
    'quarks/three.quarks.esm.js',
    [
      ["from 'three';", "from '../three/three.module.js';"],
      ["from 'quarks.core';", "from './quarks.core.esm.js';"],
    ],
  ],
  ...THREE_ADDONS.map((file) => [
    'three',
    `examples/jsm/${file}`,
    `three/addons/${file}`,
    [["from 'three';", "from '../../three.module.js';"]],
  ]),
];

const MODELS = {
  // The gesture recognizer contains the hand landmarker plus a small pose
  // classifier (fist, open palm, victory, ...), so one model does both.
  'models/gesture_recognizer.task':
    'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task',
  'models/face_landmarker.task':
    'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
};

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  for (const [pkg, from, to] of COPIES) {
    if (!(await exists(join(modules, pkg)))) throw new Error(`Run \`npm install\` first (${pkg} is missing).`);
    const dest = join(vendor, to);
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(join(modules, pkg, from), dest);
    console.log(`copied  ${to}`);
  }
  for (const [pkg, from, to, edits] of PATCHES) {
    let text = await readFile(join(modules, pkg, from), 'utf8');
    for (const [find, replace] of edits) {
      if (!text.includes(find)) throw new Error(`${pkg}/${from}: expected \`${find}\` (library changed?)`);
      text = text.replaceAll(find, replace);
    }
    const dest = join(vendor, to);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, text);
    console.log(`patched ${to}`);
  }
  for (const [to, url] of Object.entries(MODELS)) {
    const dest = join(vendor, to);
    if (await exists(dest)) {
      console.log(`exists  ${to}`);
      continue;
    }
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, Buffer.from(await res.arrayBuffer()));
    console.log(`fetched ${to}`);
  }
  console.log('\nDone. Load the `extension/` folder as an unpacked extension.');
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
