import { describe, it, expect } from "vitest";
import {
  Cube, createCube, mulberry32, solveCenters, centerPositions,
  type Move, type StateN,
} from "../src";

function scramble(cube: Cube, seed: number, len: number): StateN {
  const rng = mulberry32(seed);
  let state = createCube(cube.n);
  let last = -1;
  for (let k = 0; k < len; k++) {
    let face = Math.floor(rng() * 6);
    while (face === last) face = Math.floor(rng() * 6);
    const depth = 1 + Math.floor(rng() * (cube.n - 1));
    const m: Move = { face, depth: Math.min(depth, cube.n - 1), turn: Math.floor(rng() * 3) };
    state = cube.apply(state, m);
    last = face;
  }
  return state;
}

function centersSolved(cube: Cube, state: StateN): boolean {
  const n = cube.n;
  const solved = createCube(n);
  return centerPositions(n).every((p) => state[p.facelets[0]] === solved[p.facelets[0]]);
}

describe("centers", () => {
  for (const n of [4, 5, 6, 7]) {
    it(`solves centers on ${n}x${n}`, () => {
      const cube = new Cube(n);
      const t0 = Date.now();
      let worst = 0;
      const seeds = n <= 5 ? 6 : 2;
      for (let seed = 1; seed <= seeds; seed++) {
        const state = scramble(cube, seed, 30);
        const moves = solveCenters(cube, state);
        const after = cube.applyAll(state, moves);
        expect(centersSolved(cube, after), `seed ${seed}`).toBe(true);
        worst = Math.max(worst, moves.length);
      }
      console.log(`${n}x${n} centers x${seeds} total=${Date.now() - t0}ms worst=${worst} moves`);
    }, 120000);
  }
});
