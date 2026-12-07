// pyraminx.ts -- the Pyraminx (n = 3 tetrahedron): piece model and solver.
//
// The solver is exact in two stages. Big vertex turns move edges (permute +
// flip) and twist the center and tip at that vertex; tip turns twist only
// their own tip. So a BFS over the (edge, center) quotient gives exact
// distances for every big-turn prefix, and the tips are finished afterwards
// with tip turns, which cannot disturb edges or centers.
//
// Every table below is derived from the tetrahedron move permutations; no
// piece fact is hand-written. The quotient size is proved by pyraminxStats.

import { BIG_DEPTH, TIP_DEPTH, Tetra, tetraSolid, type TetraMove } from "./tetra";

const N = 3;
const VERTS = 4;
const BIG_MOVES = 8; // vertex x third
const EDGE_RANKS = 720; // 6!
const EDGE_SLOTS = EDGE_RANKS * 64; // permutation x flip bits
const TWIST_STATES = 81; // 3^4
const UNSEEN = 255;

const faceColor = (facelet: number): number => tetraSolid.faceOfFacelet(facelet, N);

// Lehmer rank of a permutation and its inverse, both 0..n!-1.
function rank(p: readonly number[]): number {
  let r = 0;
  for (let i = 0; i < p.length; i++) {
    let c = 0;
    for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) c++;
    r = r * (p.length - i) + c;
  }
  return r;
}

function unrank(r: number, n: number): number[] {
  const avail = Array.from({ length: n }, (_, i) => i);
  const p: number[] = [];
  for (let i = n - 1; i >= 0; i--) {
    let f = 1;
    for (let k = 2; k <= i; k++) f *= k;
    const idx = Math.floor(r / f);
    r %= f;
    p.push(avail.splice(idx, 1)[0]);
  }
  return p;
}

interface Sig {
  facelets: number[];
  moves: number[];
}

// A piece is what every generator carries together: stickers grouped by the
// exact set of moves that move them.
function signatures(t: Tetra): Sig[] {
  const gens: Uint16Array[] = [];
  for (let v = 0; v < VERTS; v++) {
    gens.push(t.perm(v, TIP_DEPTH, 0));
    gens.push(t.perm(v, BIG_DEPTH, 0));
  }
  const byKey = new Map<string, Sig>();
  for (let i = 0; i < gens[0].length; i++) {
    const moves: number[] = [];
    gens.forEach((g, k) => {
      if (g[i] !== i) moves.push(k);
    });
    const key = moves.join(",");
    const sig = byKey.get(key);
    if (sig) sig.facelets.push(i);
    else byKey.set(key, { facelets: [i], moves });
  }
  for (const s of byKey.values()) s.facelets.sort((a, b) => a - b);
  return [...byKey.values()];
}

// The one vertex a corner piece (tip or center) belongs to: the face its
// stickers never touch.
function vertexOf(piece: readonly number[]): number {
  const seen = new Set(piece.map(faceColor));
  for (let v = 0; v < VERTS; v++) if (!seen.has(v)) return v;
  throw new Error("corner piece spans all faces");
}

interface Layout {
  edges: number[][]; // 6, sorted facelets
  centers: number[][]; // 4, indexed by vertex
  tips: number[][]; // 4, indexed by vertex
}

function layout(t: Tetra): Layout {
  const sigs = signatures(t);
  const of = (s: Sig) => s.facelets;
  const edges = sigs.filter((s) => s.facelets.length === 2).map(of).sort((a, b) => a[0] - b[0]);
  const centers = sigs
    .filter((s) => s.facelets.length === 3 && s.moves.length === 1)
    .map(of)
    .sort((a, b) => vertexOf(a) - vertexOf(b));
  const tips = sigs
    .filter((s) => s.facelets.length === 3 && s.moves.length === 2)
    .map(of)
    .sort((a, b) => vertexOf(a) - vertexOf(b));
  if (edges.length !== 6 || centers.length !== 4 || tips.length !== 4) {
    throw new Error("unexpected tetra piece layout");
  }
  return { edges, centers, tips };
}

interface Tables {
  layout: Layout;
  edgeMove: Int32Array; // (rank * 64 + flips) * 8 -> same
  centerMove: Int32Array; // twist * 8 -> twist
  dist: Uint8Array; // (edge slot) * 81 + twist -> big turns, UNSEEN if unreachable
  maxDepth: number;
}

let cached: Tables | null = null;

