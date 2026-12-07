// Reduction solver for NxN cubes (4x4+): centers, edge pairing, then the 3x3
// stage on the reduced cube (with parity fixes for even sizes).
//
// Everything is DERIVED from the real move tables: candidate commutators are
// generated as sequences, their piece permutations are read off the facelet
// permutation, and a greedy picks the one that makes the most pieces correct
// without breaking already-correct ones. No hand-written move lists.

import {
  Cube,
  createCube,
  centerPositions,
  edgePositions,
  faceOfFacelet,
  type Move,
  type Perm,
  type PiecePosN,
  type StateN,
} from "./nxn";
import { CORNER_POSITIONS, EDGE_POSITIONS, SOLVED, cornerOrientation, edgeOrientation, type State } from "./core";
import { solvePhases } from "./solve";
import { buildWingSolver, classicParityPattern, ollParityWord, permMoves, planPairSort, planWingFix, type WingSolver } from "./wingfix";

export type Seq = Move[];

const invTurn = (t: number): number => (t === 1 ? 1 : 2 - t);

export function invertSeq(seq: Seq): Seq {
  return [...seq].reverse().map((m) => ({ face: m.face, depth: m.depth, turn: invTurn(m.turn) }));
}

// Merge adjacent turns of the same face and layer (quarter counts mod 4) and
// cancel the empty ones, until nothing changes. The reduction's correction
// words are built by concatenating conjugated 3-cycles, so plenty of
// neighbours share a face.
export function simplifySeq(seq: Seq): Seq {
  const q = (t: number): number => (t === 1 ? 2 : t === 2 ? 3 : 1);
  const unq = (c: number): number => (c === 2 ? 1 : c === 3 ? 2 : 0);
  let cur = seq;
  for (;;) {
    const out: Seq = [];
    for (const m of cur) {
      const last = out[out.length - 1];
      if (last && last.face === m.face && last.depth === m.depth) {
        out.pop();
        const c = (q(last.turn) + q(m.turn)) % 4;
        if (c) out.push({ face: m.face, depth: m.depth, turn: unq(c) });
      } else out.push(m);
    }
    if (out.length === cur.length) return out;
    cur = out;
  }
}

export function commutator(a: Seq, b: Seq): Seq {
  return [...a, ...b, ...invertSeq(a), ...invertSeq(b)];
}

// Inner slice at `depth` counted from `face`: wide(depth) then wide(depth-1)
// back. depth 1 gives the outer face itself.
export function sliceTurn(face: number, depth: number, turn: number): Seq {
  return [
    { face, depth, turn },
    { face, depth: depth - 1, turn: invTurn(turn) },
  ];
}

// Facelet-level permutation of a whole sequence: perm[i] is the source facelet
// that lands at i.
export function faceletPermOf(cube: Cube, seq: Seq): Perm {
  let p: Perm | null = null;
  for (const m of seq) {
    const q = cube.perm(m.face, m.depth, m.turn);
    if (!p) {
      p = q;
    } else {
      const next: Perm = new Uint16Array(p.length);
      for (let i = 0; i < p.length; i++) next[i] = p[q[i]];
      p = next;
    }
  }
  if (!p) throw new Error("empty sequence");
  return p;
}

// Piece-level permutation for positions whose facelets are all on the same
// piece: perm[i] = source position, or 255 when the piece lands flipped.
export function piecePerm(positions: PiecePosN[], faceletPerm: Perm, faceletToPos: Map<number, number>): Perm {
  const out: Perm = new Uint16Array(positions.length).fill(65535);
  for (let i = 0; i < positions.length; i++) {
    const p = positions[i];
    const sources = p.facelets.map((fl) => faceletPerm[fl]);
    // exact match: the source position whose facelets are exactly these
    let exact = -1;
    let flipped = -1;
    for (let j = 0; j < positions.length; j++) {
      const q = positions[j];
      if (q.facelets.length !== sources.length) continue;
      if (q.facelets.every((fl, k) => fl === sources[k])) exact = j;
      if (q.facelets.length === 2 && q.facelets[0] === sources[1] && q.facelets[1] === sources[0]) flipped = j;
    }
    out[i] = exact >= 0 ? exact : flipped >= 0 ? flipped : 255;
  }
  void faceletToPos;
  return out;
}

interface Candidate {
  seq: Seq;
  perm: Perm;
}

export function buildCandidates(cube: Cube, positions: PiecePosN[], slices: Seq[], faces: Seq[], extra: Seq[] = []): Candidate[] {
  const faceletToPos = new Map<number, number>();
  positions.forEach((p, i) => p.facelets.forEach((fl) => faceletToPos.set(fl, i)));
  const out: Candidate[] = [];
  const seenSeq = new Set<string>();
  const seenPerm = new Set<string>();
  const add = (seq: Seq) => {
    const key = seq.map((m) => `${m.face}.${m.depth}.${m.turn}`).join(",");
    if (seenSeq.has(key)) return;
    seenSeq.add(key);
    const perm = piecePerm(positions, faceletPermOf(cube, seq), faceletToPos);
    if (!perm.every((v) => v !== 65535)) return;
    const pk = perm.join(",");
    if (seenPerm.has(pk)) return;
    seenPerm.add(pk);
    out.push({ seq, perm });
  };
  for (const s of slices) for (const f of faces) {
    add(commutator(s, f));
    add(commutator(f, s));
  }
  for (const seq of extra) add(seq);
  // Setup conjugates aim the same cycles at other positions.
  const base = out.map((c) => c.seq);
  for (const x of faces) {
    const xi = invertSeq(x);
    for (const seq of base) add([...x, ...seq, ...xi]);
  }
  return out;
}

