import { describe, it, expect } from "vitest";
import {
  applyMoves, mulberry32, scrambleCodes, isSolved, SOLVED,
  solve, solvePhases,
  EDGE_BY_NAME, CORNER_BY_NAME,
  type State,
} from "../src";

function crossSolved(s: State): boolean {
  for (const name of ["DF", "DR", "DB", "DL"]) {
    for (const f of EDGE_BY_NAME[name].facelets) if (s[f] !== SOLVED[f]) return false;
  }
  return true;
}

function dLayerSolved(s: State): boolean {
  if (!crossSolved(s)) return false;
  for (const name of ["DFR", "DFL", "DBL", "DBR"]) {
    for (const f of CORNER_BY_NAME[name].facelets) if (s[f] !== SOLVED[f]) return false;
  }
  return true;
}

function f2lSolved(s: State): boolean {
  if (!dLayerSolved(s)) return false;
  for (const name of ["FR", "FL", "BL", "BR"]) {
    for (const f of EDGE_BY_NAME[name].facelets) if (s[f] !== SOLVED[f]) return false;
  }
  return true;
}

describe("solve oracle", () => {
  it("solves 300 seeded scrambles", () => {
    const t0 = Date.now();
    let worst = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const state = applyMoves(SOLVED, scrambleCodes(25, mulberry32(seed)));
      const moves = solve(state);
      expect(isSolved(applyMoves(state, moves)), `seed ${seed}`).toBe(true);
      worst = Math.max(worst, moves.length);
    }
    console.log(`oracle x300 total=${Date.now() - t0}ms worst=${worst} moves`);
  });

  it("phases hit their milestones in order", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const state = applyMoves(SOLVED, scrambleCodes(25, mulberry32(seed)));
      let s = state;
      for (const phase of solvePhases(state)) {
        s = applyMoves(s, phase.moves);
        if (phase.name === "cross") expect(crossSolved(s), `seed ${seed} cross`).toBe(true);
        if (phase.name === "d-corners") expect(dLayerSolved(s), `seed ${seed} d-corners`).toBe(true);
        if (phase.name === "middle") expect(f2lSolved(s), `seed ${seed} middle`).toBe(true);
        if (phase.name === "ll-EP") expect(isSolved(s), `seed ${seed} ll-EP`).toBe(true);
      }
      expect(isSolved(s), `seed ${seed} final`).toBe(true);
    }
  });
});
