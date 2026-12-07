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

**State as of 2026-12-07 (tip `009c446` + this entry):**
- 3x3 solver done (layer-by-layer), 2x2 solver done (corner PDB + IDA*).
- Generic NxN engine `nxn.ts` + `Cube`; `edgePositions` covers wings.
- Centers solved for 4..7 (`solveCenters`, big.test.ts).
- Edge pairing: 4x4 fully pairs (`solveEdges`, big.test.ts); 5x5 pairs on
  seeds 1-3 (bidirectional beam + odd-class escape), 6/7 untested.
- Reduction: 4x4 and 5x5 solve end to end (`solveBig` = centers + pairing +
  parity repair + 3x3 shadow). 5x5 adds `wingfix.ts`: the exact wing
  permutation is read from colors in an even gauge, realized as 3-cycles
  (A24), and the gauge residual is fixed by dedge swaps; an odd residual
  takes one slice turn + re-pair. 4x4 seeds 1-4 ~1-1.5 s; 5x5 seeds 1-3
  9-39 s (2755/1811/3189 moves).
- Web app `apps/web` typechecks and builds; sizes 2..7 offered, Solve/Hint
  enabled for 2..5 (the sizes `solveAny` supports), disabled with a reason
  for 6/7. Big-cube solves paint a notice first: the reduction runs
  synchronously on the main thread and can take a minute on 5x5.
- Speedcubing layer in the web app: scramble notation, WCA inspection
  (15s, +2/DNF), smart timer (starts on first move, stops on solved),
  best/ao5/ao12/ao50/ao100/mean persisted per size, +2/DNF/delete/clear on the
  last solve, times chart, move pad with layer depth, undo, replay scrubber,
  coach mode (live 3x3 phase hints), keyboard moves.
- Blindfold mode: the 3D view and net are covered while the clock runs;
  blind times live in a separate per-size list (`<n>:bld`).
- Time lists export to / import from `rubiks-twin-times.json`.
- Algorithm trainer: `buildDrill` in the engine only offers an alg after the
  engine proves it a legal last-layer case (F2L intact, LL pieces, inverse
  roundtrip, distinct modulo AUF); `parseAlg` reads WCA notation on n x n.
  The web app has a Drill panel: pick a PLL or OLL case, the case name stays
  hidden until solved, per-case times live in `rubiks-twin-drill` and never
  mix into the session list.

**Resume here:**
1. 5x5 wings: after centers + pairing + shadow solve the residual is 24
   facelets = 6 flipped dedges (wing stickers swapped within a dedge), all
   orbit parities even. Cause: `solveEdges` pairs on sorted color pairs, so
   wings may pair in either order. Measured 2026-12-07: pairing on the
   ORIENTED target from the start is worse, not better -- the aimed beam
   misses and pairing gets stuck at 20/36 and 25/36 on seeds 1-2 (plain
   pairing reaches 36/36), so it was reverted. The residual is an EVEN
   permutation (6 transpositions of wings), so it is reachable; the gap is
   beam depth/aim for a ~15-move parity sequence, not the parity class.
   Deeper-beam measurement 2026-12-07 (seed 1): the aimed beam misses at
   w300 d14, w300 d16, w200 d18 and bidir w200 d20, each in ~1 s -- depth is
   NOT the limiting factor, so the next lead is a different search strategy
   (e.g. 3-cycle-aware greedy descent), not a wider beam. Descent result
   2026-12-07 (seed 1): the library DOES contain 3-cycles (two per move,
   e.g. `lib[100]` wing cycles 3,3) but 60 randomized restarts never beat
   the start -- no single library move lowers the 12/36 mismatch, so the
   residual is a local minimum for greedy descent too. Next lead: exact
   meet-in-the-middle over DEDUPED wing permutations (many library moves
   share one wing perm), not heuristic search. MITM result 2026-12-07
   (seed 1): 2569 moves dedupe to 1525 distinct wing perms; the exact 2+2
   MITM (2.1M forward entries, hash collisions verified out) finds NO
   4-move solution, so a fix needs 5+ library moves. Next leads: solve the
   wing piece permutation directly (cycle-structure greedy or
   Schreier-Sims over the 24 wings) instead of label matching. Moved-point
   climb 2026-12-07 (seed 1, 120 restarts, sideways allowed): also stalls
   at the start -- no generator lowers the mismatch count. Color-pair
   labels cannot distinguish the two wings of a dedge, so the next real
   step is a distinct-piece formulation (assign wing slot ids, solve the
   coset) or Schreier-Sims; heuristic search is exhausted.
   DISTINCT-PIECE RESULT 2026-12-07 (subagent, independently re-verified):
   a fixing sequence EXISTS and works. The library subgroup acts as A24 on
   the 24 wings, all even; the flip is a cocycle forced by the wing perm
   (166316 distinct perms sampled, 0 inconsistencies), so no pure flip
   exists and the goal at identity perm is unreachable -- the target must be
   a flip-0 coset, not identity. Construction: base 3-cycle (0 15 11) from 2
   library entries; every ordered triple is a conjugate q.base.q^-1 (12144 =
   24*23*22, full table); decompose the target perm into 3-cycles, realize
   each. Seed 1: 40 generators = 296 real moves, cube fully solved, shadow
   parity 0. NEXT: implement this as a general wing-correction pass in the
   engine (wing ids, target coset, cached triple table), then wire into
   solveBig for n=5 and extend to 6/7.
   The 2-dedge-flip beam and an even-slice family scan both miss, and `W^2`
   does not restore centers, so no known primitive exists yet.
2. 6x6: edge pairing beam needs a wider budget (stuck at 35-36/48).
3. README refresh; owner yes before any push/deploy.
4. Scratch parity tests live in `$TMPDIR/opencode/rubiks-parity-scratch/`.
5. Feature queue (no dependence on 5x5+ solving): OLL set is 40 of 57
   verified algs (2026-12-07 batch of 25, every one gate-accepted and none
   oriented); a full F2L/2-look trainer is the natural next trainer step.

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
- [x] 2026-12-07 custom color scheme (3D + net share one palette, persisted)
- [x] 2026-12-07 named sessions (name per size/blind list, own store, export unchanged)
- [ ] 5x5..7x7 edge pairing endgame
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