interface GreedyOpts {
  // goal: given the current labels and a candidate permutation, score it.
  score: (after: Uint8Array) => number;
  // whether a position is currently "good" and must not be broken
  good: (label: number, pos: number) => boolean;
  maxSteps?: number;
  partial?: boolean;
  // Odd-parity candidates, used only when even moves cannot make progress.
  odd?: Candidate[];
  maxParity?: number;
}

// Parity of a permutation: 1 when it is an odd number of transpositions.
export function parityOf(perm: ArrayLike<number>): number {
  const seen = new Uint8Array(perm.length);
  let odd = 0;
  for (let i = 0; i < perm.length; i++) {
    if (seen[i]) continue;
    let len = 0;
    for (let j = i; !seen[j]; j = perm[j]) {
      seen[j] = 1;
      len++;
    }
    if (len % 2 === 0) odd ^= 1;
  }
  return odd;
}

// Greedy over a candidate library: repeatedly apply the candidate that raises
// the score the most without breaking good positions. When that stops working,
// fall back to a beam search over the whole library (including odd moves), so
// leftover parity or aim problems are resolved by lookahead, not luck.
export function greedy(labels: Uint8Array, cands: Candidate[], opts: GreedyOpts): { seq: Seq; labels: Uint8Array } {
  const out: Seq = [];
  const visited = new Set<string>([labels.join(",")]);
  const maxSteps = opts.maxSteps ?? 2000;
  let score = opts.score(labels);
  let steps = 0;
  let lossLimit = 2;
  let stall = 0;
  const escapeBudget = 60;
  while (score < labels.length && steps < maxSteps) {
    steps++;
    let best: Candidate | null = null;
    let bestScore = score;
    let escape: { c: Candidate; after: Uint8Array; s: number } | null = null;
    for (const c of cands) {
      const after = new Uint8Array(labels.length);
      let broke = false;
      for (let i = 0; i < labels.length; i++) {
        after[i] = labels[c.perm[i]];
        if (opts.good(labels[i], i) && !opts.good(after[i], i)) broke = true;
      }
      const s = opts.score(after);
      if (!broke && s > bestScore) {
        bestScore = s;
        best = c;
      }
      if (!best && s >= score - lossLimit && !visited.has(after.join(",")) && (!escape || s > escape.s)) {
        escape = { c, after, s };
      }
    }
    if (best) {
      labels = apply(labels, best.perm);
      out.push(...best.seq);
      score = bestScore;
      lossLimit = 2;
      stall = 0;
      visited.add(labels.join(","));
    } else if (escape && stall < escapeBudget) {
      labels = escape.after;
      out.push(...escape.c.seq);
      score = escape.s;
      stall++;
      visited.add(labels.join(","));
    } else if (lossLimit < 10) {
      lossLimit++;
    } else {
      break;
    }
  }
  if (score < labels.length && !opts.partial) throw new Error(`greedy stuck at ${score}/${labels.length}`);
  return { seq: out, labels };
}

// Source-map position permutation of a sequence: perm[dest] = src.
export function positionPerm(cube: Cube, positions: PiecePosN[], seq: Seq): Perm {
  const fp = faceletPermOf(cube, seq);
  const faceletToPos = new Map<number, number>();
  positions.forEach((p, i) => p.facelets.forEach((fl) => faceletToPos.set(fl, i)));
  const out: Perm = new Uint16Array(positions.length);
  for (let i = 0; i < positions.length; i++) {
    const src = faceletToPos.get(fp[positions[i].facelets[0]]);
    out[i] = src === undefined ? 65535 : src;
  }
  return out;
}

const invertPerm = (perm: Perm): Perm => {
  const inv: Perm = new Uint16Array(perm.length);
  for (let i = 0; i < perm.length; i++) inv[perm[i]] = i;
  return inv;
};

const movedSet = (perm: Perm): number[] => {
  const out: number[] = [];
  for (let i = 0; i < perm.length; i++) if (perm[i] !== i) out.push(i);
  return out;
};


// Canonical form of a 3-cycle on a triple: positions sorted, perm given in
// sorted ranks (dest -> src). Two cycles are equal iff their keys are.
function canonical(t: number[], pw: Perm): { key: string; perm: Perm } {
  const st = [...t].sort((a, b) => a - b);
  const rank = (v: number): number => st.indexOf(v);
  const perm: Perm = new Uint16Array(3);
  for (let j = 0; j < 3; j++) perm[rank(t[j])] = rank(t[pw[j]]);
  return { key: `${st[0]},${st[1]},${st[2]}:${perm[0]}${perm[1]}${perm[2]}`, perm };
}

// Index every aimed 3-cycle x g x' (g a 3-moved base, x a setup) by its
// canonical form, keeping the move sequence that realizes it.
export function buildTripleMap(
  cube: Cube,
  positions: PiecePosN[],
  base3: Candidate[],
  setups: Seq[],
): Map<string, { seq: Seq; perm: Perm }> {
  const map = new Map<string, { seq: Seq; perm: Perm }>();
  const moved = base3.map((c) => movedSet(c.perm));
  for (const setup of setups) {
    const px = positionPerm(cube, positions, setup);
    const pxInv = invertPerm(px);
    for (let k = 0; k < base3.length; k++) {
      const t = moved[k].map((i) => px[i]);
      const pw: Perm = new Uint16Array(3);
      for (let j = 0; j < 3; j++) pw[j] = t.indexOf(px[base3[k].perm[pxInv[t[j]]]]);
      const { key, perm } = canonical(t, pw);
      if (!map.has(key)) map.set(key, { seq: [...setup, ...base3[k].seq, ...invertSeq(setup)], perm });
    }
  }
  return map;
}

