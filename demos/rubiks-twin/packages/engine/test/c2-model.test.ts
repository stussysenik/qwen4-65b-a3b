import { describe, it, expect } from "vitest";
import { Cube, createCube, cornerPositions, cornerOrientationN, cornerState, mulberry32 } from "../src";

function deriveMoves() {
  const home = cornerPositions(2);
  const solved = createCube(2);
  const homeColors = home.map((p) => p.facelets.map((fl) => solved[fl]));
  const cube = new Cube(2);
  const moves = [];
  for (let face = 0; face < 6; face++) for (let turn = 0; turn < 3; turn++) {
    const s = cube.apply(solved, { face, depth: 1, turn });
    const src = new Uint8Array(8), delta = new Uint8Array(8);
    for (let i = 0; i < 8; i++) {
      const colors = home[i].facelets.map((fl) => s[fl]).sort((a, b) => a - b);
      src[i] = home.findIndex((p) => {
        const hc = p.facelets.map((fl) => solved[fl]).sort((a, b) => a - b);
        return hc.every((v, k) => v === colors[k]);
      });
      delta[i] = cornerOrientationN(s, home[i]);
    }
    moves.push({ face, turn, src, delta });
  }
  return moves;
}

describe("2x2 model", () => {
  it("abstract model tracks the real cube over random sequences", () => {
    const cube = new Cube(2);
    const mv = deriveMoves();
    const rng = mulberry32(5);
    for (let trial = 0; trial < 50; trial++) {
      let real = createCube(2);
      let perm = Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7]);
      let twist = new Uint8Array(8);
      let last = -1;
      for (let k = 0; k < 15; k++) {
        let face = Math.floor(rng() * 6);
        while (face === last) face = Math.floor(rng() * 6);
        const turn = Math.floor(rng() * 3);
        real = cube.apply(real, { face, depth: 1, turn });
        const m = mv[face * 3 + turn];
        const np = new Uint8Array(8), nt = new Uint8Array(8);
        for (let i = 0; i < 8; i++) {
          np[i] = perm[m.src[i]];
          nt[i] = (twist[m.src[i]] + m.delta[i]) % 3;
        }
        perm = np; twist = nt; last = face;
      }
      const got = cornerState(real);
      expect(Array.from(got.perm), `trial ${trial} perm`).toEqual(Array.from(perm));
      expect(Array.from(got.twist), `trial ${trial} twist`).toEqual(Array.from(twist));
    }
  });
});