function buildTables(): Tables {
  const t = new Tetra(N);
  const L = layout(t);
  const target: number[][] = [];
  const flip: number[][] = [];
  const centerAdd: number[][] = [];
  for (let m = 0; m < BIG_MOVES; m++) {
    const p = t.perm(m >> 1, BIG_DEPTH, m & 1);
    // apply() is out[i] = state[p[i]]: a sticker at j lands at p^-1(j).
    const inv = new Uint16Array(p.length);
    for (let i = 0; i < p.length; i++) inv[p[i]] = i;
    target[m] = L.edges.map((o) => {
      const to = L.edges.findIndex((q) => q.includes(inv[o[0]]));
      if (to < 0) throw new Error("big turn tears an edge");
      return to;
    });
    flip[m] = L.edges.map((o, oi) => (inv[o[0]] === L.edges[target[m][oi]][0] ? 0 : 1));
    centerAdd[m] = L.centers.map((c) => {
      const j = c.indexOf(p[c[0]]);
      if (j < 0) throw new Error("big turn permutes a center");
      return j;
    });
  }

  const edgeMove = new Int32Array(EDGE_SLOTS * BIG_MOVES);
  for (let r = 0; r < EDGE_RANKS; r++) {
    const perm = unrank(r, 6);
    for (let f = 0; f < 64; f++) {
      const e = r * 64 + f;
      for (let m = 0; m < BIG_MOVES; m++) {
        const np: number[] = Array(6).fill(-1);
        let nf = 0;
        for (let o = 0; o < 6; o++) {
          const to = target[m][o];
          np[to] = perm[o];
          if (((f >> o) & 1) ^ flip[m][o]) nf |= 1 << to;
        }
        edgeMove[e * BIG_MOVES + m] = rank(np) * 64 + nf;
      }
    }
  }

  const centerMove = new Int32Array(TWIST_STATES * BIG_MOVES);
  for (let c = 0; c < TWIST_STATES; c++) {
    const tw = [c % 3, ((c / 3) | 0) % 3, ((c / 9) | 0) % 3, ((c / 27) | 0) % 3];
    for (let m = 0; m < BIG_MOVES; m++) {
      let nc = 0;
      for (let k = 0; k < VERTS; k++) nc += ((tw[k] + centerAdd[m][k]) % 3) * 3 ** k;
      centerMove[c * BIG_MOVES + m] = nc;
    }
  }

  const dist = new Uint8Array(EDGE_SLOTS * TWIST_STATES).fill(UNSEEN);
  const queue = new Int32Array(EDGE_SLOTS * TWIST_STATES);
  let head = 0;
  let tail = 0;
  let maxDepth = 0;
  dist[0] = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const i = queue[head++];
    const d = dist[i] + 1;
    const e = (i / TWIST_STATES) | 0;
    const c = i - e * TWIST_STATES;
    for (let m = 0; m < BIG_MOVES; m++) {
      const j = edgeMove[e * BIG_MOVES + m] * TWIST_STATES + centerMove[c * BIG_MOVES + m];
      if (dist[j] === UNSEEN) {
        dist[j] = d;
        queue[tail++] = j;
        maxDepth = Math.max(maxDepth, d);
      }
    }
  }

  return { layout: L, edgeMove, centerMove, dist, maxDepth };
}

function tables(): Tables {
  if (!cached) cached = buildTables();
  return cached;
}

function edgeCoord(s: Uint8Array, L: Layout): number {
  const perm: number[] = [];
  let mask = 0;
  L.edges.forEach((pos, o) => {
    const x = s[pos[0]];
    const y = s[pos[1]];
    const k = L.edges.findIndex((q) => {
      const a = faceColor(q[0]);
      const b = faceColor(q[1]);
      return (x === a && y === b) || (x === b && y === a);
    });
    if (k < 0) throw new Error("edge sticker pair matches no piece");
    perm.push(k);
    if (x !== faceColor(L.edges[k][0])) mask |= 1 << o;
  });
  return rank(perm) * 64 + mask;
}

function centerCoord(s: Uint8Array, L: Layout): number {
  let c = 0;
  L.centers.forEach((pos, k) => {
    const j = pos.findIndex((i) => faceColor(i) === s[pos[0]]);
    if (j < 0) throw new Error("center sticker matches no facelet");
    c += j * 3 ** k;
  });
  return c;
}

function tipTwist(s: Uint8Array, pos: readonly number[]): number {
  return pos.findIndex((i) => faceColor(i) === s[pos[0]]);
}

// Big turns still needed to solve edges and centers: exact by BFS.
export function pyraminxDistance(state: Uint8Array): number {
  const T = tables();
  const d = T.dist[edgeCoord(state, T.layout) * TWIST_STATES + centerCoord(state, T.layout)];
  if (d === UNSEEN) throw new Error("unreachable pyraminx state");
  return d;
}

export interface PyraminxStats {
  quotientStates: number; // reachable (edges, centers) states
  maxBigTurns: number;
}

export function pyraminxStats(): PyraminxStats {
  const T = tables();
  let c = 0;
  for (let i = 0; i < T.dist.length; i++) if (T.dist[i] !== UNSEEN) c++;
  return { quotientStates: c, maxBigTurns: T.maxDepth };
}

// Solve a Pyraminx sticker state: shortest big-turn prefix on the quotient,
// then one or two tip turns per twisted tip.
export function solvePyraminx(state: Uint8Array): TetraMove[] {
  const T = tables();
  const t = new Tetra(N);
  const moves: TetraMove[] = [];
  let s = state;
  let e = edgeCoord(s, T.layout);
  let c = centerCoord(s, T.layout);
  let d = T.dist[e * TWIST_STATES + c];
  if (d === UNSEEN) throw new Error("unreachable pyraminx state");
  while (d > 0) {
    let advanced = false;
    for (let m = 0; m < BIG_MOVES; m++) {
      const ne = T.edgeMove[e * BIG_MOVES + m];
      const nc = T.centerMove[c * BIG_MOVES + m];
      if (T.dist[ne * TWIST_STATES + nc] === d - 1) {
        const mv: TetraMove = { vertex: m >> 1, depth: BIG_DEPTH, turn: m & 1 };
        moves.push(mv);
        s = t.apply(s, mv);
        e = ne;
        c = nc;
        d--;
        advanced = true;
        break;
      }
    }
    if (!advanced) throw new Error("pyraminx descent stuck");
  }
  for (let v = 0; v < VERTS; v++) {
    if (tipTwist(s, T.layout.tips[v]) === 0) continue;
    const first: TetraMove = { vertex: v, depth: TIP_DEPTH, turn: 0 };
    const s0 = t.apply(s, first);
    if (tipTwist(s0, T.layout.tips[v]) === 0) {
      moves.push(first);
      s = s0;
    } else {
      const second: TetraMove = { vertex: v, depth: TIP_DEPTH, turn: 1 };
      moves.push(second);
      s = t.apply(s, second);
    }
  }
  if (!t.isSolved(s)) throw new Error("pyraminx solver left the puzzle unsolved");
  return moves;
}
