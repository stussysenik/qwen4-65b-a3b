// @rubiks/engine solver — layer-by-layer, phase-structured.
//
// Math used (and why): the cube is a permutation group acting on 20 cubies.
// The move tables in core.ts are SO(3) rotation matrices restricted to a
// layer, so every phase here is a search over a quotient of that group:
//   - F2L      solves sub-permutations with bounded search over the few
//              cubies the phase touches.
//   - Last layer  BFS over tiny quotient state spaces (orientation vectors,
//              coset reps) whose generators are read off the real move tables
//              at runtime, so the solver can never drift from the cube.
// Geometric algebra / category theory were considered and rejected: the group
// action is already flat and explicit, heavier formalism adds no leverage.

import {
  type State, type MoveCode, U, R, F, D, L, B,
  SOLVED, applyMove, applyMoves, isSolved, FACE_NAMES, FACE_NORMALS, invertMove,
  EDGE_POSITIONS, CORNER_POSITIONS, cornerOrientation, edgeOrientation,
  type EdgePos, type CornerPos,
} from "./core";

// --- position lookups -------------------------------------------------------

export const EDGE_BY_NAME: Record<string, EdgePos> = Object.fromEntries(
  EDGE_POSITIONS.map((e) => [e.name, e]),
);
export const CORNER_BY_NAME: Record<string, CornerPos> = Object.fromEntries(
  CORNER_POSITIONS.map((c) => [c.name, c]),
);
export const edgePos = (name: string): EdgePos => EDGE_BY_NAME[name];
export const cornerPos = (name: string): CornerPos => CORNER_BY_NAME[name];

const EDGE_INDEX: Record<string, number> = Object.fromEntries(
  EDGE_POSITIONS.map((e, i) => [e.name, i]),
);

// --- piece identification ---------------------------------------------------

export interface PieceLoc { pos: EdgePos; orient: number; }

export function findEdge(state: State, a: number, b: number): PieceLoc | null {
  for (const e of EDGE_POSITIONS) {
    const c0 = state[e.facelets[0]];
    const c1 = state[e.facelets[1]];
    if ((c0 === a && c1 === b) || (c0 === b && c1 === a)) {
      return { pos: e, orient: edgeOrientation(state, e) };
    }
  }
  return null;
}

export function findCorner(state: State, a: number, b: number, c: number): { pos: CornerPos; orient: number } | null {
  const want = [a, b, c].sort((x, y) => x - y);
  for (const p of CORNER_POSITIONS) {
    const set = [state[p.facelets[0]], state[p.facelets[1]], state[p.facelets[2]]].sort((x, y) => x - y);
    if (set[0] === want[0] && set[1] === want[1] && set[2] === want[2]) {
      return { pos: p, orient: cornerOrientation(state, p) };
    }
  }
  return null;
}

// --- exact piece-transition tables, derived from the real move perms ------
//
// A move acts on a piece as (destination position, orientation delta): edges
// flip XOR, corners twist add mod 3. Derived once from PERMS + geometry, so
// solver searches can never drift from the cube the 3D scene renders.

const CORNER_INDEX: Record<string, number> = Object.fromEntries(
  CORNER_POSITIONS.map((c, i) => [c.name, i]),
);

interface PieceMove { dest: Uint8Array; delta: Uint8Array; }

const EDGE_MOVES: PieceMove[] = [];
const CORNER_MOVES: PieceMove[] = [];

for (let m = 0; m < 18; m++) {
  const ns = applyMove(SOLVED, m);
  const ed = new Uint8Array(12);
  const ef = new Uint8Array(12);
  EDGE_POSITIONS.forEach((e, i) => {
    const loc = findEdge(ns, SOLVED[e.facelets[0]], SOLVED[e.facelets[1]])!;
    ed[i] = EDGE_INDEX[loc.pos.name];
    ef[i] = loc.orient;
  });
  EDGE_MOVES.push({ dest: ed, delta: ef });
  const cd = new Uint8Array(8);
  const ct = new Uint8Array(8);
  CORNER_POSITIONS.forEach((c, i) => {
    const loc = findCorner(ns, SOLVED[c.facelets[0]], SOLVED[c.facelets[1]], SOLVED[c.facelets[2]])!;
    cd[i] = CORNER_INDEX[loc.pos.name];
    ct[i] = loc.orient;
  });
  CORNER_MOVES.push({ dest: cd, delta: ct });
}

