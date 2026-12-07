import { describe, expect, it } from "vitest";
import { pyraminxDistance, pyraminxStats, solvePyraminx } from "../src/pyraminx";
import { BIG_DEPTH, TIP_DEPTH, Tetra, createTetra, type TetraMove } from "../src/tetra";

const N = 3;

// Deterministic PRNG so a red is reproducible.
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function randomState(rand: () => number, turns: number): Uint8Array {
  const t = new Tetra(N);
  let s = createTetra(N);
  for (let i = 0; i < turns; i++) {
    const mv: TetraMove = {
      vertex: Math.floor(rand() * 4),
      depth: rand() < 0.5 ? TIP_DEPTH : BIG_DEPTH,
      turn: rand() < 0.5 ? 0 : 1,
    };
    s = t.apply(s, mv);
  }
  return s;
}

describe("Pyraminx solver", () => {
  it("solved state needs no moves", () => {
    expect(solvePyraminx(createTetra(N))).toEqual([]);
    expect(pyraminxDistance(createTetra(N))).toBe(0);
  });

  it("every move is one big turn from solved, and inverse-consistent", () => {
    const t = new Tetra(N);
    const solved = createTetra(N);
    for (let v = 0; v < 4; v++) {
      for (const depth of [BIG_DEPTH, TIP_DEPTH]) {
        for (const turn of [0, 1]) {
          const mv: TetraMove = { vertex: v, depth, turn };
          const s1 = t.apply(solved, mv);
          if (depth === BIG_DEPTH) expect(pyraminxDistance(s1)).toBe(1);
          const back = t.apply(s1, t.invert(mv));
          expect([...back]).toEqual([...solved]);
        }
      }
    }
  });

  it("solves 40 seeded random states end to end", () => {
    const rand = lcg(7);
    const t = new Tetra(N);
    let worst = 0;
    for (let k = 0; k < 40; k++) {
      const state = randomState(rand, 20);
      const moves = solvePyraminx(state);
      expect(t.isSolved(t.applyAll(state, moves))).toBe(true);
      worst = Math.max(worst, moves.length);
    }
    console.log(`worst Pyraminx solution over 40 scrambles: ${worst} moves`);
  });

  it("the big-turn prefix is exactly the BFS distance", () => {
    const rand = lcg(11);
    for (let k = 0; k < 20; k++) {
      const state = randomState(rand, 15);
      const moves = solvePyraminx(state);
      const big = moves.filter((m) => m.depth === BIG_DEPTH).length;
      expect(big).toBe(pyraminxDistance(state));
    }
  });

  it("inverse roundtrip: undoing a solution returns the scramble", () => {
    const rand = lcg(23);
    const t = new Tetra(N);
    for (let k = 0; k < 10; k++) {
      const state = randomState(rand, 12);
      const moves = solvePyraminx(state);
      // solved = moves(state), so state = moves^-1(solved).
      const back = [...moves].reverse().map((m) => t.invert(m));
      expect([...t.applyAll(createTetra(N), back)]).toEqual([...state]);
    }
  });

  it("quotient size derived: 11,520 edge states * 81 center twists", () => {
    const stats = pyraminxStats();
    console.log(`Pyraminx (edges, centers) quotient: ${stats.quotientStates} states, max ${stats.maxBigTurns} big turns`);
    expect(stats.quotientStates).toBe(11520 * 81);
  });
});
