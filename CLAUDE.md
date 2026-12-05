# CLAUDE.md

Guidance for Claude (and other contributors) working in this repository.

## What this is

CameraBrowser: a Chrome / Edge Manifest V3 extension for browsing the web with a webcam
(hand and head gestures via MediaPipe tasks-vision), plus a combined settings and practice page and three games.
See README.md for features and architecture.

## Commands

```sh
npm install
npm run setup   # vendors MediaPipe wasm + models, three.js (+ bloom addons), tween.js, ZzFX, Rapier, three.quarks, Tone.js into extension/vendor/ (gitignored)
npm test        # node:test unit tests: node --test "test/*.test.js"
```

There is no build step: `extension/` is loaded unpacked as-is.

## Layout

- `extension/manifest.json`: MV3 manifest. Keep the `key` field: it pins the extension ID so
  users keep their settings across versions. Bump `version` with each user-facing change.
- `extension/background.js`: service worker. Offscreen lifecycle, tab actions, event routing.
- `extension/offscreen/`: camera + tracking loop (offscreen documents get no animation
  frames, so the loop uses `setTimeout`).
- `extension/lib/`: `config.js` (all tuning values), `settings.js` (user settings, defaults,
  backup), `tracker.js` (MediaPipe wrapper), `messages.js`, `gestures/` (pure gesture logic,
  including `shape-recognizer.js`, a $P/$Q-style point-cloud matcher for air shapes).
- `extension/content/content.js`: cursor overlay and page actions. Plain script (not a
  module), also loaded by extension pages. Runs in every frame; only the top frame acts, and a
  click on a cross-origin iframe is relayed to that frame through the service worker (`FRAME_CLICK`).
- `extension/setup/`: the one settings and practice page (also the manifest's options page).
  `setup.js` wires it; `controls.js` (settings form), `monitor.js` (live camera panel and
  meters), `backup.js` (save / load file), `pinch-test.js` + `pinch-trial.js` (pinch test UI and
  its pure scorer). Put a new setting's control in the card for its
  gesture, next to a way to try it.
- `extension/popup/`, `extension/games/` (game list), `extension/game/` (Prism Slash; levels and
  the in-level ramp in `levels.js`), `extension/carnival/` (Carnival Pop!), `extension/tree/`
  (Town Square Tree; round defaults in its `config.js`). A booth or level can carry its own scene
  tweaks (Carnival's `warmLight` in `levels.js`).
- `extension/shared/`: helpers the games share: `glow.js` (bloom, auto-off on slow PCs; mark glowing
  things by pushing their colour past 1), `juice.js` (tween.js pops, punches, camera kicks),
  `sfx.js` (ZzFX sound presets routed through a game's own audio graph), `particles.js` (three.quarks
  bursts: sparks, puffs, shreds), `music.js` (Tone.js songs on the game's own AudioContext; songs live in
  each game's `music.js`, pure helpers in `music-theory.js`), `physics.js` (loads Rapier or returns null:
  physics must only add realism, every user keeps a fallback, see Can Tower's `can-physics.js`).
- `test/`: unit tests; `test/fake-hand.js` builds synthetic hand landmarks. Tests may import npm
  packages (CI runs `npm ci`) but never `extension/vendor/`: inject vendored libraries (see `Juice`).

## Conventions

- **No remote code.** MV3 CSP is `script-src 'self' 'wasm-unsafe-eval'`. Every script, model
  and library is vendored into `extension/vendor/` by `scripts/fetch-assets.mjs`; pin exact
  versions in `package.json`.
- **Gesture logic stays pure.** Anything in `extension/lib/gestures/` must not touch browser
  APIs, so it can be unit tested in Node. Add or update tests with every behaviour change.
- **Tuning values go in `config.js`**, never inline. Mark untested values `GUESS`. Games keep
  theirs in their own `levels.js` / `config.js` or as named constants at the top of a booth file.
- **New settings** go in `DEFAULT_SETTINGS` in `lib/settings.js`; `normalizeSettings` fills
  defaults so older stored settings keep working.
- **Games are original.** Use procedural / self-made assets and generated sounds; no copied
  game names, characters or art.
- Match the existing style: ES modules, small focused classes, JSDoc on public APIs, comments
  that explain *why*. Apply SOLID where it adds clarity, not ceremony.
- Extension pages (settings and practice, games) set `window.__cameraBrowserPractice = true` so tab actions
  are only shown, not performed, and `window.__cameraBrowserTabId` so broadcast events are
  filtered to their own tab.

## Testing in a browser

Playwright's bundled Chromium can load the extension with
`--disable-extensions-except=<path> --load-extension=<path>`, and a fake camera with
`--use-fake-device-for-media-stream --use-file-for-fake-video-capture=<file.y4m>`
(an absolute path). Real-webcam feel cannot be tested this way; say so when reporting. For a real hand, MediaPipe's
sample photos (`storage.googleapis.com/mediapipe-tasks/gesture_recognizer/pointing_up.jpg`, ...)
converted to y4m with ffmpeg work as a fake camera. Headless Playwright needs `channel: 'chromium'`
to load extensions.

## CI and merge rules

- `.github/workflows/test.yml` runs `npm ci` and `npm test` on every pull request. Its `test` job is a
  required status check on `master`, so a failing PR cannot merge.
- `master` only changes through pull requests (no direct or force pushes), and a PR needs the
  owner's approval (`.github/CODEOWNERS`). Claude works through the owner's GitHub account, so
  the owner cannot approve those PRs on GitHub; they merge them with the review bypass instead.
  Never use that bypass yourself: merge only when the owner asks.

## Workflow with the owner

- The owner tests by loading a zip of `extension/` (with `vendor/` included) unpacked in
  Chrome before changes are pushed.
- Ask before pushing or opening / merging a pull request.
- Keep explanations brief; lead with the result.
