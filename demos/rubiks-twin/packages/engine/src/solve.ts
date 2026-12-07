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
  SOLVED, applyMove, isSolved,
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

// --- generic bounded BFS over full states, deduped by a macro key ----------
//
// The macro key must lump states that have identical futures for the phase
// goal. Piece trajectories are independent of the other cubies, so a key over
// the phase's own cubies is a valid lumping.

export interface BfsResult { moves: MoveCode[]; }

function bfs(
  start: State,
  goal: (s: State) => boolean,
  key: (s: State) => string,
  maxNodes = 250_000,
): MoveCode[] | null {
  if (goal(start)) return [];
  const visited = new Set<string>([key(start)]);
  let frontier: Array<{ s: State; path: MoveCode[] }> = [{ s: start, path: [] }];
  let nodes = 0;
  while (frontier.length > 0) {
    const next: Array<{ s: State; path: MoveCode[] }> = [];
    for (const { s, path } of frontier) {
      for (let m = 0; m < 18; m++) {
        const ns = applyMove(s, m);
        if (goal(ns)) return [...path, m];
        const k = key(ns);
        if (visited.has(k)) continue;
        visited.add(k);
        next.push({ s: ns, path: [...path, m] });
        if (++nodes > maxNodes) return null;
      }
    }
    frontier = next;
  }
  return null;
}

// --- Phase 1: D cross -------------------------------------------------------
//
// The four {D,side} edges must land in DF DR DB DL, D-sticker down. None of
// them are solved yet, so nothing has to be preserved: a plain BFS over the
// 4-edge macro state (all 18 moves) is exact and total.

const CROSS: Array<{ target: string; a: number; b: number }> = [
  { target: "DF", a: D, b: F },
  { target: "DR", a: D, b: R },
  { target: "DB", a: D, b: B },
  { target: "DL", a: D, b: L },
];

function crossDone(s: State): boolean {
  for (const { target } of CROSS) {
    const e = EDGE_BY_NAME[target];
    for (const f of e.facelets) if (s[f] !== SOLVED[f]) return false;
  }
  return true;
}

function crossKey(s: State): string {
  let k = "";
  for (const { a, b } of CROSS) {
    const loc = findEdge(s, a, b);
    k += loc ? EDGE_INDEX[loc.pos.name] + ":" + loc.orient : "?;";
  }
  return k;
}

export function solveCross(state: State): MoveCode[] {
  const moves = bfs(state, crossDone, crossKey);
  if (!moves) throw new Error("cross BFS exhausted — unreachable");
  return moves;
}

// Remaining phases wired in follow-up commits.
export function solve(state: State): MoveCode[] {
  if (isSolved(state)) return [];
  const moves = solveCross(state);
  // TODO(phase 2+): corners, middle edges, last layer.
  void moves;
  throw new Error("solver phases not wired yet");
}