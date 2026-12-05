import { OneEuroFilter } from '../one-euro-filter.js';
import { classifyShape, fuseShape, isOpenHand, measureHand, Pose } from './hand-pose.js';
import { PinchDetector } from './pinch-detector.js';
import { HeadTiltScroller } from './head-tilt.js';
import { PointerZone } from './pointer-zone.js';
import { SliceDetector } from './slice-detector.js';
import { ShapeRecognizer, pathLength } from './shape-recognizer.js';
import { normalizeSettings } from '../settings.js';

/**
 * Event shapes the engine emits. Coordinates are viewport fractions (0..1),
 * scroll amounts are in viewport heights (+ = down), so the engine never
 * needs to know the page size.
 *
 * @typedef {{type:'cursor', x:number, y:number, visible:boolean, mode:string,
 *   progress:number, paused:boolean, scrollDir:-1|0|1,
 *   zone:{x:number,y:number,w:number,h:number}|null, hand:{x:number,y:number}|null,
 *   sliceProgress:number, sliceHint:string|null, pinch:number,
 *   label:{name:string, score:number}|null, zoneState:'inside'|'edge'|'outside'|null}} CursorEvent
 *   (`pinch` is 0..1: how close the fingers are to a click.)
 *   (`label` is what MediaPipe's pose classifier sees, for the practice page.)
 *   (`zoneState` is where the hand is relative to the pointing area, see PointerZone.handState.)
 *   (`zone` and `hand` are camera-frame fractions, mirrored, for drawing a preview.)
 * @typedef {{type:string, x:number, y:number, via:string}} ActionEvent
 *   A gesture's assigned action (click, openInNewTab, closeTab, goBack, ...);
 *   `via` names the gesture, x/y is where the cursor was.
 * @typedef {{type:'scroll', dy:number, source:'hand'|'head'}} ScrollEvent
 * @typedef {{type:'paused', paused:boolean, via:string|null}} PausedEvent
 * @typedef {{type:'shapeDrawn', name:string|null, score:number}} ShapeEvent
 *   An air shape was finished; `name` is null when it matched nothing well enough.
 * @typedef {CursorEvent|ActionEvent|ScrollEvent|PausedEvent|ShapeEvent} GestureEvent
 */

/**
 * @typedef {object} Frame
 * @property {number} t timestamp in ms
 * @property {Array<{x:number,y:number,z?:number}>|null} hand 21 landmarks, or null
 * @property {Array<{x:number,y:number,z:number}>|null} [world] the same in metres (MediaPipe world landmarks)
 * @property {{name:string, score:number}|null} [label] MediaPipe Gesture Recognizer's top label for the hand
 * @property {number|null} pitch head pitch in degrees, or null
 */

/** @typedef {ReturnType<typeof normalizeSettings>} Settings  see lib/settings.js */

