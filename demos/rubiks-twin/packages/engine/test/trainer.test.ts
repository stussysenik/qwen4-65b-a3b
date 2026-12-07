import { describe, expect, it } from "vitest";
import { buildDrill, createCube, Cube, OLL_CASES, parseAlg, PLL_CASES, SOLVED } from "../src";

describe("alg notation", () => {
  it("parses faces, wide turns, slices and rotations", () => {
    const seq = parseAlg("R U R' U' M2 x");
    expect(seq.length).toBe(4 + 4 + 2);
    expect(seq[0]).toEqual({ face: 1, depth: 1, turn: 0 });
    expect(seq[3]).toEqual({ face: 0, depth: 1, turn: 2 });
    // M2 = (Lw L') twice
    expect(seq[4]).toEqual({ face: 4, depth: 2, turn: 0 });
    expect(seq[5]).toEqual({ face: 4, depth: 1, turn: 2 });
  });

  it("turns x like R: F goes to U", () => {
    const cube = new Cube(3);
    const s = cube.applyAll(createCube(3), parseAlg("x"));
    expect(s[4]).toBe(SOLVED[2 * 9 + 4]); // U center shows F
    expect(s[2 * 9 + 4]).toBe(SOLVED[3 * 9 + 4]); // F shows D
    expect(s[9 + 4]).toBe(SOLVED[9 + 4]); // R stays
  });

  it("rejects junk tokens", () => {
    expect(() => parseAlg("R2'")).toThrow();
    expect(() => parseAlg("Q")).toThrow();
  });
});

describe("drill gate", () => {
  it("accepts a T perm and rejects illegal algs", () => {
    const { cases, rejected } = buildDrill([
      { name: "T", alg: "R U R' U' R' F R2 U' R' U' R U R' F'" },
      { name: "U only", alg: "U" },
      { name: "broken", alg: "R U R'" },
    ]);
    expect(cases.map((c) => c.name)).toEqual(["T"]);
    expect(rejected.map((r) => r.name)).toEqual(["U only", "broken"]);
  });

  it("accepts an OLL-style alg that orients the last layer", () => {
    const { cases } = buildDrill([{ name: "Sune", alg: "R U R' U R U2 R'" }]);
    expect(cases.length).toBe(1);
  });

  it("collapses the same case up to AUF", () => {
    const t = "R U R' U' R' F R2 U' R' U' R U R' F'";
    const { cases, rejected } = buildDrill([
      { name: "T", alg: t },
      { name: "T plus U'", alg: `${t} U'` },
    ]);
    expect(cases.map((c) => c.name)).toEqual(["T"]);
    expect(rejected[0]?.why).toContain("same case");
  });

  it("verifies every PLL alg before it can be drilled", () => {
    const { cases, rejected } = buildDrill(PLL_CASES);
    for (const r of rejected) console.log(`rejected ${r.name}: ${r.why}`);
    expect(cases.length).toBe(PLL_CASES.length);
  });

  it("verifies every OLL alg before it can be drilled", () => {
    const { cases, rejected } = buildDrill(OLL_CASES);
    for (const r of rejected) console.log(`rejected ${r.name}: ${r.why}`);
    expect(cases.length).toBe(OLL_CASES.length);
  });

  it("groups drill cases into the 2-look steps", () => {
    const { cases } = buildDrill([...PLL_CASES, ...OLL_CASES]);
    const count = (subset: string): number => cases.filter((c) => c.subset === subset).length;
    // With the edges oriented, exactly 7 corner-orientation cases remain.
    expect(count("OLL corners")).toBe(7);
    expect(count("OLL edges") + count("OLL corners")).toBe(OLL_CASES.length);
    // 2-look PLL: 4 edge permutations once the corners are home (H, Ua, Ub, Z).
    expect(count("PLL edges")).toBe(4);
    expect(count("PLL corners") + count("PLL edges")).toBe(PLL_CASES.length);
  });
});
