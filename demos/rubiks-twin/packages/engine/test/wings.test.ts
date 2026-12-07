import { describe, it, expect } from "vitest";
import { createCube, Cube, mulberry32, solveCenters } from "../src";
import { MOVE_ROTATIONS, FACE_NORMALS } from "../src/core";
import { faceletAt, faceletWorld, faceOfFacelet, type Move } from "../src/nxn";
import { edgeLibrary, shadowOf } from "../src/big";
import { wingModel, buildWingSolver, realize, stepAction, dedgeSwapMoves, permMoves, moveAction, compose, ollParityWord } from "../src/wingfix";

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
    for (let a = 0; a < M; a++)
      for (let b = 0; b < M; b++)
        for (let c = 0; c < M; c++) {
          if (a === b || b === c || a === c) continue;
          expect(() => realize(solver, a, b, c)).not.toThrow();
        }
  });

  it("realizes any ordered triple as a 3-cycle", () => {
    const [a, b, c] = [3, 7, 11];
    const steps = realize(solver, a, b, c);
    let p = identity();
    for (const st of steps) p = compose(p, stepAction(solver, st).slot);
    expect(p[a]).toBe(b);
    expect(p[b]).toBe(c);
    expect(p[c]).toBe(a);
    for (let i = 0; i < M; i++) if (i !== a && i !== b && i !== c) expect(p[i]).toBe(i);
  });

  it("realizes a general 3-cycle as real moves", () => {
    const [a, b, c] = [1, 5, 20];
    const moves = permMoves(solver, (() => {
      const G = identity();
      [G[a], G[b], G[c]] = [G[b], G[c], G[a]];
      return G;
    })());
    expect(track(moves)[a]).toBe(b);
    expect(track(moves)[b]).toBe(c);
  });

  it("constructs a word exchanging a chosen even set of dedges", () => {
    const moves = dedgeSwapMoves(solver, [0, 3]);
    const p = track(moves);
    const [a0, b0] = solver.model.dedges[0];
    const [a3, b3] = solver.model.dedges[3];
    expect(p[a0]).toBe(b0);
    expect(p[b0]).toBe(a0);
    expect(p[a3]).toBe(b3);
    expect(p[b3]).toBe(a3);
    for (let i = 0; i < M; i++) {
      if ([a0, b0, a3, b3].includes(i)) continue;
      expect(p[i]).toBe(i);
    }
  });
});

describe("OLL parity word", () => {
  const n = 7;
  const cube = new Cube(n);
  const solver = buildWingSolver(cube, edgeLibrary(cube));
  const solved = createCube(n);
  const identity = (): Uint8Array => Uint8Array.from({ length: solver.M }, (_, i) => i);

  const parityOf = (slots: number[], p: Uint8Array): number => {
    const at = new Map(slots.map((k, i) => [k, i]));
    const seen = new Uint8Array(slots.length);
    let odd = 0;
    for (let i = 0; i < slots.length; i++) {
      if (seen[i]) continue;
      let len = 0;
      for (let j = i; !seen[j]; j = at.get(p[slots[j]])!) {
        seen[j] = 1;
        len++;
      }
      if (len % 2 === 0) odd ^= 1;
    }
    return odd;
  };

  // The slot permutation a whole-cube rotation induces, from the facelet
  // geometry alone: where each sticker site lands, matched back to a slot.
  const rotationSlots = (face: number): number[] => {
    const rot = MOVE_ROTATIONS[face];
    const rotate = (i: number): number => {
      const p = faceletWorld(i, n);
      const N = FACE_NORMALS[faceOfFacelet(i, n)];
      const ap = (v: readonly [number, number, number]): [number, number, number] => [
        rot[0][0] * v[0] + rot[0][1] * v[1] + rot[0][2] * v[2],
        rot[1][0] * v[0] + rot[1][1] * v[1] + rot[1][2] * v[2],
        rot[2][0] * v[0] + rot[2][1] * v[1] + rot[2][2] * v[2],
      ];
      const q = ap(p);
      const m = ap(N);
      return faceletAt(q[0], q[1], q[2], m[0], m[1], m[2], n);
    };
    return solver.model.facelets.map(([f0, f1]) => {
      const a = rotate(f0), b = rotate(f1);
      const k = solver.model.facelets.findIndex(([g0, g1]) => (g0 === a && g1 === b) || (g0 === b && g1 === a));
      expect(k).toBeGreaterThanOrEqual(0);
      return k;
    });
  };

  const check = (word: Move[], want: [number, number]): void => {
    const s = cube.applyAll(solved, word);
    const wingFacelets = new Set(solver.model.facelets.flat());
    const wrong = Array.from(s.keys()).filter((i) => s[i] !== solved[i]);
    expect(wrong.length).toBeGreaterThan(0);
    for (const i of wrong) expect(wingFacelets.has(i), `facelet ${i} is not a wing`).toBe(true);
    expect(Array.from(shadowOf(s, n))).toEqual(Array.from(shadowOf(solved, n)));
    let p = identity();
    for (const m of word) p = compose(p, moveAction(cube, m, solver.model).slot);
    expect(solver.orbits.map((o) => parityOf(o, p))).toEqual(want);
  };

  it("toggles orbit 0 on 7x7 with centers and shadow intact", () => {
    check(ollParityWord(), [1, 0]);
  }, 600000);

  // No conjugation can move the oddness to orbit 1: every whole-cube rotation
  // preserves each wing slot's orbit (outer wing stays outer), so the classic
  // word's orbit-0 toggle is invariant.
  it("is orbit-invariant under every whole-cube rotation", () => {
    for (let face = 0; face < 6; face++) {
      const map = rotationSlots(face);
      for (let k = 0; k < solver.M; k++) expect(solver.orbitOf[map[k]]).toBe(solver.orbitOf[k]);
    }
  }, 600000);

  // The orbit-1 toggle: a layer-3 turn is odd on orbit 1 only, and the center
  // re-solve restores centers and the shadow without changing that net parity.
  it("toggles orbit 1 via layer 3 plus a center solve", () => {
    const layer3: Move[] = [
      { face: 1, depth: 2, turn: 2 },
      { face: 1, depth: 3, turn: 0 },
    ];
    const seq = [...layer3, ...solveCenters(cube, cube.applyAll(solved, layer3), false)];
    const s2 = cube.applyAll(solved, seq);
    expect(Array.from(shadowOf(s2, n))).toEqual(Array.from(shadowOf(solved, n)));
    for (let f = 0; f < 6; f++) expect(s2[f * n * n + ((n * n - 1) >> 1)]).toBe(f);
    let p = identity();
    for (const m of seq) p = compose(p, moveAction(cube, m, solver.model).slot);
    expect(solver.orbits.map((o) => parityOf(o, p))).toEqual([0, 1]);
  }, 600000);
});
