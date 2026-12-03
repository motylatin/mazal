import { OneEuroFilter } from '../one-euro-filter.js';
import { classifyPose, measureHand, Pose } from './hand-pose.js';
import { HeadTiltScroller } from './head-tilt.js';

/**
 * Event shapes the engine emits. Coordinates are viewport fractions (0..1),
 * scroll amounts are in viewport heights (+ = down), so the engine never
 * needs to know the page size.
 *
 * @typedef {{type:'cursor', x:number, y:number, visible:boolean, mode:string, progress:number, paused:boolean}} CursorEvent
 * @typedef {{type:'click'|'openInNewTab', x:number, y:number}} PointEvent
 * @typedef {{type:'scroll', dy:number}} ScrollEvent
 * @typedef {{type:'paused', paused:boolean}} PausedEvent
 * @typedef {{type:'closeTab'}} CloseTabEvent
 * @typedef {CursorEvent|PointEvent|ScrollEvent|PausedEvent|CloseTabEvent} GestureEvent
 */

/**
 * @typedef {object} Frame
 * @property {number} t timestamp in ms
 * @property {Array<{x:number,y:number,z?:number}>|null} hand 21 landmarks, or null
 * @property {number|null} pitch head pitch in degrees, or null
 */

/**
 * Turns a stream of tracking frames into browsing gestures.
 *
 * Pure logic with no browser APIs, so the whole timing behaviour (holds,
 * hysteresis, pause) is unit tested in Node. The offscreen document feeds it
 * MediaPipe output; whoever consumes the events decides what they do.
 */
export class GestureEngine {
  /**
   * @param {typeof import('../config.js').CONFIG} config
   * @param {{headScroll?: boolean, reverseHead?: boolean}} [settings]
   */
  constructor(config, settings = {}) {
    this.cfg = config;
    this.settings = { headScroll: true, reverseHead: false, ...settings };
    this.filterX = new OneEuroFilter(config.pointer);
    this.filterY = new OneEuroFilter(config.pointer);
    this.head = new HeadTiltScroller(config.head);

    this.paused = false;
    this.cursor = { x: 0.5, y: 0.5 };
    this.pose = null;           // stable pose, null when no hand
    this.candidate = null;      // pose waiting to become stable
    this.candidateFrames = 0;
    this.candidateCursor = null;
    this.poseStart = 0;         // when the stable pose began
    this.holdDone = false;      // the current pose's hold action already fired
    this.lockedAt = null;       // cursor position frozen for pinch / scroll
    this.scrollPrevY = null;
    this.lastT = null;
  }

  /** @param {{headScroll?: boolean, reverseHead?: boolean}} settings */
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
    let raw = null;
    if (hand) {
      measured = measureHand(hand);
      raw = this.mapToViewport(measured.anchor);
    } else {
      this.filterX.reset();
      this.filterY.reset();
    }

    const prevPose = this.pose;
    // A hand that just appeared starts the cursor where it is, so a first
    // pose that locks the cursor (pinch, scroll) does not lock a stale spot.
    if (prevPose === null && raw) this.cursor = { ...raw };
    this.updateStablePose(measured, t);
    if (this.pose !== prevPose) this.onPoseChange(prevPose, events);

    let scrollDy = 0;
    if (!this.paused) {
      scrollDy += this.handScroll(raw);
      this.moveCursor(raw, t);
    }
    this.runHolds(t, events);
    scrollDy += this.headScroll(pitch, dt);
    if (scrollDy !== 0) events.push({ type: 'scroll', dy: scrollDy });

