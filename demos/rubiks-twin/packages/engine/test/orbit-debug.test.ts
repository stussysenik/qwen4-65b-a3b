import { describe, expect, it } from "vitest";
import { Cube, createCube, cornerPositions, edgePositions, type StateN } from "../src";

function cycleLengths(p: number[]): number[] {
  const seen = new Uint8Array(p.length);
  const out: number[] = [];
  for (let i = 0; i < p.length; i++) {
    if (seen[i]) continue;
    let len = 0;
    for (let j = i; !seen[j]; j = p[j]) {
      seen[j] = 1;
      len++;
    }
    if (len > 1) out.push(len);
  }
  return out;
}

function orbit(s: StateN, slots: number[][], solved: StateN): number[] {
  const key = (facelets: number[], t: StateN): string => facelets.map((f) => t[f]).sort((a, b) => a - b).join(",");
  const ids = new Map<string, number>();
  slots.forEach((p, i) => ids.set(key(p, solved), i));
  return slots.map((p, i) => {
    const id = ids.get(key(p, s));
    if (id === undefined) throw new Error(`flipped piece at slot ${i}`);
    return id;
  });
}

describe("orbit instrument", () => {
  it("reports one quarter turn per orbit", () => {
    const n = 5;
    const cube = new Cube(n);
    const s = cube.apply(createCube(n), { face: 1, depth: 1, turn: 0 });
    const lineLen = n - 2;
    const mid = (n - 3) / 2;
    const wings: number[][][] = [[], []];
    const midges: number[][] = [];
    edgePositions(n).forEach((p, i) => {
      const k = i % lineLen;
      if (k === mid) midges.push([...p.facelets]);
      else wings[k < mid ? 0 : 1].push([...p.facelets]);
    });
    const corners = cornerPositions(n).map((p) => [...p.facelets]);
    // A quarter turn is a clean 4-cycle in every orbit: any other shape means
    // the slot grouping or the piece key is wrong, not the cube.
    for (const slots of [wings[0], wings[1], midges, corners]) {
      const lens = cycleLengths(orbit(s, slots, createCube(n)));
      expect(lens.length).toBeGreaterThan(0);
      expect(lens.every((len) => len === 4)).toBe(true);
    }
  }, 600000);
});
