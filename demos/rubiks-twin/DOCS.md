# DOCS — rubiks-twin developer board

Role: this is the board (view, mutable). The why lives in the repo-root
`JOURNAL.md` (append-only). Ledger of record for this project.

## Active

**Goal:** three.js Rubik's cube digital twin + layer-by-layer trainer in
`demos/rubiks-twin/`. Deployable to Vercel. No push/deploy without owner yes.

**Hard constraints:** no chrome-devtools / heavy processes (32 GB RAM box);
verify via CLI only (vitest + one-shot builds); short-lived `vite dev` only if
killed after. Commit after every verified step.

**State as of 2026-12-07 (tip `a2b17a8`):**
- Move model FIXED: `buildPerm` now rotates only the turning layer (was a
  whole-cube rotation). Verified: U turn cycles top rows, D untouched; 16/16
  engine tests green. Commit `a2b17a8 fix(engine): scope moves to layer`.
- Cross phase (`solveCross`) is CORRECT (real lengths min 3 / med 6 / max 7)
  but SLOW: ~500ms/solve. Needs a faster BFS before it ships.
- Solver phases 2–7 not written. `solve()` still throws "not wired".

**Resume here:**
1. Optimize `solveCross` BFS (numeric dedup key, less allocation, or a
   constructive cross) to <100ms; re-run `cross.test.ts`.
2. Write phases 2–7 in `packages/engine/src/solve.ts` (D corners, middle
   edges, U-edge orient, U-corner orient/perm, U-edge perm) + `solvePhases`.
3. Oracle test: `applyMoves(scramble, solve(state)) === SOLVED` over ~300
   seeded scrambles (mulberry32). This is the correctness gate.
4. `apps/web`: plain three.js in React (no r3f), 26 cubies, pivot animation,
   OrbitControls, move playback + speed, keyboard, 2D facelet net panel.
5. README + JOURNAL entry. Do NOT push (owner gate).

## Tasks

- [x] 2026-12-07 monorepo scaffold + engine core (facelet model, 18 derived
  move perms, piece geometry) — `1b22001`
- [x] 2026-12-07 fix move model to layer-scoped turns — `a2b17a8`
- [ ] 2026-12-07 optimize cross BFS (<100ms)
- [ ] solver phases 2–7 + `solvePhases`
- [ ] oracle test (~300 scrambles) green
- [ ] web app (three.js scene, playback, net panel)
- [ ] README + JOURNAL; owner yes before any push/deploy