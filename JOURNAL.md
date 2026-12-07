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

## 2026-12-07 — autoresearch loop: context/inference parameters

- Ran a karpathy/autoresearch-style ratchet (fixed benchmark, one config per round, every round in `bench-results.tsv`): harness `bench-qwen4.py`, editable file `run-qwen4.sh`
- Baseline (np4, ub512, 96k, no spec): prefill 589.7 tok/s, decode 44.9 tok/s
- `-np 1`: same speed; the live log had shown `n_slots = 4, n_ctx_slot = 98304, kv_unified = 'true'` and repeated `state_read_meta: failed to find … cells in kv cache`
- `-ub 1024`: prefill 609 tok/s (+3%), kept
- Context ratchet at np1/ub1024: 131072 → 621.8 · 163840 → 624.6 · 196608 → 620.9 · 262144 → 624.1 tok/s prefill, decode ~45.5 flat
- 393216 with ub1024 crashed at request time (`ggml_metal_graph_compute: backend is in error state`); with ub256 it serves at 541.7 tok/s prefill; ub64 at 393216 drops prefill to 334.3
- 524288 with ub64 serves but decode collapses to 4.9 tok/s, discarded
- ngram speculative decoding (`ngram-simple`, `ngram-map-k`) proposed zero drafts (`draft_n = 0`) and changed nothing; discarded per simplicity
- Long-context proof at 262144: 86,429-token needle prompt, 565.1 tok/s prefill, 153.4 s wall, correctly returned `ORANGE-FALCON-42`
- New defaults: `CTX=262144`, `NP=1`, `UB=1024`; 393216 documented as the max with `UB=256`
- Removed `--context-shift` (log: `KV cache shifting is not supported for this context, disabling KV cache shifting`); extra args now forwarded via `"$@"`

## 2026-12-07 — parallel agents + screenshot tip ledger

- np=4 at 262144: 4 concurrent requests, 24.4 tok/s each, 87.1 tok/s aggregate (5.9 s for 4×128 tokens); np=1 single is 45.5
- opencode budget: 262144 context per session; 393216 only with `UB=256`
- Screenshot tips that transferred: `-np 1` (stability), KV `q4_0` (capacity), `-ub` tuning (prefill)
- Tips that did not: `--n-cpu-moe` (discrete GPU), ngram spec (`draft_n = 0`), `--cache-ram` (absent in build), Splash/DFlash2 (needs macOS 26.4, machine is 26.3)
- Untested: `-ot per_layer_token_embd=CPU`, KV `q8_0`, np=8
- autoresearch verdict: paid for itself once (262k default, 384k ceiling, 512k wall, ngram dead end); further rounds have diminishing returns

## 2026-12-07 — gains ledger + hardware-limit verdict

- If nothing had been tuned: 96k ctx, 4 slots, 590 tok/s prefill, 45 tok/s decode, overflow errors
- Gains: default ctx +166.7% (2.67×), max ctx +300% (4×), prefill +5.8%, decode +1.3%, 4-agent aggregate +91.4% (per-agent −46.4%)
- Decode is flat ~45 tok/s from 96k to 393k → weights/memory-bandwidth bound, not context bound; context raises memory and prefill only
- 512k decode collapse and the ubatch×context Metal failures mark the hardware wall; the loop is done on this box
- Remaining knobs are quality or marginal: KV q8_0, `-ot per_layer_token_embd=CPU`, np=8

## 2026-12-07 — local harness wiring: opencode, Claude Code, FreeHand

- opencode was already wired: `~/.config/opencode/opencode.json` has provider `llama.cpp` → `http://127.0.0.1:8080/v1`, model `qwen4-35b-a3b`; internet works there (this session used websearch + webfetch)
- `ULTIMATE.md` already loads in both: `~/.claude/CLAUDE.md` and `~/.config/opencode/AGENTS.md` are symlinks, `cmp` byte-identical to `/Users/s3nik/Desktop/ULTIMATE.md/ULTIMATE.md`
- llama-server b13007 already serves the Anthropic Messages API (`POST /v1/messages` → 200), so Claude Code needs no proxy
- Claude Code sends `output_config.effort = "max"`, which the Qwen4 template rejects; patched a repo-local copy `qwen4-chat.jinja` (maps max → xhigh) loaded with `--chat-template-file`
- `claude-qwen4.sh` and `freehand-qwen4.sh` override env per process; the LongCat exports and `~/.claude` history are untouched (tests used an isolated `CLAUDE_CONFIG_DIR`)
- FreeHand 0.1.3 installed via `uv tool install freehand-ai` and drives the server through the OpenAI-compatible provider (it reports a 131.1K context view)
- Not overwritten: `~/.claude.json`, `~/.claude/projects`, `~/.claude/history.jsonl`, the LongCat env exports
- 2026-12-07 — wrappers symlinked into `~/.local/bin` (`claude-qwen4`, `freehand-qwen4`), on PATH from any directory; `--dangerously-skip-permissions` passes through unchanged via `"$@"` (tested headless with an isolated `CLAUDE_CONFIG_DIR`)

## 2026-12-07 — pushed to origin

