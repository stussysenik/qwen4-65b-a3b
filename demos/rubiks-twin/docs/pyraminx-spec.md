# Spec — the second puzzle family (Pyraminx first)

Status: proposed, not implemented. The board entry is in `DOCS.md`.

## Why this one

The simulator is cube-shaped today: every model in the engine is six square
faces of `n × n` facelets. The open-ended goal is "all speedcubing
simulator", and the cheapest honest step past cubes is a tetrahedron:
four faces, a small piece group, and it still forces the engine to stop
assuming a cube. Pyraminx is that step. Skewb and Megaminx are later
customers of the same abstraction; Square-1 is a different animal (shape
shifts) and needs its own spec.

## What must generalize

`nxn.ts` already derives move tables from 3D geometry: `faceletAt(world
position, normal)` maps a rotated sticker site back to a facelet, and
`quarterPerm` is that map composed with a rotation matrix. A tetrahedron
needs exactly the same two ingredients:

- a face table: 4 faces, each a triangular grid of side `n`, with a normal
  and a 3D rotation matrix per face (120° turns, not 90°);
- a `faceletAt` for the tetrahedron: given the world site and the rotated
  normal, pick the face and the triangular index.

Everything downstream (perm composition, `apply`, move names, piece
extraction from `facelets`+`normals`) is shape-agnostic already and should
be shared, not forked. The concrete plan is a `Solid` interface:

```ts
interface Solid {
  faces: number;                       // 4 for a tetrahedron, 6 cube, 12 megaminx
  facelets(n: number): number;          // total stickers
  faceletAt(x, y, z, nx, ny, nz, n): number;
  rotation(face: number): Mat3;         // the turn applied by a face move
  axis(face: number): [number, number, number];
  layers(n: number): number;            // slice depth for wide moves
}
```

`Cube` becomes `Solid` + `n`; the Pyraminx is another `Solid`. The `NxN`
state stays `Uint8Array` of stickers, and the solver interface stays
`(state, n) => Move[]`.

## Pieces of a Pyraminx

Standard Pyraminx (`n = 3`): 4 tips (3 stickers each), 4 centers
(1 sticker), 6 edges (2 stickers). Master Pyraminx (`n = 4`) adds a
second layer, splitting centers and edges into orbit classes. The piece
extractor is generic (`buildPieces` walks world coordinates and groups
facelets by site), so the work is the tetrahedral facelet index and the
rotation matrices, not the piece bookkeeping.

Slice turns on a Pyraminx are vertex turns: the axis passes through a
vertex and the opposite face center, and `depth` selects how many
"shells" from that vertex turn. That is the same `(face, depth, turn)`
move shape the engine already uses, with `turn` 0/1/2 meaning 120°/240°
(no 180° on a tetrahedron).

## Solver plan

1. Derive the piece model from the real move tables (never hand-written),
   as `solve2` does: position permutation and orientation deltas per move.
2. Build exact pattern databases for the small coordinates (tips and
   centers are trivial; edges and twists are small enough for full PDBs).
3. IDA* over the derived model, then convert back to face turns.
4. Verify with red/green: a failing case first, then the fix, as with the
   cube solvers.

The state count must be *derived* from the model and printed by a test,
never quoted from memory.

## Acceptance gates

- Move tables are permutations, each move has an inverse, solved is fixed.
- Random-state scramble for the Pyraminx reuses `scramble.ts` once its
  legal-state invariants are derived from the move tables.
- Solver roundtrip: `solve(randomState)` applied to the state is solved.
- The existing cube tests stay green (the `Solid` refactor is a pure
  generalization, proven by the unchanged cube suite).
- Web app: the 3D scene renders the tetrahedron and the move pad names its
  turns. Visual check is owner-side until browser tooling exists here.

## Not in this spec

- Skewb and Megaminx: same `Solid` seam, different piece groups; separate
  specs once Pyraminx lands.
- Square-1: shape-shifting, needs its own state model.
- Notation polish (official WCA Pyraminx notation) comes with the trainer,
  after the engine solves.

## Open questions

- The web scene is cube-only today: `apps/web/src/scene.ts:104` builds an
  n x n x n cubie grid with box geometry over six side normals and a
  `new Cube(n)`. A tetrahedron needs a `Solid`-driven mesh builder (piece
  meshes from the solid's facelets, sticker colors from the state). That is
  part of the Pyraminx work, not a pre-existing abstraction.
- Whether tips turn as separate moves or are folded into the vertex move.
  Decide from the official notation, then prove the choice with a test.
