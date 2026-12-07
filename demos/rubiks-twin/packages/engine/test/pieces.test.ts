import { describe, it, expect } from "vitest";
import {
  applyMove, applyMoves, SOLVED, mulberry32, scrambleCodes, moveName,
  keyOf, moveKey,
} from "../src";

const EDGES = [
  { kind: "edge" as const, colors: [3, 2] },
  { kind: "edge" as const, colors: [3, 1] },
  { kind: "edge" as const, colors: [3, 5] },
  { kind: "edge" as const, colors: [3, 4] },
];
const CORNERS = [
  { kind: "corner" as const, colors: [3, 2, 1] },
  { kind: "corner" as const, colors: [3, 2, 4] },
  { kind: "corner" as const, colors: [3, 5, 4] },
  { kind: "corner" as const, colors: [3, 5, 1] },
];

describe("piece key model", () => {
  it("moveKey matches the real move per piece", () => {
    const rng = mulberry32(7);
    const bad: string[] = [];
    for (let n = 0; n < 30 && bad.length < 10; n++) {
      const s = applyMoves(SOLVED, scrambleCodes(15, rng));
      for (let m = 0; m < 18 && bad.length < 10; m++) {
        for (const t of [...EDGES, ...CORNERS]) {
          const one = [t];
          const kinds = Uint8Array.of(t.kind === "edge" ? 0 : 1);
          const k0 = keyOf(s, one);
          const viaKey = moveKey(k0, kinds, m);
          const viaCube = keyOf(applyMove(s, m), one);
          if (viaKey !== viaCube) {
            bad.push(`${t.kind} ${t.colors.join("")} move ${moveName(m)} key=${viaKey} cube=${viaCube}`);
          }
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