// --- piece-state search -----------------------------------------------------
//
// A search state is a packed base-32 number, 5 bits per tracked piece:
// edge = pos*2 + orient (position 0..11, orient 0..1), corner = pos*4 +
// orient (position 0..7, orient 0..2). 10 pieces fit exactly in 50 bits, so
// the key is an exact double and dedup needs no strings.

export interface TrackedPiece { kind: "edge" | "corner"; colors: number[]; }

function readTracked(s: State, t: TrackedPiece): { pos: number; ori: number } {
  if (t.kind === "edge") {
    const loc = findEdge(s, t.colors[0], t.colors[1])!;
    return { pos: EDGE_INDEX[loc.pos.name], ori: loc.orient };
  }
  const loc = findCorner(s, t.colors[0], t.colors[1], t.colors[2])!;
  return { pos: CORNER_INDEX[loc.pos.name], ori: loc.orient };
}

export function keyOf(s: State, tracked: readonly TrackedPiece[]): number {
  let k = 0;
  let mul = 1;
  for (let i = 0; i < tracked.length; i++) {
    const r = readTracked(s, tracked[i]);
    k += (tracked[i].kind === "edge" ? r.pos * 2 + r.ori : r.pos * 4 + r.ori) * mul;
    mul *= 32;
  }
  return k;
}

export function moveKey(key: number, kinds: Uint8Array, m: MoveCode): number {
  let out = 0;
  let mul = 1;
  for (let i = 0; i < kinds.length; i++) {
    const v = key % 32;
    key = (key - v) / 32;
    let nv: number;
    if (kinds[i] === 0) {
      const p = v >> 1;
      const pm = EDGE_MOVES[m];
      nv = (pm.dest[p] << 1) | ((v & 1) ^ pm.delta[p]);
    } else {
      const p = v >> 2;
      const pm = CORNER_MOVES[m];
      nv = (pm.dest[p] << 2) | (((v & 3) + pm.delta[p]) % 3);
    }
    out += nv * mul;
    mul *= 32;
  }
  return out;
}

// --- Phase 1: D cross -------------------------------------------------------
//
// The cross macro space is small (~190k reachable states), so one BFS from
// SOLVED builds an exact distance table and every later solve is a greedy
// walk over it. The key is the exact 4-edge state: an exact lumping.

const CROSS_TRACKED: TrackedPiece[] = [
  { kind: "edge", colors: [D, F] },
  { kind: "edge", colors: [D, R] },
  { kind: "edge", colors: [D, B] },
  { kind: "edge", colors: [D, L] },
];
const CROSS_KINDS = Uint8Array.from(CROSS_TRACKED, () => 0);

let crossDist: Int8Array | null = null;

function ensureCrossTable(): Int8Array {
  if (crossDist) return crossDist;
  const dist = new Int8Array(1 << 20).fill(-1);
  const start = keyOf(SOLVED, CROSS_TRACKED);
  dist[start] = 0;
  let frontier: number[] = [start];
  for (let d = 1; frontier.length > 0; d++) {
    const next: number[] = [];
    for (const key of frontier) {
      for (let m = 0; m < 18; m++) {
        const nk = moveKey(key, CROSS_KINDS, m);
        if (dist[nk] >= 0) continue;
        dist[nk] = d;
        next.push(nk);
      }
    }
    frontier = next;
  }
  crossDist = dist;
  return dist;
}

export function solveCross(state: State): MoveCode[] {
  const dist = ensureCrossTable();
  const moves: MoveCode[] = [];
  let key = keyOf(state, CROSS_TRACKED);
  let d = dist[key];
  while (d > 0) {
    let found = false;
    for (let m = 0; m < 18; m++) {
      const nk = moveKey(key, CROSS_KINDS, m);
      if (dist[nk] === d - 1) {
        moves.push(m);
        key = nk;
        d--;
        found = true;
        break;
      }
    }
    if (!found) throw new Error("cross table walk stuck");
  }
  return moves;
}

// --- Phase 2: D corners -----------------------------------------------------
//
// The canonical beginner method, which is orbit-safe by construction: pop the
// corner out of the D layer if it is stuck there, align it above its slot with
// U, then repeat the sexy move (r U r' U') until it drops in solved. Sexy is
// net-identity on the cross and on every other solved D piece, so the only
// piece it changes long-term is the target corner. Guarded: sexy has order 6,
// so a miss within 6 applications is a bug, never a silent loop.

const D_CORNER_ORDER = [
  { pos: "DFR", front: F, right: R },
  { pos: "DBR", front: R, right: B },
  { pos: "DBL", front: B, right: L },
  { pos: "DFL", front: L, right: F },
] as const;