// Parity escape: aim an odd move (a slice quarter turn) at the wrong set,
// maximizing how much of it lands there, then let the solver continue.
export function parityEscape(
  cube: Cube,
  positions: PiecePosN[],
  target: number[],
  labels: Uint8Array,
  odd: Candidate[],
  setups: Seq[],
): { seq: Seq; labels: Uint8Array } | null {
  const L = positions.length;
  const W = new Set<number>();
  for (let i = 0; i < L; i++) if (labels[i] !== target[i]) W.add(i);
  let best: { seq: Seq; labels: Uint8Array; hit: number; score: number } | null = null;
  for (const setup of setups) {
    const px = positionPerm(cube, positions, setup);
    for (const c of odd) {
      const hit = movedSet(c.perm).filter((i) => W.has(px[i])).length;
      const perm: Perm = new Uint16Array(L);
      const inv = invertPerm(px);
      for (let i = 0; i < L; i++) perm[i] = px[c.perm[inv[i]]];
      const after = new Uint8Array(L);
      for (let i = 0; i < L; i++) after[i] = labels[perm[i]];
      let score = 0;
      for (let i = 0; i < L; i++) if (after[i] === target[i]) score++;
      if (!best || hit > best.hit || (hit === best.hit && score > best.score)) {
        best = { seq: [...setup, ...c.seq, ...invertSeq(setup)], labels: after, hit, score };
      }
    }
  }
  return best && { seq: best.seq, labels: best.labels };
}

// Endgame by aimed 3-cycles: fix a wrong position with the indexed 3-cycle
// that puts the right piece there, preferring cycles that also fix the pieces
// they displace. Falls back to an odd escape when the leftover is odd.
export function tripleSolve(
  cube: Cube,
  positions: PiecePosN[],
  target: number[],
  labels: Uint8Array,
  base3: Candidate[],
  setups: Seq[],
  odd: Candidate[],
): { seq: Seq; labels: Uint8Array } {
  const L = positions.length;
  const map = buildTripleMap(cube, positions, base3, setups);
  const score = (a: Uint8Array): number => {
    let k = 0;
    for (let i = 0; i < L; i++) if (a[i] === target[i]) k++;
    return k;
  };
  const out: Seq = [];
  let cur = score(labels);
  const visited = new Set<string>([labels.join(",")]);
  let oddBudget = 8;
  for (let steps = 0; cur < L && steps < 600; steps++) {
    let p = -1;
    for (let i = 0; i < L; i++) if (labels[i] !== target[i]) { p = i; break; }
    const qs: number[] = [];
    const tight: number[] = [];
    const loose: number[] = [];
    for (let i = 0; i < L; i++) {
      if (i !== p && labels[i] === target[p]) qs.push(i);
      if (i !== p && labels[i] !== target[i]) {
        loose.push(i);
        if (target[i] === labels[p]) tight.push(i);
      }
    }
    const acc: { best: { seq: Seq; labels: Uint8Array; s: number } | null } = { best: null };
    const tryPair = (q: number, b: number): void => {
      if (q === b) return;
      for (const [x, y] of [[q, b], [b, q]]) {
        const hit = map.get(canonical([p, x, y], new Uint16Array([1, 2, 0])).key);
        if (!hit) continue;
        const st = [p, x, y].sort((u, v) => u - v);
        const old = [labels[st[0]], labels[st[1]], labels[st[2]]];
        const next = Uint8Array.from(labels);
        for (let j = 0; j < 3; j++) next[st[j]] = old[hit.perm[j]];
        const s = score(next);
        if (!acc.best || s > acc.best.s) acc.best = { seq: hit.seq, labels: next, s };
      }
    };
    for (const q of qs) for (const b of tight) tryPair(q, b);
    if (!acc.best) for (const q of qs) for (const b of loose) tryPair(q, b);
    const best = acc.best;
    if (best && (best.s > cur || !visited.has(best.labels.join(",")))) {
      labels = best.labels;
      out.push(...best.seq);
      cur = best.s;
      visited.add(labels.join(","));
      continue;
    }
    const esc = parityEscape(cube, positions, target, labels, odd, setups);
    if (!esc || oddBudget-- <= 0 || visited.has(esc.labels.join(","))) break;
    out.push(...esc.seq);
    labels = esc.labels;
    cur = score(labels);
    visited.add(labels.join(","));
  }
  return { seq: out, labels };
}

function apply(labels: Uint8Array, perm: Perm): Uint8Array {
  const out = new Uint8Array(labels.length);
  for (let i = 0; i < labels.length; i++) out[i] = labels[perm[i]];
  return out;
}

// --- centers ---------------------------------------------------------------

