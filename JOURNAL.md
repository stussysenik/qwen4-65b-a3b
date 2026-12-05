# JOURNAL

## 2026-12-05 — workspace reorg + aurora grove color pass

- Reorganized flat root: demo files moved to `demos/` (`christmas.html` →
  `demos/christmas-card.html`, `christmas-shot.png` →
  `demos/christmas-card-shot.png`). `bin/`, `models/`, `logs/` stay in place —
  `run-qwen4.sh` and the launchd plist hardcode their absolute paths.
- Built `demos/aurora-grove.html`: self-contained three.js night scene with a
  researched aurora palette (O 557.7 nm green dominant, O 630 nm red upper
  rim, N₂ pink lower rim, N₂⁺ violet accent), snow, bloom-lit hero tree,
  optional live narration from the local Qwen server (`127.0.0.1:8080`).
- Color fix after owner feedback "it's all dark": exposure 1.1 → 1.45,
  background/fog `0x04070f` → `0x0a1424` (fog density 0.016 → 0.011),
  ambient `0x223349`@0.9 → `0x3a4f6e`@1.15, moon 1.15 → 1.4, ground albedo
  `0x182437` → `0x33455f`, tree albedo `0x0b1626` → `0x16283f`, bloom
  threshold 0.62 → 0.42 (strength 0.85 → 1.05, radius 0.7 → 0.55), aurora
  shader retuned to the emission-wavelength palette, snow size/opacity up.
- Verified: after screenshot `demos/aurora-grove-after.png`, mean luminance
  35.9% / max 99.8% (ImageMagick), console clean except favicon 404.
  Before shot was in-conversation only, never saved to disk.
- Static server for review runs on port 8737 (`python3 -m http.server`,
  log `/tmp/aurora-server.log`); Qwen server live on 127.0.0.1:8080.
## 2026-12-05 — tune run script and self-recovery

- Diagnosed slow first prompt: server was healthy but `--lazy-mode on` loads
  ~29.8 GiB weights on demand and `CTX=196608` was oversized for 32 GB unified
  memory; PID 47788 later exited (`ECONNREFUSED` observed).
- Updated `run-qwen4.sh`: default `CTX=65536`, `--fit on`, `--context-shift`
  (real context guard; llama.cpp has no chat-summarization auto-compaction),
  `LAZY` env toggle (`1` default, `0` = slower start/faster first prompt).
- Added `com.senik.qwen4-llama-server.plist` (LaunchAgent, `KeepAlive`,
  `ThrottleInterval` 30s, logs in `logs/`) for macOS self-recovery.
- Restarted server manually (PID 51143, `/health` ok) with new flags; no
  remote configured so nothing pushed.

## 2026-12-05 — raise context limit

- Bumped default `CTX` from `65536` to `98304` in `run-qwen4.sh` after a
  `65580 > 65536` context overflow; restarted server (PID 85298, `/health` ok).

## 2026-12-05 — dance studio 3D layer

- Converted `demos/dance-studio.html` to an ES module with a three.js
  import map (`three@0.160.0` + addons, jsdelivr); 2D engine untouched.
- Added `#stage3d` with WebGLRenderer, PCF soft shadows, ambient + key
  directional (shadow-casting) + blue rim lights, circle floor and grid;
  orbit camera at `(0.7,1.5,4.6)` targeting `(0,0.95,0)`.
- Procedural capsule rig: 15 cylinder bones (per-bone radii in `BONE_R`),
  16 blue joint spheres, elliptical head, driven by the same pose keyframes
  via `syncRig3()`; per-joint `ZOFF` gives the side view real depth.
- `view = "3d"` is the default; `v3d` button toggles, `setViewButtons()`
  centralises button state; `render()` and the tick loop branch on view.
- Verified in Chrome: console clean (only the known 6 a11y form-label
  issues), canvas 2060×2217, playback advances/pauses, front/strip/3D and
  mirror switching all pass, crouch key renders crouched. Shots:
  `demos/dance-studio-3d.png`, `demos/dance-studio-3d-crouch.png`.

## 2026-12-05 — anatomical ROM constraints

- Fixed neutral pose: right ankle was derived from hip (horizontal shin) in
  both prior commits; now derived from knee like the left side.
- Added per-joint ROM table (deg from neutral, real CV/anatomy ranges) for
  chest/neck/shoulders/elbows/hips/knees; wrists/ankles/head-tip omitted (no
  distal point). `romViolations()` flags out-of-range joints; HUD shows a
  live warning.
- Drag clamps the moved joint to its allowed bend; "Clamp" button / `C` key
  clamps the selected key. 2D joints and 3D joint markers turn red on
  violation. `window.__ds` exposes `bendDeg/romViolations/clampPose`.
- A11y: form controls given `aria-label`/`for` associations.
- Verified: Top rock + Arm wave presets pass ROM; Baby freeze flags only the
  deep-fold knee singularity (176°) which clamp refuses to spin.
- Drag preserves bone length (parent-child distance locked to neutral build;
  children move rigidly with dragged joint) to prevent limb lengthening.
- Added CoM/balance readout (segment-mass weighted center of mass vs ankle
  base of support) shown in HUD and as a 2D marker/projection line.
