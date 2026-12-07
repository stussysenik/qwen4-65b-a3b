// @rubiks/engine core — facelet cube model.
//
// Convention: faces U R F D L B are also colors 0..5 (western scheme:
// U white, D yellow, F green, B blue, R red, L orange). State = 54 facelets,
// each face a 3x3 grid row-major as viewed from outside that face.
// Moves are Singmaster clockwise viewed from the face itself.
//
// The 18 move permutations are DERIVED at module load from cubie geometry
// (rotation matrices below), so the tables cannot drift from the geometry the
// 3D scene uses. World axes: x right, y up, z toward the viewer (F side).

export const U = 0;
export const R = 1;
export const F = 2;
export const D = 3;
export const L = 4;
export const B = 5;

export type State = Uint8Array; // 54 facelets, values 0..5

export const FACE_NAMES = ["U", "R", "F", "D", "L", "B"] as const;

export const FACE_NORMALS: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1, 0],
  [1, 0, 0],
  [0, 0, 1],
  [0, -1, 0],
  [-1, 0, 0],
  [0, 0, -1],
];

export function faceOfFacelet(i: number): number {
  return (i / 9) | 0;
}

// World position of a facelet's sticker site, given the face layout above.
// U: rows back->front. R: left col = F side. F: standard. D: rows front->back
// (unfolded-below-F convention). L: right col = F side. B: right col = -x.
export function faceletWorld(i: number): [number, number, number] {
  const f = faceOfFacelet(i);
  const r = (((i % 9) / 3) | 0) - 1; // -1..1
  const c = (i % 3) - 1; // -1..1
  switch (f) {
    case U: return [c, 1, r];
    case R: return [1, -r, -c];
    case F: return [c, -r, 1];
    case D: return [c, -1, -r];
    case L: return [-1, -r, c];
    default: return [-c, -r, -1]; // B: viewed from behind, left col = +x
  }
}

// Facelet index at world site (x,y,z) whose sticker faces (nx,ny,nz).
export function faceletAt(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
  if (ny === 1) return U * 9 + (z + 1) * 3 + (x + 1); // U
  if (nx === 1) return R * 9 + (1 - y) * 3 + (1 - z); // R
  if (nz === 1) return F * 9 + (1 - y) * 3 + (x + 1); // F
  if (ny === -1) return D * 9 + (1 - z) * 3 + (x + 1); // D
  if (nx === -1) return L * 9 + (1 - y) * 3 + (z + 1); // L
  return B * 9 + (1 - y) * 3 + (1 - x); // B
}

export const SOLVED: State = (() => {
  const s = new Uint8Array(54);
  for (let f = 0; f < 6; f++) for (let k = 0; k < 9; k++) s[f * 9 + k] = f;
  return s;
})();

// Clockwise rotation matrices per face (row = output axis).
// U: (x,y,z)->(-z,y,x)   D: (x,y,z)->(z,y,-x)
// R: (x,y,z)->(x,z,-y)   L: (x,y,z)->(x,-z,y)
// F: (x,y,z)->(y,-x,z)   B: (x,y,z)->(-y,x,z)
export const MOVE_ROTATIONS: ReadonlyArray<ReadonlyArray<readonly [number, number, number]>> = [
  [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
  [[1, 0, 0], [0, 0, 1], [0, -1, 0]],
  [[0, 1, 0], [-1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [0, 1, 0], [-1, 0, 0]],
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
];

function mulT(m: ReadonlyArray<readonly [number, number, number]>, v: readonly [number, number, number]): [number, number, number] {
  // m^T · v  (inverse rotation applied to a vector)
  return [
    m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2],
    m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2],
    m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2],
  ];
}

// perm[p] = source facelet whose color lands at p after the move.
// A face turn rotates ONLY its own layer; the layer is the set of facelets
// whose sticker site sits on the plane the face normal points at, so the axis
// and value are read off the normal and cannot drift from the geometry.
function buildPerm(face: number): Uint8Array {
  const m = MOVE_ROTATIONS[face];
  const normal = FACE_NORMALS[face];
  const axis = normal[0] !== 0 ? 0 : normal[1] !== 0 ? 1 : 2;
  const layerVal = normal[axis];
  const perm = new Uint8Array(54);
  for (let p = 0; p < 54; p++) {
    const [x, y, z] = faceletWorld(p);
    if ([x, y, z][axis] !== layerVal) {
      perm[p] = p; // outside the turning layer: fixed
      continue;
    }
    const n = FACE_NORMALS[faceOfFacelet(p)];
    const [x0, y0, z0] = mulT(m, [x, y, z]);
    const [nx0, ny0, nz0] = mulT(m, [n[0], n[1], n[2]]);
    perm[p] = faceletAt(x0, y0, z0, nx0, ny0, nz0);
  }
  return perm;
}

