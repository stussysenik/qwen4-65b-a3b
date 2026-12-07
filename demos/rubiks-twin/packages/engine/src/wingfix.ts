// Wing-correction planner for the reduction solver.
//
// After centers and dedges are done, a cube can still hold wings exchanged
// inside their dedges. The shadow samples one wing per dedge, so an exchanged
// dedge whose sampled wing is aligned looks solved while the cube is not.
// Outer turns keep dedges intact, so the 3x3 phase can never repair those.
//
// The edge library acts on the wing slots as A24 (all even permutations), so
// any EVEN product of dedge exchanges is constructible: one base 3-cycle is
// conjugated to any ordered triple by a precomputed table, and any even
// permutation decomposes into 3-cycles. Exchanging an even set of dedges and
// re-solving the shadow converges, because the exchange only moves the sampled
// wing of each targeted dedge back home.
//
// Conventions: same as the cube itself -- an action A means i receives the
// content of A[i] (out[i] = in[A[i]]).

import { Cube, edgePositions, faceOfFacelet, type Move } from "./nxn";

export interface WingModel {
  n: number;
  /** edgePositions indices of the wing slots. */
  slots: number[];
  /** facelets[k] = the two facelets of wing slot k. */
  facelets: Array<[number, number]>;
  /** dedges[d] = wing slot indices of dedge d. */
  dedges: number[][];
  dedgeOf: number[];
  slotOfFacelet: Int16Array;
}

export function wingModel(n: number): WingModel {
  const pos = edgePositions(n);
  const h = (n - 1) / 2;
  const slots: number[] = [];
  pos.forEach((p, i) => {
    const v = p.coords.find((c) => Math.abs(c) !== h) ?? 0;
    if (n % 2 === 1 && v === 0) return; // midge, not a wing
    slots.push(i);
  });
  const facelets = slots.map((i) => [pos[i].facelets[0], pos[i].facelets[1]] as [number, number]);
  const byDedge = new Map<string, number[]>();
  slots.forEach((i, k) => {
    const key = [faceOfFacelet(pos[i].facelets[0], n), faceOfFacelet(pos[i].facelets[1], n)].sort((a, b) => a - b).join(",");
    let arr = byDedge.get(key);
    if (!arr) byDedge.set(key, (arr = []));
    arr.push(k);
  });
  const dedges = [...byDedge.values()].map((g) => g.sort((a, b) => a - b));
  const dedgeOf = new Array(slots.length).fill(0);
  dedges.forEach((g, d) => g.forEach((k) => (dedgeOf[k] = d)));
  const slotOfFacelet = new Int16Array(6 * n * n).fill(-1);
  facelets.forEach(([f0, f1], k) => {
    slotOfFacelet[f0] = k;
    slotOfFacelet[f1] = k;
  });
  return { n, slots, facelets, dedges, dedgeOf, slotOfFacelet };
}

export interface WingAction {
  /** slot[i] = source slot of the content arriving at i (out[i] = in[slot[i]]). */
  slot: Uint8Array;
}

export function compose(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = a[b[i]];
  return out;
}

export function inverse(a: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) out[a[i]] = i;
  return out;
}

/** w2 after w1. */
export function composeActions(w2: WingAction, w1: WingAction): WingAction {
  return { slot: compose(w1.slot, w2.slot) };
}

export function inverseAction(w: WingAction): WingAction {
  return { slot: inverse(w.slot) };
}

export function moveAction(cube: Cube, m: Move, model: WingModel): WingAction {
  const q = cube.perm(m.face, m.depth, m.turn);
  const count = model.slots.length;
  const slot = new Uint8Array(count);
  for (let k = 0; k < count; k++) {
    const [f0, f1] = model.facelets[k];
    const k2 = model.slotOfFacelet[q[f0]];
    if (k2 < 0 || model.slotOfFacelet[q[f1]] !== k2) throw new Error("wing moved off the wing slots");
    slot[k] = k2;
  }
  return { slot };
}

