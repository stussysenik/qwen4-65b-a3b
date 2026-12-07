// tetra.ts -- tetrahedral solid: four triangular faces, vertex turns.
//
// Facelets are the n^2 unit triangles of each face, so n = 3 is the Pyraminx
// (nine triangles per face, 36 stickers). World coordinates are exact
// integers: three times a sticker's centroid, expressed as barycentric
// weights over the four vertices V0..V3, the even-sign corners of a cube.
// Face f is opposite vertex f; its outward normal is -V_f. A vertex turn is
// a third of a rotation about V_f, so a move is (vertex, depth, third).

import { compose } from "./nxn";
import { solidQuarterPerm, type Mat3, type Solid, type Vec3 } from "./solid";

export const TETRA_VERTICES: ReadonlyArray<Vec3> = [
  [1, 1, 1],
  [1, -1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
];

// Layer values are 4 * (lattice steps from the vertex) + 8: the tip is one
// sticker deep and the Pyraminx turn is one piece deeper (8, 16, 20).
export const TIP_DEPTH = 9;
export const BIG_DEPTH = 21;

export interface TetraPiece {
  facelets: number[];
  moves: number[]; // generator indices: 2v = tip v, 2v+1 = big v
}

// A piece is what every generator carries together: stickers grouped by the
// exact set of moves that move them. Derived, never declared.
export function tetraPieces(t: Tetra): TetraPiece[] {
  const gens: Uint16Array[] = [];
  for (let v = 0; v < 4; v++) {
    gens.push(t.perm(v, TIP_DEPTH, 0));
    gens.push(t.perm(v, BIG_DEPTH, 0));
  }
  const byKey = new Map<string, TetraPiece>();
  for (let i = 0; i < gens[0].length; i++) {
    const moves: number[] = [];
    gens.forEach((g, k) => {
      if (g[i] !== i) moves.push(k);
    });
    const key = moves.join(",");
    const piece = byKey.get(key);
    if (piece) piece.facelets.push(i);
    else byKey.set(key, { facelets: [i], moves });
  }
  for (const p of byKey.values()) p.facelets.sort((a, b) => a - b);
  return [...byKey.values()];
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function mulMat(a: Mat3, b: Mat3): Mat3 {
  const out: Mat3 = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) out[i][j] = a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j];
  }
  return out;
}

// 120 degrees about (1,1,1): x -> y -> z -> x.
const P: Mat3 = [
  [0, 0, 1],
  [1, 0, 0],
  [0, 1, 0],
];

// The 120-degree turn about V_v: conjugate P by the sign flip taking V0 to Vv.
function vertexRotation(v: number): Mat3 {
  const s = TETRA_VERTICES[v];
  const S: Mat3 = [
    [s[0], 0, 0],
    [0, s[1], 0],
    [0, 0, s[2]],
  ];
  return mulMat(mulMat(S, P), S);
}

const upCount = (n: number): number => (n * (n + 1)) / 2;
const upOffset = (a: number, n: number): number => a * n - (a * (a - 1)) / 2;
const downOffset = (a: number, n: number): number => a * (n - 1) - (a * (a - 1)) / 2;

// In-face vertices of face f, ascending.
function faceVertices(f: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < 4; k++) if (k !== f) out.push(k);
  return out;
}

// The triangular lattice cell of a facelet: row a, column b, up (r = 1) or
// down (r = 2) triangle, with c the remaining barycentric coordinate.
function faceletLattice(i: number, n: number): { f: number; r: number; a: number; b: number; c: number } {
  const f = (i / (n * n)) | 0;
  const k = i % (n * n);
  const ups = upCount(n);
  let a = 0;
  let b = 0;
  let r: number;
  if (k < ups) {
    r = 1;
    while (k >= upOffset(a + 1, n)) a++;
    b = k - upOffset(a, n);
  } else {
    r = 2;
    const kk = k - ups;
    while (kk >= downOffset(a + 1, n)) a++;
    b = kk - downOffset(a, n);
  }
  return { f, r, a, b, c: n - r - a - b };
}

// Euclidean position of a lattice point (p0, p1, p2) on face f: barycentric
// weights over the face's three vertices, which sum to n.
function latticePoint(f: number, p: readonly number[], n: number): Vec3 {
  const vs = faceVertices(f);
  const out: Vec3 = [0, 0, 0];
  for (let t = 0; t < 3; t++) {
    for (let d = 0; d < 3; d++) out[d] += (p[t] * TETRA_VERTICES[vs[t]][d]) / n;
  }
  return out;
}

