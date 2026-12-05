# CameraBrowser

Browse the web with your webcam. CameraBrowser is a Chrome / Edge extension (Manifest V3) that
turns hand and head movements into pointing, clicking, scrolling and tab control. Tracking runs
locally with [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker);
no video ever leaves your computer.

- [Features](#features)
- [Gestures](#gestures)
- [Install](#install)
- [Updating and backups](#updating-and-backups)
- [Settings and practice page](#settings-and-practice-page)
- [Games](#games)
- [How it works](#how-it-works)
- [Development](#development)
- [Known limits](#known-limits)

## Features

- **Air-mouse pointing**: a small "pointing area" in the camera picture maps to the screen, so
  small hand movements cover the page. Push past its edge and it slides along with your hand.
- **Pinch to click** and **middle-finger pinch to open a link in a new tab**, with a ring on the
  cursor that closes in as your fingers approach. Clicks reach buttons inside web components
  and iframes (cookie banners, embedded players), and the **pinch test** on the Settings page
  measures hits, missed pinches and phantom clicks for each sensitivity level.
- **Scrolling** with a two-finger joystick, or by tilting your head while no hand is in view.
- **Close a tab** with a quick flat-hand slice (with a slice animation).
- **Pause** with an open palm; a badge in the top-left corner shows while paused.
- **Settings and practice in one page**: turn each gesture on or off, reassign actions, size or
  pin the pointing area, tune scroll speed, slice sensitivity and head auto-calibration, and
  try each change right away next to a live camera view.
- Three **games** for learning the gestures.

![Settings and practice page](docs/settings-practice.png)

## Gestures

Defaults. Every gesture can be turned off, and the tap, hold and slice gestures can be
reassigned on the **Settings & practice** page.

| Gesture | Default action |
| --- | --- |
| ☝️ Index finger up, move hand | Move the on-screen cursor |
| 👌 Tap thumb + index fingertip | Click |
| 🤌 Index up, tap thumb + middle fingertip | Open the link under the cursor in a new background tab |
| ✋ Hold open palm still (1 s) | Pause / resume camera control |
| 🔪 Quick flat-hand slice sideways | Close the current tab |
| ✌️ Two fingers up, hold hand above / below where you started | Keep scrolling up / down |
| 🙂 Tilt head down / up | Scroll, only while no hand is in view |

Assignable actions: click, open link in new tab, close tab, pause / resume, back, forward,
reload, next / previous tab, new tab, or nothing. While paused, only the gesture assigned to
pause / resume works. `Alt+Shift+C` starts or stops the camera.

Tips:

- Sit about an arm's length from the camera, with your hand well lit.
- Look straight at the screen for the first second after starting so head tilt can calibrate
  (or use **Recalibrate head**).
- Pinch like picking up a crumb; the other fingers can stay relaxed. Open the fingers fully
  before the next click. The click lands where you were pointing when your fingers started to
  close.
- If pinches miss, raise **Pinch sensitivity**; if clicks happen on their own, lower it. The
  pinch test tells you which.
- Clicks snap to a link or button within ~30 px of the cursor, unless something clickable is
  right under it.
- The popup shows tracking speed. Under ~20 frames per second, clicks will feel slow.

## Install

Requires Node.js 18+ to fetch the tracking models once.

```sh
npm install
npm run setup     # copies MediaPipe (runtime + models), three.js, tween.js, ZzFX, Rapier, three.quarks and Tone.js into extension/vendor/
```

1. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
2. Click **Load unpacked** and pick the `extension/` folder.
3. Click the CameraBrowser toolbar icon, then **Start camera**. The first time, a tab asks for
   camera access.

## Updating and backups

The manifest has a fixed `key`, so the extension keeps the same ID, and therefore your
settings and game progress, whichever folder you load it from. To update, remove the old copy
and load the new one, or replace the folder's files and click the reload icon on
`chrome://extensions`.

**Settings & practice → Back up settings** saves your settings and game prizes to a JSON file you can load
again later or on another computer.

## Settings and practice page

Open it from the popup (**Settings & practice**) or from the extension's Options. One page
holds every setting, each next to a place to try it, so you can change something and feel the
difference straight away:

- A **live panel** stays in view on the left: the camera picture with your pointing area and
  hand, whether your hand is tracked, and pinch and slice meters. Drag a pinned area to move it.
- The **top bar** starts or stops the camera and shows the last recognised gesture.
- **1. Your gestures**: on / off and action for each gesture, with a tick once you have tried it,
  and **Smart pose recognition** (MediaPipe's trained pose model helps the hand-written rules;
  the live panel shows what it sees).
- **2. Pointing and clicking**: area size and pin (a pinned area works like a touchpad: the cursor
  waits while your hand is outside it), the pointing map switch, click targets and links to try,
  pinch sensitivity, and the pinch test (10 dots, then 15 s of pointing without pinching).

A small **pointing map** in the bottom-right corner of every other page shows the pointing area
and your hand in it, without the camera picture (turn it off in section 2).
- **3. Scrolling**: scroll speed and head-tilt options, with a box to scroll.
- **4. Slice**: sensitivity and direction.
- **5. Air shapes**: make the 🤟 sign and draw a circle, `<` or `>` in the air to run an action
  (off until you turn them on in section 1).
- **6. Back up settings**, and some text for reading practice.

Nothing opens, closes or navigates for real on this page: tab actions are only shown.

## Games

Open them from the popup (**Games**).

- **Prism Slash**: slice glowing prisms with fast swipes and avoid spiked mines. Eight levels
  that get harder in small steps; each level also eases in from the previous one's pace.
- **Carnival Pop!**: a kid-friendly (ages 5-10) 3D fairground throwing game. Aim with your
  finger, pinch to throw, hold longer for a stronger throw. Five booths (Can Tower, Duck Pond,
  Balloon Wall, Puppet Theater, clockwork robot Grand Finale), stars, combos, bonuses and a
  Prize Shelf. All models, textures, music and sounds are generated in code.
- **Town Square Tree**: open presents around a giant bare Christmas tree, collect decorations
  (baubles, candy canes, bells, bows, fairy lights, gingerbread, snowflakes) and hang them
  anywhere on the tree. Some presents hide cartoon bombs that cost one of your 5 hearts. Press
  Finish for a star on top in a new colour each time. Walk around the tree and zoom; pinch to
  tap, pinch and move to drag. Rounds start with townspeople carrying presents in (and thieves
  sneaking bombs in) before a snow gust shuffles them; pick one of four tree types; the finale
  camera rises up the tree before the star lights. Round defaults (presents, bomb share, hearts, star colours) live
  in `extension/tree/config.js`.

All games also work with the mouse (and the tree also with touch). They share a few helpers in
`extension/shared/`: bloom glow that switches itself off on slow PCs (`glow.js`), springy
tween.js animations (`juice.js`), ZzFX procedural sound effects (`sfx.js`), three.quarks
particle bursts (`particles.js`), Tone.js background music (`music.js`) and the Rapier physics
loader (`physics.js`, used by Can Tower's tumbling cans).

## How it works

```
offscreen document            service worker               content script (each page)
camera + MediaPipe     --->   routes events,         --->  cursor overlay, click,
+ GestureEngine               opens / closes tabs          scroll, link lookup
```

- The **offscreen document** (`extension/offscreen/`) owns the camera, runs MediaPipe's gesture
  recognizer (hand landmarks plus a pose label) and face landmarker (`extension/lib/tracker.js`)
  on each frame, and feeds the results to the `GestureEngine`.
- The **gesture logic** (`extension/lib/gestures/`) is plain JavaScript with no browser APIs:
  hand pose, pinch detector, pointing area, slice detector, head tilt. It is unit tested in Node.
- The **service worker** (`extension/background.js`) runs tab actions and forwards everything
  else to the active tab.
- The **content script** (`extension/content/content.js`) draws the cursor in a closed shadow
  DOM, clicks, scrolls and plays the slice animation. Extension pages (settings and practice,
  games) receive
  the same events as `camerabrowser:gesture` DOM events.

## Development

```sh
npm test          # unit tests (node:test) for gesture logic, game rules and settings
```

- Every tuning value lives in `extension/lib/config.js`. Values marked `GUESS` have not been
  tuned on a real webcam yet.
- `extension/vendor/` is generated by `npm run setup` and is not committed.
- See [CLAUDE.md](CLAUDE.md) for project conventions.

## Known limits

- Clicks are synthetic events (the full pointer / mouse sequence with coordinates). Links,
  buttons and form fields work; a few sites that only accept "trusted" input may ignore them.
- Built-in pages (`chrome://…`, the Web Store, the new tab page) do not allow extensions to
  draw on them, so the cursor is hidden there. The slice still closes them (without animation).
