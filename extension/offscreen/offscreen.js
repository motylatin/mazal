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
 */
function loop(tracker, engine) {
  let lastT = -1;
  let lastVideoTime = -1;
  const tick = () => {
    const started = performance.now();
    if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      // MediaPipe requires strictly increasing timestamps.
      const t = Math.max(started, lastT + 1);
      lastT = t;
      const { hand, pitch } = tracker.detect(video, t);
      send(Msg.GESTURES, { events: engine.update({ t, hand, pitch }) });
    }
    const spent = performance.now() - started;
    setTimeout(tick, Math.max(0, CONFIG.frameIntervalMs - spent));
  };
  tick();
}

async function main() {
  const settings = await chrome.runtime.sendMessage({ target: Target.BACKGROUND, type: Msg.GET_SETTINGS });
  const engine = new GestureEngine(CONFIG, settings);

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.target !== Target.OFFSCREEN) return;
    if (msg.type === Msg.SETTINGS) engine.updateSettings(msg.settings);
    if (msg.type === Msg.RECALIBRATE) engine.recalibrateHead();
    if (msg.type === Msg.TOGGLE_PAUSE) reportStatus({ paused: engine.togglePause() });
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