export function solveCenters(cube: Cube, state: StateN, partial = false, log?: (msg: string) => void, retries = 1): Move[] {
  const n = cube.n;
  const pos = centerPositions(n);
  if (pos.length === 0) return [];
  const target = pos.map((p) => faceOfFacelet(p.facelets[0], n));
  const color = pos.map((p) => state[p.facelets[0]]);
  const slices: Seq[] = [];
  for (let face = 0; face < 6; face++) {
    for (let depth = 2; depth < n; depth++) {
      for (const turn of [0, 1]) slices.push(sliceTurn(face, depth, turn));
    }
  }
  const faces: Seq[] = [];
  for (let face = 0; face < 6; face++) for (let turn = 0; turn < 3; turn++) faces.push([{ face, depth: 1, turn }]);
  // Center 3-cycles: [a, X b X'] with a, b inner slices on the same axis and X
  // a face turn. This family does produce 3-moved permutations; the [slice,
  // face] family never does.
  const comms: Seq[] = [];
  for (let axis = 0; axis < 3; axis++) {
    const perp = (axis + 1) % 3;
    for (const pf of [perp, perp + 3]) {
      for (const t of [0, 1]) {
        const X: Seq = [{ face: pf, depth: 1, turn: t }];
        const Xi = invertSeq(X);
        for (let da = 2; da < n; da++) {
          for (let db = 2; db < n; db++) {
            const a = sliceTurn(axis, da, 1);
            const b = sliceTurn(axis + 3, db, 1);
            comms.push(commutator(a, [...X, ...b, ...Xi]));
          }
        }
      }
    }
  }
  const cands = buildCandidates(cube, pos, slices, faces, comms).filter((c) => c.perm.some((v, i) => v !== i));
  // Odd-parity escapes: single quarter slice turns. Commutators are always
  // even, so without these an odd leftover permutation can never be fixed.
  const odd: Candidate[] = [];
  const faceletToPos = new Map<number, number>();
  pos.forEach((p, i) => p.facelets.forEach((fl) => faceletToPos.set(fl, i)));
  const seenOdd = new Set<string>();
  for (let face = 0; face < 6; face++) {
    for (let depth = 2; depth < n; depth++) {
      for (const turn of [0, 2]) {
        const perm = piecePerm(pos, faceletPermOf(cube, sliceTurn(face, depth, turn)), faceletToPos);
        if (!perm.every((v) => v !== 255) || parityOf(perm) === 0) continue;
        const key = perm.join(",");
        if (seenOdd.has(key)) continue;
        seenOdd.add(key);
        odd.push({ seq: sliceTurn(face, depth, turn), perm });
      }
    }
  }
  let labels: Uint8Array = Uint8Array.from(color);
  const opts: GreedyOpts = {
    score: (after) => {
      let k = 0;
      for (let i = 0; i < after.length; i++) if (after[i] === target[i]) k++;
      return k;
    },
    good: (label, i) => label === target[i],
    partial,
  };
  const out: Seq = [];
  const setups: Seq[] = [...faces, ...slices];
  const g = greedy(labels, cands, { ...opts, partial: true, maxSteps: 60 });
  out.push(...g.seq);
  labels = g.labels;
  if (opts.score(labels) < labels.length) {
    const base3 = cands.filter((c) => movedSet(c.perm).length === 3);
    const setups2: Seq[] = [];
    for (const a of setups) for (const b of setups) setups2.push([...a, ...b]);
    const fin = tripleSolve(cube, pos, target, labels, base3, setups2, odd);
    out.push(...fin.seq);
    labels = fin.labels;
    log?.(`centers endgame ${opts.score(labels)}/${labels.length}`);
  }
  if (opts.score(labels) < labels.length && !partial) {
    // The greedy + 3-cycle endgame can land in a bad basin: restart from a
    // face turn, which reshuffles the orbits the endgame could not finish.
    if (retries > 0) {
      for (let face = 0; face < 6; face++) {
        for (const turn of [0, 1, 2]) {
          const escape: Move = { face, depth: 1, turn };
          const prefix: Seq = [...out, escape];
          try {
            log?.(`centers restart after ${movesLabel(escape)}`);
            const rest = solveCenters(cube, cube.applyAll(state, prefix), false, log, retries - 1);
            return [...prefix, ...rest];
          } catch {
            // try the next escape
          }
        }
      }
    }
    throw new Error(`centers stuck at ${opts.score(labels)}/${labels.length}`);
  }
  return out;
}

function movesLabel(m: Move): string {
  return `${"URFDLB"[m.face]}${m.depth > 1 ? m.depth : ""}${m.turn === 1 ? "2" : m.turn === 2 ? "'" : ""}`;
}

// ---- Edge pairing --------------------------------------------------------

// Color pair of a piece: its two sticker colors, sorted, as lo*6+hi.
// Oriented labels append a flip bit: on odd cubes a wing can sit swapped
// inside its dedge, and the shadow samples only one wing per group, so the
// pairing itself must demand the orientation, not just the color pair.
export function pairLabels(state: StateN, positions: PiecePosN[], oriented = false): Uint8Array {
  return Uint8Array.from(positions.map((p) => {
    const a = state[p.facelets[0]];
    const b = state[p.facelets[1]];
    const pair = a < b ? a * 6 + b : b * 6 + a;
    return oriented ? pair * 2 + (a > b ? 1 : 0) : pair;
  }));
}

// Required pair at each position: the colors of the two faces it touches,
// read from the (solved) centers so the target tracks the actual color scheme.
export function pairTargets(state: StateN, positions: PiecePosN[], n: number, oriented = false): number[] {
  const mid = Math.floor(n / 2);
  const centerColor = (face: number): number => state[face * n * n + mid * n + mid];
  return positions.map((p) => {
    const a = centerColor(faceOfFacelet(p.facelets[0], n));
    const b = centerColor(faceOfFacelet(p.facelets[1], n));
    const pair = a < b ? a * 6 + b : b * 6 + a;
    return oriented ? pair * 2 + (a > b ? 1 : 0) : pair;
  });
}

