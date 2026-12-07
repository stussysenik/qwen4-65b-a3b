import { describe, it, expect } from "vitest";
import {
  SOLVED, U, R, F, D, L, B, FACE_NAMES, FACE_NORMALS, MOVE_ROTATIONS,
  faceletWorld, faceletAt, faceOfFacelet, PERMS, applyMove, applyMoves,
  moveName, parseMove, invertMoves, isSolved, mulberry32, scrambleCodes,
  EDGE_POSITIONS, CORNER_POSITIONS, cornerOrientation, edgeOrientation,
  type State,
} from "../src/core";

function rot(m: ReadonlyArray<readonly [number, number, number]>, v: readonly [number, number, number]): [number, number, number] {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}

describe("facelet layout", () => {
  it("faceletAt inverts faceletWorld for all 54 facelets", () => {
    for (let i = 0; i < 54; i++) {
      const [x, y, z] = faceletWorld(i);
      const n = FACE_NORMALS[faceOfFacelet(i)];
      expect(faceletAt(x, y, z, n[0], n[1], n[2])).toBe(i);
    }
  });

  it("solved state has each face's own color", () => {
    for (let f = 0; f < 6; f++) {
      for (let k = 0; k < 9; k++) expect(SOLVED[f * 9 + k]).toBe(f);
    }
    expect(isSolved(SOLVED)).toBe(true);
  });

  it("positions cover all 8 corners and 12 edges", () => {
    expect(CORNER_POSITIONS).toHaveLength(8);
    expect(EDGE_POSITIONS).toHaveLength(12);
    const seenCorners = new Set<number>();
    for (const c of CORNER_POSITIONS) for (const f of c.facelets) seenCorners.add(f);
    expect(seenCorners.size).toBe(24); // 8 corners x 3 stickers
  });
});

describe("move tables", () => {
  it("all 18 perms are valid permutations of 54", () => {
    expect(PERMS).toHaveLength(18);
    for (const perm of PERMS) {
      const seen = new Uint8Array(54);
      for (let p = 0; p < 54; p++) {
        expect(perm[p]).toBeLessThan(54);
        seen[perm[p]]++;
      }
      for (let i = 0; i < 54; i++) expect(seen[i]).toBe(1);
    }
  });

  it("every move applied 4x is the identity", () => {
    const rng = mulberry32(42);
    const states: State[] = [SOLVED];
    for (let t = 0; t < 5; t++) {
      let s: State = SOLVED;
      for (const c of scrambleCodes(25, rng)) s = applyMove(s, c);
      states.push(s);
    }
    for (let f = 0; f < 6; f++) {
      for (const s of states) {
        let x = s;
        for (let k = 0; k < 4; k++) x = applyMove(x, f * 3);
        expect(x).toEqual(s);
      }
    }
  });

  it("move names parse and invert", () => {
    for (const name of ["U", "R2", "F'"]) {
      const code = parseMove(name);
      expect(moveName(code)).toBe(name);
    }
    expect(moveName(parseMove("D2"))).toBe("D2");
    const codes = [parseMove("U"), parseMove("R2"), parseMove("B'")];
    expect(applyMoves(applyMoves(SOLVED, codes), invertMoves(codes))).toEqual(SOLVED);
  });
});

describe("physical Singmaster convention (spot probes)", () => {
  // Each face's clockwise turn must move the named edge to the named target,
  // with stickers carried by the rotation matrix (independent of PERMS code).
  const cases: Array<[number, string, string]> = [
    [U, "UR", "UF"], // U cw: front row goes left... UR->UF
    [R, "UR", "BR"], // R cw: U column -> B column
    [F, "UF", "FR"], // F cw: top row -> right column
    [D, "DF", "DR"], // D cw: front row -> right column (from below)
    [L, "UL", "FL"], // L cw: U column -> F column
    [B, "UB", "BL"], // B cw: top row -> right column (from behind) = UB->BL
  ];

  for (const [face, fromName, toName] of cases) {
    it(`${FACE_NAMES[face]} cw moves ${fromName} -> ${toName}`, () => {
      const from = EDGE_POSITIONS.find((e) => e.name === fromName)!;
      const to = EDGE_POSITIONS.find((e) => e.name === toName)!;
      const s: State = SOLVED.slice();
      s[from.facelets[0]] = 4;
      s[from.facelets[1]] = 5;
      const m = MOVE_ROTATIONS[face];
      const w0 = faceletWorld(from.facelets[0]);
      const n0 = from.normals[0];
      const [x1, y1, z1] = rot(m, w0);
      const [nx1, ny1, nz1] = rot(m, n0);
      const t0 = faceletAt(x1, y1, z1, nx1, ny1, nz1);
      const w1 = faceletWorld(from.facelets[1]);
      const n1 = from.normals[1];
      const [x2, y2, z2] = rot(m, w1);
      const [nx2, ny2, nz2] = rot(m, n1);
      const t1 = faceletAt(x2, y2, z2, nx2, ny2, nz2);
      // target facelets must belong to the target edge
      expect([t0, t1].sort()).toEqual([...to.facelets].sort());
      const s2 = applyMove(s, face * 3);
      expect(s2[t0]).toBe(4);
      expect(s2[t1]).toBe(5);
    });
  }
});

describe("scramble", () => {
  it("produces n moves, no same-face repeats, invertible", () => {
    const rng = mulberry32(7);
    const names = scrambleCodes(25, rng).map(moveName);
    expect(names).toHaveLength(25);
    for (let i = 1; i < names.length; i++) {
      expect(names[i][0]).not.toBe(names[i - 1][0]);
    }
    const codes = names.map(parseMove);
    let s: State = SOLVED;
    for (const c of codes) s = applyMove(s, c);
    expect(isSolved(s)).toBe(false);
    expect(applyMoves(s, invertMoves(codes))).toEqual(SOLVED);
  });
});

describe("orientation functions", () => {
  it("solved state: all orientations zero", () => {
    for (const c of CORNER_POSITIONS) expect(cornerOrientation(SOLVED, c)).toBe(0);
    for (const e of EDGE_POSITIONS) expect(edgeOrientation(SOLVED, e)).toBe(0);
  });

  it("orientation is in {0,1,2} on random states", () => {
    const rng = mulberry32(99);
    let s: State = SOLVED;
    for (const c of scrambleCodes(25, rng)) s = applyMove(s, c);
    for (const c of CORNER_POSITIONS) {
      const o = cornerOrientation(s, c);
      expect(o).toBeGreaterThanOrEqual(0);
      expect(o).toBeLessThanOrEqual(2);
    }
    for (const e of EDGE_POSITIONS) {
      const o = edgeOrientation(s, e);
      expect(o === 0 || o === 1).toBe(true);
    }
  });
});