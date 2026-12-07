import { describe, it, expect } from "vitest";
import {
  applyMoves, mulberry32, scrambleCodes, SOLVED,
  EDGE_BY_NAME, CORNER_BY_NAME,
  solveCross, solveDCorners, solveMiddle,
  type State,
} from "../src";

function f2lSolved(s: State): boolean {
  for (const name of ["DF", "DR", "DB", "DL", "FR", "FL", "BL", "BR"]) {
    for (const f of EDGE_BY_NAME[name].facelets) if (s[f] !== SOLVED[f]) return false;
  }
  for (const name of ["DFR", "DFL", "DBL", "DBR"]) {
    for (const f of CORNER_BY_NAME[name].facelets) if (s[f] !== SOLVED[f]) return false;
  }
  return true;
}

describe("f2l", () => {
  it("solves cross + D corners + middle edges", () => {
    const t0 = Date.now();
    for (let seed = 1; seed <= 20; seed++) {
      const rng = mulberry32(seed);
      const state = applyMoves(SOLVED, scrambleCodes(25, rng));
      let s = state;
      s = applyMoves(s, solveCross(s));
      s = applyMoves(s, solveDCorners(s));
      s = applyMoves(s, solveMiddle(s));
      expect(f2lSolved(s), `seed ${seed}`).toBe(true);
    }
    console.log(`f2l x20 total=${Date.now() - t0}ms`);
  });
});