function cornerAt(s: State, colors: number[]): { name: string; orient: number } {
  const loc = findCorner(s, colors[0], colors[1], colors[2])!;
  return { name: loc.pos.name, orient: loc.orient };
}

export function solveDCorners(state: State): MoveCode[] {
  const all: MoveCode[] = [];
  let s = state;
  const push = (seq: MoveCode[]) => {
    s = applyMoves(s, seq);
    all.push(...seq);
  };
  for (const slot of D_CORNER_ORDER) {
    const home = CORNER_BY_NAME[slot.pos] as CornerPos;
    const colors = home.facelets.map((fl) => SOLVED[fl]);
    const uName = CORNER_POSITIONS.find(
      (c) =>
        c.name.includes("U") &&
        c.name.includes(FACE_NAMES[slot.front]) &&
        c.name.includes(FACE_NAMES[slot.right]),
    )!.name;
    const solved = () => {
      const at = cornerAt(s, colors);
      return at.name === slot.pos && at.orient === 0;
    };
    // Phase A: lift it out of whatever D slot holds it and align it above.
    for (let guard = 0; guard < 8 && !solved(); guard++) {
      const at = cornerAt(s, colors);
      if (at.name[0] === "D") {
        const slotRight = D_CORNER_ORDER.find((d) => d.pos === at.name)!.right;
        push([slotRight * 3, U * 3, slotRight * 3 + 2]);
      } else if (at.name !== uName) {
        push([U * 3]);
      } else {
        break;
      }
    }
    // Phase B: sexy until it drops in. Sexy has order 6, so the solved state
    // is reached within 6 applications or the method is broken.
    const r = slot.right;
    const sexy: MoveCode[] = [r * 3, U * 3, r * 3 + 2, U * 3 + 2];
    for (let k = 0; k < 6 && !solved(); k++) push(sexy);
    if (!solved()) throw new Error(`D corner ${slot.pos} unsolvable`);
  }
  return all;
}

// --- Phase 3: middle edges --------------------------------------------------
//
// Deterministic beginner insertions (the standard U-alg family). Every alg is
// a pure F2L alg: it preserves the D layer and previously placed middle edges,
// which the oracle test over seeded scrambles continuously proves.

const SIDE_CYCLE = [F, R, B, L]; // front → right → back → left
const rightOf = (f: number): number => SIDE_CYCLE[(SIDE_CYCLE.indexOf(f) + 1) % 4];
const leftOf = (f: number): number => SIDE_CYCLE[(SIDE_CYCLE.indexOf(f) + 3) % 4];

function insertRight(f: number, r: number): MoveCode[] {
  return [U * 3, r * 3, U * 3 + 2, r * 3 + 2, U * 3 + 2, f * 3 + 2, U * 3, f * 3];
}
function insertLeft(f: number, l: number): MoveCode[] {
  return [U * 3 + 2, l * 3 + 2, U * 3, l * 3, U * 3, f * 3, U * 3 + 2, f * 3 + 2];
}

function faceOfNormal(n: readonly [number, number, number]): number {
  for (let f = 0; f < 6; f++) {
    const fn = FACE_NORMALS[f];
    if (fn[0] === n[0] && fn[1] === n[1] && fn[2] === n[2]) return f;
  }
  throw new Error("bad normal");
}

function isMiddlePos(e: EdgePos): boolean {
  return e.normals.every((n) => n[1] === 0);
}

function uEdgeView(s: State, e: EdgePos): { topColor: number; sideFace: number; sideColor: number } {
  const k = e.normals[0][1] !== 0 ? 0 : 1; // the sticker on the U face
  return {
    topColor: s[e.facelets[k]],
    sideColor: s[e.facelets[1 - k]],
    sideFace: faceOfNormal(e.normals[1 - k]),
  };
}

function middleSolved(s: State): boolean {
  for (const name of ["FR", "FL", "BL", "BR"]) {
    for (const f of EDGE_BY_NAME[name].facelets) if (s[f] !== SOLVED[f]) return false;
  }
  return true;
}

