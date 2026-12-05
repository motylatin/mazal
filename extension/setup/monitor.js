import { saveSettings } from '../lib/settings.js';

/**
 * The live feedback panel: camera preview with the pointing area and hand,
 * plus pinch and slice meters. Fed with the `cursor` events content.js
 * re-dispatches; it never changes settings except when the user drags a
 * pinned area.
 */

const $ = (id) => document.getElementById(id);

export class Monitor {
  constructor() {
    this.zoneEl = $('zone');
    this.handEl = $('hand');
    /** Last drawn area, in mirrored camera-frame fractions. */
    this.zone = null;
    this.pinned = false;
    this.dragging = null;
    /** Peak slice strength, decaying slowly so a fast swipe stays readable. */
    this.slicePeak = 0;
    this.lastHint = null;
    this.pinchCount = 0;
    this.wasPinched = false;
    this.previewing = false;
    this.cameraOn = false;
    this.bindDrag();
  }

  /** @param {boolean} pinned whether the area is pinned (and so draggable) */
  setPinned(pinned) {
    this.pinned = pinned;
    this.zoneEl.classList.toggle('pinned', pinned);
    $('drag-tip').hidden = !pinned;
  }

  /** One `cursor` event: update every live view. */
  update(e) {
    this.drawZone(e);
    this.drawPinch(e);
    this.drawSlice(e);
    $('hand-dot').classList.toggle('on', !!e.visible);
    $('hand-state').textContent = e.visible ? `Hand tracked${modelText(e.label)}` : 'Hand not visible';
  }

  /** A recognised slice fills the meter even if the cursor event missed the peak. */
  sliceRecognised(text) {
    this.slicePeak = 1;
    $('slice-hint').textContent = text;
  }

  drawZone({ zone, hand }) {
    const { zoneEl, handEl } = this;
    if (zone && !this.dragging) {
      if (!this.zone) queueMicrotask(() => this.renderNote());
      this.zone = zone;
      zoneEl.setAttribute('x', zone.x);
      zoneEl.setAttribute('y', zone.y);
      zoneEl.setAttribute('width', zone.w);
      zoneEl.setAttribute('height', zone.h);
    }
    if (!zone || !hand) {
      handEl.setAttribute('cx', '-1');
      zoneEl.classList.remove('dragging');
      return;
    }
    handEl.setAttribute('cx', hand.x);
    handEl.setAttribute('cy', hand.y);
    // On (or past) an edge of an unpinned box means it is being dragged along.
    const eps = 0.002;
    const atEdge =
      hand.x <= zone.x + eps || hand.x >= zone.x + zone.w - eps || hand.y <= zone.y + eps || hand.y >= zone.y + zone.h - eps;
    zoneEl.classList.toggle('dragging', atEdge && !this.pinned);
  }

  drawPinch({ visible, mode, pinch = 0 }) {
    const pinched = mode === 'pinch' || mode === 'pinch-middle';
    if (pinched && !this.wasPinched) $('pinch-count').textContent = String(++this.pinchCount);
    this.wasPinched = pinched;
    const meter = $('pinch-meter');
    meter.style.width = `${Math.round((visible ? pinch : 0) * 100)}%`;
    meter.classList.toggle('full', pinched);
    $('pinch-state').textContent = !visible ? 'No hand' : pinched ? 'Pinched!' : pinch > 0 ? 'Closing…' : 'Fingers apart';
  }

  drawSlice({ sliceProgress = 0, sliceHint = null }) {
    this.slicePeak = Math.max(this.slicePeak * 0.96, sliceProgress);
    const meter = $('slice-meter');
    meter.style.width = `${Math.round(this.slicePeak * 100)}%`;
    meter.classList.toggle('full', this.slicePeak >= 0.99);
    if (sliceHint && sliceHint !== this.lastHint) $('slice-hint').textContent = sliceHint;
    this.lastHint = sliceHint;
  }

  /** Mouse drag of a pinned area; saved on release so tracking follows. */
  bindDrag() {
    const overlay = $('zone-overlay');
    const toOverlay = (ev) => {
      const r = overlay.getBoundingClientRect();
      return { x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height };
    };
    this.zoneEl.addEventListener('pointerdown', (ev) => {
      if (!this.pinned || !this.zone) return;
      const p = toOverlay(ev);
      this.dragging = { dx: p.x - this.zone.x, dy: p.y - this.zone.y };
      this.zoneEl.setPointerCapture(ev.pointerId);
    });
    this.zoneEl.addEventListener('pointermove', (ev) => {
      if (!this.dragging) return;
      const p = toOverlay(ev);
      const clamp = (v, size) => Math.min(1 - size, Math.max(0, v));
      const z = this.zone;
      this.zone = { ...z, x: clamp(p.x - this.dragging.dx, z.w), y: clamp(p.y - this.dragging.dy, z.h) };
      this.zoneEl.setAttribute('x', this.zone.x);
      this.zoneEl.setAttribute('y', this.zone.y);
    });
    this.zoneEl.addEventListener('pointerup', () => {
      if (!this.dragging) return;
      this.dragging = null;
      saveSettings({ zonePin: { x: this.zone.x, y: this.zone.y } });
    });
  }

  /**
   * Shows the camera in the panel. This is a second, independent view of the
   * camera: the tracker in the offscreen document keeps its own.
   */
  async startPreview() {
    const note = $('preview-note');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
      const video = $('camera');
      video.srcObject = stream;
      await video.play();
      // Match the box to the real camera shape so the overlay lines up.
      $('preview').style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
      this.previewing = true;
      this.renderNote();
    } catch (err) {
      note.textContent = `No camera preview (${err.name}). The area still shows once tracking runs.`;
    }
  }

  /** @param {boolean} on whether camera tracking is running (changes the hint under the preview) */
  setCameraOn(on) {
    this.cameraOn = on;
    this.renderNote();
  }

  /** Hint under the preview until tracking draws a pointing area; camera errors stay shown. */
  renderNote() {
    if (!this.previewing) return;
    $('preview-note').textContent = this.zone
      ? ''
      : this.cameraOn
        ? 'Raise your index finger to see your pointing area.'
        : 'Press Start camera to begin.';
  }
}

/** Friendly names for MediaPipe Gesture Recognizer's labels. */
const LABEL_NAMES = {
  Open_Palm: '✋ open palm',
  Closed_Fist: '✊ fist',
  Victory: '✌️ two fingers',
  Pointing_Up: '☝️ pointing',
  Thumb_Up: '👍 thumb up',
  Thumb_Down: '👎 thumb down',
  ILoveYou: '🤟 rock on',
};

/** " · model sees ✋ open palm (92%)", or nothing when it sees no known pose. */
function modelText(label) {
  const name = label && LABEL_NAMES[label.name];
  return name ? ` · model sees ${name} (${Math.round(label.score * 100)}%)` : '';
}
