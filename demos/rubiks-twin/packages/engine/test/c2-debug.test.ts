import { describe, it } from "vitest";
import { Cube, createCube, cornerState, solve2 } from "../src";

describe("2x2 debug", () => {
  it("single scramble", () => {
    const cube = new Cube(2);
    const s = cube.applyAll(createCube(2), [
      { face: 1, depth: 1, turn: 0 }, { face: 0, depth: 1, turn: 1 }, { face: 2, depth: 1, turn: 2 },
    ]);
    console.log("abstract", Array.from(cornerState(s).perm).join(""), Array.from(cornerState(s).twist).join(""));
    let depthSeen = 0;
    const sol = solve2(s);
    console.log("len", sol.length);
  }, 20000);
});
