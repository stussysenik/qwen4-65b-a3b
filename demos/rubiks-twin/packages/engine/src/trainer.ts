import { CORNER_POSITIONS, EDGE_POSITIONS, SOLVED } from "./core";
import { Cube, createCube, type Move, type StateN } from "./nxn";

// A drill case is only offered after checkLL proves, numerically, that its alg
// is a legal last-layer operation: first two layers intact, LL pieces oriented,
// and the inverse alg sets up a state the alg solves. A remembered alg is a
// rumour until the engine confirms it.

const FACE_OF: Record<string, number> = { U: 0, R: 1, F: 2, D: 3, L: 4, B: 5 };
const OPPOSITE = [3, 4, 5, 0, 1, 2];

function invert(m: Move): Move {
  return { face: m.face, depth: m.depth, turn: m.turn === 0 ? 2 : m.turn === 2 ? 0 : 1 };
}

function expand(base: Move[], turn: number): Move[] {
  if (turn === 0) return base;
  if (turn === 1) return [...base, ...base];
  return [...base].reverse().map(invert);
}

// WCA-style tokens on an n x n cube: U D L R F B, wide u d l r f b (outer two
// layers), slices M E S, rotations x y z, each with ' or 2.
export function parseAlg(src: string, n = 3): Move[] {
  const out: Move[] = [];
  for (const token of src.trim().split(/\s+/)) {
    if (!token) continue;
    const c = token[0];
    const suffix = token.slice(1);
    if (suffix !== "" && suffix !== "'" && suffix !== "2") throw new Error(`bad token: ${token}`);
    const turn = suffix === "2" ? 1 : suffix === "'" ? 2 : 0;
    const upper = c.toUpperCase();
    const face = FACE_OF[upper];
    if (face !== undefined && c === upper) {
      out.push(...expand([{ face, depth: 1, turn: 0 }], turn));
    } else if (face !== undefined) {
      if (n < 2) throw new Error(`wide move on 1x1: ${token}`);
      out.push(...expand([{ face, depth: 2, turn: 0 }], turn));
    } else if (upper === "X" || upper === "Y" || upper === "Z") {
      const axis = [1, 0, 2]["XYZ".indexOf(upper)];
      out.push(...expand([{ face: axis, depth: n - 1, turn: 0 }, { face: OPPOSITE[axis], depth: 1, turn: 2 }], turn));
    } else if (upper === "M" || upper === "E" || upper === "S") {
      // M follows L, E follows D, S follows F: the wide turn minus the outer face.
      const follow = upper === "M" ? 4 : upper === "E" ? 3 : 2;
      out.push(...expand([{ face: follow, depth: 2, turn: 0 }, { face: follow, depth: 1, turn: 2 }], turn));
    } else {
      throw new Error(`bad token: ${token}`);
    }
  }
  return out;
}

export interface DrillEntry {
  name: string;
  alg: string;
  /** True for PLL-style algs: the last layer must stay oriented (pure permutation). */
  permOnly?: boolean;
}

export interface DrillCase {
  name: string;
  alg: string;
  moves: Move[];
  /** The case the user must solve: alg' applied to a solved cube. */
  caseState: StateN;
  /** Canonical signature modulo a leading AUF (U rotation). */
  key: string;
  /** 2-look grouping: which step of the two-step method this case belongs to. */
  subset: string;
}

export interface DrillBuild {
  cases: DrillCase[];
  rejected: Array<{ name: string; why: string }>;
}

const isLL = (facelets: readonly number[]): boolean => facelets.some((fl) => Math.floor(fl / 9) === 0);

