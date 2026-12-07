import { expect, it } from "vitest";
import { Cube, createCube, mulberry32 } from "../src";
import { edgeLibrary } from "../src/big";
import { buildWingSolver, wingModel, planPairSort } from "../src/wingfix";

function scrambled(n: number, seed: number, len: number): Uint8Array {
  const cube = new Cube(n);
  const rng = mulberry32(seed);
  let state = createCube(n);
  let last = -1;
  for (let k = 0; k < len; k++) {
    let face = Math.floor(rng() * 6);
    while (face === last) face = Math.floor(rng() * 6);
    const depth = 1 + Math.floor(rng() * (cube.n - 1));
    state = cube.apply(state, { face, depth: Math.min(depth, cube.n - 1), turn: Math.floor(rng() * 3) });
    last = face;
  }
  return state;
}

for (const n of [4, 5, 6, 7]) {
  it(`sorts every wing into its dedge group on ${n}x${n}`, () => {
    const cube = new Cube(n);
    const solver = buildWingSolver(cube, edgeLibrary(cube));
    const model = wingModel(n);
    for (const seed of [1, 7, 13]) {
      const state = scrambled(n, seed, 25);
      const moves = planPairSort(solver, cube, state);
      expect(moves, `seed ${seed}`).not.toBeNull();
      const after = cube.applyAll(state, moves!);
      for (const g of model.dedges) {
        const colors = new Set(g.map((k) => [after[model.facelets[k][0]], after[model.facelets[k][1]]].sort((a, b) => a - b).join(",")));
        expect(colors.size, `seed ${seed} dedge mismatch`).toBe(1);
      }
    }
  }, 900000);
}
