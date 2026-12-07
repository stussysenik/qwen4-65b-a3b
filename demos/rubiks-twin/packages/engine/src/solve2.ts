// 2x2 solver: the 8 corners are the whole puzzle, so two exact pattern
// databases (corner twist, corner permutation) drive an IDA* search.
//
// The abstract corner model is DERIVED from the real NxN move tables (never
// hand-written): a move maps position i -> src[i] and adds twist delta[i] at
// the destination. Both coordinates are closed under that action, so the PDBs
// are exact.

import { Cube, createCube, cornerPositions, cornerOrientationN, type Move, type StateN } from "./nxn";

const N = 2;
const NPIECES = 8;
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const OPPOSITE = [3, 4, 5, 0, 1, 2]; // U<->D, R<->L, F<->B
const TWIST_SIZE = 3 ** NPIECES; // 6561
const PERM_SIZE = FACT[NPIECES]; // 40320

interface CornerMove {
  src: Uint8Array; // src[i] = position whose piece lands at i
  delta: Uint8Array; // twist added to the piece landing at i
}

function rankOf(p: Uint8Array): number {
  let r = 0;
  for (let i = 0; i < NPIECES; i++) {
    let c = 0;
    for (let j = i + 1; j < NPIECES; j++) if (p[j] < p[i]) c++;
    r += c * FACT[NPIECES - 1 - i];
  }
  return r;
}

function unrank(r: number): Uint8Array {
  const avail = [0, 1, 2, 3, 4, 5, 6, 7];
  const p = new Uint8Array(NPIECES);
  for (let i = 0; i < NPIECES; i++) {
    const f = FACT[NPIECES - 1 - i];
    const k = Math.floor(r / f);
    r %= f;
    p[i] = avail.splice(k, 1)[0];
  }
  return p;
}

function twistIndex(t: Uint8Array): number {
  let idx = 0;
  for (let i = NPIECES - 1; i >= 0; i--) idx = idx * 3 + t[i];
  return idx;
}

function unTwist(idx: number): Uint8Array {
  const t = new Uint8Array(NPIECES);
  for (let i = 0; i < NPIECES; i++) {
    t[i] = idx % 3;
    idx = (idx / 3) | 0;
  }
  return t;
}

function applyPerm(p: Uint8Array, m: CornerMove): Uint8Array {
  const out = new Uint8Array(NPIECES);
  for (let i = 0; i < NPIECES; i++) out[i] = p[m.src[i]];
  return out;
}

function applyTwist(t: Uint8Array, m: CornerMove): Uint8Array {
  const out = new Uint8Array(NPIECES);
  for (let i = 0; i < NPIECES; i++) out[i] = (t[m.src[i]] + m.delta[i]) % 3;
  return out;
}

function pdb(size: number, step: (idx: number) => number[]): Int8Array {
  const dist = new Int8Array(size).fill(-1);
  dist[0] = 0;
  let frontier = [0];
  while (frontier.length > 0) {
    const next: number[] = [];
    for (const idx of frontier) {
      for (const ni of step(idx)) {
        if (dist[ni] < 0) {
          dist[ni] = dist[idx] + 1;
          next.push(ni);
        }
      }
    }
    frontier = next;
  }
  return dist;
}

interface Solver2 {
  moves: Move[];
  cornerMoves: CornerMove[];
  twistDist: Int8Array;
  permDist: Int8Array;
}

let solver: Solver2 | null = null;

function build(): Solver2 {
  const cube = new Cube(N);
  const home = cornerPositions(N);
  const solved = createCube(N);
  const homeColors = home.map((p) => p.facelets.map((fl) => solved[fl]));
  const sameSet = (a: number[], b: number[]) => {
    const x = [...a].sort((m, n) => m - n), y = [...b].sort((m, n) => m - n);
    return x[0] === y[0] && x[1] === y[1] && x[2] === y[2];
  };
  const moves: Move[] = [];
  const cornerMoves: CornerMove[] = [];
  for (let face = 0; face < 6; face++) for (let turn = 0; turn < 3; turn++) {
    const m: Move = { face, depth: 1, turn };
    const s = cube.apply(solved, m);
    const src = new Uint8Array(NPIECES);
    const delta = new Uint8Array(NPIECES);
    for (let i = 0; i < NPIECES; i++) {
      const colors = home[i].facelets.map((fl) => s[fl]);
      src[i] = home.findIndex((_, h) => sameSet(homeColors[h], colors));
      delta[i] = cornerOrientationN(s, home[i]);
    }
    moves.push(m);
    cornerMoves.push({ src, delta });
  }
  const twistDist = pdb(TWIST_SIZE, (idx) => {
    const t = unTwist(idx);
    return cornerMoves.map((m) => twistIndex(applyTwist(t, m)));
  });
  const permDist = pdb(PERM_SIZE, (idx) => {
    const p = unrank(idx);
    return cornerMoves.map((m) => rankOf(applyPerm(p, m)));
  });
  return { moves, cornerMoves, twistDist, permDist };
}

function ensure(): Solver2 {
  if (!solver) solver = build();
  return solver;
}

// Abstract state of a real cube: perm[i] = piece at position i,
// twist[i] = its orientation measured at position i.
export function cornerState(state: StateN): { perm: Uint8Array; twist: Uint8Array } {
  const home = cornerPositions(N);
  const solved = createCube(N);
  const homeColors = home.map((p) => p.facelets.map((fl) => solved[fl]));
  const perm = new Uint8Array(NPIECES);
  const twist = new Uint8Array(NPIECES);
  for (let i = 0; i < NPIECES; i++) {
    const colors = home[i].facelets.map((fl) => state[fl]);
    perm[i] = home.findIndex((_, h) => {
      const hc = homeColors[h].slice().sort((a, b) => a - b);
      const cc = colors.slice().sort((a, b) => a - b);
      return hc[0] === cc[0] && hc[1] === cc[1] && hc[2] === cc[2];
    });
    twist[i] = cornerOrientationN(state, home[i]);
  }
  return { perm, twist };
}

export function solve2(state: StateN): Move[] {
  const sv = ensure();
  if (state.length !== 24) throw new Error("solve2 needs a 2x2 state");
  let { perm, twist } = cornerState(state);
  if (rankOf(perm) === 0 && twistIndex(twist) === 0) return [];
  const path: Move[] = [];
  const h = () => Math.max(sv.twistDist[twistIndex(twist)], sv.permDist[rankOf(perm)]);
  let bound = h();
  const dfs = (g: number, lastFace: number): boolean => {
    if (g + h() > bound) return false;
    if (g > 0 && rankOf(perm) === 0 && twistIndex(twist) === 0) return true;
    for (let mi = 0; mi < sv.moves.length; mi++) {
      const m = sv.moves[mi];
      if (m.face === lastFace) continue;
      // Canonical order for opposite faces: U before D, R before L, F before B.
      if (lastFace >= 0 && m.face === OPPOSITE[lastFace] && m.face < lastFace) continue;
      const cm = sv.cornerMoves[mi];
      const op = perm, ot = twist;
      perm = applyPerm(perm, cm);
      twist = applyTwist(twist, cm);
      path.push(m);
      if (dfs(g + 1, m.face)) return true;
      path.pop();
      perm = op;
      twist = ot;
    }
    return false;
  };
  while (!dfs(0, -1)) bound++;
  return path;
}