export function buildDrill(entries: readonly DrillEntry[]): DrillBuild {
  const cube = new Cube(3);
  const solved = createCube(3);
  const same = (a: StateN, b: StateN): boolean => a.every((v, i) => v === b[i]);
  // AUF normalization is one-sided (the min over U rotations); two algs for the
  // same case differing by a trailing U are distinct keys, which is acceptable:
  // the gate is a filter, not a case classifier.
  const keyOf = (s: StateN): string => {
    let best = "";
    let t = s;
    for (let k = 0; k < 4; k++) {
      const str = Array.from(t).join(",");
      if (k === 0 || str < best) best = str;
      t = cube.apply(t, { face: 0, depth: 1, turn: 0 });
    }
    return best;
  };
  const solvedKey = keyOf(solved);
  const check = (s: StateN, permOnly: boolean): string | null => {
    for (let f = 0; f < 6; f++) if (s[f * 9 + 4] !== SOLVED[f * 9 + 4]) return `center ${"URFDLB"[f]} moved`;
    for (const p of CORNER_POSITIONS) {
      const fl = p.facelets;
      if (!isLL(fl)) {
        if (fl.some((i) => s[i] !== SOLVED[i])) return "corner outside the last layer";
      } else if (permOnly) {
        const u = fl.find((i) => Math.floor(i / 9) === 0)!;
        if (s[u] !== SOLVED[u]) return "last-layer corner twisted";
      }
    }
    for (const p of EDGE_POSITIONS) {
      const fl = p.facelets;
      if (!isLL(fl)) {
        if (fl.some((i) => s[i] !== SOLVED[i])) return "edge outside the last layer";
      } else if (permOnly) {
        const u = fl.find((i) => Math.floor(i / 9) === 0)!;
        if (s[u] !== SOLVED[u]) return "last-layer edge flipped";
      }
    }
    if (keyOf(s) === solvedKey) return "no case (solved up to AUF)";
    return null;
  };
  const cases: DrillCase[] = [];
  const rejected: DrillBuild["rejected"] = [];
  const byKey = new Map<string, string>();
  for (const entry of entries) {
    let moves: Move[];
    try {
      moves = parseAlg(entry.alg);
    } catch (e) {
      rejected.push({ name: entry.name, why: `parse: ${(e as Error).message}` });
      continue;
    }
    const s = cube.applyAll(solved, moves);
    const why = check(s, entry.permOnly === true);
    if (why !== null) {
      rejected.push({ name: entry.name, why });
      continue;
    }
    const inv = [...moves].reverse().map(invert);
    const caseState = cube.applyAll(solved, inv);
    if (!same(cube.applyAll(caseState, moves), solved)) {
      rejected.push({ name: entry.name, why: "roundtrip failed" });
      continue;
    }
    // AUF before and after are left and right multiplication, so the case is
    // the double coset <U> alg^-1 <U>; generate all 16 members from the moves.
    const us = (k: number): Move[] => Array.from({ length: k }, () => ({ face: 0, depth: 1, turn: 0 }));
    let key = "";
    for (let b = 0; b < 4; b++) {
      for (let a = 0; a < 4; a++) {
        const str = Array.from(cube.applyAll(solved, [...us(b), ...inv, ...us(a)])).join(",");
        if (key === "" || str < key) key = str;
      }
    }
    const dup = byKey.get(key);
    if (dup !== undefined) {
      rejected.push({ name: entry.name, why: `same case as ${dup}` });
      continue;
    }
    byKey.set(key, entry.name);
    // 2-look grouping: OLL step 1 only orients edges, step 2 only corners;
    // PLL step 1 fixes corners, step 2 fixes edges once the corners are home.
    const home = (positions: ReadonlyArray<{ facelets: readonly number[] }>): boolean =>
      positions.every((p) => p.facelets.every((fl) => caseState[fl] === SOLVED[fl]));
    const oriented = (positions: ReadonlyArray<{ facelets: readonly number[] }>): boolean =>
      positions.every((p) => {
        const u = p.facelets.find((fl) => Math.floor(fl / 9) === 0)!;
        return caseState[u] === SOLVED[u];
      });
    const subset = entry.permOnly === true
      ? home(CORNER_POSITIONS) ? "PLL edges" : "PLL corners"
      : oriented(EDGE_POSITIONS) ? "OLL corners" : "OLL edges";
    cases.push({ name: entry.name, alg: entry.alg, moves, caseState, key, subset });
  }
  return { cases, rejected };
}