// Oriented labels for the pairing search: every WING must show its dedge
// face's color on that face. The midge is excluded -- it is a real 3x3 edge,
// and the shadow solver flips those with outer turns.
function orientedPair(state: StateN, positions: PiecePosN[], n: number): { labels: Uint8Array; target: number[] } {
  const plain = pairLabels(state, positions);
  const plainTarget = pairTargets(state, positions, n);
  if (n % 2 === 0) return { labels: plain, target: plainTarget };
  const oriented = pairLabels(state, positions, true);
  const orientedTarget = pairTargets(state, positions, n, true);
  const lineLen = n - 2;
  const midgeSlot = (n - 3) / 2;
  const isMidge = (i: number): boolean => i % lineLen === midgeSlot;
  return {
    labels: Uint8Array.from(plain.map((v, i) => (isMidge(i) ? v : oriented[i]))),
    target: plainTarget.map((v, i) => (isMidge(i) ? v : orientedTarget[i])),
  };
}

// Center-preserving conjugates s X s^-1: the slice moves edge pieces and the
// face sequence brings the centers back, so only edges end up permuted.
export function buildEdgeCandidates(cube: Cube, positions: PiecePosN[], slices: Seq[], xs: Seq[]): Candidate[] {
  const faceletToPos = new Map<number, number>();
  positions.forEach((p, i) => p.facelets.forEach((fl) => faceletToPos.set(fl, i)));
  const centers = centerPositions(cube.n);
  const solved = createCube(cube.n);
  const out: Candidate[] = [];
  const seenPerm = new Set<string>();
  for (const s of slices) {
    const si = invertSeq(s);
    for (const x of xs) {
      const seq = [...s, ...x, ...si];
      // Centers must return to their face (as colors, not necessarily as
      // pieces: the classic pairing and parity algorithms cycle same-colored
      // centers).
      const after = cube.applyAll(solved, seq);
      if (!centers.every((p) => p.facelets.every((fl) => after[fl] === solved[fl]))) continue;
      const fp = faceletPermOf(cube, seq);
      const perm = piecePerm(positions, fp, faceletToPos);
      if (!perm.every((v) => v !== 65535)) continue;
      const pk = perm.join(",");
      if (seenPerm.has(pk)) continue;
      seenPerm.add(pk);
      out.push({ seq, perm });
    }
  }
  return out;
}

