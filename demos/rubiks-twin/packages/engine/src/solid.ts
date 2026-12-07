// The geometry a puzzle's move tables need.
//
// Everything downstream of a move table (perm composition, state application,
// piece extraction) is already shape-agnostic, so a new puzzle family only
// supplies a `Solid`: where its sticker sites are, which axes turn, and how a
// turn maps sites back to facelets.

import { FACE_NORMALS, MOVE_ROTATIONS } from "./core";

export type Vec3 = [number, number, number];
export type Mat3 = [Vec3, Vec3, Vec3];

export interface Solid {
  // Sticker faces (colors).
  faces: number;
  // Turn axes. Cube: one per face. Tetrahedron: one per vertex.
  moves: number;
  // Outward direction of a face, integer components (exact under rotation).
  normal(face: number): Vec3;
  // Total stickers at subdivision n.
  facelets(n: number): number;
  faceOfFacelet(index: number, n: number): number;
  // World site of a facelet, in the solid's own integer coordinates.
  faceletWorld(index: number, n: number): Vec3;
  // The facelet at a world site showing the given (rotated) face direction.
  faceletAt(x: number, y: number, z: number, nx: number, ny: number, nz: number, n: number): number;
  // Rotation a clockwise quarter (cube) or third (tetrahedron) turn applies.
  rotation(move: number): Mat3;
  // Layer of a world site from the moving shell: 0 turns at depth 1.
  layer(move: number, w: Vec3, n: number): number;
}

export function rotate(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}

// m^T . v: the inverse rotation, the direction a clockwise turn moves stickers.
export function rotateInverse(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2],
    m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2],
    m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2],
  ];
}

export const half = (n: number): number => (n - 1) / 2;

// The solved state of any solid: every sticker shows its face's color.
export function solvedState(solid: Solid, n: number): Uint8Array {
  const out = new Uint8Array(solid.facelets(n));
  for (let i = 0; i < out.length; i++) out[i] = solid.faceOfFacelet(i, n);
  return out;
}

// perm[p] = source facelet whose sticker lands at p after a clockwise quarter
// (or third) turn of the outermost `depth` layers around move axis `move`.
export function solidQuarterPerm(solid: Solid, n: number, move: number, depth: number): Uint16Array {
  const rot = solid.rotation(move);
  const total = solid.facelets(n);
  const perm = new Uint16Array(total);
  for (let p = 0; p < total; p++) {
    const w = solid.faceletWorld(p, n);
    if (solid.layer(move, w, n) >= depth) {
      perm[p] = p;
      continue;
    }
    const [x0, y0, z0] = rotateInverse(rot, w);
    const [nx, ny, nz] = rotateInverse(rot, solid.normal(solid.faceOfFacelet(p, n)));
    perm[p] = solid.faceletAt(x0, y0, z0, nx, ny, nz, n);
  }
  return perm;
}

// --- the cube ---------------------------------------------------------------

class CubeSolid implements Solid {
  readonly faces = 6;
  readonly moves = 6;

  normal(face: number): Vec3 {
    const n = FACE_NORMALS[face];
    return [n[0], n[1], n[2]];
  }

  facelets(n: number): number {
    return 6 * n * n;
  }

  faceOfFacelet(i: number, n: number): number {
    return (i / (n * n)) | 0;
  }

  // World position of a facelet's sticker site (same layout as core.ts).
  faceletWorld(i: number, n: number): Vec3 {
    const f = this.faceOfFacelet(i, n);
    const h = half(n);
    const r = (((i % (n * n)) / n) | 0) - h;
    const c = (i % n) - h;
    switch (f) {
      case 0: return [c, h, r];
      case 1: return [h, -r, -c];
      case 2: return [c, -r, h];
      case 3: return [c, -h, -r];
      case 4: return [-h, -r, c];
      default: return [-c, -r, -h];
    }
  }

  faceletAt(x: number, y: number, z: number, nx: number, ny: number, nz: number, n: number): number {
    const h = half(n);
    const nn = n * n;
    const idx = (v: number): number => v + h; // world coord -> 0..n-1
    if (ny === 1) return 0 * nn + idx(z) * n + idx(x);
    if (nx === 1) return 1 * nn + idx(-y) * n + idx(-z);
    if (nz === 1) return 2 * nn + idx(-y) * n + idx(x);
    if (ny === -1) return 3 * nn + idx(-z) * n + idx(x);
    if (nx === -1) return 4 * nn + idx(-y) * n + idx(z);
    return 5 * nn + idx(-y) * n + idx(-x);
  }

  rotation(move: number): Mat3 {
    const m = MOVE_ROTATIONS[move];
    return [
      [m[0][0], m[0][1], m[0][2]],
      [m[1][0], m[1][1], m[1][2]],
      [m[2][0], m[2][1], m[2][2]],
    ];
  }

  layer(move: number, w: Vec3, n: number): number {
    const normal = FACE_NORMALS[move];
    const axis = normal[0] !== 0 ? 0 : normal[1] !== 0 ? 1 : 2;
    return half(n) - normal[axis] * w[axis];
  }
}

export const cubeSolid: Solid = new CubeSolid();
