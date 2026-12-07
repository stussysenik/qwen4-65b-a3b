# Pyraminx web surface

## ADDED Requirements

### Requirement: The web surface renders any solid

The scene SHALL build its mesh from a `Solid` and its state, not from cube-only
geometry, so the cube and the Pyraminx share one renderer.

#### Scenario: Pyraminx stickers come from the solid

- **WHEN** the Pyraminx is selected
- **THEN** each of the 36 stickers is a triangle at `tetraFaceletCorners(i, 3)`
- **AND** its color and orientation follow the engine state after every move

#### Scenario: A vertex turn animates around that vertex

- **WHEN** a big or tip turn is played back
- **THEN** the affected stickers rotate around the axis through that vertex
- **AND** the rendered state equals the engine state when the animation ends

### Requirement: Pyraminx notation is WCA notation

The move pad and replay SHALL name Pyraminx turns in WCA notation and parse
them back to `TetraMove`.

#### Scenario: Notation round-trips

- **WHEN** `U L R B u l r b` and their `'` variants are parsed and formatted
- **THEN** each string maps to the same move it came from
- **AND** applying a move then its `'` variant returns the same state

### Requirement: Scramble, solve and timer follow the shared flow

The Pyraminx SHALL use the same flow as the cubes: scramble, optional solve,
timer started by the first user move, replay and coach.

#### Scenario: The solve gate is honest

- **WHEN** the Pyraminx is selected
- **THEN** the Solve button is enabled because `solvePyraminx` solves it
- **AND** for any puzzle the engine cannot solve the button is disabled with a reason

#### Scenario: Scramble and solution round-trip

- **WHEN** a scramble is applied and the engine solution is played back
- **THEN** the puzzle reaches the solved state
- **AND** the timer has not started from scramble or solution playback

### Requirement: Trainer drills are proven before offered

Pyraminx drills SHALL be gated the same way as cube drills: a case is offered
only after a numeric proof (inverse roundtrip, distinct modulo AUF-equivalent
symmetry).

#### Scenario: An unproven drill is not offered

- **WHEN** a Pyraminx drill case fails its numeric gate
- **THEN** it does not appear in the trainer
- **AND** the failure is logged in the engine test output
