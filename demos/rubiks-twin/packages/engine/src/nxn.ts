// Generic NxN facelet engine.
//
// Same conventions as core.ts, generalized from 3x3 to any size: faces
// U R F D L B = colors 0..5, each face an n x n grid row-major as viewed from
// outside. A facelet at row r, col c of face f sits on the cubie at
//   coord(r) = r - (n-1)/2  along one axis, coord(c) along another,
//   and +-(n-1)/2 along the face normal,
// so n = 3 reproduces core.ts exactly (cross-validated in nxn.test.ts).
//
// A move turns `depth` outer layers of one face ("R", "Rw", "3Rw") by a
// quarter, half or three-quarter turn, derived from the same rotation
// matrices the 3D scene uses.

import { FACE_NAMES, FACE_NORMALS, MOVE_ROTATIONS } from "./core";

export const U = 0, R = 1, F = 2, D = 3, L = 4, B = 5;

export type StateN = Uint8Array;

export interface Move {
  face: number;
  depth: number; // outer layers turned, 1..n-1
  turn: number; // 0 = cw, 1 = double, 2 = ccw (viewed from the face)
}

export function moveNameN(m: Move): string {
  const base = m.depth === 1 ? FACE_NAMES[m.face] : m.depth === 2 ? `${FACE_NAMES[m.face]}w` : `${m.depth}${FACE_NAMES[m.face]}w`;
  return base + (m.turn === 1 ? "2" : m.turn === 2 ? "'" : "");
}

export function createCube(n: number): StateN {
  const s = new Uint8Array(6 * n * n);
  for (let f = 0; f < 6; f++) for (let k = 0; k < n * n; k++) s[f * n * n + k] = f;
  return s;
}

export function faceOfFacelet(i: number, n: number): number {
  return (i / (n * n)) | 0;
}

const half = (n: number): number => (n - 1) / 2;
const idx = (v: number, n: number): number => v + half(n); // world coord -> 0..n-1

// World position of a facelet's sticker site (same layout as core.ts).
export function faceletWorld(i: number, n: number): [number, number, number] {
  const f = faceOfFacelet(i, n);
  const h = half(n);
  const r = (((i % (n * n)) / n) | 0) - h;
  const c = (i % n) - h;
  switch (f) {
    case U: return [c, h, r];
    case R: return [h, -r, -c];
    case F: return [c, -r, h];
    case D: return [c, -h, -r];
    case L: return [-h, -r, c];
    default: return [-c, -r, -h];
  }
}

export function faceletAt(x: number, y: number, z: number, nx: number, ny: number, nz: number, n: number): number {
  const h = half(n);
  const nn = n * n;
  if (ny === 1) return U * nn + idx(z, n) * n + idx(x, n);
  if (nx === 1) return R * nn + idx(-y, n) * n + idx(-z, n);
  if (nz === 1) return F * nn + idx(-y, n) * n + idx(x, n);
  if (ny === -1) return D * nn + idx(-z, n) * n + idx(x, n);
  if (nx === -1) return L * nn + idx(-y, n) * n + idx(z, n);
  return B * nn + idx(-y, n) * n + idx(-x, n);
}

// A facelet permutation: 16-bit because 6n^2 exceeds 255 at n >= 7.
export type Perm = Uint16Array;

// perm[p] = source facelet whose sticker lands at p after a clockwise quarter
// turn of the outermost `depth` layers of `face`.
export function quarterPerm(n: number, face: number, depth: number): Perm {
  const rot = MOVE_ROTATIONS[face];
  const normal = FACE_NORMALS[face];
  const axis = normal[0] !== 0 ? 0 : normal[1] !== 0 ? 1 : 2;
  const h = half(n);
  const total = 6 * n * n;
  const perm: Perm = new Uint16Array(total);
  for (let p = 0; p < total; p++) {
    const w = faceletWorld(p, n);
    const d = h - normal[axis] * w[axis]; // 0 = outermost layer
    if (d >= depth) {
      perm[p] = p;
      continue;
    }
    // Inverse rotation m^T . v (same direction core.ts uses for cw turns).
    const x0 = rot[0][0] * w[0] + rot[1][0] * w[1] + rot[2][0] * w[2];
    const y0 = rot[0][1] * w[0] + rot[1][1] * w[1] + rot[2][1] * w[2];
    const z0 = rot[0][2] * w[0] + rot[1][2] * w[1] + rot[2][2] * w[2];
    const nw = FACE_NORMALS[faceOfFacelet(p, n)];
    const nx = rot[0][0] * nw[0] + rot[1][0] * nw[1] + rot[2][0] * nw[2];
    const ny = rot[0][1] * nw[0] + rot[1][1] * nw[1] + rot[2][1] * nw[2];
    const nz = rot[0][2] * nw[0] + rot[1][2] * nw[1] + rot[2][2] * nw[2];
    perm[p] = faceletAt(x0, y0, z0, nx, ny, nz, n);
  }
  return perm;
}