/** Poses that freeze the cursor, so the action lands where the user aimed. */
const LOCKING = new Set([Pose.PINCH, Pose.PINCH_MIDDLE, Pose.TWO]);
const PINCHES = new Set([Pose.PINCH, Pose.PINCH_MIDDLE]);
/** Recognised shape name -> the gesture setting it fires. */
const SHAPE_GESTURES = { circle: 'shapeCircle', left: 'shapeLeft', right: 'shapeRight' };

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
    this.filterX = new OneEuroFilter(config.pointer);
    this.filterY = new OneEuroFilter(config.pointer);
    this.head = new HeadTiltScroller(config.head);
    this.settings = normalizeSettings(settings);
    this.slice = new SliceDetector(this.sliceConfig());
    this.zone = new PointerZone(this.settings.zoneWidth, this.settings.zoneHeight, { exitMargin: config.pointer.pinnedExitMargin });
    this.applyPin();
    this.applyHeadAuto();
    this.hand = null;           // smoothed hand position, camera space
    this.label = null;          // classifier label for this frame
    this.sliceState = { fired: false, progress: 0, hint: null };
    this.pinch = new PinchDetector(this.pinchConfig());
    this.pinchState = { active: null, started: null, closeness: 0 };
    this.lostSince = null;      // when the hand was last lost (pinch grace)
    this.openCursor = null;     // cursor while the fingers were last apart (click rewind)
    this.history = [];          // recent {t, x, y} cursor positions
    this.shapes = new ShapeRecognizer(Object.keys(SHAPE_GESTURES));
    this.stroke = [];           // hand path while the pen pose is held

    this.paused = false;
    this.lastTrigger = {};      // gesture name -> time it last fired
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

  /** @param {Partial<Settings>} settings */
  updateSettings(settings) {
    this.settings = normalizeSettings({ ...this.settings, ...settings });
    this.zone.resize(this.settings.zoneWidth, this.settings.zoneHeight);
    this.applyPin();
    this.slice.configure(this.sliceConfig());
    this.pinch.configure(this.pinchConfig());
    this.applyHeadAuto();
  }

  applyHeadAuto() {
    const { headAutoCalibrate, headAutoCalibrateSec } = this.settings;
    this.head.setAutoPeriod(headAutoCalibrate ? headAutoCalibrateSec * 1000 : null);
  }

  applyPin() {
    if (this.settings.zonePinned) this.zone.pin(this.settings.zonePin);
    else this.zone.unpin();
  }

  pinchConfig() {
    const { levels, ...base } = this.cfg.pinch;
    return { ...base, ...levels[clampIndex(this.settings.pinchSensitivity, levels)] };
  }

  sliceConfig() {
    const { levels, ...base } = this.cfg.slice;
    const level = levels[clampIndex(this.settings.sliceSensitivity, levels)];
    return { ...base, ...level, direction: this.settings.sliceDirection };
  }

  /**
   * Whether a gesture should be acted on right now. While paused, only a
   * gesture assigned to pause/resume works, so the user can always resume.
   */
  isActive(name) {
    const g = this.settings.gestures[name];
    if (!g?.enabled) return false;
    return !this.paused || g.action === 'togglePause';
  }

  /** Runs the action assigned to gesture `name`. */
  trigger(name, events) {
    if (!this.isActive(name)) return;
    const { action } = this.settings.gestures[name];
    if (!action || action === 'none') return;
    // A pose flickering off and on again must not fire twice.
    const last = this.lastTrigger[name] ?? -Infinity;
    if (this.lastT - last < this.cfg.pose.triggerCooldownMs) return;
    this.lastTrigger[name] = this.lastT;
    if (action === 'togglePause') {
      this.paused = !this.paused;
      events.push({ type: 'paused', paused: this.paused, via: name });
      return;
    }
    const at = this.lockedAt ?? this.cursor;
    events.push({ type: action, x: at.x, y: at.y, via: name });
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
   * Whether the tracker should run face detection on the next frame. Head
   * tilt is ignored while a hand is in view, so skipping the face model then
   * makes hand frames (and clicks) faster.
   */
  wantsFace() {
    return this.settings.gestures.headTilt.enabled && this.pose === null && !this.paused;
  }

  /**
   * @param {Frame} frame
   * @returns {GestureEvent[]}
   */
  update({ t, hand, world = null, label = null, pitch }) {
    this.label = hand ? label : null;
    const dt = this.lastT === null ? 0 : Math.min(t - this.lastT, 100) / 1000;
    this.lastT = t;
    const events = [];

    // Tracking often drops for a frame or two as thumb and finger meet. A
    // short loss keeps the pinch detector's state (so the hand coming back
    // pinched is neither a second click nor an unarmed miss), and a pinch in
    // progress stays frozen through it.
    const grace = this.cfg.pinch.lostGraceMs;
    if (hand) {
      if (this.lostSince !== null && t - this.lostSince > grace) this.pinch.reset();
      this.lostSince = null;
    } else {
      this.lostSince ??= t;
      if (PINCHES.has(this.pose) && t - this.lostSince <= grace) return [this.cursorEvent(t)];
    }

    let measured = null;
    let cam = null; // hand position in camera space, mirrored so +x is the user's right
    if (hand) {
      measured = measureHand(hand, world);
      cam = { x: 1 - measured.anchor.x, y: measured.anchor.y };
      this.hand = this.smooth(cam, t);
    } else {
      this.filterX.reset();
      this.filterY.reset();
      this.hand = null;
    }

    const prevPose = this.pose;
    // Air mouse: a hand that (re)appears picks the cursor up where it was
    // left, wherever the hand now is.
    if (prevPose === null && this.hand) this.zone.anchor(this.hand, this.cursor);
    this.updateStablePose(measured, t);
    if (this.pose !== prevPose) this.onPoseChange(prevPose, t, events, cam);

    this.scrollDir = 0;
    if (!this.paused && this.hand && !this.lockedAt) this.cursor = this.zone.map(this.hand) ?? this.cursor;
    this.rememberCursor(t);
    if (!this.paused && this.settings.gestures.twoFingerScroll.enabled) this.handScroll(cam, dt, events);
    if (this.isActive('slice')) {
      this.sliceState = this.slice.update(t, cam, measured ? isOpenHand(measured) : false);
      if (this.sliceState.fired) {
        this.trigger('slice', events);
        this.holdDone = true; // the open hand of a slice must not also fire the palm hold
      }
    } else {
      this.slice.reset();
      this.sliceState = { fired: false, progress: 0, hint: null };
    }
    this.runPalmHold(cam, t, events);
    if (this.pose === Pose.PEN && this.hand && this.shapesWanted()) this.recordStroke();
    this.headScroll(pitch, dt, events);

    events.unshift(this.cursorEvent(t));
    return events;
  }

  /**
   * Smooths the hand position. The filter runs in zone-relative units
   * (screen-sized), so its tuning holds whatever the zone size is.
   */
  smooth(cam, t) {
    const { width: w, height: h } = this.zone;
    return { x: this.filterX.filter(cam.x / w, t) * w, y: this.filterY.filter(cam.y / h, t) * h };
  }

  /** Debounces per-frame poses: a new pose must hold for `stableFrames` frames. */
  updateStablePose(measured, t) {
    if (!measured) {
      this.pinchState = { active: null, started: null, closeness: 0 };
      this.pose = null;
      this.candidate = null;
      this.candidateFrames = 0;
      return;
    }
    // Pinches bypass the shape debounce: PinchDetector has its own, and a
    // pinch must hold steady whatever shape the other fingers make.
    this.pinchState = this.pinch.update(measured);
    const pinchPose = { index: Pose.PINCH, middle: Pose.PINCH_MIDDLE }[this.pinchState.active];
    if (pinchPose || PINCHES.has(this.pose)) {
      this.pose = pinchPose ?? this.shapeOf(measured);
      if (this.pose !== pinchPose) this.poseStart = t;
      this.candidate = null;
      this.candidateFrames = 0;
      return;
    }
    const next = this.shapeOf(measured);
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

  /** The hand's shape: rules alone, or fused with the classifier when smart poses are on. */
  shapeOf(measured) {
    const shape = classifyShape(measured);
    return this.settings.smartPoses ? fuseShape(shape, this.label, this.cfg.pose.modelMinScore) : shape;
  }

  /**
   * Pinches act the moment they are recognised (no hold), so there is no
   * timing to get right; which finger touches the thumb picks the action.
   */
  onPoseChange(prevPose, t, events, cam) {
    // Leaving a pinch or scroll: the hand drifted while the cursor was
    // frozen, so re-anchor the zone instead of letting the cursor jump.
    if (LOCKING.has(prevPose) && !LOCKING.has(this.pose) && this.hand) {
      this.zone.anchor(this.hand, this.cursor);
    }
    if (prevPose === Pose.PEN) this.finishStroke(events);
    this.holdDone = false;
    this.origin = cam ? { ...cam } : null;
    let lockAt = this.candidateCursor ?? this.cursor;
    if (PINCHES.has(this.pose)) lockAt = this.clickPoint(t);
    this.lockedAt = LOCKING.has(this.pose) ? { ...lockAt } : null;
    if (this.lockedAt) this.cursor = { ...this.lockedAt };
    this.candidateCursor = null;
    // Only a fresh pinch acts; a pinch resumed after a tracking drop does not.
    const fresh = this.pinchState.started !== null;
    if (fresh && this.pose === Pose.PINCH) this.trigger('indexPinch', events);
    if (fresh && this.pose === Pose.PINCH_MIDDLE) this.trigger('middlePinch', events);
  }

  /**
   * Keeps a short cursor history, and the cursor position from while the
   * fingers were still apart, for clickPoint().
   */
  rememberCursor(t) {
    this.history.push({ t, x: this.cursor.x, y: this.cursor.y });
    while (this.history.length && t - this.history[0].t > this.cfg.pinch.rewindMs) this.history.shift();
    if (!this.pinchState.active && this.pinchState.closeness < 0.15) this.openCursor = { t, x: this.cursor.x, y: this.cursor.y };
  }

  /**
   * Where a pinch should click. Closing thumb and finger tugs the whole hand
   * (and the cursor) a little, so use the cursor from just before the fingers
   * started closing; if that is too old (the hand was half-closed for a
   * while), use where it was minRewindMs ago.
   */
  clickPoint(t) {
    const { rewindMs, minRewindMs } = this.cfg.pinch;
    if (this.openCursor && t - this.openCursor.t <= rewindMs) return { x: this.openCursor.x, y: this.openCursor.y };
    const past = this.history.find((h) => t - h.t <= minRewindMs) ?? this.cursor;
    return { x: past.x, y: past.y };
  }

  /** Whether any air shape gesture is on (otherwise the pen pose draws nothing). */
  shapesWanted() {
    return Object.values(SHAPE_GESTURES).some((name) => this.isActive(name));
  }

  recordStroke() {
    this.stroke.push({ x: this.hand.x, y: this.hand.y });
    if (this.stroke.length > this.cfg.shapes.maxPoints) this.stroke.shift();
  }

  /** The pen pose ended: recognise what was drawn and fire its gesture. */
  finishStroke(events) {
    const stroke = this.stroke;
    this.stroke = [];
    if (!this.shapesWanted() || pathLength(stroke) < this.cfg.shapes.minLength) return;
    const match = this.shapes.recognize(stroke);
    if (!match) return;
    const ok = match.score >= this.cfg.shapes.minScore && this.isActive(SHAPE_GESTURES[match.name]);
    events.push({ type: 'shapeDrawn', name: ok ? match.name : null, score: match.score });
    if (ok) this.trigger(SHAPE_GESTURES[match.name], events);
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

  /** Open palm held still fires its assigned action (pause / resume by default). */
  runPalmHold(cam, t, events) {
    if (this.pose !== Pose.PALM || this.holdDone || !cam || !this.isActive('palmHold')) return;
    const { holdMs, stillness } = this.cfg.palm;
    if (this.origin && Math.hypot(cam.x - this.origin.x, cam.y - this.origin.y) > stillness) {
      this.origin = { ...cam };
      this.poseStart = t;
      return;
    }
    if (t - this.poseStart < holdMs) return;
    this.holdDone = true;
    this.trigger('palmHold', events);
  }

  headScroll(pitch, dt, events) {
    // Always feed the scroller so calibration progresses even while blocked.
    const speed = this.head.update(pitch, this.lastT);
    // Any visible hand turns head scrolling off: the head drifts while the
    // user concentrates on a hand gesture, and two scroll sources fight.
    const blocked = this.paused || !this.settings.gestures.headTilt.enabled || this.pose !== null;
    if (blocked || speed === 0 || dt === 0) return;
    const dy = (this.settings.reverseHead ? -speed : speed) * dt;
    events.push({ type: 'scroll', dy, source: 'head' });
  }

  /** @returns {CursorEvent} */
  cursorEvent(t) {
    const palmActive = this.pose === Pose.PALM && !this.holdDone && this.isActive('palmHold');
    const palmProgress = palmActive ? Math.min(1, (t - this.poseStart) / this.cfg.palm.holdMs) : 0;
    return {
      type: 'cursor',
      x: this.cursor.x,
      y: this.cursor.y,
      visible: this.pose !== null,
      mode: this.paused && this.pose !== Pose.PALM ? 'paused' : this.pose ?? 'none',
      progress: palmProgress,
      holdAction: palmActive ? this.settings.gestures.palmHold.action : null,
      paused: this.paused,
      scrollDir: this.scrollDir,
      zone: this.zone.rect(),
      hand: this.hand,
      sliceProgress: this.sliceState.progress,
      sliceHint: this.sliceState.hint,
      pinch: this.pinchState.closeness,
      label: this.label,
      zoneState: this.hand ? this.zone.handState(this.hand) : null,
    };
  }
}

/** Settings are 1-based levels; turn one into a safe array index. */
function clampIndex(level, arr) {
  return Math.min(arr.length - 1, Math.max(0, Math.round(level ?? 3) - 1));
}