// Endgame beam over aimed library moves. A move can temporarily break good
// positions, so states are ranked by how many positions match their target,
// deduped by their label arrangement, and only the best `width` survive each
// level. Nodes keep parent links, never copied sequences.
export function aimBeam(
  labels: Uint8Array,
  target: number[],
  aimed: Array<{ perm: Perm; seq: Seq }>,
  width: number,
  depth: number,
  acceptBest = false,
): { seq: Seq; labels: Uint8Array } | null {
  const L = labels.length;
  const score = (a: Uint8Array): number => {
    let k = 0;
    for (let i = 0; i < L; i++) if (a[i] === target[i]) k++;
    return k;
  };
  interface Node {
    labels: Uint8Array;
    s: number;
    parent: Node | null;
    move: number;
  }
  const start = score(labels);
  void start;
  // FNV-1a over the labels: a collision only prunes one state, and numbers keep
  // the per-level set small enough for a wide beam.
  const key = (a: Uint8Array): number => {
    let h = 0x811c9dc5;
    for (let i = 0; i < a.length; i++) {
      h ^= a[i];
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h;
  };
  let frontier: Node[] = [{ labels, s: start, parent: null, move: -1 }];
  let best: Node | null = null;
  const seqOf = (node: Node): Seq => {
    const seq: Seq = [];
    for (let c: Node | null = node; c && c.parent; c = c.parent) seq.unshift(...aimed[c.move].seq);
    return seq;
  };
  for (let d = 0; d < depth; d++) {
    // Score buckets instead of a full sort: one pass, and each bucket dedupes
    // itself, so memory stays (L+1) x width no matter how wide the beam is.
    const buckets: Array<{ seen: Set<number>; nodes: Node[] }> = Array.from({ length: L + 1 }, () => ({ seen: new Set(), nodes: [] }));
    for (const node of frontier) {
      for (let m = 0; m < aimed.length; m++) {
        const perm = aimed[m].perm;
        const after = new Uint8Array(L);
        let s = 0;
        for (let i = 0; i < L; i++) {
          const v = node.labels[perm[i]];
          after[i] = v;
          if (v === target[i]) s++;
        }
        const bucket = buckets[s];
        if (bucket.nodes.length >= width) continue;
        const k = key(after);
        if (bucket.seen.has(k)) continue;
        bucket.seen.add(k);
        const child: Node = { labels: after, s, parent: node, move: m };
        if (s === L) return { seq: seqOf(child), labels: after };
        bucket.nodes.push(child);
      }
    }
    frontier = [];
    for (let s = L; s >= 0 && frontier.length < width; s--) {
      for (const node of buckets[s].nodes) {
        if (frontier.length >= width) break;
        frontier.push(node);
      }
    }
    if (frontier.length === 0) break;
    if (!best || frontier[0].s > best.s) best = frontier[0];
  }
  // No exact close: hand back the best arrangement seen so the caller can
  // re-greedy from an improved state instead of restarting from scratch.
  if (acceptBest && best && best.s > start) return { seq: seqOf(best), labels: best.labels };
  return null;
}

// Bidirectional variant: the forward beam climbs toward the target while a
// backward beam climbs from the target toward the start using inverse moves,
// and the two meet in the middle. Doubles the reachable depth for the same
// per-side width, which is what the 5x5 endgame needs.
export function aimBeamBidir(
  labels: Uint8Array,
  target: number[],
  aimed: Array<{ perm: Perm; seq: Seq }>,
  width: number,
  depth: number,
): { seq: Seq; labels: Uint8Array } | null {
  const L = labels.length;
  const goal = Uint8Array.from(target);
  const inv: Perm[] = aimed.map((c) => {
    const q = new Uint16Array(c.perm.length);
    for (let i = 0; i < c.perm.length; i++) q[c.perm[i]] = i;
    return q;
  });
  const key = (a: Uint8Array): number => {
    let h = 0x811c9dc5;
    for (let i = 0; i < a.length; i++) {
      h ^= a[i];
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h;
  };
  interface Node { labels: Uint8Array; s: number; path: number[]; }
  const expand = (frontier: Node[], perms: Perm[], want: Uint8Array): Node[] => {
    const buckets: Array<{ seen: Set<number>; nodes: Node[] }> = Array.from({ length: L + 1 }, () => ({ seen: new Set(), nodes: [] }));
    for (const node of frontier) for (let m = 0; m < perms.length; m++) {
      const perm = perms[m];
      const after = new Uint8Array(L);
      let s = 0;
      for (let i = 0; i < L; i++) {
        const v = node.labels[perm[i]];
        after[i] = v;
        if (v === want[i]) s++;
      }
      const bucket = buckets[s];
      if (bucket.nodes.length >= width) continue;
      const k = key(after);
      if (bucket.seen.has(k)) continue;
      bucket.seen.add(k);
      bucket.nodes.push({ labels: after, s, path: [...node.path, m] });
    }
    const next: Node[] = [];
    for (let s = L; s >= 0 && next.length < width; s--) {
      for (const node of buckets[s].nodes) {
        if (next.length >= width) break;
        next.push(node);
      }
    }
    return next;
  };
  const half = Math.ceil(depth / 2);
  const fwd = new Map<number, { labels: Uint8Array; path: number[] }>();
  let frontier: Node[] = [{ labels, s: 0, path: [] }];
  for (let d = 0; d < half; d++) {
    frontier = expand(frontier, aimed.map((c) => c.perm), goal);
    for (const node of frontier) fwd.set(key(node.labels), { labels: node.labels, path: node.path });
    if (frontier.length === 0) return null;
  }
  frontier = [{ labels: goal, s: 0, path: [] }];
  for (let d = 0; d < half; d++) {
    frontier = expand(frontier, inv, labels);
    for (const node of frontier) {
      const hit = fwd.get(key(node.labels));
      if (!hit || !hit.labels.every((v, i) => v === node.labels[i])) continue;
      const seq: Seq = [];
      for (const m of hit.path) seq.push(...aimed[m].seq);
      for (let j = node.path.length - 1; j >= 0; j--) seq.push(...aimed[node.path[j]].seq);
      return { seq, labels: Uint8Array.from(target) };
    }
    if (frontier.length === 0) return null;
  }
  return null;
}

// Pair every edge group: greedy over center-preserving candidates, then aimed
// 3-cycles and a beam search for the remainder. Leaves at most a parity pair
// for the shadow.
// Repair the wing orientations the shadow cannot see: aim the library at the
// oriented target from the already-paired state. Returns null when the parity
// class blocks it (then an odd slice is needed first).
function orientFix(cube: Cube, state: StateN, log?: (msg: string) => void): Seq | null {
  const pos = edgePositions(cube.n);
  const { labels, target } = orientedPair(state, pos, cube.n);
  const lib = edgeLibrary(cube);
  const close = aimBeam(labels, target, lib, 2000, 8) ?? aimBeamBidir(labels, target, lib, 1200, 12);
  if (close && log) log(`orient fix ${close.seq.length} moves`);
  return close ? close.seq : null;
}

// The center-preserving edge library: slices conjugated by face sequences.
export function edgeLibrary(cube: Cube): Candidate[] {
  const pos = edgePositions(cube.n);
  const slices: Seq[] = [];
  for (let face = 0; face < 6; face++) for (let depth = 2; depth < cube.n; depth++) for (const turn of [0, 1]) slices.push(sliceTurn(face, depth, turn));
  const faces: Move[][] = [];
  for (let face = 0; face < 6; face++) for (const turn of [0, 1]) faces.push([{ face, depth: 1, turn }]);
  const xs: Seq[] = [...faces];
  for (const f of faces) for (const g of faces) {
    if (g[0].face === f[0].face) continue;
    xs.push([...f, ...g, ...invertSeq(f)]);
    xs.push(commutator(f, g));
  }
  return buildEdgeCandidates(cube, pos, slices, xs);
}

export function solveEdges(cube: Cube, state: StateN, partial = false, log?: (msg: string) => void): Move[] {
  const n = cube.n;
  const pos = edgePositions(n);
  if (pos.length === 0) return [];
  const labels = pairLabels(state, pos);
  const target = pairTargets(state, pos, n);
  const score = (after: Uint8Array): number => {
    let k = 0;
    for (let i = 0; i < after.length; i++) if (after[i] === target[i]) k++;
    return k;
  };
  const cands = edgeLibrary(cube);
  let sortSolver: WingSolver | null = null;
  const good = (label: number, i: number): boolean => label === target[i];
  let seq: Seq = [];
  let cur = labels;
  for (let attempt = 0; attempt < 3 && score(cur) < pos.length; attempt++) {
    if (attempt > 0) {
      // Every library move is even per orbit, so an odd leftover on the midge
      // orbit is unreachable. A face quarter turn is odd there, so it moves
      // the state into a reachable class and the pairing restarts.
      const u: Seq = [{ face: 0, depth: 1, turn: attempt - 1 }];
      seq = [...seq, ...u];
      cur = apply(cur, positionPerm(cube, pos, u));
      if (log) log(`edges escape ${score(cur)}/${pos.length}`);
    }
    const g = greedy(cur, cands, { score, good, partial: true });
    seq = [...seq, ...g.seq];
    cur = g.labels;
    if (log) log(`edges greedy ${score(cur)}/${pos.length} cands ${cands.length}`);
    if (score(cur) === pos.length) break;
    // Aim every library move and let the closure search close. Bigger cubes
    // have more edge slots to finish, so they need wider, deeper beams.
    const wide = n >= 6;
    let close = wide
      ? null
      : aimBeam(cur, target, cands, n <= 4 ? 2000 : 2600, 8) ?? aimBeamBidir(cur, target, cands, 1500, n <= 4 ? 10 : 12);
    // An exact close is rare on the big cubes; accept the best improvement and
    // alternate with greedy until it stops paying.
    for (let round = 0; !close && wide && round < 4; round++) {
      const step = aimBeam(cur, target, cands, 2500, 8, true);
      if (!step) break;
      seq = [...seq, ...step.seq];
      cur = step.labels;
      const g2 = greedy(cur, cands, { score, good, partial: true });
      seq = [...seq, ...g2.seq];
      cur = g2.labels;
      if (log) log(`edges climb ${score(cur)}/${pos.length}`);
      close = aimBeam(cur, target, cands, 2500, 8);
    }
    if (close) {
      seq = [...seq, ...close.seq];
      cur = close.labels;
    }
    if (!close && wide) {
      // Heuristic search plateaus on 7x7; sort the wings exactly instead.
      // Pairing is the whole job of this stage: the shadow solve places the
      // paired dedges, so a complete sort ends it.
      sortSolver ??= buildWingSolver(cube, cands);
      const sort = planPairSort(sortSolver, cube, cube.applyAll(state, seq));
      if (sort) {
        seq = [...seq, ...sort];
        if (log) log(`edges paired exactly ${sort.length} moves`);
        return seq;
      }
      if (log) log("edges sort blocked");
    }
    if (log) log(`edges beam ${close ? "hit" : "miss"} ${score(cur)}/${pos.length}`);
  }
  if (score(cur) < pos.length && !partial) throw new Error(`edges stuck at ${score(cur)}/${pos.length}`);
  return seq;
}

// ---- 3x3 shadow -----------------------------------------------------------

// The 3x3 shadow of a reduced NxN cube: sample each outer facelet at the
// outermost position (corners are exact pieces, edge rows read one wing of a
// paired dedge). A reduced cube is solved iff its shadow is.
export function shadowOf(state: StateN, n: number): State {
  const out = new Uint8Array(54);
  const mid = Math.floor(n / 2);
  for (let f = 0; f < 6; f++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const R = r === 0 ? 0 : r === 1 ? mid : n - 1;
    const C = c === 0 ? 0 : c === 1 ? mid : n - 1;
    out[f * 9 + r * 3 + c] = state[f * n * n + R * n + C];
  }
  return out;
}

// Parity defects of the shadow as a 3x3 state, as a bitmask: 1 = corner/edge
// permutation parity differs, 2 = odd edge flip, 4 = corner twist not mod 3.
export function shadowParity(shadow: State): number {
  const cornerId = new Map<string, number>();
  CORNER_POSITIONS.forEach((p, i) => cornerId.set([...p.facelets].map((fl) => SOLVED[fl]).sort((a, b) => a - b).join(","), i));
  const edgeId = new Map<string, number>();
  EDGE_POSITIONS.forEach((p, i) => edgeId.set([...p.facelets].map((fl) => SOLVED[fl]).sort((a, b) => a - b).join(","), i));
  const permParity = (perm: number[]): number => {
    const seen = new Uint8Array(perm.length);
    let odd = 0;
    for (let i = 0; i < perm.length; i++) {
      if (seen[i]) continue;
      let len = 0;
      for (let j = i; !seen[j]; j = perm[j]) {
        seen[j] = 1;
        len++;
      }
      if (len % 2 === 0) odd ^= 1;
    }
    return odd;
  };
  const cp: number[] = [], ep: number[] = [];
  let flip = 0, twist = 0;
  CORNER_POSITIONS.forEach((p) => {
    const colors = [...p.facelets].map((fl) => shadow[fl]);
    cp.push(cornerId.get([...colors].sort((a, b) => a - b).join(",")) ?? 99);
    // The core orientation cocycles are the proven ones (the 3x3 solver's own
    // conventions), so the shadow check agrees with what solvePhases rejects.
    twist += cornerOrientation(shadow, p);
  });
  EDGE_POSITIONS.forEach((p) => {
    const colors = [...p.facelets].map((fl) => shadow[fl]);
    ep.push(edgeId.get([...colors].sort((a, b) => a - b).join(",")) ?? 99);
    flip ^= edgeOrientation(shadow, p);
  });
  let out = 0;
  if (permParity(cp) !== permParity(ep)) out |= 1;
  if (flip) out |= 2;
  if (twist % 3 !== 0) out |= 4;
  return out;
}

// Even-parity dedge swap: exchange two whole dedge groups with a pure wing
// 3-cycle word. Each orbit gets an even number of slot transpositions, so the
// wing permutation parity is untouched while the shadow sees one edge
// transposition -- exactly the corner/edge parity mismatch it needs fixed.
// The beam search that used to do this could miss the target.
function dedgeSwap(wingSolver: WingSolver, log?: (msg: string) => void): Move[] {
  const model = wingSolver.model;
  const [g1, g2] = [model.dedges[0], model.dedges[1]];
  const G = Uint8Array.from({ length: wingSolver.M }, (_, i) => i);
  for (const slots of wingSolver.orbits) {
    const at = new Set(slots);
    const a = g1.filter((k) => at.has(k));
    const b = g2.filter((k) => at.has(k));
    for (let i = 0; i < a.length; i++) [G[a[i]], G[b[i]]] = [G[b[i]], G[a[i]]];
  }
  const moves = permMoves(wingSolver, G);
  if (log) log(`dedge swap ${moves.length} moves`);
  return moves;
}

// A word that toggles the shadow's edge-flip bit (OLL parity). The classic
// pattern's effect is size-specific, so the slice depth is found by
// measurement per size: the first d whose word leaves the shadow with the flip
// bit set. On 6x6 that is d = 2 (shadow parity 2, centers intact); d = 1 is the
// 4x4 word, which on 6x6 never touches the shadow and explains the old repair
// loop's fixed point.
const flipWords = new Map<number, Move[]>();

export function shadowFlipWord(cube: Cube): Move[] {
  const n = cube.n;
  const cached = flipWords.get(n);
  if (cached) return cached;
  const solved = createCube(n);
  for (let d = 1; d <= n - 2; d++) {
    const word = classicParityPattern(d);
    if (shadowParity(shadowOf(cube.applyAll(solved, word), n)) & 2) {
      flipWords.set(n, word);
      return word;
    }
  }
  return sliceTurn(1, 2, 0);
}

// Full reduction solve for NxN: centers, edge pairing, then the 3x3 shadow.
// A reduced cube whose shadow is a legal 3x3 state is solved by outer turns
// only, so the shadow's solution lifts back without disturbing anything deep.
export function solveBig(cube: Cube, state: StateN, log?: (msg: string) => void): Move[] {
  const n = cube.n;
  let s = state;
  const out: Seq = [];
  const push = (moves: Seq): void => {
    s = cube.applyAll(s, moves);
    out.push(...moves);
  };
  push(solveCenters(cube, s, false, log));
  push(solveEdges(cube, s, false, log));

  // Reduce until the CUBE, not just the shadow, is solved. The loop repairs
  // the shadow's parity bits first, solves the shadow, and verifies the real
  // cube; a mismatch means a wing sits swapped inside its paired dedge (the
  // shadow samples one wing and cannot see it), which one odd slice plus a
  // re-reduction toggles.
  const solved = createCube(n);
  let wingSolver: WingSolver | null = null;
  for (let round = 0; round < 6; round++) {
    const bad = shadowParity(shadowOf(s, n));
    if (log) log(`shadow parity ${bad} round ${round}`);
    if (bad & 2) {
      push(shadowFlipWord(cube));
      push(solveCenters(cube, s, false, log));
      push(solveEdges(cube, s, false, log));
      continue;
    }
    if (bad & 1) {
      wingSolver ??= buildWingSolver(cube, edgeLibrary(cube));
      push(dedgeSwap(wingSolver, log));
      push(solveCenters(cube, s, false, log));
      continue;
    }
    for (const phase of solvePhases(shadowOf(s, n))) {
      push(phase.moves.map((code) => ({ face: Math.floor(code / 3), depth: 1, turn: code % 3 })));
    }
    if (s.every((v, i) => v === solved[i])) return out;
    if (log) log(`shadow clean but cube unsolved round ${round}`);
    if (n >= 5) {
      wingSolver ??= buildWingSolver(cube, edgeLibrary(cube));
      let plan = planWingFix(wingSolver, cube, s, log);
      if (plan.moves === null && n === 7 && plan.odd.length > 0) {
        // Odd wing residual. Orbit 0: the classic parity word is odd there and
        // leaves centers and the shadow solved. Orbit 1: no conjugation can
        // move that word (rotations preserve the orbits), but a layer-3 turn
        // is odd on orbit 1 only, and a center re-solve restores centers and
        // the shadow with net wing parity (0,1) -- proven in wings.test.ts.
        for (const o of plan.odd) {
          if (o === 0) push(ollParityWord());
          else {
            push(sliceTurn(1, 3, 0));
            push(solveCenters(cube, s, false, log));
          }
        }
        plan = planWingFix(wingSolver, cube, s, log);
      }
      const fix = plan.moves;
      if (fix) {
        push(fix);
        if (s.every((v, i) => v === solved[i])) return simplifySeq(out);
        if (log) log(`wing fix left the cube unsolved round ${round}`);
      } else if (log) log(`wing parity odd round ${round}`);
    } else {
      const of = orientFix(cube, s, log);
      if (of) {
        push(of);
        continue;
      }
    }
    push(sliceTurn(1, 2, 0));
    push(solveCenters(cube, s, false, log));
    push(solveEdges(cube, s, false, log));
  }
  throw new Error("reduction left the cube unsolved");
}