export function compose(a: Perm, b: Perm): Perm {
  // a after b: out[p] = a[b[p]]
  const out: Perm = new Uint16Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = a[b[i]];
  return out;
}

export class Cube {
  readonly n: number;
  readonly perms: Map<string, Perm> = new Map();

  constructor(n: number) {
    if (n < 2) throw new Error("cube size must be >= 2");
    this.n = n;
  }

  private key(face: number, depth: number, turn: number): string {
    return `${face}:${depth}:${turn}`;
  }

  perm(face: number, depth: number, turn: number): Perm {
    const k = this.key(face, depth, turn);
    const cached = this.perms.get(k);
    if (cached) return cached;
    const q = quarterPerm(this.n, face, depth);
    let p = q;
    if (turn === 1) p = compose(q, q);
    else if (turn === 2) p = compose(q, compose(q, q));
    this.perms.set(k, p);
    return p;
  }

  apply(state: StateN, m: Move): StateN {
    const perm = this.perm(m.face, m.depth, m.turn);
    const out = new Uint8Array(state.length);
    for (let i = 0; i < state.length; i++) out[i] = state[perm[i]];
    return out;
  }

  applyAll(state: StateN, moves: readonly Move[]): StateN {
    let s = state;
    for (const m of moves) s = this.apply(s, m);
    return s;
  }

  invert(m: Move): Move {
    return { face: m.face, depth: m.depth, turn: m.turn === 1 ? 1 : 2 - m.turn };
  }

  isSolved(state: StateN): boolean {
    const nn = this.n * this.n;
    for (let f = 0; f < 6; f++) for (let k = 0; k < nn; k++) if (state[f * nn + k] !== f) return false;
    return true;
  }
}

// --- piece geometry (any n) -------------------------------------------------

export interface PiecePosN {
  name: string;
  coords: [number, number, number];
  normals: Array<[number, number, number]>;
  facelets: number[];
}

function buildPieces(n: number, corner: boolean): PiecePosN[] {
  const h = half(n);
  const out: PiecePosN[] = [];
  const vals = [-h, 0, h];
  for (const x of vals) for (const y of vals) for (const z of vals) {
    const nonZero = [x, y, z].filter((v) => v !== 0).length;
    if (nonZero !== (corner ? 3 : 2)) continue;
    const axes: Array<[number, number, number]> = [];
    if (x !== 0) axes.push([x, 0, 0]);
    if (y !== 0) axes.push([0, y, 0]);
    if (z !== 0) axes.push([0, 0, z]);
    if (axes.length !== (corner ? 3 : 2)) continue;
    const faces = axes
      .map(([ax, ay, az]) => (ax !== 0 ? (ax > 0 ? R : L) : ay !== 0 ? (ay > 0 ? U : D) : az > 0 ? F : B))
      .sort((a, b) => a - b);
    const normals = faces.map((f) => FACE_NORMALS[f].slice() as [number, number, number]);
    const facelets = faces.map((f, k) => faceletAt(x, y, z, normals[k][0], normals[k][1], normals[k][2], n));
    out.push({ name: faces.map((f) => FACE_NAMES[f]).join(""), coords: [x, y, z], normals, facelets });
  }
  return out;
}

export function cornerPositions(n: number): PiecePosN[] {
  return buildPieces(n, true);
}

