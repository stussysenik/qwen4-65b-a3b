import { describe, expect, it } from "vitest";
import {
  cornerOrientationN, cornerPositions, Cube, createCube, edgePositions, mulberry32,
  randomScramble, randomState, solve2, solveAny, type StateN,
} from "../src";

function census(state: StateN): number[] {
  const counts = new Array(6).fill(0);
  for (const c of state) counts[c]++;
  return counts;
}

describe("random-state scrambles", () => {
  it("2x2 states are legal and solve back", () => {
    const cube = new Cube(2);
    for (let seed = 1; seed <= 12; seed++) {
      const s = randomState(2, mulberry32(seed));
      expect(census(s)).toEqual([4, 4, 4, 4, 4, 4]);
      expect([...cube.applyAll(s, solve2(s))]).toEqual([...createCube(2)]);
    }
  });

  it("3x3 states keep the cube invariants", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = randomState(3, mulberry32(seed));
      expect(census(s)).toEqual([9, 9, 9, 9, 9, 9]);
      const twist = cornerPositions(3).reduce((a, p) => a + cornerOrientationN(s, p), 0);
      expect(twist % 3).toBe(0);
      // Every corner and edge color pair exists exactly once.
      const pairs = new Set<string>();
      for (const p of [...cornerPositions(3), ...edgePositions(3)]) {
        pairs.add(p.facelets.map((f) => s[f]).sort().join(""));
      }
      expect(pairs.size).toBe(20);
    }
  });

  it("3x3 states solve back", () => {
    const cube = new Cube(3);
    for (let seed = 1; seed <= 6; seed++) {
      const s = randomState(3, mulberry32(seed));
      expect([...cube.applyAll(s, solveAny(s, 3))]).toEqual([...createCube(3)]);
    }
  });

  it("the last corner's twist is not stuck", () => {
    const seen = new Set<number>();
    for (let seed = 0; seed < 120; seed++) {
      seen.add(cornerOrientationN(randomState(2, mulberry32(seed)), cornerPositions(2)[7]));
    }
    expect([...seen].sort()).toEqual([0, 1, 2]);
  });

  it("a scramble is the inverse of a solution, simplified", () => {
    const cube = new Cube(2);
    for (let seed = 1; seed <= 5; seed++) {
      const moves = randomScramble(2, mulberry32(seed));
      expect([...cube.applyAll(createCube(2), moves)]).toEqual([...randomState(2, mulberry32(seed))]);
      for (let i = 1; i < moves.length; i++) expect(moves[i].face === moves[i - 1].face).toBe(false);
    }
  });
});
