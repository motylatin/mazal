import { FaceLandmarker, FilesetResolver, HandLandmarker } from '../vendor/vision_bundle.mjs';
import { pitchFromMatrix } from './gestures/head-tilt.js';

const VENDOR = new URL('../vendor/', import.meta.url).href;

/**
 * Wraps the two MediaPipe landmarkers behind one `detect(video, t)` call that
 * returns exactly what the gesture engine needs: one hand's landmarks and a
 * head pitch. Everything runs locally from files bundled in the extension.
 */
export class Tracker {
  /** @param {{hand: HandLandmarker, face: FaceLandmarker, faceEvery: number}} parts */
  constructor({ hand, face, faceEvery }) {
    this.hand = hand;
    this.face = face;
    this.faceEvery = faceEvery;
    this.frame = 0;
    this.lastPitch = null;
  }

  /**
   * Tries the GPU first and falls back to CPU: GPU is much faster but WebGL
   * is unavailable on some machines and in some offscreen contexts.
   *
   * @param {{faceEvery: number}} opts
   */
  static async create({ faceEvery }) {
    const fileset = await FilesetResolver.forVisionTasks(`${VENDOR}wasm`);
    for (const delegate of ['GPU', 'CPU']) {
      try {
        const [hand, face] = await Promise.all([
          HandLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: `${VENDOR}models/hand_landmarker.task`, delegate },
            runningMode: 'VIDEO',
            numHands: 1,
            // Lower than the 0.5 defaults so tracking holds on to a fast,
            // motion-blurred hand during a slice instead of dropping it.
            minHandPresenceConfidence: 0.3,
            minTrackingConfidence: 0.3,
          }),
          FaceLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: `${VENDOR}models/face_landmarker.task`, delegate },
            runningMode: 'VIDEO',
            numFaces: 1,
            outputFacialTransformationMatrixes: true,
          }),
        ]);
        return Object.assign(new Tracker({ hand, face, faceEvery }), { delegate });
      } catch (err) {
        if (delegate === 'CPU') throw err;
        console.warn('GPU delegate failed, falling back to CPU', err);
      }
    }
  }

  /**
   * @param {HTMLVideoElement} video
   * @param {number} t monotonically increasing timestamp in ms
   * @returns {{hand: Array<{x:number,y:number,z:number}>|null, pitch: number|null}}
   */
  detect(video, t) {
    const handResult = this.hand.detectForVideo(video, t);
    const hand = handResult.landmarks?.[0] ?? null;

    if (this.frame++ % this.faceEvery === 0) {
      const faceResult = this.face.detectForVideo(video, t);
      const matrix = faceResult.facialTransformationMatrixes?.[0]?.data;
      this.lastPitch = matrix ? pitchFromMatrix(matrix) : null;
    }
    return { hand, pitch: this.lastPitch };
  }

  close() {
    this.hand.close();
    this.face.close();
  }
}
