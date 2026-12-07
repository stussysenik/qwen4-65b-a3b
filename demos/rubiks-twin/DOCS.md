# DOCS — rubiks-twin developer board

Role: this is the board (view, mutable). The why lives in the repo-root
`JOURNAL.md` (append-only). Ledger of record for this project.

## Active

**Goal:** three.js Rubik's cube digital twin + trainer in `demos/rubiks-twin/`,
growing into a full speedcubing simulator for every cube size. Deployable to
Vercel. No push/deploy without owner yes.

**Hard constraints:** no chrome-devtools / heavy processes (32 GB RAM box);
verify via CLI only (vitest + one-shot builds); short-lived `vite dev` only if
killed after. Commit after every verified step.

**State as of 2026-12-07 (tip = `git log -1`):**
- 3x3 solver done (layer-by-layer), 2x2 solver done (corner PDB + IDA*).
- Generic NxN engine `nxn.ts` + `Cube`; `edgePositions` covers wings.
- Centers solved for 4..7 (`solveCenters`, big.test.ts).
- Edge pairing: the exact wing pair-sort (`planPairSort`, per-orbit A24
  realization) pairs every edge on 4x4..7x7 in 4-5 s each; the beam path stays
  as the 4x4/5x5 fast path (`pairing.test.ts`).
- Reduction: 4x4 through 7x7 solve end to end (`solveBig` = centers +
  pairing + parity repair + 3x3 shadow). n>=5 runs `wingfix.ts`: the wing
  permutation is read from colors in an even gauge and realized as 3-cycles
  from a per-orbit conjugator table; leftover within-dedge swaps are realized
  per orbit, and the shadow's corner/edge parity is fixed by an exact
  two-dedge block swap (`permMoves`, even per orbit). 7x7 needs two parity
  toggles: the classic word (odd on wing orbit 0) and a layer-3 turn plus a
  center re-solve (odd on orbit 1, shadow-neutral). 4x4 seeds 1-4
  ~1-1.5 s; 5x5 seeds 1-3 9-39 s; 6x6 seed 1 ~80 s (~23k moves); 7x7 seed 1
  ~102 s (5099 moves).
- Web app `apps/web` typechecks and builds; sizes 2..7 offered, Solve/Hint
  enabled for all of them. Big-cube
  solving runs in a Web Worker (`solver.worker.ts`) so the UI stays live;
  solutions over 300 moves are applied instantly instead of animated, and
  the move list renders at most 120 chips per group.
- Speedcubing layer in the web app: scramble notation, WCA inspection
  (15s, +2/DNF), smart timer (starts on first move, stops on solved),
  best/ao5/ao12/ao50/ao100/mean persisted per size, +2/DNF/delete/clear on the
  last solve, times chart, move pad with layer depth, undo, replay scrubber,
  coach mode (live 3x3 phase hints), keyboard moves.
- Random-state scrambles for 2x2/3x3 (`scramble.ts`): a uniform legal state is
  sampled directly over the cube invariants (corner twist sum 0 mod 3, edge
  flip sum even, permutation parities equal), solved, and inverted; the web
  Scramble button uses it for sizes 2 and 3 (WCA convention), move scrambles
  for the big cubes.
- Blindfold mode: the 3D view and net are covered while the clock runs;
  blind times live in a separate per-size list (`<n>:bld`).
- Time lists export to / import from `rubiks-twin-times.json`.
- Algorithm trainer: `buildDrill` in the engine only offers an alg after the
  engine proves it a legal last-layer case (F2L intact, LL pieces, inverse
  roundtrip, distinct modulo AUF); `buildF2L` proves an F2L alg keeps the cross
  and the other three pairs solved. `parseAlg` reads WCA notation on n x n.
  The web app has a Drill panel: pick an OLL, PLL or F2L case, the case name
  stays hidden until solved, per-case times live in `rubiks-twin-drill` and
  never mix into the session list. Sets are complete: OLL 57/57, PLL 21/21,
  F2L all 41 standard cases (65 distinct drill cases).
