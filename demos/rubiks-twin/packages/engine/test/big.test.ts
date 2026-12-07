import { describe, it, expect } from "vitest";
import {
  Cube, createCube, mulberry32, solveCenters, centerPositions, edgePositions,
  type Move, type StateN,
} from "../src";
import { solveEdges, pairLabels, pairTargets, solveBig, shadowFlipWord, shadowOf, shadowParity } from "../src/big";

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
  // The 50-move scramble traps the greedy + 3-cycle endgame in a bad basin on
  // 7x7; the face-turn restart is what finishes it.
  it("restarts out of a stuck 7x7 endgame", () => {
    const cube = new Cube(7);
    const state = scramble(cube, 1, 50);
    const after = cube.applyAll(state, solveCenters(cube, state));
    expect(centersSolved(cube, after)).toBe(true);
  }, 300000);
});

describe("edges", () => {
  it("pairs every edge on 4x4", () => {
    const cube = new Cube(4);
    const pos = edgePositions(4);
    for (let seed = 1; seed <= 3; seed++) {
      let state = scramble(cube, seed, 30);
      state = cube.applyAll(state, solveCenters(cube, state));
      const moves = solveEdges(cube, state);
      state = cube.applyAll(state, moves);
      const labels = pairLabels(state, pos);
      const target = pairTargets(state, pos, 4);
      expect(pos.every((_, i) => labels[i] === target[i]), `seed ${seed}`).toBe(true);
    }
  }, 300000);
});

describe("reduction", () => {
  it("solves 4x4 end to end", () => {
    const cube = new Cube(4);
    const solved = createCube(4);
    for (const seed of [1, 4]) {
      const state = scramble(cube, seed, 30);
      const after = cube.applyAll(state, solveBig(cube, state));
      expect(after.every((v, i) => v === solved[i]), `seed ${seed}`).toBe(true);
    }
  }, 600000);

  // 5x5, 6x6 and 7x7 go through the wing-correction path (wingfix.ts). They are
  // slow by nature, so one seed each guards the whole pipeline.
  for (const [n, len] of [[5, 30], [6, 40], [7, 50]] as const) {
    it(`solves ${n}x${n} end to end`, () => {
      const cube = new Cube(n);
      const solved = createCube(n);
      const state = scramble(cube, 1, len);
      const after = cube.applyAll(state, solveBig(cube, state));
      expect(after.every((v, i) => v === solved[i])).toBe(true);
    }, 900000);
  }

  // Regression: a depth-1..3 scramble with repeated faces used to exhaust the
  // repair rounds -- centers left the shadow with both parity bits set and the
  // old loop always applied a layer-1 slice, whose word cannot reach the
  // shadow's middle rows on 6x6. The loop now measures per size which classic
  // pattern slice actually flips the shadow (shadowFlipWord) instead of
  // trusting a remembered algorithm.
  it("6x6 shadow-flip word toggles the flip bit", () => {
    const cube = new Cube(6);
    const s = cube.applyAll(createCube(6), shadowFlipWord(cube));
    expect(shadowParity(shadowOf(s, 6)) & 2).toBe(2);
  }, 120000);

  it("solves 6x6 after a depth-1..3 scramble", () => {
    const cube = new Cube(6);
    const solved = createCube(6);
    const rng = mulberry32(1);
    let state = solved;
    for (let k = 0; k < 40; k++) {
      state = cube.apply(state, {
        face: Math.floor(rng() * 6),
        depth: 1 + Math.floor(rng() * 3),
        turn: Math.floor(rng() * 3),
      });
    }
    const after = cube.applyAll(state, solveBig(cube, state));
    expect(after.every((v, i) => v === solved[i])).toBe(true);
  }, 900000);
});