// Standard PLL algs. Names are labels: the gate proves each alg is a legal LL
// permutation and that cases are distinct up to AUF, not that the label is
// official -- a legal but mislabeled alg passes, so treat names as best effort.
const PLL: Array<[string, string]> = [
  ["Aa", "x R' U R' D2 R U' R' D2 R2 x'"],
  ["Ab", "x R2 D2 R U R' D2 R U' R x'"],
  ["E", "x' R U' R' D R U R' D' R U R' D R U' R' D' x"],
  ["F", "R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R"],
  ["Ga", "R2 U R' U R' U' R U' R2 U' D R' U R D'"],
  ["Gb", "R' U' R U D' R2 U R' U R U' R U' R2 D"],
  ["Gc", "R2 U' R U' R U R' U R2 U D' R U' R' D"],
  ["Gd", "R U R' U' D R2 U' R U' R' U R' U R2 D'"],
  ["H", "M2 U M2 U2 M2 U M2"],
  ["Ja", "R' U L' U2 R U' R' U2 R L"],
  ["Jb", "R U R' F' R U R' U' R' F R2 U' R' U'"],
  ["Na", "R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'"],
  ["Nb", "R' U R U' R' F' U' F R U R' F R' F' R U' R"],
  ["Ra", "R U' R' U' R U R D R' U' R D' R' U2 R'"],
  ["Rb", "R' U2 R U2 R' F R U R' U' R' F' R2"],
  ["T", "R U R' U' R' F R2 U' R' U' R U R' F'"],
  ["Ua", "R U' R U R U R U' R' U' R2"],
  ["Ub", "R2 U R U R' U' R' U' R' U R'"],
  ["V", "R' U R' U' R D' R' D R' U D' R2 U' R2 D R2"],
  ["Y", "F R U' R' U' R U R' F' R U R' U' R' F R F'"],
  ["Z", "M2 U M2 U M' U2 M2 U2 M' U2"],
];

export const PLL_CASES: DrillEntry[] = PLL.map(([name, alg]) => ({ name, alg, permOnly: true }));

// OLL algs orient the last layer, so they leave it unoriented as a state: the
// gate checks F2L intact and LL pieces only, never orientation. Labels are the
// common shape names, best effort -- the gate proves the alg, not the name.
const OLL: Array<[string, string]> = [
  ["OLL Sune", "R U R' U R U2 R'"],
  ["OLL Antisune", "R U2 R' U' R U' R'"],
  ["OLL T", "F R U R' U' F'"],
  ["OLL Cross", "F R U R' U' R U R' U' F'"],
  ["OLL Pi", "R U2 R2 U' R2 U' R2 U2 R"],
  ["OLL Chameleon", "r U R' U' r' F R F'"],
  ["OLL Headlights", "R2 D R' U2 R D' R' U2 R'"],
  ["OLL Bowtie", "F' r U R' U' r' F R"],
  ["OLL Fish", "F R' F' R U R U' R'"],
  ["OLL T-shape", "R U R' U' R' F R F'"],
  ["OLL P1", "F U R U' R' F'"],
  ["OLL P2", "F' U' L' U L F"],
  ["OLL C", "R' U' R' F R F' U R"],
  ["OLL L", "R' U' F U R U' R' F' R"],
  ["OLL W", "R U B' U' R' U R B R'"],
  ["OLL 5", "l' U2 L U L' U l"],
  ["OLL 6", "r U2 R' U' R U' r'"],
  ["OLL 7", "r U R' U R U2 r'"],
  ["OLL 8", "l' U' L U' L' U2 l"],
  ["OLL 9", "R U R' U' R' F R2 U R' U' F'"],
  ["OLL 10", "R U R' U R' F R F' R U2 R'"],
  ["OLL 11", "r U R' U R' F R F' R U2 r'"],
  ["OLL 13", "F U R U' R2 F' R U R U' R'"],
  ["OLL 14", "R' F R U R' F' R F U' F'"],
  ["OLL 15", "l' U' l L' U' L U l' U l"],
  ["OLL 16", "r U r' R U R' U' r U' r'"],
  ["OLL 17", "R U R' U R' F R F' U2 R' F R F'"],
  ["OLL 19", "M U R U R' U' M' R' F R F'"],
  ["OLL 21", "R U2 R' U' R U R' U' R U' R'"],
  ["OLL 28", "r U R' U' r' R U R U' R'"],
  ["OLL 38", "R U R' U R U' R' U' R' F R F'"],
  ["OLL 39", "L F' L' U' L U F U' L'"],
  ["OLL 40", "R' F R U R' U' F' U R"],
  ["OLL 49", "r U' r2 U r2 U r2 U' r"],
  ["OLL 50", "r' U r2 U' r2 U' r2 U r'"],
  ["OLL 51", "f R U R' U' R U R' U' f'"],
  ["OLL 52", "R U R' U R U' B U' B' R'"],
  ["OLL 53", "l' U2 L U L' U' L U L' U l"],
  ["OLL 54", "r U2 R' U' R U R' U' R U' r'"],
  ["OLL 57", "R U R' U' M' U R U' r'"],
  ["OLL 1", "R U2 R2 F R F' U2 R' F R F'"],
  ["OLL 2", "F R U R' U' F' f R U R' U' f'"],
  ["OLL 3", "f R U R' U' f' U' F R U R' U' F'"],
  ["OLL 4", "f R U R' U' f' U F R U R' U' F'"],
  ["OLL 12", "F R U R' U' F' U F R U R' U' F'"],
  ["OLL 18", "r U R' U R U2 r2 U' R U' R' U2 r"],
  ["OLL 20", "M U R U R' U' M2 U R U' r'"],
  ["OLL 29", "R U R' U' R U' R' F' U' F R U R'"],
  ["OLL 30", "F R' F R2 U' R' U' R U R' F2"],
  ["OLL 34", "R U R2 U' R' F R U R U' F'"],
  ["OLL 35", "R U2 R2 F R F' R U2 R'"],
  ["OLL 36", "L' U' L U' L' U L U L F' L' F"],
  ["OLL 41", "R U R' U R U2 R' F R U R' U' F'"],
  ["OLL 42", "R' U' R U' R' U2 R F R U R' U' F'"],
  ["OLL 47", "F' L' U' L U L' U' L U F"],
  ["OLL 55", "R U2 R2 U' R U' R' U2 F R F'"],
  ["OLL 56", "r U r' U R U' R' U R U' R' r U' r'"],
];

