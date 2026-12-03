// Copies the MediaPipe runtime out of node_modules and downloads the two
// models into extension/vendor/.
//
// Why vendor them: Manifest V3 forbids loading remotely hosted code, so the
// wasm runtime must ship inside the extension. The models are data, but
// bundling them too keeps the extension fully offline after setup.
import { copyFile, mkdir, stat, writeFile } from 'node:fs/promises';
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
];

const MODELS = {
  'models/hand_landmarker.task':
    'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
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
