/**
 * Letterboxes camera frames into a square before MediaPipe sees them.
 *
 * Why: MediaPipe's web landmarkers project landmarks back from their crop
 * without knowing the image size, which is only exact for square images
 * (it logs "Using NORM_RECT without IMAGE_DIMENSIONS is only supported for
 * the square ROI"). On a 4:3 or 16:9 webcam that skews landmarks whenever
 * the hand is rotated. Padding (not cropping) to a square keeps the whole
 * picture and makes the projection exact; landmarks are mapped back to the
 * original frame afterwards.
 */
export class SquareFrame {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { alpha: false, desynchronized: true });
    this.box = { size: 1, padX: 0, padY: 0, w: 1, h: 1 };
  }

  /** @param {HTMLVideoElement} video @returns {HTMLCanvasElement} */
  draw(video) {
    const w = video.videoWidth;
    const h = video.videoHeight;
    const size = Math.max(w, h);
    if (this.canvas.width !== size) {
      this.canvas.width = this.canvas.height = size;
      this.ctx.fillStyle = '#000';
    }
    this.box = { size, padX: (size - w) / 2, padY: (size - h) / 2, w, h };
    this.ctx.fillRect(0, 0, size, size);
    this.ctx.drawImage(video, this.box.padX, this.box.padY, w, h);
    return this.canvas;
  }

  /** Maps landmarks from the square back to fractions of the original frame. */
  unletterbox(landmarks) {
    return unletterbox(landmarks, this.box);
  }
}

/**
 * @param {Array<{x:number,y:number,z:number}>} landmarks normalized to the square
 * @param {{size:number, padX:number, padY:number, w:number, h:number}} box
 */
export function unletterbox(landmarks, { size, padX, padY, w, h }) {
  return landmarks.map((p) => ({
    x: (p.x * size - padX) / w,
    y: (p.y * size - padY) / h,
    // MediaPipe scales z like x; keep it in the same units as the new x.
    z: (p.z * size) / w,
  }));
}
