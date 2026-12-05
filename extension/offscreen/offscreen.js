// First, so MediaPipe's startup chatter never reaches the Errors page.
import '../lib/quiet-mediapipe-logs.js';
import { CONFIG } from '../lib/config.js';
import { GestureEngine } from '../lib/gestures/gesture-engine.js';
import { Msg, Target } from '../lib/messages.js';
import { Tracker } from '../lib/tracker.js';

/**
 * Runs for as long as the camera is on: grabs frames, tracks hand and head,
 * and sends gesture events to the service worker. Closing this document
 * (Stop in the popup) is what turns the camera off.
 */

const video = /** @type {HTMLVideoElement} */ (document.getElementById('camera'));

function send(type, extra) {
  return chrome.runtime.sendMessage({ target: Target.BACKGROUND, type, ...extra }).catch(() => {});
}

const reportStatus = (status) => send(Msg.STATUS, { status });

async function openCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
}

/**
 * Processing loop. Uses setTimeout rather than requestAnimationFrame because
 * an offscreen document is never rendered, so animation frames never fire.
 * Polls briefly for new frames and processes each one as soon as it lands,
 * which keeps the delay between the camera and a click as short as possible.
 */
function loop(tracker, engine) {
  let lastT = -1;
  let lastVideoTime = -1;
  const perf = new PerfMeter();
  const tick = () => {
    const started = performance.now();
    const fresh = video.readyState >= 2 && video.currentTime !== lastVideoTime;
    if (fresh) {
      lastVideoTime = video.currentTime;
      // MediaPipe requires strictly increasing timestamps.
      const t = Math.max(started, lastT + 1);
      lastT = t;
      const { hand, world, label, pitch } = tracker.detect(video, t, engine.wantsFace());
      const events = engine.update({ t, hand, world, label, pitch });
      // The cursor event carries the camera's shape so the page mini map can
      // draw the pointing area in proportion (the engine works in fractions).
      events[0].aspect = video.videoWidth / video.videoHeight || 4 / 3;
      send(Msg.GESTURES, { events });
      const report = perf.frame(started, performance.now());
      if (report) reportStatus({ perf: report });
    }
    setTimeout(tick, fresh ? 0 : CONFIG.pollMs);
  };
  tick();
}

/**
 * Rolling processing stats, reported once a second so the popup can show
 * whether the computer keeps up (slow tracking = slow clicks).
 */
class PerfMeter {
  constructor() {
    this.windowStart = performance.now();
    this.frames = 0;
    this.busyMs = 0;
  }

  /** @returns {{fps:number, ms:number}|null} a report once per second */
  frame(start, end) {
    this.frames += 1;
    this.busyMs += end - start;
    const elapsed = end - this.windowStart;
    if (elapsed < 1000) return null;
    const report = { fps: Math.round((this.frames * 1000) / elapsed), ms: Math.round(this.busyMs / this.frames) };
    this.windowStart = end;
    this.frames = 0;
    this.busyMs = 0;
    return report;
  }
}

async function main() {
  const settings = await chrome.runtime.sendMessage({ target: Target.BACKGROUND, type: Msg.GET_SETTINGS });
  const engine = new GestureEngine(CONFIG, settings);

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.target !== Target.OFFSCREEN) return;
    if (msg.type === Msg.SETTINGS) engine.updateSettings(msg.settings);
    if (msg.type === Msg.RECALIBRATE) engine.recalibrateHead();
    if (msg.type === Msg.TOGGLE_PAUSE) {
      const paused = engine.togglePause();
      reportStatus({ paused });
      // Pages (the games) need to hear about it too, not just the popup;
      // without this, Resume in the popup left a game stuck on "Paused".
      send(Msg.GESTURES, { events: [{ type: 'paused', paused, via: null }] });
    }
  });

  try {
    await openCamera();
  } catch (err) {
    // An offscreen document cannot show the camera prompt itself; the
    // service worker opens a normal extension page to ask instead.
    const denied = err.name === 'NotAllowedError' || err.name === 'SecurityError';
    reportStatus(denied ? { state: 'needs-permission' } : { state: 'error', error: `Camera: ${err.message}` });
    return;
  }

  let tracker;
  try {
    tracker = await Tracker.create({ faceEvery: CONFIG.faceEveryNFrames });
  } catch (err) {
    reportStatus({ state: 'error', error: `Tracking models: ${err.message}` });
    return;
  }

  reportStatus({ state: 'running', paused: false, delegate: tracker.delegate, error: null });
  loop(tracker, engine);
}

main();
