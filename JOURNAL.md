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
