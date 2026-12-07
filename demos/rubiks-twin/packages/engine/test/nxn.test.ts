import { describe, it, expect } from "vitest";
import {
  Cube, createCube, faceletWorld, quarterPerm, cornerPositions, edgePositions,
  moveNameN, U, R, F, D, L, B, type Move,
} from "../src/nxn";
import { PERMS, CORNER_POSITIONS, EDGE_POSITIONS, faceletWorld as coreWorld } from "../src/core";

const FACES = [U, R, F, D, L, B];

describe("nxn engine", () => {
  it("n=3 reproduces the proven 3x3 core exactly", () => {
    for (let i = 0; i < 54; i++) expect(faceletWorld(i, 3)).toEqual(coreWorld(i));
    for (const f of FACES) expect(Array.from(quarterPerm(3, f, 1))).toEqual(Array.from(PERMS[f * 3]));
    const triple = (fs: readonly number[]) => [...fs].sort((a, b) => a - b).join(",");
    expect(cornerPositions(3).map((p) => triple(p.facelets)).sort()).toEqual(CORNER_POSITIONS.map((p) => triple(p.facelets)).sort());
    expect(edgePositions(3).map((p) => triple(p.facelets)).sort()).toEqual(EDGE_POSITIONS.map((p) => triple(p.facelets)).sort());
  });

  for (const n of [2, 4, 5]) {
    it(`n=${n}: quarter turns have order 4 and inverses undo scrambles`, () => {
      const cube = new Cube(n);
      for (const f of FACES) {
        let s = createCube(n);
        for (let k = 0; k < 4; k++) s = cube.apply(s, { face: f, depth: 1, turn: 0 });
        expect(cube.isSolved(s)).toBe(true);
      }
      let s = createCube(n);
      const moves: Move[] = [
        { face: R, depth: 1, turn: 0 }, { face: U, depth: 2, turn: 2 },
        { face: F, depth: 1, turn: 1 }, { face: L, depth: n > 3 ? 2 : 1, turn: 0 },
        { face: B, depth: 1, turn: 2 }, { face: D, depth: 1, turn: 0 },
      ];
      s = cube.applyAll(s, moves);
      expect(cube.isSolved(s)).toBe(false);
      s = cube.applyAll(s, moves.slice().reverse().map((m) => cube.invert(m)));
      expect(cube.isSolved(s)).toBe(true);
    });
  }

  it("names wide moves in Singmaster notation", () => {
    expect(moveNameN({ face: R, depth: 1, turn: 0 })).toBe("R");
    expect(moveNameN({ face: R, depth: 2, turn: 2 })).toBe("Rw'");
    expect(moveNameN({ face: R, depth: 3, turn: 1 })).toBe("3Rw2");
  });
});