// ---- 3-cycle construction -------------------------------------------------

export interface WingGenerator {
  action: WingAction;
  moves: Move[];
}

export interface WingSolver {
  model: WingModel;
  gens: WingGenerator[];
  invGens: WingGenerator[];
  /** Base 3-cycle word (generator indices, applied in order). */
  base: number[];
  basePoints: [number, number, number];
  /** Conjugator table: index (x*M+y)*M+z -> encoded generator word q with q(basePoints) = (x,y,z). */
  table: Float64Array;
  M: number;
  /** Radix of the table's word encoding: gens.length + 1. */
  wordBase: number;
}

// Words are stored as exact integers (Float64 holds base^3 for any base here).
function encodeWord(w: readonly number[], base: number): number {
  let code = 0;
  for (let i = w.length - 1; i >= 0; i--) code = code * base + (w[i] + 1);
  return code;
}

function decodeWord(code: number, base: number): number[] {
  const w: number[] = [];
  while (code > 0) {
    w.push((code % base) - 1);
    code = Math.floor(code / base);
  }
  return w;
}

function invertMoves(moves: readonly Move[]): Move[] {
  return [...moves].reverse().map((m) => ({ face: m.face, depth: m.depth, turn: m.turn === 1 ? 1 : 2 - m.turn }));
}

/** Generator list, base 3-cycle and conjugation table for one cube size. */
export function buildWingSolver(cube: Cube, library: ReadonlyArray<{ seq: Move[] }>): WingSolver {
  const model = wingModel(cube.n);
  const M = model.slots.length;
  const seen = new Map<string, WingGenerator>();
  for (const cand of library) {
    let action: WingAction = { slot: Uint8Array.from(model.slots.map((_, k) => k)) };
    for (const m of cand.seq) action = composeActions(moveAction(cube, m, model), action);
    const key = Array.from(action.slot).join(",");
    if (!seen.has(key)) seen.set(key, { action, moves: cand.seq });
  }
  const gens = [...seen.values()];
  const invGens = gens.map((g) => ({ action: inverseAction(g.action), moves: invertMoves(g.moves) }));

  // A 2-generator word that is exactly one 3-cycle.
  let base: number[] | null = null;
  let basePoints: [number, number, number] = [0, 0, 0];
  outer: for (let a = 0; a < gens.length; a++) {
    for (let b = 0; b < gens.length; b++) {
      const p = compose(gens[a].action.slot, gens[b].action.slot);
      let start = -1;
      let len = 0;
      for (let i = 0; i < M; i++) {
        if (p[i] === i) continue;
        len++;
        if (start < 0) start = i;
      }
      if (len !== 3) continue;
      let j = start;
      for (let t = 0; t < 3; t++) j = p[j];
      if (j !== start) continue;
      base = [a, b];
      basePoints = [start, p[start], p[p[start]]];
      break outer;
    }
  }
  if (!base) throw new Error("no 3-cycle generator word in the library");

  // Fill every ordered triple with a conjugator q, depth 2 first, then keep
  // growing words until the table stops changing (6x6+ needs depth 3-4).
  const wordBase = gens.length + 1;
  const table = new Float64Array(M * M * M).fill(-1);
  const [x0, y0, z0] = basePoints;
  for (let a = 0; a < gens.length; a++) {
    const pa = gens[a].action.slot;
    for (let b = 0; b < gens.length; b++) {
      const pb = gens[b].action.slot;
      // word [a, b] acts as pa . pb
      const idx = (pa[pb[x0]] * M + pa[pb[y0]]) * M + pa[pb[z0]];
      if (table[idx] === -1) table[idx] = encodeWord([a, b], wordBase);
    }
  }
  const MAX_Q = 4;
  for (let pass = 0; pass < MAX_Q; pass++) {
    let changed = false;
    for (let t = 0; t < table.length; t++) {
      if (table[t] !== -1) continue;
      const x = (t / M / M) | 0;
      const y = ((t / M) | 0) % M;
      const z = t % M;
      if (x === y || y === z || x === z) continue;
      for (let g = 0; g < gens.length; g++) {
        const inv = invGens[g].action.slot;
        const t2 = (inv[x] * M + inv[y]) * M + inv[z];
        const code = table[t2];
        if (code === -1 || decodeWord(code, wordBase).length >= MAX_Q) continue;
        table[t] = encodeWord([g, ...decodeWord(code, wordBase)], wordBase);
        changed = true;
        break;
      }
    }
    if (!changed) break;
  }
  return { model, gens, invGens, base, basePoints, table, M, wordBase };
}

