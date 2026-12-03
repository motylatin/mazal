import { OneEuroFilter } from '../one-euro-filter.js';
import { classifyPose, isOpenHand, measureHand, Pose } from './hand-pose.js';
import { HeadTiltScroller } from './head-tilt.js';
import { SliceDetector } from './slice-detector.js';

/**
 * Event shapes the engine emits. Coordinates are viewport fractions (0..1),
 * scroll amounts are in viewport heights (+ = down), so the engine never
 * needs to know the page size.
 *
 * @typedef {{type:'cursor', x:number, y:number, visible:boolean, mode:string,
 *   progress:number, paused:boolean, scrollDir:-1|0|1}} CursorEvent
 * @typedef {{type:'click'|'openInNewTab', x:number, y:number}} PointEvent
 * @typedef {{type:'scroll', dy:number, source:'hand'|'head'}} ScrollEvent
 * @typedef {{type:'paused', paused:boolean}} PausedEvent
 * @typedef {{type:'closeTab', y:number}} CloseTabEvent
 * @typedef {CursorEvent|PointEvent|ScrollEvent|PausedEvent|CloseTabEvent} GestureEvent
 */

/**
 * @typedef {object} Frame
 * @property {number} t timestamp in ms
 * @property {Array<{x:number,y:number,z?:number}>|null} hand 21 landmarks, or null
 * @property {number|null} pitch head pitch in degrees, or null
 */

/**
 * @typedef {object} Settings
 * @property {boolean} [headScroll]
 * @property {boolean} [reverseHead]
 * @property {number} [sensitivity] 1..5, cursor gain
 * @property {number} [scrollSpeed] 1..5, two-finger scroll speed
 */

/** Poses that freeze the cursor, so the action lands where the user aimed. */
const LOCKING = new Set([Pose.PINCH, Pose.PINCH_MIDDLE, Pose.TWO]);

/**
 * Turns a stream of tracking frames into browsing gestures.
 *
 * Pure logic with no browser APIs, so all timing behaviour (debouncing,
 * holds, pause, scroll, slice) is unit tested in Node. The offscreen document
 * feeds it MediaPipe output; whoever consumes the events decides what they do.
 */
export class GestureEngine {
  /**
   * @param {typeof import('../config.js').CONFIG} config
   * @param {Settings} [settings]
   */
  constructor(config, settings = {}) {
    this.cfg = config;
    this.settings = { headScroll: true, reverseHead: false, sensitivity: 3, scrollSpeed: 3, ...settings };
    this.filterX = new OneEuroFilter(config.pointer);
    this.filterY = new OneEuroFilter(config.pointer);
    this.head = new HeadTiltScroller(config.head);
    this.slice = new SliceDetector(config.slice);

    this.paused = false;
    this.cursor = { x: 0.5, y: 0.5 };
    this.pose = null;           // stable pose, null when no hand
    this.candidate = null;      // pose waiting to become stable
    this.candidateFrames = 0;
    this.candidateCursor = null;
    this.poseStart = 0;         // when the stable pose began (palm hold timer)
    this.holdDone = false;      // the palm hold already fired for this pose
    this.lockedAt = null;       // cursor position frozen for pinch / scroll
    this.origin = null;         // hand position (camera space) when the pose began
    this.scrollDir = 0;
    this.lastT = null;
  }

  /** @param {Settings} settings */
  updateSettings(settings) {
    Object.assign(this.settings, settings);
  }

  /** @returns {boolean} the new paused state */
  togglePause() {
    this.paused = !this.paused;
    return this.paused;
  }

  recalibrateHead() {
    this.head.recalibrate();
  }

  /**
   * @param {Frame} frame
   * @returns {GestureEvent[]}
   */
  update({ t, hand, pitch }) {
    const dt = this.lastT === null ? 0 : Math.min(t - this.lastT, 100) / 1000;
    this.lastT = t;
    const events = [];

    let measured = null;
    let cam = null; // hand position in camera space, mirrored so +x is the user's right
    let screen = null; // same, mapped to the viewport
    if (hand) {
      measured = measureHand(hand);
      cam = { x: 1 - measured.anchor.x, y: measured.anchor.y };
      screen = this.mapToViewport(cam);
    } else {
      this.filterX.reset();
      this.filterY.reset();
    }

    const prevPose = this.pose;
    // A hand that just appeared starts the cursor where it is, so a first
    // pose that locks the cursor (pinch, scroll) does not lock a stale spot.
    if (prevPose === null && screen) this.cursor = { ...screen };
    this.updateStablePose(measured, t);
    if (this.pose !== prevPose) this.onPoseChange(cam, t, events);

    this.scrollDir = 0;
    if (!this.paused) {
      this.moveCursor(screen, t);
      this.handScroll(cam, dt, events);
      if (this.slice.update(t, cam, measured ? isOpenHand(measured) : false)) {
        events.push({ type: 'closeTab', y: this.cursor.y });
        this.holdDone = true; // the open hand of a slice must not also pause
      }
    } else {
      this.slice.reset();
    }
    this.runPalmHold(cam, t, events);
    this.headScroll(pitch, dt, events);

    events.unshift(this.cursorEvent(t));
    return events;
  }