// Every edge piece, including wings: n-2 per edge line. n=3 gives the 12
// classic edge positions.
export function edgePositions(n: number): PiecePosN[] {
  if (n < 3) return [];
  const h = half(n);
  const out: PiecePosN[] = [];
  for (let a = 0; a < 3; a++) {
    for (let b = a + 1; b < 3; b++) {
      const c = 3 - a - b;
      for (const sa of [1, -1]) {
        for (const sb of [1, -1]) {
          const faces = [a, b].map((axis, k) => {
            const sign = k === 0 ? sa : sb;
            return axis === 0 ? (sign > 0 ? R : L) : axis === 1 ? (sign > 0 ? U : D) : sign > 0 ? F : B;
          }).sort((u, v) => u - v);
          for (let v = -h + 1; v <= h - 1; v++) {
            const coords: [number, number, number] = [0, 0, 0];
            coords[a] = sa * h;
            coords[b] = sb * h;
            coords[c] = v;
            const normals = faces.map((f) => FACE_NORMALS[f].slice() as [number, number, number]);
            const facelets = faces.map((f, k) => faceletAt(coords[0], coords[1], coords[2], normals[k][0], normals[k][1], normals[k][2], n));
            out.push({ name: faces.map((f) => FACE_NAMES[f]).join(""), coords, normals, facelets });
          }
        }
      }
    }
  }
  return out;
}

export function centerPositions(n: number): PiecePosN[] {
  const h = half(n);
  const inner: number[] = [];
  for (let v = -h + 1; v <= h - 1; v++) inner.push(v);
  const out: PiecePosN[] = [];
  for (let axis = 0; axis < 3; axis++) {
    for (const sign of [1, -1]) {
      const face = axis === 0 ? (sign > 0 ? R : L) : axis === 1 ? (sign > 0 ? U : D) : sign > 0 ? F : B;
      const normal = FACE_NORMALS[face];
      for (const u of inner) {
        for (const w of inner) {
          const c: [number, number, number] = [0, 0, 0];
          c[axis] = sign * h;
          c[(axis + 1) % 3] = u;
          c[(axis + 2) % 3] = w;
          out.push({
            name: FACE_NAMES[face],
            coords: c,
            normals: [normal.slice() as [number, number, number]],
            facelets: [faceletAt(c[0], c[1], c[2], normal[0], normal[1], normal[2], n)],
          });
        }
      }
    }
  }
  return out;
}

export function isUDColor(c: number): boolean {
  return c === U || c === D;
}

// The corner's three facelets in the order seen from outside the cube: the
// cyclic order a twist is measured against, same for every convex corner.
export function cornerCycle(p: PiecePosN): number[] {
  const [n0, n1, n2] = p.normals;
  const d: [number, number, number] = [n0[0] + n1[0] + n2[0], n0[1] + n1[1] + n2[1], n0[2] + n1[2] + n2[2]];
  const crossDot = (a: number, b: number): number => {
    const na = p.normals[a], nb = p.normals[b];
    return (
      (na[1] * nb[2] - na[2] * nb[1]) * d[0] +
      (na[2] * nb[0] - na[0] * nb[2]) * d[1] +
      (na[0] * nb[1] - na[1] * nb[0]) * d[2]
    );
  };
  return crossDot(0, 1) > 0 ? [0, 1, 2] : [0, 2, 1];
}

// Same geometric Z3 cocycle as core.ts, invariant to facelet order.
export function cornerOrientationN(state: StateN, p: PiecePosN): number {
  const cyc = cornerCycle(p);
  let udFacelet = -1, udSticker = -1;
  for (let c = 0; c < 3; c++) {
    const fi = cyc[c];
    if (p.normals[fi][1] !== 0) udFacelet = c;
    if (isUDColor(state[p.facelets[fi]])) udSticker = c;
  }
  if (udSticker < 0) throw new Error("corner without U/D color - invalid state");
  return (udFacelet - udSticker + 3) % 3;
}

export function findCornerN(state: StateN, n: number, colors: readonly number[]): { pos: PiecePosN; orient: number } | null {
  const want = [...colors].sort((a, b) => a - b);
  for (const p of cornerPositions(n)) {
    const set = p.facelets.map((fl) => state[fl]).sort((a, b) => a - b);
    if (set[0] === want[0] && set[1] === want[1] && set[2] === want[2]) {
      return { pos: p, orient: cornerOrientationN(state, p) };
    }
  }
  return null;
}