export const OLL_CASES: DrillEntry[] = OLL.map(([name, alg]) => ({ name, alg }));

// F2L algs for the front-right slot. Same rule as OLL/PLL: these are
// candidates, and only the ones buildF2L accepts are offered.
const F2L: Array<[string, string]> = [
  ["F2L right insert", "R U R'"],
  ["F2L front insert", "F' U' F"],
  ["F2L right split", "R U' R'"],
  ["F2L front split", "F' U F"],
  ["F2L U right", "U R U' R'"],
  ["F2L U front", "U' F' U F"],
  ["F2L right pair", "U' R U R'"],
  ["F2L front pair", "U F' U' F"],
  ["F2L edge out right", "R U R' U' R U R'"],
  ["F2L edge out front", "F' U' F U F' U' F"],
  ["F2L corner out right", "R U' R' U R U' R'"],
  ["F2L corner out front", "F' U F U' F' U F"],
  ["F2L slot flip right", "R U' R' U R U' R' U R U' R'"],
  ["F2L slot flip front", "F' U F U' F' U F U' F' U F"],
  ["F2L joined top", "U R U2 R' U R U' R'"],
  ["F2L joined front", "U' F' U2 F U' F' U F"],
  ["F2L corner top edge front", "U R U' R' U' F' U F"],
  ["F2L corner top edge right", "U' F' U F U R U' R'"],
  ["F2L corner slot edge top", "U' R U R' U R U R'"],
  ["F2L corner slot edge top front", "U F' U' F U' F' U' F"],
  ["F2L split pair right", "R U' R' U R U R'"],
  ["F2L split pair front", "F' U F U' F' U' F"],
  ["F2L split pair right 2", "R U' R' U' R U R'"],
  ["F2L split pair front 2", "F' U F U F' U' F"],
  ["F2L U2 right", "U2 R U R' U R U' R'"],
  ["F2L U2 front", "U2 F' U' F U' F' U F"],
  ["F2L corner slot insert", "R U2 R2 F R F'"],
  ["F2L corner slot insert front", "F' U2 F2 R' F' R"],
  ["F2L double right", "R U' R' U2 R U' R'"],
  ["F2L double front", "F' U F U2 F' U F"],
  ["F2L triple right", "R U R' U' R U R'"],
  ["F2L triple front", "F' U' F U F' U' F"],
  ["F2L corner U edge U right", "U' R U R' U R U' R'"],
  ["F2L corner U edge U front", "U F' U' F U' F' U F"],
  ["F2L corner U edge slot right", "U' R U' R' U R U R'"],
  ["F2L corner U edge slot front", "U F' U F U' F' U' F"],
  ["F2L corner slot edge U right", "R U' R' U R U R'"],
  ["F2L corner slot edge U front", "F' U F U' F' U' F"],
  ["F2L double2 right", "R U2 R' U' R U R'"],
  ["F2L double2 front", "F' U2 F U F' U' F"],
  ["F2L split insert right", "R U' R' U' R U' R' U R U R'"],
  ["F2L split insert front", "F' U F U F' U F U' F' U' F"],
  // The remaining standard cases, one gate-verified alg per speedsolving wiki
  // group; groups already covered above are not repeated.
  ["F2L 1", "R' F R F'"],
  ["F2L 2", "F R' F' R"],
  ["F2L 5", "U' R U R' U2 R U' R'"],
  ["F2L 6", "U' r U' R' U R U r'"],
  ["F2L 7", "U' R U2 R' U2 R U' R'"],
  ["F2L 8", "r' U2 R2 U R2 U r"],
  ["F2L 9", "U' R U' R' U F' U' F"],
  ["F2L 10", "U F' U F U' R U R'"],
  ["F2L 11", "U' R U2 R' U F' U' F"],
  ["F2L 12", "R' U2 R2 U R2 U R"],
  ["F2L 13", "R U' R' U R' F R F' R U' R'"],
  ["F2L 15", "F' U F U2 R U R'"],
  ["F2L 16", "R U' R' U2 F' U' F"],
  ["F2L 18", "R' F R F' R U' R' U R U' R'"],
  ["F2L 20", "U' R U' R2 F R F' R U' R'"],
  ["F2L 21", "R U' R' U2 R U R'"],
  ["F2L 22", "r U' r' U2 r U r'"],
  ["F2L 23", "U F R' F' R U R U R'"],
  ["F2L 24", "F U R U' R' F' R U' R'"],
  ["F2L 25", "U' R' F R F' R U R'"],
  ["F2L 26", "U R U' R' F R' F' R"],
  ["F2L 27", "R U' R2 F R F'"],
  ["F2L 28", "R U R' U F' U2 F"],
  ["F2L 29", "R' F R F' U R U' R'"],
  ["F2L 30", "U2 F' U F R U R'"],
  ["F2L 31", "R U' R' U F' U F"],
  ["F2L 32", "U' R U R' U' R U R' U R U' R'"],
  ["F2L 34", "U R U R' U2 R U R'"],
  ["F2L 35", "U' R U R' U F' U' F"],
  ["F2L 36", "U F' U' F U' R U R'"],
  ["F2L 38", "R2 U2 F R2 F' U2 R' U R'"],
  ["F2L 39", "R U R' U' R U2 R' U' R U R'"],
  ["F2L 40", "R U2 R U R' U R U2 R2"],
  ["F2L 41", "R F U R U' R' F' U' R'"],
  ["F2L 42", "R U F R U R' U' F' R'"],
];