  /** Magnifies hand movement around the frame centre by the sensitivity gain. */
  mapToViewport({ x, y }) {
    const gains = this.cfg.pointer.gainBySensitivity;
    const gain = gains[clampIndex(this.settings.sensitivity, gains)];
    const stretch = (v) => Math.min(1, Math.max(0, 0.5 + (v - 0.5) * gain));
    return { x: stretch(x), y: stretch(y) };
  }

  /** Debounces per-frame poses: a new pose must hold for `stableFrames` frames. */
  updateStablePose(measured, t) {
    if (!measured) {
      this.pose = null;
      this.candidate = null;
      this.candidateFrames = 0;
      return;
    }
    const next = classifyPose(measured, this.cfg.pose, this.pose);
    if (next === this.pose) {
      this.candidate = null;
      this.candidateFrames = 0;
      return;
    }
    if (next === this.candidate) {
      this.candidateFrames += 1;
    } else {
      this.candidate = next;
      this.candidateFrames = 1;
      // Remember where the cursor was when the hand started changing shape:
      // closing a pinch drags the cursor during the debounce frames, and the
      // click should land where the user was aiming.
      this.candidateCursor = { ...this.cursor };
    }
    // The very first pose after the hand appears is accepted at once, so the
    // cursor shows up without delay.
    if (this.pose === null || this.candidateFrames >= this.cfg.pose.stableFrames) {
      this.pose = next;
      this.poseStart = t;
      this.candidate = null;
      this.candidateFrames = 0;
    }
  }

  /**
   * Pinches act the moment they are recognised (no hold), so there is no
   * timing to get right; which finger touches the thumb picks the action.
   */
  onPoseChange(cam, t, events) {
    this.holdDone = false;
    this.origin = cam ? { ...cam } : null;
    this.lockedAt = LOCKING.has(this.pose) ? { ...(this.candidateCursor ?? this.cursor) } : null;
    this.candidateCursor = null;
    if (this.paused) return;
    if (this.pose === Pose.PINCH) events.push({ type: 'click', ...this.lockedAt });
    if (this.pose === Pose.PINCH_MIDDLE) events.push({ type: 'openInNewTab', ...this.lockedAt });
  }

  moveCursor(screen, t) {
    if (!screen) return;
    const x = this.filterX.filter(screen.x, t);
    const y = this.filterY.filter(screen.y, t);
    if (!this.lockedAt) this.cursor = { x, y };
  }

  /** Joystick scrolling: speed grows with distance from where the two fingers went up. */
  handScroll(cam, dt, events) {
    if (this.pose !== Pose.TWO || !cam || !this.origin) return;
    const { deadZone, gain, maxSpeed, speedBySetting } = this.cfg.scroll;
    const offset = cam.y - this.origin.y; // + = hand moved down
    const past = Math.abs(offset) - deadZone;
    if (past <= 0) return;
    const factor = speedBySetting[clampIndex(this.settings.scrollSpeed, speedBySetting)];
    const speed = Math.min(past * gain, maxSpeed) * factor;
    this.scrollDir = offset > 0 ? 1 : -1;
    if (dt > 0) events.push({ type: 'scroll', dy: this.scrollDir * speed * dt, source: 'hand' });
  }

  /** Open palm held still toggles pause (also the only thing that works while paused). */
  runPalmHold(cam, t, events) {
    if (this.pose !== Pose.PALM || this.holdDone || !cam) return;
    const { holdMs, stillness } = this.cfg.palm;
    if (this.origin && Math.hypot(cam.x - this.origin.x, cam.y - this.origin.y) > stillness) {
      this.origin = { ...cam };
      this.poseStart = t;
      return;
    }
    if (t - this.poseStart < holdMs) return;
    this.holdDone = true;
    this.paused = !this.paused;
    events.push({ type: 'paused', paused: this.paused });
  }

  headScroll(pitch, dt, events) {
    // Always feed the scroller so calibration progresses even while blocked.
    const speed = this.head.update(pitch, this.lastT);
    // Any visible hand turns head scrolling off: the head drifts while the
    // user concentrates on a hand gesture, and two scroll sources fight.
    const blocked = this.paused || !this.settings.headScroll || this.pose !== null;
    if (blocked || speed === 0 || dt === 0) return;
    const dy = (this.settings.reverseHead ? -speed : speed) * dt;
    events.push({ type: 'scroll', dy, source: 'head' });
  }

  /** @returns {CursorEvent} */
  cursorEvent(t) {
    const palmProgress =
      this.pose === Pose.PALM && !this.holdDone ? Math.min(1, (t - this.poseStart) / this.cfg.palm.holdMs) : 0;
    return {
      type: 'cursor',
      x: this.cursor.x,
      y: this.cursor.y,
      visible: this.pose !== null,
      mode: this.paused && this.pose !== Pose.PALM ? 'paused' : this.pose ?? 'none',
      progress: palmProgress,
      paused: this.paused,
      scrollDir: this.scrollDir,
    };
  }
}

/** Settings are 1-based levels; turn one into a safe array index. */
function clampIndex(level, arr) {
  return Math.min(arr.length - 1, Math.max(0, Math.round(level ?? 3) - 1));
}