// Move codes: face*3 + turn, turn 0=cw 1=double 2=ccw.
export type MoveCode = number;

export const PERMS: ReadonlyArray<Uint8Array> = (() => {
  const out: Uint8Array[] = [];
  for (let f = 0; f < 6; f++) {
    const p1 = buildPerm(f);
    const p2 = new Uint8Array(54);
    const p3 = new Uint8Array(54);
    for (let i = 0; i < 54; i++) {
      p2[i] = p1[p1[i]];
      p3[i] = p1[p2[i]];
    }
    out.push(p1, p2, p3);
  }
  return out;
})();

export function applyMove(state: State, code: MoveCode): State {
  const perm = PERMS[code];
  const out = new Uint8Array(54);
  for (let p = 0; p < 54; p++) out[p] = state[perm[p]];
  return out;
}

export function applyMoves(state: State, codes: ReadonlyArray<MoveCode>): State {
  let s = state;
  for (const c of codes) s = applyMove(s, c);
  return s;
}

export function moveName(code: MoveCode): string {
  const face = FACE_NAMES[(code / 3) | 0];
  const turn = code % 3;
  return turn === 0 ? face : turn === 1 ? face + "2" : face + "'";
}

export function parseMove(name: string): MoveCode {
  const face = FACE_NAMES.indexOf(name[0] as (typeof FACE_NAMES)[number]);
  if (face < 0) throw new Error(`bad move: ${name}`);
  const turn = name[1] === "2" ? 1 : name[1] === "'" ? 2 : 0;
  return face * 3 + turn;
}

export function parseMoves(names: ReadonlyArray<string>): MoveCode[] {
  return names.map(parseMove);
}

export function invertMove(code: MoveCode): MoveCode {
  const face = (code / 3) | 0;
  const turn = code % 3;
  return face * 3 + (turn === 0 ? 2 : turn === 2 ? 0 : 1);
}

export function invertMoves(codes: ReadonlyArray<MoveCode>): MoveCode[] {
  return codes.map(invertMove).reverse();
}

export function isSolved(state: State): boolean {
  for (let i = 0; i < 54; i++) if (state[i] !== SOLVED[i]) return false;
  return true;
}

// Deterministic RNG for reproducible scrambles/tests.
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function scrambleCodes(n = 25, rng: () => number = Math.random): MoveCode[] {
  const out: MoveCode[] = [];
  let prevFace = -1;
  while (out.length < n) {
    const face = (rng() * 6) | 0;
    if (face === prevFace) continue; // no same-face repeats
    prevFace = face;
    out.push(face * 3 + ((rng() * 3) | 0));
  }
  return out;
}

export function scramble(n = 25, rng: () => number = Math.random): string[] {
  return scrambleCodes(n, rng).map(moveName);
}

// --- piece geometry (positions are world coords; facelets/normals resolved) ---

export interface CornerPos { name: string; facelets: [number, number, number]; normals: [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]]; }
export interface EdgePos { name: string; facelets: [number, number]; normals: [readonly [number, number, number], readonly [number, number, number]]; udAxis: boolean; udNormalIndex: number; }

function faceIndexOfNormal(n: readonly [number, number, number]): number {
  for (let f = 0; f < 6; f++) {
    const fn = FACE_NORMALS[f];
    if (fn[0] === n[0] && fn[1] === n[1] && fn[2] === n[2]) return f;
  }
  throw new Error("bad normal");
}

const CORNER_COORDS: ReadonlyArray<readonly [string, number, number, number]> = [
  ["URF", 1, 1, 1], ["UFL", -1, 1, 1], ["ULB", -1, 1, -1], ["UBR", 1, 1, -1],
  ["DFR", 1, -1, 1], ["DFL", -1, -1, 1], ["DBL", -1, -1, -1], ["DBR", 1, -1, -1],
];

