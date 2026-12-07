import { describe, it, expect } from "vitest";
import { Cube, createCube, solve2, mulberry32, type Move } from "../src";

function scramble(cube: Cube, seed: number, len: number): { state: Uint8Array; moves: Move[] } {
  const rng = mulberry32(seed);
  const moves: Move[] = [];
  let state = createCube(2);
  let last = -1;
  for (let k = 0; k < len; k++) {
    let face = Math.floor(rng() * 6);
    while (face === last) face = Math.floor(rng() * 6);
    const m: Move = { face, depth: 1, turn: Math.floor(rng() * 3) };
    moves.push(m);
    state = cube.apply(state, m);
    last = face;
  }
  return { state, moves };
}

describe("2x2 solver", () => {
  it("solves 100 seeded scrambles optimally short", () => {
    const cube = new Cube(2);
    const t0 = Date.now();
    let worst = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const { state } = scramble(cube, seed, 20);
      const sol = solve2(state);
      expect(cube.isSolved(cube.applyAll(state, sol)), `seed ${seed}`).toBe(true);
      expect(sol.length).toBeLessThanOrEqual(11); // 2x2 God's number, HTM
      worst = Math.max(worst, sol.length);
    }
    console.log(`2x2 x100 total=${Date.now() - t0}ms worst=${worst} moves`);
  });
});