    events.unshift(this.cursorEvent(t));
    return events;
  }

  /** Mirrors x (the camera faces the user) and stretches the active margin to fill the screen. */
  mapToViewport({ x, y }) {
    const { marginX, marginY } = this.cfg.pointer;
    const stretch = (v, m) => Math.min(1, Math.max(0, (v - m) / (1 - 2 * m)));
    return { x: stretch(1 - x, marginX), y: stretch(y, marginY) };
  }

  /** Debounces per-frame poses: a new pose must hold for `stableFrames` frames. */
  updateStablePose(measured, t) {
    if (!measured) {
      this.pose = null;
      this.candidate = null;
      this.candidateFrames = 0;
      return;
    }
    const next = classifyPose(measured, this.cfg.pose, this.pose === Pose.PINCH);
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
      // the motion of closing a pinch drags the cursor during the debounce
      // frames, and the click should land where the user was aiming.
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

  onPoseChange(prev, events) {
    // Releasing a pinch before the hold fired is a click. Losing the hand
    // mid-pinch is not: the user did not deliberately let go.
    if (prev === Pose.PINCH && !this.holdDone && this.pose !== null && !this.paused) {
      events.push({ type: 'click', ...this.lockedAt });
    }
    this.holdDone = false;
    const locks = this.pose === Pose.PINCH || this.pose === Pose.TWO;
    this.lockedAt = locks ? { ...(this.candidateCursor ?? this.cursor) } : null;
    this.candidateCursor = null;
    this.scrollPrevY = null;
  }

  handScroll(raw) {
    if (this.pose !== Pose.TWO || !raw) return 0;
    if (this.scrollPrevY === null) {
      this.scrollPrevY = raw.y;
      return 0;
    }
    // Hand moves up (y shrinks) -> content moves up -> scroll down (+).
    const delta = this.scrollPrevY - raw.y;
    // Ignore landmark jitter so a still hand does not creep the page. The
    // reference point only moves once the hand does, so slow deliberate
    // motion still adds up.
    if (Math.abs(delta) < this.cfg.scroll.jitter) return 0;
    this.scrollPrevY = raw.y;
    return delta * this.cfg.scroll.handGain;
  }

  moveCursor(raw, t) {
    if (!raw) return;
    const x = this.filterX.filter(raw.x, t);
    const y = this.filterY.filter(raw.y, t);
    if (!this.lockedAt) this.cursor = { x, y };
  }

  /** Fires pinch-hold (new tab), palm-hold (pause) and fist-hold (close tab). */
  runHolds(t, events) {
    if (this.holdDone) return;
    const ms = this.holdDuration();
    if (ms === null || t - this.poseStart < ms) return;

    this.holdDone = true;
    if (this.pose === Pose.PALM) {
      this.paused = !this.paused;
      events.push({ type: 'paused', paused: this.paused });
    } else if (this.pose === Pose.PINCH) {
      events.push({ type: 'openInNewTab', ...this.lockedAt });
    } else if (this.pose === Pose.FIST) {
      events.push({ type: 'closeTab' });
    }
  }

  /** Hold time for the current pose, or null if it has no hold action right now. */
  holdDuration() {
    const { holds } = this.cfg;
    if (this.pose === Pose.PALM) return holds.palmHoldMs;
    if (this.paused) return null; // while paused only the palm does anything
    if (this.pose === Pose.PINCH) return holds.pinchHoldMs;
    if (this.pose === Pose.FIST) return holds.fistHoldMs;
    return null;
  }

  headScroll(pitch, dt) {
    // Always feed the scroller so calibration progresses even while blocked.
    const speed = this.head.update(pitch, this.lastT);
    const blocked =
      this.paused || !this.settings.headScroll || this.pose === Pose.PINCH || this.pose === Pose.TWO;
    if (blocked || speed === 0) return 0;
    return (this.settings.reverseHead ? -speed : speed) * dt;
  }

  /** @returns {CursorEvent} */
  cursorEvent(t) {
    const ms = this.holdDone ? null : this.holdDuration();
    const progress = ms === null ? 0 : Math.min(1, (t - this.poseStart) / ms);
    return {
      type: 'cursor',
      x: this.cursor.x,
      y: this.cursor.y,
      visible: this.pose !== null,
      mode: this.paused ? 'paused' : this.pose ?? 'none',
      progress,
      paused: this.paused,
    };
  }
}
