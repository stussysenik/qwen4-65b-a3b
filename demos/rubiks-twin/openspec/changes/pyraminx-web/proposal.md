# Proposal: Pyraminx in the web app

## Why

The engine already solves the Pyraminx exactly (`pyraminx.ts`, quotient
933,120 states, max 11 big turns) and the tetrahedron solid is proven by
`tetra.test.ts`. But the product is a speedcubing simulator, and today the
web app is cube-only: `SIZES = [2..7]`, cube-only scene, cube-only notation.
The first non-cube puzzle must reach the same surface the cubes have, or the
"all WCA puzzle families" goal stays engine-only.

## What changes

- `apps/web/src/scene.ts` becomes solid-driven: a mesh builder for any
  `Solid`, so the tetrahedron renders its 36 stickers from `tetraFaceletCorners`
  and animates a vertex turn around that vertex's axis.
- A puzzle selector adds Pyraminx alongside the cube sizes; selecting it
  swaps the solid, the move pad, the notation and the scramble generator.
- WCA Pyraminx notation: `U L R B` for big turns, `u l r b` for tips,
  `'` for counter-clockwise. Scrambles follow the WCA convention (random
  state, 11-move minimum, tips included when random).
- The existing timer, inspection, replay, coach and trainer layers apply
  unchanged where the engine solves; the Solve button is enabled for the
  Pyraminx (the engine solves it) and stays gated with a reason elsewhere.
- A Pyraminx trainer section: edge/center drills from the solved quotient.

## Capabilities

- Adds `pyraminx-web`: the Pyraminx surface, notation, scramble and trainer.

## Impact

- Web only; the engine API is already exported from `index.ts`.
- Cube behavior must not regress: the cube mesh path is the same code with
  `cubeSolid`.
- Verification stays CLI-only (vitest + one-shot build) per the session
  constraint; visual/touch checks remain owner-owned.
