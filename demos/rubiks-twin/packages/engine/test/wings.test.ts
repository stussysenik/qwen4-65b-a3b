import { describe, it, expect } from "vitest";
import { Cube, mulberry32 } from "../src";
import { edgeLibrary } from "../src/big";
import { wingModel, buildWingSolver, realize, stepAction, dedgeSwapMoves, permMoves, moveAction, compose } from "../src/wingfix";

describe("wing model", () => {
  it("has one dedge per edge line on 5x5", () => {
    const model = wingModel(5);
    expect(model.slots.length).toBe(24);
    expect(model.dedges.length).toBe(12);
    for (const g of model.dedges) expect(g.length).toBe(2);
  });
});

describe("wing solver", () => {
  const cube = new Cube(5);
  const solver = buildWingSolver(cube, edgeLibrary(cube));
  const M = solver.M;
  const identity = (): Uint8Array => Uint8Array.from({ length: M }, (_, i) => i);
  const track = (moves: ReturnType<typeof permMoves>): Uint8Array => {
    let p = identity();
    for (const m of moves) p = compose(p, moveAction(cube, m, solver.model).slot);
    return p;
  };

  it("has a conjugator for every ordered triple", () => {
    for (let a = 0; a < M; a++) for (let b = 0; b < M; b++) for (let c = 0; c < M; c++) {
      if (a === b || b === c || a === c) continue;
      expect(solver.table[(a * M + b) * M + c], `${a},${b},${c}`).not.toBe(-1);
    }
  });

  it("realizes any ordered triple as a 3-cycle", () => {
    const rng = mulberry32(11);
    for (let t = 0; t < 25; t++) {
      const [a, b, c] = [Math.floor(rng() * M), Math.floor(rng() * M), Math.floor(rng() * M)];
      if (a === b || b === c || a === c) continue;
      let p = identity();
      for (const s of realize(solver, a, b, c)) p = compose(p, stepAction(solver, s).slot);
      expect(p[a]).toBe(b);
      expect(p[b]).toBe(c);
      expect(p[c]).toBe(a);
      for (let i = 0; i < M; i++) if (i !== a && i !== b && i !== c) expect(p[i]).toBe(i);
    }
  });

  it("realizes a general 3-cycle as real moves", () => {
    const G = identity();
    G[5] = 9;
    G[9] = 17;
    G[17] = 5;
    expect(Array.from(track(permMoves(solver, G)))).toEqual(Array.from(G));
  });

  it("constructs a word exchanging a chosen even set of dedges", () => {
    const dedges = [0, 3, 5, 9];
    const moves = dedgeSwapMoves(solver, dedges);
    expect(moves.length).toBeGreaterThan(0);
    const want = identity();
    for (const d of dedges) {
      const [a, b] = solver.model.dedges[d];
      [want[a], want[b]] = [want[b], want[a]];
    }
    expect(Array.from(track(moves))).toEqual(Array.from(want));
  });
});
