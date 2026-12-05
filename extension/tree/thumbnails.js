import * as THREE from '../vendor/three/three.module.js';

/**
 * Renders a small picture of each decoration kind for the inventory, using
 * the same models as the tree, so a new decoration type gets its icon for
 * free. One tiny offscreen renderer is shared; results are cached as data
 * URLs.
 */
export class Thumbnailer {
  constructor(size = 96) {
    this.size = size;
    this.cache = new Map();
    this.renderer = null;
  }

  setup() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setSize(this.size, this.size, false);
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x444466, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(1, 2, 3);
    this.scene.add(key);
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
    this.box = new THREE.Box3();
  }

  /** @param {string} key cache key  @param {() => THREE.Object3D} build */
  get(key, build) {
    if (this.cache.has(key)) return this.cache.get(key);
    if (!this.renderer) this.setup();
    const obj = build();
    this.scene.add(obj);
    // Frame the model: centre it and back the camera off to fit its size.
    this.box.setFromObject(obj);
    const centre = this.box.getCenter(new THREE.Vector3());
    const radius = this.box.getSize(new THREE.Vector3()).length() / 2;
    this.camera.position.set(centre.x, centre.y, centre.z + radius / Math.tan((15 * Math.PI) / 180) * 0.95);
    this.camera.lookAt(centre);
    this.renderer.render(this.scene, this.camera);
    const url = this.renderer.domElement.toDataURL();
    this.scene.remove(obj);
    this.cache.set(key, url);
    return url;
  }
}
