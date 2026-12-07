import { describe, it, expect } from "vitest";
import { applyMoves, mulberry32, scrambleCodes, solveCross, SOLVED, EDGE_BY_NAME, type State } from "../src";

function crossSolved(s: State): boolean {
  for (const name of ["DF", "DR", "DB", "DL"]) {
    for (const f of EDGE_BY_NAME[name].facelets) if (s[f] !== SOLVED[f]) return false;
  }
  return true;
}

describe("cross", () => {
  it("solves scrambles and reports timing", () => {
    const t0 = Date.now();
    let worst = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const rng = mulberry32(seed);
      const codes = scrambleCodes(25, rng);
      const state = applyMoves(SOLVED, codes);
      const s0 = Date.now();
      const solution = solveCross(state);
      worst = Math.max(worst, Date.now() - s0);
      const after = applyMoves(state, solution);
      expect(crossSolved(after)).toBe(true);
    }
    console.log(`cross x25 total=${Date.now() - t0}ms worst=${worst}ms`);
  });
});