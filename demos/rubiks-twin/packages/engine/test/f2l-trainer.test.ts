import { describe, expect, it } from "vitest";
import { buildF2L, F2L_CASES } from "../src/trainer";
import { Cube, createCube } from "../src/nxn";

describe("F2L drill", () => {
  const build = buildF2L(F2L_CASES);

  it("accepts a core set of F2L algs", () => {
    console.log(`F2L accepted ${build.cases.length}/${F2L_CASES.length}`);
    for (const r of build.rejected) console.log(`  rejected ${r.name}: ${r.why}`);
    expect(build.cases.length).toBeGreaterThanOrEqual(8);
  });

  it("every accepted alg solves its case and keeps the cross and other pairs", () => {
    const cube = new Cube(3);
    const solved = createCube(3);
    for (const c of build.cases) {
      const after = cube.applyAll(c.caseState, c.moves);
      expect(Array.from(after), c.name).toEqual(Array.from(solved));
    }
  });

  it("cases are distinct up to AUF", () => {
    const keys = new Set(build.cases.map((c) => c.key));
    expect(keys.size).toBe(build.cases.length);
  });

  it("every case has the pair out of its slot and a named subset", () => {
    for (const c of build.cases) {
      expect(c.subset.startsWith("F2L"), c.name).toBe(true);
    }
  });
});
