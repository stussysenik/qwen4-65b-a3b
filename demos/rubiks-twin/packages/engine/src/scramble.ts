// Random-state scrambles for 2x2 and 3x3, the WCA convention: the scramble is
// the inverse of a solution of a uniformly random legal state, not a random
// move sequence. The state is sampled directly over the cube group's
// invariants (corner twist sum 0 mod 3, edge flip sum even, corner/edge
// permutation parity equal), so every legal state is equally likely.

import type { State } from "./core";
import { solve } from "./solve";
import { solve2 } from "./solve2";
import { codeToMove } from "./any";
import { parityOf } from "./big";
import { cornerPositions, createCube, edgePositions, faceOfFacelet, cornerCycle, type Move, type PiecePosN, type StateN } from "./nxn";

export type Rng = () => number;

const mod = (a: number, m: number): number => ((a % m) + m) % m;

function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// The facelet a flip is measured against: the U/D face when the position has
// one, else F/B (the standard Singmaster convention).
function edgeRef(p: PiecePosN): number {
  const ud = p.normals.findIndex((v) => v[1] !== 0);
  if (ud >= 0) return ud;
  const fb = p.normals.findIndex((v) => v[2] !== 0);
  if (fb < 0) throw new Error("edge without a U/D or F/B face");
  return fb;
}

// A uniform legal state for 2x2 or 3x3. The pieces are identified with their
// solved positions; each target position gets a piece, a twist and a flip.
export function randomState(n: number, rng: Rng = Math.random): StateN {
  if (n !== 2 && n !== 3) throw new Error(`random-state sampling is defined for 2x2 and 3x3, not ${n}x${n}`);
  const state = createCube(n);
  const cPos = cornerPositions(n);
  const cCyc = cPos.map(cornerCycle);
  // Index in the outside cyclic order of the U/D facelet, per position.
  const cUd = cPos.map((p, i) => cCyc[i].findIndex((fi) => p.normals[fi][1] !== 0));
  const cPiece = shuffled(cPos.map((_, i) => i), rng);
  // Where the piece's U/D sticker lands, per position. The last one closes the
  // twist sum so the state is legal (sum of twists 0 mod 3).
  const cAt: number[] = [];
  let twist = 0;
  for (let p = 0; p < cPos.length - 1; p++) {
    cAt.push(Math.floor(rng() * 3));
    twist += cUd[p] - cAt[p];
  }
  cAt.push(mod(twist + cUd[cPos.length - 1], 3));
  for (let p = 0; p < cPos.length; p++) {
    const piece = cPiece[p];
    for (let k = 0; k < 3; k++) {
      const to = cCyc[p][(cAt[p] + k) % 3];
      const from = cCyc[piece][(cUd[piece] + k) % 3];
      state[cPos[p].facelets[to]] = faceOfFacelet(cPos[piece].facelets[from], n);
    }
  }
  if (n === 2) return state;

  const ePos = edgePositions(n);
  const ePiece = shuffled(ePos.map((_, i) => i), rng);
  // Keep the permutation parity equal to the corners'.
  if (parityOf(cPiece) !== parityOf(ePiece)) [ePiece[0], ePiece[1]] = [ePiece[1], ePiece[0]];
  // Flips: the last closes the sum so it stays even.
  const eFlip: number[] = [];
  let flips = 0;
  for (let i = 0; i < ePos.length - 1; i++) {
    const b = rng() < 0.5 ? 0 : 1;
    eFlip.push(b);
    flips ^= b;
  }
  eFlip.push(flips);
  for (let p = 0; p < ePos.length; p++) {
    const piece = ePiece[p];
    const rp = edgeRef(ePos[p]);
    const rh = edgeRef(ePos[piece]);
    const [toRef, toOther] = eFlip[p] === 0 ? [rp, 1 - rp] : [1 - rp, rp];
    state[ePos[p].facelets[toRef]] = faceOfFacelet(ePos[piece].facelets[rh], n);
    state[ePos[p].facelets[toOther]] = faceOfFacelet(ePos[piece].facelets[1 - rh], n);
  }
  return state;
}

function invertSequence(moves: readonly Move[]): Move[] {
  // Quarter counts 1, 2, 3 invert to 3, 2, 1, so turn 0 <-> 2 and 1 stays.
  return moves.map((m) => ({ face: m.face, depth: m.depth, turn: (2 - m.turn + 3) % 3 })).reverse();
}

// Merge adjacent turns of the same layer (quarter turns add mod 4) until the
// sequence is stable. A merged move can expose a new neighbour, so this runs as
// a stack.
export function simplifyMoves(moves: readonly Move[]): Move[] {
  const out: Move[] = [];
  for (const m of moves) {
    const last = out[out.length - 1];
    if (!last || last.face !== m.face || last.depth !== m.depth) {
      out.push({ ...m });
      continue;
    }
    const q = ((last.turn + 1) % 4 + (m.turn + 1) % 4) % 4;
    out.pop();
    if (q > 0) out.push({ face: m.face, depth: m.depth, turn: q - 1 });
  }
  return out;
}

// A uniform random-state scramble for 2x2/3x3: solve a random legal state and
// invert the solution.
export function randomScramble(n: number, rng: Rng = Math.random): Move[] {
  const state = randomState(n, rng);
  const solution = n === 2 ? solve2(state) : solve(state as State).map(codeToMove);
  return simplifyMoves(invertSequence(solution));
}