- Owner authorized the push this turn ("push everything to remote"); origin = https://github.com/stussysenik/qwen4-65b-a3b.git, branch main
- Committed the tuning sweep, the harness wiring and the wrappers as one working state

## 2026-12-07 — edge pairing on 4x4

Model: SubQ Savant 1.4 Free (opencode)

- `edgePositions` only returned the 12 outer edge slots; wings were missing. It now enumerates every edge piece (n-2 per edge line), so n=3 still yields 12.
- The pairing endgame is a beam over the center-color-preserving candidate library (score buckets + per-bucket dedupe keep it memory-bounded; FNV keys instead of strings).
- 4x4 now fully pairs all 12 edge groups after centers; covered by `test/big.test.ts` ("pairs every edge on 4x4").
- 5x5 endgame still misses (7-9 wings left); next is a transport-distance heuristic for the beam ranking.

## 2026-12-07 — 4x4 solves end to end (reduction + parity)

- `solveBig` now runs the full reduction: centers, edge pairing, parity repair, then the 3x3 shadow solved by the proven layer-by-layer solver and lifted back as outer turns.
- Shadow parity is detected numerically from the reduced cube (`shadowOf` subsamples the outer ring; `shadowParity` reports perm mismatch / edge flip / corner twist using the core's own orientation cocycles). It agrees with `solvePhases` rejecting the shadow.
- Two parity primitives, both derived and verified against real move tables:
  - odd wing parity: one slice quarter turn + center re-solve + re-pairing;
  - corner/edge perm mismatch: an even-wing dedge swap aimed by the library beam at a swapped pairing target (24 moves on 4x4).
- 4x4 is green end to end on seeds 1-4 (`bad 0`, ~1-1.5 s each); `test/big.test.ts` covers it via `solveBig`.
- Web `Solve` still gates 4x4+ until `solveAny` is exercised from the app; 5x5 edge endgame remains open.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 — wider edge-pairing search; 5x5 parity parked

- `aimBeamBidir`: forward beam from the arrangement, backward beam from the target with inverse candidate perms, meet on FNV hashes with full-label verification. On 5x5 it closes pairing where the one-way beam missed (seeds 1 and 2 hit 36/36 directly).
- Odd leftovers are a reachability wall: every library move is even per orbit, so an odd leftover class can never reach the target. `solveEdges` now takes a face quarter turn (odd on the midge orbit) as an escape and retries the pairing, up to 3 attempts. All three 5x5 seeds fully pair.
- `solveBig` now verifies the real cube after the shadow solve, not just the shadow. On 5x5 the pairing can leave whole dedges flipped -- both wings swapped -- which the shadow cannot see because it samples the midge. One odd slice plus a re-reduction toggles the class, but the re-pairing recreates the flips, so 5x5 still throws after 4 rounds. 4x4 stays green end to end.
- `orientFix` (oriented wing target, midge excluded) misses on 5x5, so the flip repair is parked with the parity problem, not solved.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 — speedcubing layer in the web app

- Web app now behaves like a speedcubing timer: WCA inspection (15 s, +2 over 15, DNF over 17) controlled by Space, a smart timer that starts on the first user move and stops on solved, best/ao5/ao12 persisted per cube size, +2/DNF/delete/clear on the last solve, a times chart, and DNF-aware averages (DNF sorts as worst and is trimmed like WCA).
- Playability: all sizes 2..7 offered; move pad with a layer-depth slider so inner slices are reachable without a keyboard; WCA-style scramble lengths; Hint shows the solution without playing it; Undo pops history; Replay scrubs history by inverse-applying the tail to the live state (view-only).
- Coach mode re-runs the proven 3x3 phase solver after every move and shows the remaining phases live.
- 5x5 parity is a parity wall, not a tuning knob: a flipped dedge is an ODD wing permutation, every center-preserving library move is even per orbit, so no conjugate can fix it. A bidirectional beam over wide moves (width 2000, depth 13+13, facelet-Hamming rank) also misses: the rank traps the search in center-scrambled basins (min distance plateaus at 4 from depth 7 on both sides). The fixer needs an odd slice plus center restoration, and probably exceeds 26 moves.
- Verification: engine suite 34 passed; web build green.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 — 5x5 parity derivation attempts (parked, blocked)

- Built a numerical parity-alg verifier: real x/y/z rotations as state remaps (`faceletWorld` + `faceletAt`), a token parser for `Rw`, `3Rw`, `U2`, `x'`, and an evaluator scoring center consistency, wing orientation against the center-derived target, and shadow legality via `shadowParity`.
- Tested 22 variants of 5 remembered OLL-parity algorithms (as-is, inverted, mirrored, `Rw`->`3Rw`, x removed). None passed. Closest: 9 center facelets and 12 wings wrong with a legal shadow.
- Hill-climbed sequence mutations from a solved cube against that score: found a score-0 sequence, but it is 3x3-solvable (it flips no dedge), so it is not a parity fixer. A score of 0 from a solved cube only proves the residue is solvable.
- Re-ran the hill climb against a genuinely flipped reduced 5x5 (seed 1: 8 wings bad, shadow parity 0). Best after 6 restarts: score 8 -- 4 wings bad, i.e. 2 dedges still flipped, shadow legal. No exact fixer.
- Blocked: finding the odd-slice + center-restoration fixer needs a smarter structured derivation than beam search or local search, and this session's budget is spent. Recorded so the next session does not redo it.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 — 5x5 wing residual measured exactly (parity endgame parked)

- Rebuilt the orbit instrument on trustworthy keys (piece identity keyed from the SOLVED state, sorted colors): one R quarter turn is a 4-cycle in wingL, wingR, midge and corner. Every parity number measured before that fix is void.
- End-to-end 5x5 (centers + pairing + shadow solve): residual is 24 facelets = 6 flipped dedges, each dedge's two wing stickers swapped (e.g. `13` <-> `31`). All orbit parities are even. A flipped dedge is a cross-orbit wing swap, so the earlier "odd wing permutation" claim was an artifact of the broken instrument.
- Cause: `solveEdges` pairs on sorted color pairs, so wings may pair in either order. The even case is fixable by oriented pairing; only a genuinely odd case needs the classic odd-slice + center-restoration algorithm.
- Classic alg variants in a gauge-corrected frame: `classic-inv` yields (wingL,wingR,midge,corner) = (1,1,1,1) but leaves 22 center facelets wrong; applied in the pipeline the diff went 135 -> 59 -> 20, i.e. worse. W^2 does not restore centers (centerBad 37), so it is not an involution on centers and cannot be squared into a pair-flip primitive.
- Beam on an exact 2-dedge-flip target over `edgeLibrary` misses at 10000x16. An even-slice family scan `S D S D ... S` (4^8 variants, exact facelet-diff criterion) found 0 hits.
- 16 scratch tests moved out of the repo to `$TMPDIR/opencode/rubiks-parity-scratch/`; the orbit instrument stays as an asserting test (`orbit-debug.test.ts`).

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 — blindfold mode in the web app

- A Blind toggle hides the 3D view and the 2D net with a solid cover while the clock runs (from the first move until solved); inspection/memo stays visible, matching WCA BLD.
- Blind times live in their own list per size (`<n>:bld`), so blind solves never pollute sighted best/ao5/ao12; the stats row marks the list as BLD.
- Verified with `tsc --noEmit` and a production `vite build`.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 — deeper stats and time-list export/import

- Stats row now shows ao50, ao100 and the mean of valid solves (DNFs excluded, never counted as zero) next to best/ao5/ao12.
- Export downloads the whole time store as `rubiks-twin-times.json`; Import validates it (arrays of finite numbers only) and replaces the store, then reloads the current list.
- Verified with `pnpm --filter @rubiks/web build` (tsc --noEmit + vite build).

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 - drill gate: LL alg verification in the engine

- `packages/engine/src/trainer.ts`: `parseAlg` (WCA tokens on n x n: faces, wide, M/E/S, x/y/z) and `buildDrill`, which only offers an alg as a drill case after the engine proves it numerically: centers and first two layers untouched, optional orientation check for PLL-style entries, inverse-alg roundtrip, and distinctness modulo AUF.
- A case is the double coset `<U> alg^-1 <U>` (AUF before and after), keyed by the minimum state string over all 16 members - computed from the moves because a trailing AUF is right-multiplication on the case state.
- One-sided orientation is a per-entry flag: OLL algs leave the last layer unoriented by design, so `permOnly` (true for the PLL set) demands it and OLL entries only need LL pieces.
- 7 trainer tests: notation parsing incl. rotation direction, T perm accepted, U-only and F2L-breaking algs rejected, Sune accepted, AUF duplicates collapse, all 21 PLL algs pass the gate.
- Verified with `pnpm --filter @rubiks/engine test`: 42 passed across 12 files.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 - Drill panel in the web app

- `apps/web/src/App.tsx`: Drill row (case picker over the gated PLL set, Start/Exit), a run strip that keeps the case name hidden until solved, shows the last time, the case best and run count, and a Next button.
- Drill results route to their own store: the playback loop records into `rubiks-twin-drill` and skips the session list, so drill times never pollute averages.
- Setup replays the alg's inverse from a fresh 3x3 - the case state is defined as exactly that - and timer semantics stay the same (clock starts on the first user move).
- Scramble, Solve and any size change exit the drill; the ref mirrors the run state for the async playback loop.
- Verified with `pnpm --filter @rubiks/web build` (tsc --noEmit + vite build).

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 - OLL drill subset

- `OLL_CASES` in `trainer.ts`: 15 well-known OLL algs (Sune, Antisune, T, Cross, Pi, Chameleon, Headlights, Bowtie, Fish, T-shape, P1, P2, C, L, W), all non-permOnly since OLL leaves the last layer unoriented by design.
- Every one passes the gate: F2L intact, LL pieces only, inverse roundtrip, distinct modulo AUF; the test asserts cases.length equals the entry count so a bad alg fails loudly instead of silently dropping out.
- Web Drill panel now builds its case list from PLL + OLL together.
- Labels stay best effort: the gate proves an alg is a legal LL case, not that its remembered name is the official OLL number.
- Verified with `pnpm --filter @rubiks/engine test` (43 passed, 12 files) and `pnpm --filter @rubiks/web build`.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 - custom color scheme

- `scene.ts`: the sticker palette is now scene state (`DEFAULT_STICKER` + `setColors`), swapped without rebuilding geometry; cached materials are disposed first or old swatches would survive the swap.
- `Net.tsx`: takes the palette as a prop instead of owning a copy, so the 3D view and the 2D net can never disagree.
- `App.tsx`: six color inputs (U R F D L B) plus Reset, persisted as `rubiks-twin-colors` in localStorage and restored on load.
- Verified with `pnpm --filter @rubiks/web build` (tsc --noEmit + vite build).

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 - named sessions

- `App.tsx`: each per-size (and per-blind) time list carries a name, edited inline and persisted in `rubiks-twin-session-names` under the same key the times use (`3`, `3:bld`).
- The name is a label beside the list, not a restructure: existing times, the timer, averages and the JSON export/import all keep their current format.
- The name follows the active list - switching size, toggling blind or resetting reloads it - and shows in the stats row.
- Verified with `pnpm --filter @rubiks/web build` (tsc --noEmit + vite build).

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 - oriented pairing measured and reverted

- Tried the recorded lead: `solveEdges` pairing on the ORIENTED target (wing must show its dedge face's color on that face) instead of the plain color pair.
- Result: the aimed beam misses the stricter target and pairing gets stuck -- 5x5 seed 1 at 19/36 after 3 attempts, seed 2 at 25/36 (~30 s each) -- while plain pairing reaches 36/36. Reverted in the same task; `big.ts` is unchanged from `79fa127`.
- What the numbers say: the residual is an even permutation (6 wing transpositions), so it IS reachable by even library moves; the missing piece is beam depth/aim for what is a ~15-move parity sequence, not a parity-class obstruction.
- Verified by the scratch vitest run (deleted after the experiment) with the existing solved-keyed logging; no repo code changed.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 - deeper orient beam measured: depth is not the limit

- Ran the residual state of 5x5 seed 1 (24 facelets = 6 flipped dedges, shadow parity 0, 12/36 oriented mismatches) through the aimed beam at w300 d14, w300 d16, w200 d18 and bidir w200 d20.
- Every one misses, each in about 1 s: more depth or width finds nothing, so the aim (exact position matches) is the bottleneck, not the search budget.
- The residual is an even permutation and the library moves are even per orbit, so a solution exists in principle; the next lead is a search with better structure awareness (3-cycle-aware greedy descent or an exact permutation solve over library moves), not a wider beam.
- Scratch test deleted after the run; only this record and the DOCS resume item are committed.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 - 3-cycle descent stalls at the start

- Measured the wing cycle structure of library moves on 5x5: they range from two 4-cycles to four 2-cycles to two 3-cycles, so 3-cycles ARE available.
- Ran 60 randomized-restart greedy descents on the seed-1 residual (12/36 oriented mismatches): not one move in 2569 candidates lowers the mismatch count, so every restart stalls at the start.
- Conclusion: the residual is a local minimum for heuristic search in both beam and descent forms; the next lead is exact meet-in-the-middle over DEDUPED wing permutations of library moves (the library surely has far fewer distinct wing perms than 2569 moves).
- Scratch test deleted; DOCS resume item updated.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 - exact wing MITM: no 4-move fix

- Deduped the 5x5 edge library by wing permutation: 2569 moves collapse to 1525 distinct wing perms, so the search space is far smaller than the raw library suggests.
- Exact 2+2 meet-in-the-middle on the seed-1 residual: 2.1M forward entries; the backward scan produced 2308 32-bit hash collisions, each verified exactly and rejected -- no true 4-move word maps the residual to the target.
- So the parity fix needs 5+ library moves; heuristic search (beam, descent) failed there for aim reasons, so the next lead is solving the wing PIECE permutation directly (cycle-structure greedy or Schreier-Sims over the 24 wings).
- Scratch test deleted; DOCS resume item updated.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 - moved-point climb also stalls; heuristic search exhausted

- Hill climb on the moved-point count (120 restarts, sideways moves allowed to escape plateaus) on the seed-1 residual: best mismatch stays 12/36 in 0 moves, same as the exact-match descent.
- Together with the beam misses and the exact 2+2 MITM (no 4-move word), every heuristic search form has now failed for the same reason: color-pair labels cannot distinguish the two wings of a dedge, so the landscape is flat.
- Next real step is a distinct-piece formulation (wing slot ids, coset goal) or Schreier-Sims, not another heuristic. Recorded in DOCS.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 - OLL set grown to 40 of 57

- Ran a batch of 25 recalled OLL algs through the existing drill gate before committing any: all 25 were accepted (F2L intact, LL pieces only, inverse roundtrip, distinct modulo AUF), and each was re-checked with `permOnly: true` -- every one failed that stricter gate, so none is actually an oriented (PLL-style) case mislabeled as OLL.
- `OLL_CASES` in `packages/engine/src/trainer.ts` now holds 40 entries; the existing test asserts `cases.length === OLL_CASES.length`, i.e. every entry is gate-verified.
- Engine suite: 12 files, 43 tests passed.
- Labels stay best effort per the documented semantics: the gate proves the alg is legal, not that the number is the official case number.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 - 5x5 wing flip fixed by 3-cycle construction

- Distinct-piece formulation (subagent work, result independently re-verified here): the edge library subgroup acts as A24 on the 24 wings, and the wing flip is a cocycle forced by the wing permutation (200k products, 166316 distinct perms, 0 inconsistencies). So no pure flip exists in the subgroup, and "identity perm with 0 flips" is NOT a reachable goal -- the correction must target the flip-0 coset.
- Construction: a base 3-cycle (0 15 11) built from 2 library entries; conjugation reaches every ordered triple (12144 = 24*23*22, full table); decompose the target permutation into 3-cycles and realize each as q.base.q^-1.
- Seed-1 residual: 40 generators expand to 296 real moves. Independent verification in a fresh scratch test: `before 24 wrong, fix 296 moves, after 0 wrong, shadow parity 0` -- the cube is fully solved.
- The 296-move word is state-specific; the durable asset is the recipe. Next step is a general wing-correction pass in the engine with a cached triple table.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- 5x5 wing correction wired into the reduction solver

- `wingfix.ts` now reads the wing permutation from colors in an even gauge (`readWingPerm`: dedge groups matched by color pair, parity fixed by swapping one dedge's assignment), realizes any even permutation as real moves (`permMoves`: decompose into 3-cycles, conjugate a base 3-cycle through the precomputed table), and plans a full fix (`planWingFix`: even-gauge inverse, then dedge swaps for the gauge residual).
- Composition-order trap: `composeActions(w2, w1)` returns `w1 . w2`; the generator accumulation must be `composeActions(move, action)` to follow real move order. The algebra self-test passed under either order; only tracking the real cube exposed the inversion.
- Wing parity is NOT invariant on 5x5: outer turns are even on wings, inner slices are odd (measured per depth). An odd residual therefore returns null and `solveBig` takes the existing slice + re-center + re-pair path.
- `solveBig` uses the wing fix for n=5 after the shadow solve; 5x5 seeds 1-3 now solve end to end (9-39 s, 1811-3189 moves). Engine suite 48/48 green, 13 files.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- web: 5x5 Solve/Hint enabled

- `solvable` is now `n <= 5`; Solve and Hint paint a notice and defer the synchronous reduction by 50 ms so the UI can render before the main thread blocks.
- Web build green (`pnpm --filter @rubiks/web build`).

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- 6x6 reduction solves; wing fix generalized

- Wing parity is not invariant on big cubes: measured per move, an outer turn is even on wings and an inner slice is odd. `planWingFix` therefore returns null on an odd residual and `solveBig` takes the existing slice + re-reduction escape.
- The wing word encoding was hardcoded to the 5x5 library size (1526); it is now radix `gens.length + 1` stored per solver, and the conjugator table fill iterates to depth 4 (6x6+ needs it).
- For 6x6 the color-read permutation is the identity -- wings are only rearranged WITHIN their dedge, invisible to color grouping -- so the residual is repaired by swapping the two wrong slots of each leftover dedge (an even set). Same code path on 5x5.
- `simplifySeq` merges adjacent same-face turns and cancels empties; 6x6 25670 -> 23292 moves, 5x5 3189 -> 2951.
- 6x6 seed 1 solves end to end in 36 s; 5x5 seed 3 still solves via the odd-parity escape; 4x4/5x5/6x6 end-to-end tests added, engine suite 50/50 green.
- 7x7 does not reach reduction yet: centers stall at 113/150 on a 50-move scramble (seed 1).

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- web: solver in a Web Worker, 6x6 enabled

- 6x6 reduction takes ~36 s in node, so the web app now runs every n >= 4 solve in `solver.worker.ts` (vite module worker, emitted as its own 36 kB chunk) instead of blocking the main thread.
- A result is discarded if the cube changed while the worker ran (state is immutable, so reference equality is the check).
- Solutions over 300 moves are applied instantly -- animating 23k moves at 60-600 ms each would take hours -- and the move list renders at most 120 chips per group.
- Solve/Hint are enabled for 2..6; 7x7 stays gated on the centers endgame.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- centers restart out of a stuck endgame

- The 7x7 center solve stalled at 113/150 on a 50-move scramble: the greedy plus 3-cycle endgame has reachable-limit basins, not a bug in the 3-cycles.
- `solveCenters` now retries from a face quarter turn when the endgame cannot finish (up to a small budget), recomputing the start state as `state` after the moves already emitted -- composing the escape with the recursion's own start was the first bug, caught because the labels read 150/150 while the real cube had 118 wrong center facelets.
- 7x7 seed 1, 50-move scramble: solved in 14 s after two restarts; regression test added.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- OLL set complete (57/57 verified)

- OLL grew from 40 to all 57 cases; every alg is accepted by the drill gate (centers + F2L intact, LL pieces only, inverse roundtrip, distinct modulo AUF).
- 18 candidates were probed in one buildDrill call: 17 accepted, OLL 32 rejected because it is the same case as the existing "OLL W" entry.
- The gate does the verification, so a misremembered alg cannot enter the set.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- drill cases tagged by 2-look step

- `DrillCase.subset` groups every verified case into the 2-look method: OLL step 1 orients edges, step 2 orients corners (exactly 7 corner cases); PLL step 1 fixes corners, step 2 permutes edges once corners are home (H, Ua, Ub, Z).
- The "Z" PLL entry was mislabeled: its alg left the corners permuted. Replaced with `M2 U M2 U M' U2 M2 U2 M' U2`, which keeps the corners home; the gate re-verified it.
- The Drill picker renders one optgroup per subset.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- exact wing pair-sort + exact dedge swap

- The wing conjugator now keeps one base per orbit (`bases` + `orbitOf`): conjugation never leaves an orbit, so realizing a 3-cycle through a base from another orbit was only accidentally right before. Table coverage went from 12144/24288 to 24288/24288 within-orbit triples on 6x6 and 7x7.
- `planPairSort` sorts every dedge exactly by reading the wing permutation in an even gauge and realizing it as 3-cycles; `pairing.test.ts` proves it on 4x4..7x7, 3 seeds each in ~9 s. `solveEdges` falls back to it when the beam misses, and 7x7 pairs all 60 edges.
- The shadow's corner/edge parity repair (`dedgeSwap`) is now an exact two-dedge block swap realized with `permMoves` (even per orbit) instead of a beam that could miss its target -- it missed on 6x6 after the pairing change and the beam-based version threw `dedge swap not found`.
- `planWingFix` keeps the color-matching identity: an exact ordered-face identity is provably impossible in the facelet model (48 wing slots collapse to 12 unique ordered face pairs, four per dedge), so wings are identified by colors, fixed per orbit, and an odd residual re-reduces.
- Known gap: 7x7 end-to-end still fails. Face quarter turns are even per wing orbit but wide-2 turns are odd on orbit 0 (measured), and every center-preserving library generator is even -- so an odd residual can only be toggled by a slice, and the re-reduction's center slices randomize it back (4/4 rounds odd). Needs one OLL-parity-style word. Web Solve stays gated at n <= 6.
- Suite: 56/56 engine tests pass (~133 s); web build green.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- F2L drill trainer

- `buildF2L` gates F2L algs the same way OLL/PLL are gated: an alg is offered only if, applied to a solved cube, every non-LL piece except the front-right pair is still solved -- i.e. the cross and the other three pairs survive. The last layer and the target slot are allowed to move; a first gate that also froze the target slot rejected all 18 candidates, which is exactly wrong for an insertion alg.
- 18 candidate algs -> 14 accepted, 4 rejected as AUF-duplicates of another case ("same case as ..."), so the dedupe does the pruning instead of my memory.
- Web: the Drill picker now derives its optgroups from the cases themselves and includes the F2L subsets (pair in U / split / in slot); the drill flow needed no change because a case is the alg's inverse from solved, so applying the alg still ends solved.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- F2L grown to 26 cases

- 12 more candidate F2L algs, all accepted by `buildF2L`; no new duplicates. The set is 26 distinct cases (from 14), split across pair-in-U, split and pair-in-slot.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- first README for the demo

- `demos/rubiks-twin/README.md` now states what the project is (engine + web app), the layout, the commands (install/dev/build/test/typecheck), the feature set and the Vercel deployment path. It is the "what" view; the board stays in DOCS.md and the why stays here.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- F2L grown to 30 cases

- 12 more candidate F2L algs; `buildF2L` accepted 6 new distinct cases (30 total) and rejected the rest as AUF/rotation duplicates of existing cases. The double-coset key keeps doing the pruning; no alg needed hand classification.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- 7x7 parity: the classic word is orbit-0 only

- The classic OLL-parity word is odd on wing orbit 0 and even on orbit 1. Conjugating it by a whole-cube rotation cannot move the oddness: every rotation preserves each wing slot's orbit (outer wing stays outer), now proven in `wings.test.ts` by mapping slots through the facelet geometry.
- `planWingFix` now returns `{ moves, odd }` so the reduction knows which orbit is odd instead of guessing; `solveBig` applies the classic word only when orbit 0 is odd, otherwise it re-reduces.
- The parity guard checks the actual permutation parity per orbit: an even count of wrong slots is not an even permutation (two slots make one transposition). This was the unguarded "odd permutation" throw from `permMoves` inside the parity retry.
- 7x7 end to end stays open: the remaining case is an odd residual on orbit 1, which needs a word built around a slice that is odd there (layer 3 is) while staying center- and shadow-neutral. A center re-solve after the slice is where the parity gets randomized.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- 7x7 solves end to end

- Orbit-1 parity is now provably fixable: a layer-3 turn is odd on wing orbit 1 only, and a center re-solve restores centers and the 3x3 shadow with net wing parity (0,1). Proven in `wings.test.ts` and applied in `solveBig` whenever `planWingFix` reports orbit 1 odd; classic orbit-0 word unchanged.
- Conjugation cannot move the oddness between orbits: every whole-cube rotation preserves each wing slot's orbit (outer wing stays outer). This is now a test, which retired the orbit-parameterized word idea.
- 7x7 seed 1 solves end to end: 102 s, 5099 moves (`big.test.ts` now includes it). The web Solve/Hint gate moved from n <= 6 to n <= 7.
- 6x6's ~23k moves versus 7x7's ~5k shows move count depends on how many 3-cycles the residual needs, not on n alone; shortening the conjugated library words is the next lever.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- 3D view follows the state

- The three.js scene only recolored on a full `build` (reset, replay); the per-move path animated the layer and never called `setStickers`, so after a scramble the 3D cube still showed the old colors while the 2D net and the state moved on. Fixed: `pump` recolors after each applied move, and the instant-apply path for >300-move solutions does too.
- Move-count measurement on 6x6 (scratch probe, not committed): centers ~19k of ~23k moves, pairing ~3k. Centers are the optimization target, not the wing fix.
- The same probe found a 6x6 scramble (wide depth 1..3) that exhausts all four reduction rounds and throws "reduction left the cube unsolved" after ~650 s. Recorded on the board; the passing test only covers depths up to n-1.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- scramble notation matches the cube

- `Scramble` used to enqueue onto whatever position the cube was in, so the shown notation never described the result (two quick scrambles stacked invisibly). It now resets to solved first: the notation is exact and a pending queue cannot pile up.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- difficulty ladder and plan stepping

- Settings presets (beginner/casual/pro/wca) persisted under `rubiks-twin-settings`: hints, WCA inspection, coach and competition mode are individual toggles on top of a preset. WCA mode disables the solver and hints; beginner mode turns on a color legend and named move hints ("front side, clockwise, outer layer").
- Solutions are step-through now: every chip jumps to that move, `‹ ›` step one move, "Play rest" continues. The plan base (state + history) is recorded when the solution is computed and retired when coach replaces the plan, so a stale plan can never be stepped from the wrong state.
- Replay gained `‹ ›` step buttons around the timeline slider.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- mobile layout

- Web app made phone-shaped: `100dvh` with safe-area padding, the side panel becomes the scrolling bottom half under 760px, the 2D net canvas caps at the container width (inline `max-width: 100%`, `height: auto`) instead of spilling out at 6x6/7x7, and coarse-pointer devices get 44px tap targets with wrapping size/pad rows.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- shadow parity repair on 6x6

- The reduction repair loop applied a fixed layer-1 slice for the shadow flip, but on 6x6 that word leaves the shadow untouched: measured per slice depth, only d = 2 flips it (shadow parity 2, centers intact). The word is now chosen by measurement per size (`shadowFlipWord`, cached), never by remembering an algorithm, and the loop gets 6 rounds.
- Fixed-seed regression (40 moves, depth 1..3, repeated faces) that used to throw `reduction left the cube unsolved` now converges 3 -> 1 -> 0 and solves in 73 s / 21599 moves; the old loop's fixed point is explained by the d = 1 word.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- F2L coverage ceiling

- Standard F2L pair configurations (pair in U or slot, mod U) number 42; 30 are gated cases. The remaining 11 were attacked by IDA* over {R,U,F} from a constructed target state with cube-invariant repair on the last layer: every one either exceeds depth 12 (15 s budget, pair-distance heuristic) or has no realizable target with the LL solved. Recorded on the board; the next attempt needs a richer heuristic, not more depth.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- README refresh

- README now lists `any.ts` (size dispatch), names the preset ladder (beginner/casual/pro/WCA, competition mode), plan step-through, replay step buttons and the phone layout, so the feature list matches the committed web app.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- centers greedy cap

- `solveCenters` gave the greedy phase no step limit, so it burned 19254 of 19296 moves (2000-step cap) to reach 91/96 centers; the 3-cycle endgame finished the last 5 in 42 moves. Measured on a fixed 40-move 6x6 scramble: cap 60 reaches 90/96 in 538 moves, the knee before each extra center costs thousands.
- Capping greedy at 60 steps: centers 19296 -> 602 moves, 9s -> 2s on the same scramble, endgame still 96/96. Full engine suite 66/66 in 328s (was 424s), so every 4x4-7x7 end-to-end solve still passes.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- F2L standard set complete

- The speedsolving wiki F2L sheet parsed into 171 algs across its numbered groups. Gated every one through `buildF2L`: 35 groups had no case yet, 6 more dedupe to existing base cases ("same case as F2L ..."), so all 41 standard cases now have a numerically verified alg.
- Appended one verified alg per uncovered group to the `F2L` table. The drill set grew 30 -> 65 distinct cases; the 12 rejections are all duplicates, none illegal. trainer/f2l tests 14/14, tsc clean.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- pairing cap rejected

- Same cap trick on the pairing greedy was measured and not adopted: capping the climb-loop greedy at 60 steps cuts pairing 2842 -> 2646 moves on the seed 6x6 scramble, but the beam then does more rounds and the solve gets slower; cap 120 reproduces the baseline exactly. Source reverted; the numbers live on the board.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- trainer sets complete, probe confirmed

- The depth-1..3 6x6 exhaustion probe is already the committed regression `big.test.ts` "solves 6x6 after a depth-1..3 scramble" (40 moves, seed 1, repeated faces); it passed in the last full suite run (66/66, exit 0), so nothing was re-run by hand.
- PLL measured: 21 entries, 21 gated, 0 rejected. With OLL 57/57 and F2L at all 41 standard cases, every trainer set is complete.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- random-state scrambles, next-puzzle spec

- `scramble.ts`: WCA-style random-state scrambles for 2x2/3x3. A uniform legal state is sampled over the cube invariants (corner twist sum 0 mod 3, edge flip sum even under the Singmaster UD/FB reference, corner/edge permutation parities equal), solved with the existing solvers, and inverted. `simplifyMoves` merges adjacent same-layer turns.
- The first inversion was wrong -- `(3 - turn) % 3` maps turn 0 to itself; the correct inverse is `(2 - turn) % 3`. The scramble roundtrip test caught it before the suite.
- Web Scramble uses random-state for sizes 2 and 3, move scrambles for 4x4+.
- Full engine suite: 16 files, 71 tests, exit 0. Web build and workspace typecheck green.
- `docs/pyraminx-spec.md`: the next puzzle family. Plan is a `Solid` seam over the existing geometry-derived move tables, Pyraminx first; the web scene is cube-only (`scene.ts:104`), so it also needs a solid-driven mesh builder. New `docs/` folder for durable specs; owner can veto the layout.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- Solid geometry seam

- `solid.ts`: the geometry a move table needs is now an interface -- `faceletWorld`, `faceletAt`, `faceOfFacelet`, `facelets`, `rotation`, `layer` -- with `cubeSolid` as its first implementation. `solidQuarterPerm` is the generic move-table builder.
- `nxn.ts` keeps every export and delegates to `cubeSolid`; the formulas moved, they did not change.
- Behavior preserved: full engine suite 16 files / 71 tests, exit 0.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- tetrahedron engine proven

- `tetra.ts` + `tetra.test.ts`: the tetra solid is proven from its own move tables, not by hand-quoted facts.
- Geometry: facelet/world roundtrip at n=2,3,4; every vertex turn is a bijection of order 3; Pyraminx supports are tip 3 and big 12 facelets.
- Pieces are derived by move signature (the set of generators that carries a sticker): 14 pieces = 4 tips, 4 centers, 6 edges; no generator ever tears one.
- Group orders are derived by BFS over abstract states, not assumed: edges 11,520 (6!/2 * 2^5), centers 3^4, tips 3^4. Product 75,582,720 matches the published Pyraminx position count.
- Two test bugs learned in the process: same-type pieces permute, so sticker orbits are coarser than pieces (the invariant to assert is piece preservation, not orbit fullness); and `pos.map((o) => ...)` shadows the index -- `target[o]` was undefined where `target[idx]` was meant.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- Pyraminx solver

- `pyraminx.ts`: the piece layout is derived from the move signatures, then two exact coordinates are built -- edge permutation x flips (46,080 slots) and center twists (81). A BFS over the product gives exact distances; the descent is therefore optimal in big turns.
- The tips are finished last with tip turns, which cannot disturb edges or centers.
- Derived and printed by the test: the (edges, centers) quotient is 933,120 states with max depth 11 -- exactly 11,520 x 81, so centers are uncoupled from edges.
- Worst solution over 40 seeded scrambles: 12 moves (11 big + tip fix). Roundtrip, inverse roundtrip, and per-move distance-1 checks all green.
- The bug that cost a turn: `Tetra.apply` is `out[i] = state[p[i]]`, so stickers land at `p^-1`, not `p`. The edge target and flip tables were built with the forward map; centers twist with the forward map by derivation. The end-to-end per-move test is the gate that catches this class.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- Tetra sticker corners + one piece derivation

- `tetra.ts` now owns the in-face lattice decode: `tetraFaceletCorners(i, n)` returns the sticker triangle in Euclidean units, wound outward, and `faceletWorld` reuses the same decode.
- Proven by test: every corner lies on the face plane, the triangle centroid matches `faceletWorld/(3n)`, winding is outward, and the sticker areas of each face sum to the full face area 2*sqrt(3) for n = 2, 3, 4.
- `tetraPieces(t)` moved the piece derivation into the solid; `pyraminx.ts` dropped its private copy (`Sig`/`signatures`) and classifies the same pieces from the one source.
- Engine suite 18 files / 88 tests green; typecheck clean.

Model-Attribution: SubQ Savant 1.4 Free (opencode)

## 2026-12-07 -- OpenSpec ledger for the puzzle roadmap

- OpenSpec 1.4.1 initialized in `demos/rubiks-twin/` (`--tools opencode`), so the remaining product work is a validated change instead of prose.
- Change `pyraminx-web` (validated 4/4: proposal, design, specs, tasks) carries the immediate milestone: solid-driven scene, WCA notation, random-state scrambles, trainer.
- The longer puzzle-family arc (Skewb, Megaminx, Square-1, Clock) stays in the board's resume queue; one change per milestone keeps every change archivable.

Model-Attribution: SubQ Savant 1.4 Free (opencode)
