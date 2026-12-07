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
  /** Slot orbits under the generators; every generator is even on each. */
  orbits: number[][];
  orbitOf: Uint8Array;
  /** Per orbit: base 3-cycle word (generator indices, applied in order) and its points. */
  bases: Array<{ base: number[]; points: [number, number, number] }>;
  /** Conjugator table: index (x*M+y)*M+z -> encoded generator word q with q(base) = (x,y,z). */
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

  // Orbit decomposition: generators preserve each orbit and are even on it,
  // so a per-orbit even permutation is the realizable target.
  const orbitOf = new Uint8Array(M).fill(255);
  const orbits: number[][] = [];
  for (let s = 0; s < M; s++) {
    if (orbitOf[s] !== 255) continue;
    const members: number[] = [];
    const queue = [s];
    orbitOf[s] = orbits.length;
    while (queue.length) {
      const q = queue.pop()!;
      members.push(q);
      for (const g of gens) {
        const t = g.action.slot[q];
        if (orbitOf[t] === 255) {
          orbitOf[t] = orbits.length;
          queue.push(t);
        }
      }
    }
    orbits.push(members.sort((a, b) => a - b));
  }

  // One 2-generator 3-cycle per orbit: conjugation never leaves an orbit, so
  // a single base only ever covers its own.
  const bases: Array<{ base: number[]; points: [number, number, number] }> = [];
  for (const slots of orbits) {
    const inOrbit = new Set(slots);
    let found: { base: number[]; points: [number, number, number] } | null = null;
    for (let a = 0; a < gens.length && !found; a++) {
      for (let b = 0; b < gens.length; b++) {
        const p = compose(gens[a].action.slot, gens[b].action.slot);
        let start = -1;
        let len = 0;
        let ok = true;
        for (let i = 0; i < M && ok; i++) {
          if (p[i] === i) continue;
          if (!inOrbit.has(i)) ok = false;
          len++;
          if (start < 0) start = i;
        }
        if (!ok || len !== 3) continue;
        let j = start;
        for (let t = 0; t < 3; t++) j = p[j];
        if (j !== start) continue;
        found = { base: [a, b], points: [start, p[start], p[p[start]]] };
        break;
      }
    }
    if (!found) throw new Error("no 3-cycle generator word in the library");
    bases.push(found);
  }

  // Fill every ordered triple with a conjugator q, depth 2 first, then keep
  // growing words until the table stops changing (6x6+ needs depth 3-4).
  const wordBase = gens.length + 1;
  const table = new Float64Array(M * M * M).fill(-1);
  for (const { points: [x0, y0, z0] } of bases) {
    for (let a = 0; a < gens.length; a++) {
      const pa = gens[a].action.slot;
      for (let b = 0; b < gens.length; b++) {
        const pb = gens[b].action.slot;
        // word [a, b] acts as pa . pb
        const idx = (pa[pb[x0]] * M + pa[pb[y0]]) * M + pa[pb[z0]];
        if (table[idx] === -1) table[idx] = encodeWord([a, b], wordBase);
      }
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
  return { model, gens, invGens, orbits, orbitOf, bases, table, M, wordBase };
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
  const { M, table, bases, orbitOf, wordBase } = solver;
  const code = table[(a * M + b) * M + c];
  if (code === -1) throw new Error(`no conjugator for triple ${a},${b},${c}`);
  const q = decodeWord(code, wordBase);
  const out: WingStep[] = q.map((g) => ({ gen: g, inv: false }));
  for (const g of bases[orbitOf[a]].base) out.push({ gen: g, inv: false });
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
      // A 2-cycle must pair with any other moved element (u's cycle shrinks by
      // one per round), not only with another 2-cycle -- an even permutation
      // like (x y)(a b c d) has none.
      let u = -1;
      for (let i = 0; i < R.length; i++) if (i !== x && i !== y && R[i] !== i) { u = i; break; }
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
  for (const slots of solver.orbits) {
    const at = new Map(slots.map((s, k) => [s, k]));
    const sub = new Uint8Array(slots.length);
    for (let k = 0; k < slots.length; k++) {
      const t = at.get(G[slots[k]]);
      if (t === undefined) throw new Error("wing permutation crosses orbits");
      sub[k] = t;
    }
    for (const c of decompose(sub)) word.push(...realize(solver, slots[c[0]], slots[c[2]], slots[c[1]]));
  }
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
export function readWingPerm(s: Uint8Array, model: WingModel, orbits?: readonly number[][]): Uint8Array {
  const M = model.slots.length;
  const W = new Uint8Array(M).fill(255);
  const face = (f: number): number => faceOfFacelet(f, model.n);
  // Pieces never leave their orbit, so homes and currents pair within one.
  const orbitOf = new Uint8Array(M);
  (orbits ?? [[...Array(M).keys()]]).forEach((slots, o) => slots.forEach((k) => (orbitOf[k] = o)));
  const keyOf = (k: number, color: (f: number) => number): string => {
    const [f0, f1] = model.facelets[k];
    return `${orbitOf[k]}:${[color(f0), color(f1)].sort((a, b) => a - b).join(",")}`;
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
    if (!ps || ps.length !== hs.length) throw new Error(`wing colors ${key} do not pair up`);
    for (let i = 0; i < hs.length; i++) W[hs[i]] = ps[i];
  }
  if (W.some((v) => v === 255)) throw new Error("wing permutation incomplete");
  // Even gauge per orbit: swap two slots of one dedge (same orbit, same
  // colors) until each orbit's restriction is even.
  for (const slots of orbits ?? [[...Array(M).keys()]]) {
    const at = new Map(slots.map((k, i) => [k, i]));
    const sub = new Uint8Array(slots.length);
    slots.forEach((k, i) => (sub[i] = at.get(W[k])!));
    if (parity(sub) === 0) continue;
    const dedge = model.dedges.find((g) => g.filter((k) => at.has(k)).length >= 2);
    if (!dedge) throw new Error("no dedge to gauge the wing parity");
    const pair = dedge.filter((k) => at.has(k)).slice(0, 2);
    [W[pair[0]], W[pair[1]]] = [W[pair[1]], W[pair[0]]];
  }
  return W;
}

export interface WingFixPlan {
  /** Moves that bring every wing home, when the residual is even per orbit. */
  moves: Move[] | null;
  /** Orbits whose residual permutation is odd: only a slice or a parity word toggles those. */
  odd: number[];
}

/**
 * Moves that bring every wing home: the even-gauge color permutation, then a
 * transposition inside each dedge still showing wrong colors. Null moves when
 * the residual is not an even permutation per orbit -- only a slice, or a word
 * odd on that orbit, can change the wing parity -- and the caller re-reduces
 * or applies a parity word instead.
 */
export function planWingFix(solver: WingSolver, cube: Cube, s: Uint8Array, log?: (msg: string) => void): WingFixPlan {
  const model = solver.model;
  const face = (f: number): number => faceOfFacelet(f, model.n);
  const isWrong = (st: Uint8Array, k: number): boolean => {
    const [f0, f1] = model.facelets[k];
    return st[f0] !== face(f0) || st[f1] !== face(f1);
  };
  const moves = permMoves(solver, readWingPerm(s, model, solver.orbits));
  const t = cube.applyAll(s, moves);
  const G = Uint8Array.from({ length: solver.M }, (_, i) => i);
  // Pair the wrong slots of each dedge within one orbit (a transposition
  // across orbits is not even per orbit), then require every orbit's total to
  // be even so it is realizable as a whole.
  const pending: number[][] = solver.orbits.map(() => []);
  for (const g of model.dedges) {
    const bad = g.filter((k) => isWrong(t, k));
    for (let o = 0; o < solver.orbits.length; o++) {
      const at = new Set(solver.orbits[o]);
      pending[o].push(...bad.filter((k) => at.has(k)));
    }
  }
  // Pair wrong slots and realize the transpositions: the wing group is A24 per
  // orbit, so the permutation is constructible exactly when each orbit's
  // restriction is even. An even COUNT of slots is not an even permutation --
  // two slots make one transposition -- so check the parity itself.
  for (let o = 0; o < pending.length; o++) {
    const bs = pending[o];
    for (let i = 0; i + 1 < bs.length; i += 2) [G[bs[i]], G[bs[i + 1]]] = [G[bs[i + 1]], G[bs[i]]];
  }
  const odd: number[] = [];
  for (let o = 0; o < solver.orbits.length; o++) {
    const slots = solver.orbits[o];
    const at = new Map(slots.map((k, i) => [k, i]));
    const sub = new Uint8Array(slots.length);
    slots.forEach((k, i) => (sub[i] = at.get(G[k])!));
    if (parity(sub) === 1) odd.push(o);
  }
  if (odd.length > 0) {
    if (log) log(`wing fix odd on orbit ${odd.join(",")}`);
    return { moves: null, odd };
  }
  const fix = permMoves(solver, G);
  const u = cube.applyAll(t, fix);
  if (model.slots.some((_, k) => isWrong(u, k))) return { moves: null, odd: [] };
  return { moves: moves.concat(fix), odd: [] };
}

/**
 * The classic OLL-parity pattern with the r/l slices spanning the outermost d
 * inner layers (r = wide(d+1) then outer back). Its effect is size-specific:
 * which d actually flips a dedge depends on n, so callers pick d by measuring
 * `shadowParity`, never by remembering an algorithm.
 */
export function classicParityPattern(d: number): Move[] {
  const f = (face: number) => (turn: number): Move => ({ face, depth: 1, turn });
  const w = (face: number) => (turn: number): Move => ({ face, depth: d + 1, turn });
  const inv = (t: number): number => (t === 1 ? 1 : t === 0 ? 2 : 0);
  const R = f(1), Rw = w(1), L = f(4), Lw = w(4), B = f(5), U = f(0), F = f(2);
  const r = (t: number): Move[] => [Rw(t), R(inv(t))];
  const l = (t: number): Move[] => [Lw(t), L(inv(t))];
  return [
    ...r(1), B(1), U(1), ...l(0), U(1), ...r(2), U(1), ...r(0), U(1),
    F(1), ...r(0), F(1), ...l(2), B(1), ...r(1),
  ];
}

/**
 * The classic OLL-parity word (`r2 B2 U2 l U2 r' U2 r U2 F2 r F2 l' B2 r2`).
 * On 7x7 it swaps two wings of orbit 0 while centers and the 3x3 shadow stay
 * solved (proven in wings.test.ts) -- the one parity toggle the even 3-cycle
 * fix cannot realize, since face turns are even per orbit and only slices are
 * odd. Call it for n = 7 only: its orbit effect is size-specific, and no
 * conjugation can move it to the other orbit (rotations preserve wing orbits,
 * also proven in wings.test.ts).
 */
export function ollParityWord(): Move[] {
  return classicParityPattern(1);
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

/**
 * Sort every wing into its dedge group (pairing as an exact permutation
 * problem): assign each dedge's own wings to its slots, orbit by orbit, and
 * realize that block permutation. Null when an orbit needs an odd block
 * permutation and no within-dedge swap can repair it.
 */
export function planPairSort(solver: WingSolver, cube: Cube, s: Uint8Array): Move[] | null {
  const model = solver.model;
  const W = readWingPerm(s, model, solver.orbits);
  const A = new Uint8Array(solver.M);
  for (const g of model.dedges) {
    for (const slots of solver.orbits) {
      const inOrbit = new Set(slots);
      const here = g.filter((k) => inOrbit.has(k));
      const wings = g.map((h) => W[h]).filter((w) => inOrbit.has(w)).sort((a, b) => a - b);
      if (here.length !== wings.length) return null;
      here.forEach((slot, k) => (A[slot] = wings[k]));
    }
  }
  // Each orbit's block permutation must be even; a swap inside one dedge
  // keeps the grouping and flips exactly that orbit's parity.
  for (const slots of solver.orbits) {
    const at = new Map(slots.map((k, i) => [k, i]));
    const sub = new Uint8Array(slots.length);
    slots.forEach((k, i) => (sub[i] = at.get(A[k])!));
    if (parity(sub) === 0) continue;
    const dedge = model.dedges.find((g) => g.filter((k) => at.has(k)).length >= 2);
    if (!dedge) return null;
    const pair = dedge.filter((k) => at.has(k)).slice(0, 2);
    [A[pair[0]], A[pair[1]]] = [A[pair[1]], A[pair[0]]];
  }
  const moves = permMoves(solver, A);
  // Verify the dedges really are color-consistent before handing them back.
  const t = cube.applyAll(s, moves);
  for (const g of model.dedges) {
    const keys = new Set(g.map((k) => [t[model.facelets[k][0]], t[model.facelets[k][1]]].sort((a, b) => a - b).join(",")));
    if (keys.size !== 1) return null;
  }
  return moves;
}