export function solveMiddle(state: State): MoveCode[] {
  const all: MoveCode[] = [];
  let s = state;
  // An ejection can break an earlier slot, so repeat passes until all four
  // middle edges are home. Each pass strictly reduces stuck edges in practice;
  // the guard turns a regression into a loud failure, never a silent loop.
  for (let pass = 0; pass < 10 && !middleSolved(s); pass++) {
    for (const [a, b] of [[F, R], [F, L], [B, L], [B, R]]) {
      let loc = findEdge(s, a, b)!;
      if (loc.pos.name === `${FACE_NAMES[a]}${FACE_NAMES[b]}` && loc.orient === 0) continue;
      if (isMiddlePos(loc.pos)) {
        // Eject whatever sits in that slot, then re-place later.
        const [p, q] = loc.pos.name.split("").map((n) => FACE_NAMES.indexOf(n as never));
        const seq = q === rightOf(p) ? insertRight(p, q) : insertLeft(p, q);
        s = applyMoves(s, seq);
        all.push(...seq);
      }
      // Rotate U until the edge's side sticker sits on its own center.
      for (let k = 0; k < 4; k++) {
        loc = findEdge(s, a, b)!;
        if (uEdgeView(s, loc.pos).sideColor === uEdgeView(s, loc.pos).sideFace) break;
        s = applyMove(s, U * 3);
        all.push(U * 3);
      }
      loc = findEdge(s, a, b)!;
      const { topColor, sideFace } = uEdgeView(s, loc.pos);
      const seq = topColor === rightOf(sideFace) ? insertRight(sideFace, topColor) : insertLeft(sideFace, topColor);
      s = applyMoves(s, seq);
      all.push(...seq);
    }
  }
  if (!middleSolved(s)) throw new Error("middle layer unsolved");
  return all;
}
// --- Last layer -------------------------------------------------------------
//
// Four staged searches over exact LL quotient keys (orientations, then
// permutations), each stage generated by the beginner macro family. A stage's
// key is cumulative: it includes every earlier stage, so a macro that would
// break an earlier result simply cannot lead to the goal key. Goal keys are
// read off SOLVED, and every stage is verified by the oracle test.

const U_EDGE_NAMES = ["UF", "UR", "UB", "UL"];
const U_CORNER_NAMES = ["URF", "UBR", "ULB", "UFL"];

function llKeyAt(s: State, level: number): number {
  let k = 0;
  for (const name of U_EDGE_NAMES) {
    const e = EDGE_BY_NAME[name];
    const loc = findEdge(s, SOLVED[e.facelets[0]], SOLVED[e.facelets[1]])!;
    k = k * 2 + loc.orient;
  }
  if (level === 1) return k;
  for (const name of U_CORNER_NAMES) {
    const c = CORNER_BY_NAME[name];
    const loc = findCorner(s, SOLVED[c.facelets[0]], SOLVED[c.facelets[1]], SOLVED[c.facelets[2]])!;
    k = k * 3 + loc.orient;
  }
  if (level === 2) return k;
  for (const name of U_CORNER_NAMES) {
    const c = CORNER_BY_NAME[name];
    const loc = findCorner(s, SOLVED[c.facelets[0]], SOLVED[c.facelets[1]], SOLVED[c.facelets[2]])!;
    k = k * 4 + CORNER_INDEX[loc.pos.name];
  }
  if (level === 3) return k;
  for (const name of U_EDGE_NAMES) {
    const e = EDGE_BY_NAME[name];
    const loc = findEdge(s, SOLVED[e.facelets[0]], SOLVED[e.facelets[1]])!;
    k = k * 4 + EDGE_INDEX[loc.pos.name];
  }
  return k;
}

// Beginner macro families, one per stage: U turns plus the stage algorithm.
const U_TURNS: MoveCode[][] = [
  [U * 3],
  [U * 3 + 1],
  [U * 3 + 2],
];
const LL_MACROS: MoveCode[][][] = [
  U_TURNS.concat([[F * 3, R * 3, U * 3, R * 3 + 2, U * 3 + 2, F * 3 + 2]]), // EO
  U_TURNS.concat([[R * 3, U * 3, R * 3 + 2, U * 3, R * 3, U * 3 + 1, R * 3 + 2]]), // CO (sune)
  U_TURNS.concat([[U * 3, R * 3, U * 3 + 2, L * 3 + 2, U * 3, R * 3 + 2, U * 3 + 2, L * 3]]), // CP
  U_TURNS.concat([[R * 3, U * 3 + 2, R * 3, U * 3, R * 3, U * 3, R * 3, U * 3 + 2, R * 3 + 2, U * 3 + 2, R * 3 + 1]]), // EP
];

