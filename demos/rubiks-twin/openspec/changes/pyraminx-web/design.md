# Design: Pyraminx in the web app

## Context

`scene.ts` is a cube-only three.js scene (one mesh per cubie, stickers
recolored after each move, a pivot group for the animated layer). The tetra
solid already provides everything a renderer needs: `faces`, `facelets`,
`faceletWorld`, `faceletCorners` and `rotation(move)`.

## Decisions

1. **One solid-driven scene, not a second scene.** `CubeScene` takes a
   `Solid` and a state length instead of an `n`. Cube meshes stay per-piece;
   tetra stickers are one mesh per facelet (`tetraFaceletCorners`), because
   tetra pieces are not axis-aligned cubies.
2. **Animation by axis, not by layer.** A cube move slides a layer along an
   axis; a tetra move rotates everything at or beyond a depth around the
   vertex axis. The pivot group is filled from `layer(move, world, n)` and
   rotated by `rotation(move)`'s angle (120° or 240°).
3. **Notation is a table, tested.** `U L R B` map to big turns at vertices,
   `u l r b` to tips, `'` composes with the inverse turn. The mapping lives in
   the engine next to `TetraMove`, so the pad, replay and trainer share it.
4. **Scramble by random state.** Invert a random-state solve like the 2x2/3x3
   scrambles, then simplify. WCA Pyraminx scrambles are random state with
   tips optional; tips are included by default and stripped when the user
   turns tips off.
5. **Trainer reuses the quotient.** Drills are edge-only or edge+center cases
   sampled from the BFS distances, gated by the same numeric proof as cube
   drills (`<U>`-equivalent identity, inverse roundtrip).

## Risks

- Sticker picking and drag gestures on triangles differ from cubies; a
  facelet-level hit test uses the facelet world centroid and the face normal.
- The tetra turn depth is a dot product, not an axis coordinate; the pivot
  membership must use `layer()` only, never a coordinate comparison.
- Mobile layout is shared, so the pad must fit 8 buttons + tips in the same
  grid.

## Testing

- Engine: notation roundtrip and scramble inverse tests in vitest.
- Web: build + typecheck; visual/touch verification is owner-owned on this box.
