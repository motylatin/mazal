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
const pkg = join(root, 'node_modules', '@mediapipe', 'tasks-vision');
const vendor = join(root, 'extension', 'vendor');

const COPIES = [
  ['vision_bundle.mjs', 'vision_bundle.mjs'],
  ['wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.js'],
  ['wasm/vision_wasm_internal.wasm', 'wasm/vision_wasm_internal.wasm'],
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
  if (!(await exists(pkg))) {
    throw new Error('Run `npm install` first (@mediapipe/tasks-vision is missing).');
  }
  for (const [from, to] of COPIES) {
    const dest = join(vendor, to);
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(join(pkg, from), dest);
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