export interface WingStep {
  gen: number;
  inv: boolean;
}

export function stepAction(solver: WingSolver, s: WingStep): WingAction {
  return s.inv ? solver.invGens[s.gen].action : solver.gens[s.gen].action;
}

export function stepMoves(solver: WingSolver, s: WingStep): Move[] {
  return s.inv ? solver.invGens[s.gen].moves : solver.gens[s.gen].moves;
}

/** A generator word realizing exactly the 3-cycle (a b c): a->b->c->a. */
export function realize(solver: WingSolver, a: number, b: number, c: number): WingStep[] {
  const { M, table, base, wordBase } = solver;
  const code = table[(a * M + b) * M + c];
  if (code === -1) throw new Error(`no conjugator for triple ${a},${b},${c}`);
  const q = decodeWord(code, wordBase);
  const out: WingStep[] = q.map((g) => ({ gen: g, inv: false }));
  for (const g of base) out.push({ gen: g, inv: false });
  for (let i = q.length - 1; i >= 0; i--) out.push({ gen: q[i], inv: true });
  return out;
}

function cyclePerm(len: number, c: [number, number, number]): Uint8Array {
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) out[i] = i;
  const [a, b, d] = c;
  out[a] = b;
  out[b] = d;
  out[d] = a;
  return out;
}

/** Decompose an even permutation into 3-cycles c_k with c_m . ... . c_1 . G = id. */
export function decompose(G: Uint8Array): Array<[number, number, number]> {
  let R = G.slice();
  const cycles: Array<[number, number, number]> = [];
  const apply = (c: [number, number, number]): void => {
    const p = cyclePerm(R.length, c);
    const out = new Uint8Array(R.length);
    for (let i = 0; i < R.length; i++) out[i] = p[R[i]];
    R = out;
  };
  while (true) {
    let x = -1;
    for (let i = 0; i < R.length; i++) if (R[i] !== i) { x = i; break; }
    if (x < 0) break;
    const y = R[x];
    const z = R[y];
    if (z === x) {
      let u = -1;
      for (let i = 0; i < R.length; i++) if (i !== x && i !== y && R[i] !== i && R[R[i]] === i) { u = i; break; }
      if (u < 0) throw new Error("odd permutation");
      const v = R[u];
      cycles.push([y, u, v]);
      apply([y, u, v]);
      cycles.push([x, y, u]);
      apply([x, y, u]);
    } else {
      cycles.push([x, z, y]);
      apply([x, z, y]);
    }
  }
  return cycles;
}

/**
 * Real moves whose wing receive-permutation is exactly G (G must be even).
 * Applying them to a solved cube leaves every wing where G sends it.
 */
export function permMoves(solver: WingSolver, G: Uint8Array): Move[] {
  const word: WingStep[] = [];
  for (const c of decompose(G)) word.push(...realize(solver, c[0], c[2], c[1]));
  return word.flatMap((s) => stepMoves(solver, s));
}

/** Permutation parity: 0 even, 1 odd. */
export function parity(p: Uint8Array): 0 | 1 {
  const seen = new Uint8Array(p.length);
  let odd = 0;
  for (let i = 0; i < p.length; i++) {
    if (seen[i]) continue;
    let len = 0;
    for (let j = i; !seen[j]; j = p[j]) {
      seen[j] = 1;
      len++;
    }
    if (len % 2 === 0) odd ^= 1;
  }
  return odd as 0 | 1;
}