// Corners of a facelet's sticker triangle in Euclidean units (tetrahedron of
// circumradius sqrt(3)), wound counter-clockwise seen from outside.
export function tetraFaceletCorners(i: number, n: number): Vec3[] {
  const { f, r, a, b, c } = faceletLattice(i, n);
  const cells =
    r === 1
      ? [
          [a + 1, b, c],
          [a, b + 1, c],
          [a, b, c + 1],
        ]
      : [
          [a + 1, b + 1, c],
          [a + 1, b, c + 1],
          [a, b + 1, c + 1],
        ];
  const pts = cells.map((p) => latticePoint(f, p, n));
  const nrm = tetraSolid.normal(f);
  const u: Vec3 = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]];
  const v: Vec3 = [pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2]];
  const cr: Vec3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  if (dot(cr, nrm) < 0) [pts[1], pts[2]] = [pts[2], pts[1]];
  return pts;
}

class TetraSolid implements Solid {
  readonly faces = 4;
  readonly moves = 4;

  normal(face: number): Vec3 {
    const v = TETRA_VERTICES[face];
    return [-v[0], -v[1], -v[2]];
  }

  facelets(n: number): number {
    return 4 * n * n;
  }

  faceOfFacelet(i: number, n: number): number {
    return (i / (n * n)) | 0;
  }

  faceletWorld(i: number, n: number): Vec3 {
    const { f, r, a, b, c } = faceletLattice(i, n);
    const vs = faceVertices(f);
    const weights = [3 * a + r, 3 * b + r, 3 * c + r];
    const w: Vec3 = [0, 0, 0];
    for (let t = 0; t < 3; t++) {
      const v = TETRA_VERTICES[vs[t]];
      w[0] += weights[t] * v[0];
      w[1] += weights[t] * v[1];
      w[2] += weights[t] * v[2];
    }
    return w;
  }

  faceletAt(x: number, y: number, z: number, nx: number, ny: number, nz: number, n: number): number {
    const w: Vec3 = [x, y, z];
    let f = -1;
    for (let k = 0; k < 4; k++) {
      const v = TETRA_VERTICES[k];
      if (-v[0] === nx && -v[1] === ny && -v[2] === nz) {
        f = k;
        break;
      }
    }
    if (f < 0) throw new Error("bad tetra normal");
    const vs = faceVertices(f);
    // w = sum weights[k] * V[k] over all four, so V. w = 4 weight - 3n.
    const weights = vs.map((v) => (dot(TETRA_VERTICES[v], w) + 3 * n) / 4);
    const r = ((weights[0] % 3) + 3) % 3;
    const a = (weights[0] - r) / 3;
    const b = (weights[1] - r) / 3;
    const ups = upCount(n);
    const off = r === 1 ? upOffset(a, n) + b : ups + downOffset(a, n) + b;
    return f * n * n + off;
  }

  rotation(move: number): Mat3 {
    return vertexRotation(move);
  }

  layer(move: number, w: Vec3, n: number): number {
    // Projection onto V_move: 9n at the vertex, -3n on the opposite face.
    return 9 * n - dot(TETRA_VERTICES[move], w);
  }
}

export const tetraSolid: Solid = new TetraSolid();

export function createTetra(n: number): Uint8Array {
  const out = new Uint8Array(4 * n * n);
  for (let i = 0; i < out.length; i++) out[i] = tetraSolid.faceOfFacelet(i, n);
  return out;
}

export interface TetraMove {
  vertex: number;
  depth: number; // TIP_DEPTH or BIG_DEPTH
  turn: number; // 0 = one third, 1 = two thirds
}

export class Tetra {
  readonly n: number;
  private readonly perms = new Map<string, Uint16Array>();

  constructor(n: number) {
    if (n < 2) throw new Error("tetra size must be >= 2");
    this.n = n;
  }

  perm(vertex: number, depth: number, turn: number): Uint16Array {
    const key = `${vertex}:${depth}:${turn}`;
    const cached = this.perms.get(key);
    if (cached) return cached;
    const q = solidQuarterPerm(tetraSolid, this.n, vertex, depth);
    const p = turn === 1 ? compose(q, q) : q;
    this.perms.set(key, p);
    return p;
  }

  apply(state: Uint8Array, m: TetraMove): Uint8Array {
    const perm = this.perm(m.vertex, m.depth, m.turn);
    const out = new Uint8Array(state.length);
    for (let i = 0; i < state.length; i++) out[i] = state[perm[i]];
    return out;
  }

  applyAll(state: Uint8Array, moves: readonly TetraMove[]): Uint8Array {
    let s = state;
    for (const m of moves) s = this.apply(s, m);
    return s;
  }

  invert(m: TetraMove): TetraMove {
    return { vertex: m.vertex, depth: m.depth, turn: m.turn === 0 ? 1 : 0 };
  }

  // Solved = every face uniform (a whole-puzzle rotation may permute colors).
  isSolved(state: Uint8Array): boolean {
    const nn = this.n * this.n;
    for (let f = 0; f < 4; f++) {
      const c = state[f * nn];
      for (let k = 1; k < nn; k++) if (state[f * nn + k] !== c) return false;
    }
    return true;
  }
}
