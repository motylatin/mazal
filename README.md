# CameraBrowser

A Chrome / Edge extension (Manifest V3) that lets you browse with your webcam.
Hand and head tracking run locally with [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker);
no video leaves your computer.

## Gestures

| Gesture | Action |
| --- | --- |
| ☝️ Index finger up, move hand | Move the on-screen cursor |
| 🤏 Pinch (thumb + index) and release | Click |
| 🤏 Pinch and hold (0.7 s) | Open the link under the cursor in a new background tab |
| ✌️ Two fingers up, move hand up / down | Scroll (like dragging a touchscreen) |
| 🙂 Tilt head down / up | Scroll down / up (can be turned off in the popup) |
| ✋ Hold open palm (1 s) | Pause / resume camera control |
| ✊ Hold fist (1.5 s) | Close the current tab |

A ring around the cursor fills up during a hold, so you can let go before it fires.
`Alt+Shift+C` starts or stops the camera.

## Install (developer mode)

```sh
npm install
npm run setup     # copies the MediaPipe runtime and downloads the models into extension/vendor/
```

1. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
2. Click **Load unpacked** and pick the `extension/` folder.
3. Click the CameraBrowser toolbar icon, then **Start camera**. The first time, a tab asks for camera access.

Tips: sit about an arm's length from the camera, with your hand in the middle of the frame;
the middle ~64% of the frame maps to the whole screen. Look straight at the screen for the
first second after starting so head tilt can calibrate (or use **Recalibrate head**).

## How it works

```
offscreen document            service worker               content script (each page)
camera + MediaPipe     --->   routes events,         --->  cursor overlay, click,
+ GestureEngine               opens / closes tabs          scroll, link lookup
```

- `extension/lib/gestures/` holds the gesture logic. It has no browser dependencies and is
  unit tested in Node (`npm test`).
- `extension/lib/config.js` holds every tuning value (thresholds, hold times, speeds).
  Values marked `GUESS` have not been tuned on a real webcam yet.

## Known limits

- Clicks are synthetic events. Links, buttons and form fields work; a few sites that
  only accept "trusted" input may ignore them.
- Built-in pages (`chrome://…`, the Web Store, the new tab page) do not allow extensions to
  draw on them, so the cursor is hidden there. Fist-to-close still works.
- Clicks inside cross-origin iframes (embedded videos, some ads) are not supported.
