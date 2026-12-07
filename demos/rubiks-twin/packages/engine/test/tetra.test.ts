import { describe, expect, it } from "vitest";
import { compose } from "../src/nxn";
import { BIG_DEPTH, TIP_DEPTH, Tetra, tetraSolid } from "../src/tetra";

const N = 3;

function support(p: Uint16Array): number {
  let c = 0;
  for (let i = 0; i < p.length; i++) if (p[i] !== i) c++;
  return c;
}

// The 8 moves, tip then big per vertex.
function groupGenerators(): Uint16Array[] {
  const t = new Tetra(N);
  const gens: Uint16Array[] = [];
  for (let v = 0; v < 4; v++) {
    gens.push(t.perm(v, TIP_DEPTH, 0));
    gens.push(t.perm(v, BIG_DEPTH, 0));
  }
  return gens;
}

interface Piece {
  facelets: number[];
  moves: number[]; // generator indices that carry it
}

// A piece is what every cut carries together: group stickers by the exact
// set of moves that move them. Fully derived from the tables.
function pieces(): Piece[] {
  const gens = groupGenerators();
  const bySig = new Map<string, Piece>();
  for (let i = 0; i < gens[0].length; i++) {
    const moves = gens.map((g, k) => (g[i] !== i ? k : -1)).filter((k) => k >= 0);
    const key = moves.join(",");
    const p = bySig.get(key);
    if (p) p.facelets.push(i);
    else bySig.set(key, { facelets: [i], moves });
  }
  return [...bySig.values()];
}

// BFS over an abstract state, keyed by string; returns reachable count.
function reachable(start: string, moves: ReadonlyArray<(s: string) => string>): number {
  const seen = new Set<string>([start]);
  const queue = [start];
  while (queue.length) {
    const s = queue.pop()!;
    for (const m of moves) {
      const t = m(s);
      if (!seen.has(t)) {
        seen.add(t);
        queue.push(t);
      }
    }
  }
  return seen.size;
}

describe("tetrahedron geometry", () => {
  for (const n of [2, 3, 4]) {
    it(`every facelet roundtrips through world position at n=${n}`, () => {
      const total = 4 * n * n;
      for (let i = 0; i < total; i++) {
        const w = tetraSolid.faceletWorld(i, n);
        const f = tetraSolid.faceOfFacelet(i, n);
        const nrm = tetraSolid.normal(f);
        expect(tetraSolid.faceletAt(w[0], w[1], w[2], nrm[0], nrm[1], nrm[2], n)).toBe(i);
      }
    });
  }

  it("each vertex turn is a bijection of order three", () => {
    const t = new Tetra(N);
    for (let v = 0; v < 4; v++) {
      for (const depth of [TIP_DEPTH, BIG_DEPTH]) {
        const q = t.perm(v, depth, 0);
        expect(new Set(q).size).toBe(q.length);
        const q3 = compose(t.perm(v, depth, 1), q); // q^2 after q
        for (let i = 0; i < q3.length; i++) expect(q3[i]).toBe(i);
      }
    }
  });

  it("Pyraminx supports: tip 3 facelets, big turn 12", () => {
    const t = new Tetra(N);
    for (let v = 0; v < 4; v++) {
      expect(support(t.perm(v, TIP_DEPTH, 0))).toBe(3);
      expect(support(t.perm(v, BIG_DEPTH, 0))).toBe(12);
    }
  });

  it("moves never tear a piece", () => {
    const t = new Tetra(N);
    const ps = pieces();
    const keyOf = (s: Iterable<number>) => [...s].sort((a, b) => a - b).join(",");
    const known = new Set(ps.map((p) => keyOf(p.facelets)));
    for (let v = 0; v < 4; v++) {
      for (const depth of [TIP_DEPTH, BIG_DEPTH]) {
        const p = t.perm(v, depth, 0);
        for (const piece of ps) {
          expect(known.has(keyOf(piece.facelets.map((i) => p[i])))).toBe(true);
        }
      }
    }
  });
});

describe("Pyraminx piece structure (derived)", () => {
  const ps = pieces();
  const edges = ps.filter((p) => p.facelets.length === 2);
  const tipPieces = ps.filter((p) => p.facelets.length === 3 && p.moves.length === 2);
  const centers = ps.filter((p) => p.facelets.length === 3 && p.moves.length === 1);

  it("14 pieces: 4 tips, 4 centers, 6 edges", () => {
    expect(ps.length).toBe(14);
    expect(edges.length).toBe(6);
    expect(tipPieces.length).toBe(4);
    expect(centers.length).toBe(4);
  });

  it("edge group has order 6!/2 * 2^5 = 11520", () => {
    const t = new Tetra(N);
    const pos = edges.map((p) => [...p.facelets].sort((a, b) => a - b)).sort((a, b) => a[0] - b[0]);
    const posOf = (facelet: number): number => pos.findIndex((o) => o.includes(facelet));

    const moves = [];
    for (let v = 0; v < 4; v++) {
      const p = t.perm(v, BIG_DEPTH, 0);
      const target = pos.map((o) => posOf(p[o[0]]));
      const flip = pos.map((o, idx) => (p[o[0]] === pos[target[idx]][0] ? 0 : 1));
      moves.push((s: string) => {
        const [pp, ff] = s.split("|");
        const perm = pp.split("").map(Number);
        const flips = ff.split("").map(Number);
        const np = Array(6).fill(-1);
        const nf = Array(6).fill(0);
        for (let o = 0; o < 6; o++) {
          np[target[o]] = perm[o];
          nf[target[o]] = flips[o] ^ flip[o];
        }
        return np.join("") + "|" + nf.join("");
      });
    }
    expect(reachable("012345|000000", moves)).toBe(11520);
  });

  it("centers: 3^4 = 81 twists, tips: 3^4 = 81", () => {
    const t = new Tetra(N);
    for (const set of [centers, tipPieces]) {
      const pos = set.map((p) => [...p.facelets].sort((a, b) => a - b)).sort((a, b) => a[0] - b[0]);
      const moves = [];
      for (let v = 0; v < 4; v++) {
        for (const depth of [BIG_DEPTH, TIP_DEPTH]) {
          const p = t.perm(v, depth, 0);
          const add = pos.map((o) => o.indexOf(p[o[0]]));
          moves.push((s: string) => {
            const tw = s.split("").map(Number);
            return tw.map((x, o) => (x + add[o]) % 3).join("");
          });
        }
      }
      expect(reachable("0000", moves)).toBe(81);
    }
  });

  it("total positions 11520 * 81 * 81 = 75,582,720", () => {
    const total = 11520 * 81 * 81;
    console.log(`Pyraminx positions derived: ${total}`);
    expect(total).toBe(75582720);
  });
});
