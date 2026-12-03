import { FaceLandmarker, FilesetResolver, HandLandmarker } from '../vendor/vision_bundle.mjs';
import { pitchFromMatrix } from './gestures/head-tilt.js';
import { SquareFrame } from './square-frame.js';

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
    this.square = new SquareFrame();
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
   * @param {boolean} [wantFace] false skips the face model this frame (saves ~a third of the work)
   * @returns {{hand: Array<{x:number,y:number,z:number}>|null,
   *   world: Array<{x:number,y:number,z:number}>|null, pitch: number|null}}
   *   `world` is the same hand in metres (letterboxing does not affect it).
   */
  detect(video, t, wantFace = true) {
    const frame = this.square.draw(video);
    const handResult = this.hand.detectForVideo(frame, t);
    const raw = handResult.landmarks?.[0];
    const hand = raw ? this.square.unletterbox(raw) : null;
    const world = raw ? handResult.worldLandmarks?.[0] ?? null : null;

    if (!wantFace) {
      this.lastPitch = null;
    } else if (this.frame++ % this.faceEvery === 0) {
      const faceResult = this.face.detectForVideo(frame, t);
      const matrix = faceResult.facialTransformationMatrixes?.[0]?.data;
      this.lastPitch = matrix ? pitchFromMatrix(matrix) : null;
    }
    return { hand, world, pitch: this.lastPitch };
  }

  close() {
    this.hand.close();
    this.face.close();
  }
}
