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

**State as of 2026-12-07 (tip `c6d265d` + working tree):**
- 3x3 solver done (layer-by-layer), 2x2 solver done (corner PDB + IDA*).
- Generic NxN engine `nxn.ts` + `Cube`; `edgePositions` covers wings.
- Centers solved for 4..7 (`solveCenters`, big.test.ts).
- Edge pairing: 4x4 fully pairs (`solveEdges`, big.test.ts); 5x5 pairs on
  seeds 1-3 (bidirectional beam + odd-class escape), 6/7 untested.
- Reduction: 4x4 solves end to end (`solveBig` = centers + pairing + parity
  repair + 3x3 shadow), seeds 1-4 green, ~1-1.5 s each.
- Web app `apps/web` typechecks and builds; sizes 2/3/4/5 offered, Solve
  enabled only for 2/3 until `solveAny` is exercised from the app.

**Resume here:**
1. 5x5 parity: after pairing, whole dedges can be flipped (both wings
   swapped) and the shadow samples only the midge. `orientFix` misses;
   the slice primitive recreates the flips. Needs a real wing-flip repair.
2. 6x6: edge pairing beam needs a wider budget (stuck at 35-36/48).
3. Speedcubing features: scramble, timer, move history, stats in the web app.
4. Extend web `SIZES` to 6/7 once supported; README refresh.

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
- [ ] 5x5..7x7 edge pairing endgame
- [ ] shadow + parity stage, `solveAny` for n=4+
- [ ] extend web sizes, README + JOURNAL; owner yes before any push/deploy
- [x] 2026-12-07 4x4 solves end to end (parity repair + shadow) — this commit
- [x] 2026-12-07 bidirectional edge beam + odd-class escapes (5x5 pairs) — this commit
- [ ] 2026-12-07 5x5 wing-flip parity repair (parked)
