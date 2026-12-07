# Tasks: Pyraminx in the web app

## 1. Engine surface

- [ ] 1.1 Pyraminx notation table in `tetra.ts`: parse/format `U L R B u l r b` with `'`
- [ ] 1.2 Test: notation roundtrip and move-then-inverse identity
- [ ] 1.3 Test: random-state scramble by inverting a solver solution, then simplifying

## 2. Rendering

- [ ] 2.1 Make `CubeScene` solid-driven: constructor takes `Solid` + state
- [ ] 2.2 Cube mesh path unchanged, proven by the existing web build
- [ ] 2.3 Tetra mesh from `tetraFaceletCorners`, one sticker mesh per facelet
- [ ] 2.4 Vertex-turn animation: pivot from `layer()`, rotation from `rotation(move)`
- [ ] 2.5 Facelet-level hit test for click/drag

## 3. App integration

- [ ] 3.1 Puzzle selector: cube sizes 2..7 plus Pyraminx
- [ ] 3.2 Move pad and keyboard for Pyraminx turns and tip turns
- [ ] 3.3 Timer, inspection, replay and coach reuse the shared flow
- [ ] 3.4 Solve gate: enabled for Pyraminx, disabled with a reason elsewhere
- [ ] 3.5 2D net view for the tetrahedron

## 4. Trainer

- [ ] 4.1 Pyraminx drill cases from the solved quotient with numeric gates
- [ ] 4.2 Drill UI reuses the cube drill surface

## 5. Verification

- [ ] 5.1 Full engine suite green
- [ ] 5.2 `tsc --noEmit` clean
- [ ] 5.3 Web build succeeds
- [ ] 5.4 Board and journal updated; commit per verified step