/**
 * Wing permutation home -> now, read from colors, fixed to an even gauge.
 * The two wings of a dedge share colors, so the exact permutation is only
 * known up to swapping each dedge's pair; choosing the even representative
 * makes it realizable (the wing group is A24), and any mismatch left is an
 * even set of within-dedge swaps.
 */
export function readWingPerm(s: Uint8Array, model: WingModel): Uint8Array {
  const M = model.slots.length;
  const W = new Uint8Array(M).fill(255);
  const face = (f: number): number => faceOfFacelet(f, model.n);
  const keyOf = (k: number, color: (f: number) => number): string => {
    const [f0, f1] = model.facelets[k];
    return [color(f0), color(f1)].sort((a, b) => a - b).join(",");
  };
  const group = (color: (f: number) => number): Map<string, number[]> => {
    const m = new Map<string, number[]>();
    for (let k = 0; k < M; k++) {
      const key = keyOf(k, color);
      const arr = m.get(key);
      if (arr) arr.push(k);
      else m.set(key, [k]);
    }
    return m;
  };
  const homes = group(face);
  const nows = group((f) => s[f]);
  for (const [key, hs] of homes) {
    const ps = nows.get(key);
    if (!ps || ps.length !== hs.length || hs.length % 2 !== 0) throw new Error(`wing colors ${key} do not pair up`);
    for (let i = 0; i < hs.length; i++) W[hs[i]] = ps[i];
  }
  if (W.some((v) => v === 255)) throw new Error("wing permutation incomplete");
  if (parity(W) === 1) {
    const [a, b] = model.dedges[0];
    [W[a], W[b]] = [W[b], W[a]];
  }
  return W;
}

/**
 * Moves that bring every wing home: the even-gauge permutation, then a
 * transposition inside each dedge still showing wrong colors. Null when the
 * residual is not an even set of transpositions -- only an inner slice turn
 * can change the wing parity, and the caller re-reduces instead.
 */
export function planWingFix(solver: WingSolver, cube: Cube, s: Uint8Array): Move[] | null {
  const model = solver.model;
  const face = (f: number): number => faceOfFacelet(f, model.n);
  const isWrong = (st: Uint8Array, k: number): boolean => {
    const [f0, f1] = model.facelets[k];
    return st[f0] !== face(f0) || st[f1] !== face(f1);
  };
  const moves = permMoves(solver, readWingPerm(s, model));
  const t = cube.applyAll(s, moves);
  const G = Uint8Array.from({ length: solver.M }, (_, i) => i);
  let odd = 0;
  for (const g of model.dedges) {
    const bad = g.filter((k) => isWrong(t, k));
    if (bad.length === 0) continue;
    if (bad.length !== 2) return null;
    [G[bad[0]], G[bad[1]]] = [G[bad[1]], G[bad[0]]];
    odd ^= 1;
  }
  if (odd) return null;
  const fix = permMoves(solver, G);
  const u = cube.applyAll(t, fix);
  if (model.slots.some((_, k) => isWrong(u, k))) return null;
  return moves.concat(fix);
}

/**
 * Real moves that exchange the two wings of each named dedge (an even number
 * of dedges), leaving every other wing slot's content in place.
 */
export function dedgeSwapMoves(solver: WingSolver, dedges: readonly number[]): Move[] {
  if (dedges.length % 2 !== 0) throw new Error("an odd number of dedge swaps is not an even permutation");
  const G = Uint8Array.from({ length: solver.M }, (_, i) => i);
  for (const d of dedges) {
    const [a, b] = solver.model.dedges[d];
    [G[a], G[b]] = [G[b], G[a]];
  }
  return permMoves(solver, G);
}