- Tetrahedron engine (`tetra.ts`) proven by `tetra.test.ts`: facelet/world
  roundtrip at n=2,3,4; every turn a bijection of order 3; Pyraminx supports
  (tip 3, big 12); pieces derived from move signatures = 14 (4 tips, 4
  centers, 6 edges), no piece ever torn; `tetraFaceletCorners` tiles each face
  exactly (area 2*sqrt(3), outward winding). Group orders derived from the
  tables: edges 11,520, centers 81, tips 81 → 75,582,720 positions, matching
  the published Pyraminx count.
- Pyraminx solver (`pyraminx.ts`, `ff9b724`): exact two-stage solve. The
  (edges, centers) quotient is 933,120 states (= 11,520 x 81, centers
  uncoupled) with max depth 11 big turns; BFS descent is optimal there, tips
  finish last with tip turns. Worst 12 moves over 40 seeded scrambles.

**Resume here:**
1. Move count: centers are capped (`3ed9ec2`) — 19296 → 602 moves on the seed
   scramble (90/96 in 538 greedy moves, the 3-cycle endgame finishes), 6x6
   centers in tests now worst 784. Pairing (~3k) is the remaining bulk. A cap
   on the pairing greedy was measured and rejected: cap 60 on the climb-loop
   greedy gives 2842 → 2646 moves but the beam does more rounds, so it is
   slower overall; cap 120 changes nothing.
2. The depth-1..3 exhaustion probe is a committed regression now:
   `big.test.ts` "solves 6x6 after a depth-1..3 scramble" (40 moves, seed 1,
   repeated faces allowed) throws nothing and solves; the repair loop measures
   per size which classic pattern slice flips the shadow. Full suite green.
   The repair loop is still not *proven* guaranteed for every state, but the
   known failing class is fixed. A traced run (scratch test, deleted) showed why
   it used to fail: right after `solveCenters` the shadow parity was already
   `3` and slice-turn repairs never changed it, while `planWingFix`'s odd list
   just flipped between `[1]` and `[0,1]`.
3. Web trainer now has difficulty presets (beginner/casual/pro/wca), named
   move hints + color legend, plan step-through (chips jump, `‹ ›` step, play
   rest), replay step buttons, and a phone layout (bottom-half panel, net
   fits, 44px targets). Visual check in a browser is owner-side (no
   chrome-devtools on this box).
4. README refresh; owner yes before any push/deploy.
5. Feature queue: the next puzzle family. Spec written at
   `docs/pyraminx-spec.md` (Pyraminx first; the `Solid` seam also fits Skewb
   and Megaminx, Square-1 needs its own). The `docs/` folder is new: durable
   specs live there, the board stays the ledger. Tetra geometry is proven
   (`tetra.test.ts`), the Pyraminx solver is exact (`pyraminx.ts`). The active
   plan is the OpenSpec change `pyraminx-web`
   (`openspec/changes/pyraminx-web/`, validated 4/4): solid-driven scene,
   WCA notation, random-state scrambles, trainer. Run
   `openspec status --change pyraminx-web` to resume. Owner can veto the
   layout.

## Tasks

- [x] 2026-12-07 monorepo scaffold + engine core (facelet model, 18 derived
  move perms, piece geometry) — `1b22001`