export const F2L_CASES: DrillEntry[] = F2L.map(([name, alg]) => ({ name, alg }));

// F2L drills: a case is legal when the alg brings the front-right pair home
// while the cross and the other three pairs stay solved. The last layer is
// allowed to move -- real F2L algs use it -- so only non-LL pieces are checked.
// The FR slot is fixed (no y-rotation equivalence); names are labels.
export function buildF2L(entries: readonly DrillEntry[]): DrillBuild {
  const cube = new Cube(3);
  const solved = createCube(3);
  const same = (a: StateN, b: StateN): boolean => a.every((v, i) => v === b[i]);
  const keyOf = (s: StateN): string => {
    let best = "";
    let t = s;
    for (let k = 0; k < 4; k++) {
      const str = Array.from(t).join(",");
      if (k === 0 || str < best) best = str;
      t = cube.apply(t, { face: 0, depth: 1, turn: 0 });
    }
    return best;
  };
  const solvedKey = keyOf(solved);
  const isLL = (fl: number): boolean => Math.floor(fl / 9) === 0;
  const slotCorner = CORNER_POSITIONS.find((p) => p.facelets.every((fl) => [3, 2, 1].includes(Math.floor(fl / 9))))!;
  const slotEdge = EDGE_POSITIONS.find((p) => p.facelets.every((fl) => [2, 1].includes(Math.floor(fl / 9))))!;
  // Which position holds this piece, matched by the multiset of its colors.
  const locate = (s: StateN, positions: ReadonlyArray<{ facelets: readonly number[] }>, home: { facelets: readonly number[] }): number => {
    const want = home.facelets.map((fl) => SOLVED[fl]).sort().join(",");
    for (let p = 0; p < positions.length; p++) {
      const have = positions[p].facelets.map((fl) => s[fl]).sort().join(",");
      if (have === want) return p;
    }
    throw new Error("piece not found");
  };
  const check = (s: StateN): string | null => {
    for (let f = 0; f < 6; f++) if (s[f * 9 + 4] !== SOLVED[f * 9 + 4]) return `center ${"URFDLB"[f]} moved`;
    for (const p of [...CORNER_POSITIONS, ...EDGE_POSITIONS]) {
      if (p.facelets.some(isLL)) continue;
      // The target slot is what the alg is for: it is allowed to move it.
      if (p === slotCorner || p === slotEdge) continue;
      if (p.facelets.some((i) => s[i] !== SOLVED[i])) return "piece outside the last layer moved";
    }
    return null;
  };
  const cases: DrillCase[] = [];
  const rejected: DrillBuild["rejected"] = [];
  const byKey = new Map<string, string>();
  for (const entry of entries) {
    let moves: Move[];
    try {
      moves = parseAlg(entry.alg);
    } catch (e) {
      rejected.push({ name: entry.name, why: `parse: ${(e as Error).message}` });
      continue;
    }
    const why = check(cube.applyAll(solved, moves));
    if (why !== null) {
      rejected.push({ name: entry.name, why });
      continue;
    }
    const inv = [...moves].reverse().map(invert);
    const caseState = cube.applyAll(solved, inv);
    if (!same(cube.applyAll(caseState, moves), solved)) {
      rejected.push({ name: entry.name, why: "roundtrip failed" });
      continue;
    }
    const pairHome = (s: StateN): boolean =>
      [slotCorner, slotEdge].every((p) => p.facelets.every((fl) => s[fl] === SOLVED[fl]));
    if (pairHome(caseState)) {
      rejected.push({ name: entry.name, why: "pair already solved" });
      continue;
    }
    const us = (k: number): Move[] => Array.from({ length: k }, () => ({ face: 0, depth: 1, turn: 0 }));
    let key = "";
    for (let b = 0; b < 4; b++) {
      for (let a = 0; a < 4; a++) {
        const str = Array.from(cube.applyAll(solved, [...us(b), ...inv, ...us(a)])).join(",");
        if (key === "" || str < key) key = str;
      }
    }
    const dup = byKey.get(key);
    if (dup !== undefined) {
      rejected.push({ name: entry.name, why: `same case as ${dup}` });
      continue;
    }
    byKey.set(key, entry.name);
    const inU = (piece: number, positions: ReadonlyArray<{ facelets: readonly number[] }>): boolean =>
      positions[piece].facelets.some(isLL);
    const c = inU(locate(caseState, CORNER_POSITIONS, slotCorner), CORNER_POSITIONS);
    const e = inU(locate(caseState, EDGE_POSITIONS, slotEdge), EDGE_POSITIONS);
    const subset = c && e ? "F2L pair in U" : c || e ? "F2L pair split" : "F2L pair in slot";
    cases.push({ name: entry.name, alg: entry.alg, moves, caseState, key, subset });
  }
  return { cases, rejected };
}
