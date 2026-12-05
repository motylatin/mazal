import * as THREE from '../vendor/three/three.module.js';
import { EffectComposer } from '../vendor/three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from '../vendor/three/addons/postprocessing/OutputPass.js';
import { RenderPass } from '../vendor/three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/three/addons/postprocessing/UnrealBloomPass.js';

/**
 * @typedef {object} GlowOptions
 * @property {number} strength bloom brightness
 * @property {number} radius how far the glow spreads (0..1)
 * @property {number} threshold brightest colour channel (linear, before tone
 *   mapping) a pixel needs before it glows; see `boost`
 * @property {number} [bloomScale] bloom buffers' size relative to the canvas: lower is cheaper
 * @property {number} [minFps] glow switches itself off for good below this frame rate
 */

/** Seconds of frame times averaged before deciding the PC is too slow. */
const SLOW_WINDOW_S = 3;
/** Seconds ignored after start (shader compiling makes the first frames slow). */
const WARMUP_S = 2;

/**
 * Soft bloom for a game scene, with an automatic fallback.
 *
 * Only pixels whose brightest colour channel passes `threshold` glow. Three's
 * stock bloom measures luminance instead, so a saturated red bulb would never
 * glow while a sunlit white wall would; the max channel treats every hue the
 * same. Games mark what should glow by pushing its colour past 1 with
 * `Glow.boost` (possible because the scene renders to a half-float buffer).
 *
 * If the game's frame rate stays below `minFps`, glow turns off for the rest
 * of the session and the scene renders straight to the canvas as before:
 * smooth play matters more than glow on an older PC.
 */
export class Glow {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.Scene} scene
   * @param {THREE.Camera} camera
   * @param {GlowOptions} options
   */
  constructor(renderer, scene, camera, { strength, radius, threshold, bloomScale = 0.5, minFps = 40 }) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.minFps = minFps;
    this.enabled = true;
    this.elapsed = 0;
    this.window = [];

    // Multisampled, so edges stay as smooth as the canvas's own antialiasing.
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), strength, radius, threshold);
    useMaxChannel(this.bloom.materialHighPassFilter);
    const setBloomSize = this.bloom.setSize.bind(this.bloom);
    this.bloom.setSize = (w, h) => setBloomSize(Math.max(1, w * bloomScale), Math.max(1, h * bloomScale));
    this.composer.addPass(this.bloom);
    // Tone mapping and sRGB conversion happen here when rendering through the composer.
    this.composer.addPass(new OutputPass());
  }

  /** Call after `renderer.setSize`. Sizes are CSS pixels. */
  setSize(width, height) {
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);
  }

  /** Renders one frame. @param {number} dt seconds since the last frame */
  render(dt) {
    if (this.enabled) this.watchSpeed(dt);
    if (this.enabled) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }

  /** Turns glow off when the average frame rate over the last few seconds is too low. */
  watchSpeed(dt) {
    this.elapsed += dt;
    if (this.elapsed < WARMUP_S || dt <= 0) return;
    this.window.push(dt);
    const total = this.window.reduce((a, b) => a + b, 0);
    if (total < SLOW_WINDOW_S) return;
    if (this.window.length / total < this.minFps) {
      this.enabled = false;
      console.info(`Glow off: ${Math.round(this.window.length / total)} fps is below ${this.minFps}.`);
      return;
    }
    this.window.shift();
  }

  /**
   * Makes a material glow by scaling its colour (MeshBasicMaterial) or its
   * emissive colour (lit materials) past 1.
   *
   * @param {THREE.Material} material
   * @param {number} factor
   * @returns {THREE.Material} the same material, for chaining
   */
  static boost(material, factor) {
    if (material.emissive && !material.emissive.equals(BLACK)) material.emissiveIntensity *= factor;
    else material.color.multiplyScalar(factor);
    return material;
  }
}

const BLACK = new THREE.Color(0, 0, 0);

/** Swaps the high-pass filter's luminance test for the brightest channel (see Glow). */
function useMaxChannel(material) {
  const find = 'float v = luminance( texel.xyz );';
  if (!material.fragmentShader.includes(find)) {
    // A three.js update changed the shader: stock luminance bloom still works.
    console.warn('Glow: bloom shader changed, keeping luminance threshold');
    return;
  }
  material.fragmentShader = material.fragmentShader.replace(find, 'float v = max( texel.r, max( texel.g, texel.b ) );');
  material.needsUpdate = true;
}
