# rubiks-twin

A Rubik's cube digital twin and speedcubing trainer: a generic NxN cube engine
in TypeScript, a solver for every standard size, and a three.js web app with a
timer, sessions, drills and a blindfold mode.

## Layout

- `packages/engine/` - pure TypeScript engine, consumed as source:
  - `core.ts` - 3x3 facelet model, derived move tables, piece geometry
  - `nxn.ts` - generic NxN cube (`Cube`, wide moves, edge pieces/wings)
  - `solve.ts` / `solve2.ts` - 3x3 layer-by-layer and 2x2 corner-PDB solvers
  - `any.ts` - `solveAny`: size dispatch to the right solver
  - `big.ts` - big-cube reduction: centers, edge pairing, parity, shadow
  - `wingfix.ts` - wing permutation algebra, parity words, the exact pair-sort
  - `scramble.ts` - random-state scrambles (2x2/3x3): uniform legal state, solved and inverted
  - `trainer.ts` - alg parser plus the gated OLL/PLL/F2L drill sets
- `apps/web/` - Vite + React + three.js app (scene, 2D net, timer, drills)
- `docs/` - durable specs (next: `pyraminx-spec.md`)

## Commands

```sh
pnpm install            # workspace install
pnpm dev                # vite dev server
pnpm build              # turbo build (@rubiks/web)
pnpm test               # engine tests (vitest)
pnpm typecheck          # tsc --noEmit everywhere
```

Engine tests only: `pnpm --filter @rubiks/engine test`.
Single test file: `cd packages/engine && pnpm exec vitest run test/<file>.test.ts`.

## Features

- Playable 2x2 through 7x7 with wide moves, a move pad and a 2D net.
- Random-state scrambles for 2x2/3x3 (WCA convention), move scrambles for 4x4+
  until their state spaces get a sampler.
- Solvers: 2x2 (IDA* over corner PDBs), 3x3 (layer by layer), 4x4-7x7
  (reduction: centers, exact edge pairing, parity repair, 3x3 shadow).
- Difficulty presets (beginner, casual, pro, WCA) with per-parameter overrides:
  named-move hints and a colour legend at beginner, WCA inspection with
  +2/DNF at WCA, and no solver or hints in competition mode. Persisted locally.
- Solutions are stepable: every move chip jumps to that move, previous/next
  step one move, and the rest plays from where you stopped.
- Timer with WCA inspection (+2 / DNF), per-size sessions, ao5/ao12/ao50/ao100,
  named sessions, export/import, replay with a scrubber and step buttons,
  times chart.
- Trainer: OLL (57/57), PLL (21/21) and F2L (all 41 standard cases) drills,
  each offered only after the engine proves the alg legal; per-case times.
- Blindfold mode (covered view, separate BLD times), coach mode, custom colors.
- Phone layout: `100dvh` with safe-area padding, the side panel stacks under the
  viewport, the net fits its container, and coarse pointers get 44px targets.

## Deployment

`vercel.json` builds `@rubiks/web` and serves `apps/web/dist`.