- [x] 2026-12-07 fix move model to layer-scoped turns — `a2b17a8`
- [x] 2026-12-07 3x3 layer-by-layer solver + oracle tests — `03c5946`
- [x] 2026-12-07 2x2 solver (corner PDB, IDA*) + tests — `69ab548`
- [x] 2026-12-07 generic NxN engine, wide permutations (16-bit) — `5af2d0c`, `c6d265d`
- [x] 2026-12-07 centers solved for 4x4..7x7 — `c6d265d`
- [x] 2026-12-07 three.js web app (scene, playback, net) — `7f72ed0`
- [x] 2026-12-07 edge pairing completes on 4x4 (beam endgame)
- [x] 2026-12-07 drill gate in the engine (verified LL algs, AUF dedupe) + web Drill panel
- [x] 2026-12-07 OLL drill subset: 15 algs, every one gate-verified
- [x] 2026-12-07 OLL grown to 40: 25 more algs, all gate-accepted, none oriented
- [x] 2026-12-07 OLL set complete, 57/57 verified — `2127b07`
- [x] 2026-12-07 custom color scheme (3D + net share one palette, persisted)
- [x] 2026-12-07 named sessions (name per size/blind list, own store, export unchanged)
- [x] 5x5..7x7 edge pairing endgame (superseded by the exact pair-sort)
- [ ] shadow + parity stage, `solveAny` for n=4+
- [ ] extend web sizes, README + JOURNAL; owner yes before any push/deploy
- [x] 2026-12-07 4x4 solves end to end (parity repair + shadow) — this commit
- [x] 2026-12-07 bidirectional edge beam + odd-class escapes (5x5 pairs) — this commit
- [ ] 2026-12-07 5x5 wing-flip repair (parked; residual = 6 flipped dedges, even parities, oriented pairing is the lead)
- [x] 2026-12-07 solve timer with per-size persistence — `7b48fe3`
- [x] 2026-12-07 WCA inspection (+2/DNF) and Space control — `9baf9e6`
- [x] 2026-12-07 solve session management (+2/DNF/del/clear) — `6c53f61`
- [x] 2026-12-07 move pad with layer depth, WCA scramble lengths, Hint — `0465042`
- [x] 2026-12-07 all sizes 2..7 playable in the web app — `aff3755`
- [x] 2026-12-07 replay scrubber (view-only state reconstruction) — `046eeda`
- [x] 2026-12-07 coach mode (live 3x3 phase hints) + times chart — `7081b39`
- [x] 2026-12-07 blindfold mode (covered view, separate BLD times) — `9ca1bc3`
- [x] 2026-12-07 deeper stats (ao50/ao100/mean) + export/import — `d88dddf`
- [x] 2026-12-07 5x5 wing-flip repair, supersedes the parked item — `229fc72`
- [x] 2026-12-07 6x6 solves end to end (wing fix generalized, per-solver word radix) — this commit
- [x] 2026-12-07 7x7 centers endgame (stuck at 113/150 on a 50-move scramble) — `ebc5051`
- [ ] 2026-12-07 shorten big-cube solutions (~23k moves on 6x6)
  - centers capped 19296 → 602 on the seed scramble — `3ed9ec2`; pairing is the rest
- [x] 2026-12-07 exact wing pair-sort, per-orbit bases: pairs 4x4..7x7 — this commit
- [x] 2026-12-07 exact two-dedge block swap for shadow parity (replaces the beam) — this commit
- [x] 2026-12-07 7x7 wing parity: orbit-0 classic word + orbit-1 layer-3 toggle, web Solve gate at n <= 7
- [x] 2026-12-07 3D view recolors on every applied move (play path + instant path) — `d8a078f`
- [x] 2026-12-07 scramble resets first: the notation matches the cube, no queue pile-up — `c0683a2`
- [x] 2026-12-07 difficulty presets (beginner/casual/pro/wca), hints legend, competition gating, plan step-through, replay steps — `b790bf5`
- [x] 2026-12-07 mobile layout: 100dvh, bottom-half panel, net fits its container, 44px tap targets — `1d0a8b3`
- [x] 2026-12-07 6x6 repair loop can exhaust: shadow parity is already 3 after centers and slice repairs never change it; planWingFix odd list flip-flops (superseded: per-size measured `shadowFlipWord` on the flip-bit branch, 6-round repair) — `a9fdc80`
- [x] 2026-12-07 F2L trainer: all 41 standard cases gated (65 distinct cases; the rest of the wiki sheet's algs dedupe to existing ones) — this commit
- [x] 2026-12-07 random-state scrambles for 2x2/3x3 (uniform legal state, solved and inverted), wired into the web Scramble button — this commit
- [x] 2026-12-07 next puzzle family: Pyraminx spec at `docs/pyraminx-spec.md`, `Solid` seam, tetrahedron engine (geometry + derived piece/group proof, 75,582,720) — `fde5c51`, this commit
- [ ] 2026-12-07 Pyraminx solver + web scene (solid-driven mesh), then Skewb on the same seam
- [x] 2026-12-07 tetrahedron solid + facelet corners tile proof
- [x] 2026-12-07 Pyraminx exact solver, 933,120-state quotient, max 11 big turns — `ff9b724`
- [x] 2026-12-07 share tetra piece derivation between solid and solver — `0d242a6`
- [ ] 2026-12-07 Pyraminx web surface + trainer (OpenSpec `pyraminx-web`)