const EDGE_COORDS: ReadonlyArray<readonly [string, number, number, number]> = [
  ["UF", 0, 1, 1], ["UR", 1, 1, 0], ["UB", 0, 1, -1], ["UL", -1, 1, 0],
  ["FR", 1, 0, 1], ["FL", -1, 0, 1], ["BL", -1, 0, -1], ["BR", 1, 0, -1],
  ["DF", 0, -1, 1], ["DR", 1, -1, 0], ["DB", 0, -1, -1], ["DL", -1, -1, 0],
];

export const CORNER_POSITIONS: CornerPos[] = CORNER_COORDS.map(([name, x, y, z]) => {
  const axes: Array<readonly [number, number, number]> = [];
  if (x !== 0) axes.push([x, 0, 0]);
  if (y !== 0) axes.push([0, y, 0]);
  if (z !== 0) axes.push([0, 0, z]);
  const faces = axes.map(faceIndexOfNormal).sort((a, b) => a - b);
  const normals = faces.map((f) => FACE_NORMALS[f]) as CornerPos["normals"];
  const facelets = faces.map((f, k) => faceletAt(x, y, z, normals[k][0], normals[k][1], normals[k][2])) as CornerPos["facelets"];
  return { name, facelets, normals };
});

export const EDGE_POSITIONS: EdgePos[] = EDGE_COORDS.map(([name, x, y, z]) => {
  const axes: Array<readonly [number, number, number]> = [];
  if (x !== 0) axes.push([x, 0, 0]);
  if (y !== 0) axes.push([0, y, 0]);
  if (z !== 0) axes.push([0, 0, z]);
  const faces = axes.map(faceIndexOfNormal).sort((a, b) => a - b);
  const normals = faces.map((f) => FACE_NORMALS[f]) as EdgePos["normals"];
  const facelets = faces.map((f, k) => faceletAt(x, y, z, normals[k][0], normals[k][1], normals[k][2])) as EdgePos["facelets"];
  const udAxis = normals.some((n) => n[1] !== 0);
  const udNormalIndex = udAxis ? normals.findIndex((n) => n[1] !== 0) : -1;
  return { name, facelets, normals, udAxis, udNormalIndex };
});

export function isUDColor(c: number): boolean {
  return c === U || c === D;
}

// Corner orientation: a cocycle in Z3. Order the position's three facelets
// counter-clockwise seen from outside the corner (right-hand rule about the
// outward diagonal), then orientation = the number of +120° twists that bring
// the piece's U/D sticker to the U/D facelet. A move rotates the piece
// rigidly in the same global frame, so twists add mod 3 under moves
// (proven empirically by test/debug.test.ts).
export function cornerOrientation(state: State, corner: CornerPos): number {
  const [n0, n1, n2] = corner.normals;
  const d: readonly [number, number, number] = [
    n0[0] + n1[0] + n2[0],
    n0[1] + n1[1] + n2[1],
    n0[2] + n1[2] + n2[2],
  ];
  const crossDot = (a: number, b: number): number => {
    const na = corner.normals[a];
    const nb = corner.normals[b];
    return (
      (na[1] * nb[2] - na[2] * nb[1]) * d[0] +
      (na[2] * nb[0] - na[0] * nb[2]) * d[1] +
      (na[0] * nb[1] - na[1] * nb[0]) * d[2]
    );
  };
  const cyc = crossDot(0, 1) > 0 ? [0, 1, 2] : [0, 2, 1];
  let udFacelet = -1;
  let udSticker = -1;
  for (let c = 0; c < 3; c++) {
    const fi = cyc[c];
    if (corner.normals[fi][1] !== 0) udFacelet = c;
    if (isUDColor(state[corner.facelets[fi]])) udSticker = c;
  }
  if (udSticker < 0) throw new Error("corner without U/D color — invalid state");
  return (udFacelet - udSticker + 3) % 3;
}

// Edge orientation. 0 = the piece's smaller color sits on facelets[0], i.e.
// the sticker order matches the order at the piece's home position. That is
// the cocycle definition: a move maps a position's two facelets onto another
// position's two facelets, preserving or swapping them, so the orientation
// delta depends only on (move, position) and XORs cleanly. "UD sticker on UD
// face" agrees with this at U/D positions; a mixed convention does not
// compose (proven by test/pieces.test.ts).
export function edgeOrientation(state: State, edge: EdgePos): number {
  return state[edge.facelets[0]] < state[edge.facelets[1]] ? 0 : 1;
}