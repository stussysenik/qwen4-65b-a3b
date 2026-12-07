// Solver dispatcher across cube sizes.

import type { State } from "./core";
import { solve } from "./solve";
import { solve2 } from "./solve2";
import type { Move, StateN } from "./nxn";
import { Cube } from "./nxn";
import { solveBig } from "./big";

export function codeToMove(code: number): Move {
  return { face: Math.floor(code / 3), depth: 1, turn: code % 3 };
}

export function moveToCode(m: Move): number {
  if (m.depth !== 1) throw new Error("3x3 solver only uses face turns");
  return m.face * 3 + m.turn;
}

export function solveAny(state: StateN, n: number): Move[] {
  if (n === 2) return solve2(state);
  if (n === 3) return solve(state as State).map(codeToMove);
  if (n >= 4) return solveBig(new Cube(n), state);
  throw new Error(`no solver for ${n}x${n}`);
}
