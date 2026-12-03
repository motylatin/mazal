# CameraBrowser

A Chrome / Edge extension (Manifest V3) that lets you browse with your webcam.
Hand and head tracking run locally with [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker);
no video leaves your computer.

## Gestures

Defaults (every gesture can be turned off, and the tap, hold and slice gestures can be
reassigned in **Settings**):

| Gesture | Default action |
| --- | --- |
| ☝️ Index finger up, move hand | Move the on-screen cursor |
| 👌 Tap thumb + index finger | Click |
| 🤌 Index up, tap thumb + middle finger | Open the link under the cursor in a new background tab |
| ✋ Hold open palm still (1 s) | Pause / resume camera control |
| 🔪 Quick flat-hand slice sideways | Close the current tab (with a slice animation) |
| ✌️ Two fingers up, hold hand above / below where you started | Keep scrolling up / down (joystick) |
| 🙂 Tilt head down / up | Scroll, only while no hand is in view |

Assignable actions: click, open link in new tab, close tab, pause / resume, back, forward,
reload, next / previous tab, new tab, or nothing. While paused, only the gesture assigned to
pause / resume works.

Pointing works like an air mouse: only a box in the camera picture (the "pointing area") maps
to the screen. Pushing past its edge drags the box along while the cursor stays at the screen
edge, so you can bring your hand back to a comfortable spot at any time. Settings can resize
the box or pin it in place; on the practice page you can drag a pinned box to where you want it.

**Games** (from the popup) open a game selection page. Both games work with the mouse too.

- **Prism Slash**: an original slicing game with four levels for practising fast, accurate
  swipes: slice glowing prisms, avoid spiked mines.
- **Carnival Pop!**: a kid-friendly (ages 5-10) 3D fairground throwing game for practising
  pointing and pinching. Aim with your finger, pinch to throw and hold the pinch longer for a
  stronger throw. Five booths (Can Tower, Duck Pond, Balloon Wall, Puppet Theater and a
  clockwork robot Grand Finale), each with limited balls, a target score and 1-3 stars; one
  star opens the next booth. Combos, a Golden Duck, a Rainbow Ball (every 4 hits in a row,
  splashes nearby targets), a Freeze Clock, and a Prize Shelf of plush toys and ball designs
  unlocked with stars. All models, textures, music and sounds are generated in code
  (`extension/carnival/`).

Head tilt can re-centre itself automatically (Settings → Scrolling), following slow changes in
posture while ignoring deliberate tilts. The popup shows tracking speed (frames per second and
milliseconds per frame); if it is under ~20 fps, clicks will feel slow.

Pinching is tracked on its own, apart from the hand shape, so a relaxed pinch with the other
fingers curled still clicks. The gap is measured on MediaPipe's 3D world landmarks, so turning
the hand side-on does not change it. Thumb and finger must open again before the next click,
and a ring around the cursor closes in as the fingers approach. The click lands where the
cursor was when the fingers started closing, because closing a pinch tugs the hand.
Clicks and new-tab taps snap to a link or button within ~30 px of the cursor. The popup opens
the **practice page**, where you can try every gesture without anything really happening, see
the camera with your pointing area, and get live feedback on the slice.
`Alt+Shift+C` starts or stops the camera.

## Install (developer mode)

```sh
npm install
npm run setup     # copies the MediaPipe runtime and downloads the models into extension/vendor/
```

1. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
2. Click **Load unpacked** and pick the `extension/` folder.
3. Click the CameraBrowser toolbar icon, then **Start camera**. The first time, a tab asks for camera access.

Updating: the manifest has a fixed `key`, so the extension keeps the same ID (and your settings)
whichever folder you load it from. Remove the old copy and load the new one, or replace the folder's
files and click the reload icon on `chrome://extensions`. **Settings → Back up settings** also
saves settings and game prizes to a JSON file you can load again later or on another computer.

While camera control is paused, a badge stays in the top-left corner of every page and game.

Tips: sit about an arm's length from the camera. Look straight at the screen for the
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
  draw on them, so the cursor is hidden there. The slice still closes them (without animation).
- Clicks inside cross-origin iframes (embedded videos, some ads) are not supported.