function uEdgesOriented(s: State): boolean {
  for (const name of U_EDGE_NAMES) {
    const e = EDGE_BY_NAME[name];
    if (findEdge(s, SOLVED[e.facelets[0]], SOLVED[e.facelets[1]])!.orient !== 0) return false;
  }
  return true;
}

function uCornersOriented(s: State): boolean {
  for (const name of U_CORNER_NAMES) {
    const c = CORNER_BY_NAME[name];
    if (findCorner(s, SOLVED[c.facelets[0]], SOLVED[c.facelets[1]], SOLVED[c.facelets[2]])!.orient !== 0) {
      return false;
    }
  }
  return true;
}

function uCornersPermuted(s: State): boolean {
  for (const name of U_CORNER_NAMES) {
    const c = CORNER_BY_NAME[name];
    if (findCorner(s, SOLVED[c.facelets[0]], SOLVED[c.facelets[1]], SOLVED[c.facelets[2]])!.pos.name !== name) {
      return false;
    }
  }
  return true;
}

function uEdgesPermuted(s: State): boolean {
  for (const name of U_EDGE_NAMES) {
    const e = EDGE_BY_NAME[name];
    if (findEdge(s, SOLVED[e.facelets[0]], SOLVED[e.facelets[1]])!.pos.name !== name) return false;
  }
  return true;
}

const LL_GOALS: Array<(s: State) => boolean> = [
  uEdgesOriented,
  (s) => uEdgesOriented(s) && uCornersOriented(s),
  (s) => uEdgesOriented(s) && uCornersOriented(s) && uCornersPermuted(s),
  (s) => uEdgesOriented(s) && uCornersOriented(s) && uCornersPermuted(s) && uEdgesPermuted(s),
];

function solveLLStage(state: State, level: number): MoveCode[] {
  // The key must be the whole LL state: a macro's twist delta lands on the
  // destinations of its piece permutation, so any partial pattern is not a
  // congruence. The full key is exact, and macro BFS depths stay tiny.
  const key = (s: State) => llKeyAt(s, 4);
  const goal = LL_GOALS[level - 1];
  if (goal(state)) return [];
  const startKey = key(state);
  const rep = new Map<number, State>([[startKey, state]]);
  const prev = new Map<number, { key: number; macro: number }>([[startKey, { key: -1, macro: -1 }]]);
  let frontier: number[] = [startKey];
  const macros = LL_MACROS[level - 1];
  while (frontier.length > 0) {
    const next: number[] = [];
    for (const k of frontier) {
      const st = rep.get(k)!;
      for (let i = 0; i < macros.length; i++) {
        const ns = applyMoves(st, macros[i]);
        const nk = key(ns);
        if (prev.has(nk)) continue;
        prev.set(nk, { key: k, macro: i });
        rep.set(nk, ns);
        if (goal(ns)) {
          const seq: MoveCode[] = [];
          let cur = nk;
          for (let p = prev.get(cur)!; p.key >= 0; p = prev.get(cur)!) {
            seq.unshift(...macros[p.macro]);
            cur = p.key;
          }
          return seq;
        }
        next.push(nk);
      }
    }
    frontier = next;
  }
  throw new Error(`last layer stage ${level} unreachable`);
}

export function solveLastLayer(state: State): MoveCode[] {
  const all: MoveCode[] = [];
  let s = state;
  for (let level = 1; level <= 4; level++) {
    const seq = solveLLStage(s, level);
    s = applyMoves(s, seq);
    all.push(...seq);
  }
  if (!isSolved(s)) throw new Error("last layer unsolved");
  return all;
}

// --- The full solve ---------------------------------------------------------

export interface Phase {
  name: string;
  moves: MoveCode[];
}

export function solvePhases(state: State): Phase[] {
  const phases: Phase[] = [];
  let s = state;
  const run = (name: string, fn: (s: State) => MoveCode[]) => {
    const moves = fn(s);
    s = applyMoves(s, moves);
    phases.push({ name, moves });
  };
  run("cross", solveCross);
  run("d-corners", solveDCorners);
  run("middle", solveMiddle);
  run("ll-EO", (x) => solveLLStage(x, 1));
  run("ll-CO", (x) => solveLLStage(x, 2));
  run("ll-CP", (x) => solveLLStage(x, 3));
  run("ll-EP", (x) => solveLLStage(x, 4));
  if (!isSolved(s)) throw new Error("solve left the cube unsolved");
  return phases;
}

export function solve(state: State): MoveCode[] {
  if (isSolved(state)) return [];
  return solvePhases(state).flatMap((p) => p.moves);
}
