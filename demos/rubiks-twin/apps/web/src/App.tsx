import { useEffect, useRef, useState } from "react";
import {
  buildDrill, buildF2L, Cube, createCube, F2L_CASES, moveNameN, OLL_CASES, PLL_CASES, solveAny, solvePhases, codeToMove,
  type DrillCase, type Move, type StateN,
} from "@rubiks/engine";
import { CubeScene, DEFAULT_STICKER } from "./scene";
import { Net } from "./Net";

const SIZES = [2, 3, 4, 5, 6, 7];
const KEY_FACES: Record<string, number> = { u: 0, r: 1, f: 2, d: 3, l: 4, b: 5 };
// WCA-style scramble lengths; 2x2 is random-state in competition, this is long enough to mix it.
const SCRAMBLE_LEN: Record<number, number> = { 2: 11, 3: 20, 4: 40, 5: 60, 6: 80, 7: 100 };

interface Group {
  name: string;
  moves: Move[];
}

interface Queued {
  m: Move;
  auto: boolean;
  undo?: boolean;
}

interface DrillRun {
  name: string;
  phase: "run" | "done";
  lastMs: number | null;
}

const TIMES_KEY = "rubiks-twin-times";
const COLORS_KEY = "rubiks-twin-colors";
const THEME_KEY = "rubiks-twin-theme";

type Theme = "dark" | "light";

function loadTheme(): Theme {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === "light" || v === "dark") return v;
  } catch {
    // fall through to default
  }
  return "dark";
}

const hexOf = (v: number): string => `#${v.toString(16).padStart(6, "0")}`;

function loadColors(): number[] {
  try {
    const v = JSON.parse(localStorage.getItem(COLORS_KEY) ?? "null") as unknown;
    if (Array.isArray(v) && v.length === 6 && v.every((x) => typeof x === "number" && Number.isFinite(x))) return v as number[];
  } catch {
    // fall through to defaults
  }
  return [...DEFAULT_STICKER];
}

// The drill set is gated once at module load: only algs the engine proved legal
// are offered (last-layer cases for OLL/PLL, cross-and-other-pairs intact for
// F2L), so a wrong remembered alg can never be drilled.
const DRILL_CASES: DrillCase[] = [...buildDrill([...PLL_CASES, ...OLL_CASES]).cases, ...buildF2L(F2L_CASES).cases];
const DRILL_SUBSETS: string[] = [...new Set(DRILL_CASES.map((c) => c.subset))];

const DRILL_KEY = "rubiks-twin-drill";
const NAMES_KEY = "rubiks-twin-session-names";

// A session is a named per-size (and per-blind) time list; the name lives beside
// the list under the same key, so old times and the export format stay valid.
function loadName(n: number, blind: boolean): string {
  try {
    const all = JSON.parse(localStorage.getItem(NAMES_KEY) ?? "{}") as Record<string, string>;
    return all[timesKey(n, blind)] ?? "";
  } catch {
    return "";
  }
}

function saveName(n: number, name: string, blind: boolean): void {
  try {
    const all = JSON.parse(localStorage.getItem(NAMES_KEY) ?? "{}") as Record<string, string>;
    all[timesKey(n, blind)] = name;
    localStorage.setItem(NAMES_KEY, JSON.stringify(all));
  } catch {
    // storage is a convenience, never a dependency
  }
}

function loadDrillTimes(name: string): number[] {
  try {
    const all = JSON.parse(localStorage.getItem(DRILL_KEY) ?? "{}") as Record<string, number[]>;
    return all[name] ?? [];
  } catch {
    return [];
  }
}

function saveDrillTime(name: string, ms: number): void {
  try {
    const all = JSON.parse(localStorage.getItem(DRILL_KEY) ?? "{}") as Record<string, number[]>;
    all[name] = [...(all[name] ?? []), ms];
    localStorage.setItem(DRILL_KEY, JSON.stringify(all));
  } catch {
    // storage is a convenience, never a dependency
  }
}


// Blind solves keep their own list: mixing them into sighted averages would lie.
const timesKey = (n: number, blind: boolean): string => (blind ? `${n}:bld` : String(n));

function loadTimes(n: number, blind = false): number[] {
  try {
    const all = JSON.parse(localStorage.getItem(TIMES_KEY) ?? "{}") as Record<string, number[]>;
    return all[timesKey(n, blind)] ?? [];
  } catch {
    return [];
  }
}

function saveTime(n: number, ms: number, blind = false): void {
  try {
    const all = JSON.parse(localStorage.getItem(TIMES_KEY) ?? "{}") as Record<string, number[]>;
    const k = timesKey(n, blind);
    all[k] = [...(all[k] ?? []), ms];
    localStorage.setItem(TIMES_KEY, JSON.stringify(all));
  } catch {
    // storage is a convenience, never a dependency
  }
}

function saveTimes(n: number, times: number[], blind = false): void {
  try {
    const all = JSON.parse(localStorage.getItem(TIMES_KEY) ?? "{}") as Record<string, number[]>;
    all[timesKey(n, blind)] = times;
    localStorage.setItem(TIMES_KEY, JSON.stringify(all));
  } catch {
    // storage is a convenience, never a dependency
  }
}

function formatMs(ms: number): string {
  if (ms < 0) return "DNF";
  return `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
}

function averageOf(times: number[], k: number): number | null {
  if (times.length < k) return null;
  // WCA: DNF is the worst result, so it sorts last and is trimmed like one.
  const w = times.slice(-k).map((t) => (t < 0 ? Infinity : t)).sort((a, b) => a - b).slice(1, -1);
  if (w.some((v) => !Number.isFinite(v))) return -1;
  return Math.round(w.reduce((s, v) => s + v, 0) / w.length);
}

// Mean of the valid solves: DNFs are excluded, not counted as zero.
function meanOf(times: number[]): number | null {
  const valid = times.filter((t) => t >= 0);
  if (valid.length === 0) return null;
  return Math.round(valid.reduce((s, v) => s + v, 0) / valid.length);
}

function inverse(m: Move): Move {
  return { face: m.face, depth: m.depth, turn: m.turn === 1 ? 1 : 2 - m.turn };
}

function Clock({ startedAt, lastMs, inspectAt }: { startedAt: number | null; lastMs: number | null; inspectAt: number | null }) {  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (startedAt === null && inspectAt === null) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 50);
    return () => clearInterval(id);
  }, [startedAt, inspectAt]);
  if (inspectAt !== null) {
    const left = 15000 - (now - inspectAt);
    const label = left >= 0 ? (left / 1000).toFixed(1) : left > -2000 ? "+2" : "DNF";
    return <span className={`clock inspect ${left < 0 ? "over" : ""}`}>{label}</span>;
  }
  const ms = startedAt !== null ? now - startedAt : lastMs ?? 0;
  return <span className="clock">{formatMs(Math.max(0, ms))}</span>;
}

function TimesChart({ times }: { times: number[] }) {
  const vals = times.slice(-40);
  if (vals.length < 2) return null;
  const good = vals.filter((t) => t >= 0);
  if (good.length < 2) return null;
  const max = Math.max(...good);
  const min = Math.min(...good);
  const w = 276, h = 44;
  const pts = vals.map((t, i) => {
    const x = (i / (vals.length - 1)) * w;
    const v = t < 0 ? max : t;
    const y = h - ((v - min) / Math.max(1, max - min)) * (h - 6) - 3;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  return (
    <svg className="chart" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
      <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth="1.5" />
    </svg>
  );
}

export default function App() {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<CubeScene | null>(null);
  const cubeRef = useRef<Cube>(new Cube(3));
  const stateRef = useRef<StateN>(createCube(3));
  const queueRef = useRef<Queued[]>([]);
  const playingRef = useRef(false);
  const speedRef = useRef(180);
  const sessionRef = useRef(0);
  const startedAtRef = useRef<number | null>(null);
  const inspectRef = useRef<number | null>(null);
  const penaltyRef = useRef(0);
  const coachRef = useRef(false);
  const blindRef = useRef(false);
  const importRef = useRef<HTMLInputElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef(new Map<number, { resolve: (m: Move[]) => void; reject: (e: Error) => void }>());
  const nextIdRef = useRef(1);
  const historyRef = useRef<Move[]>([]);
  const replayAtRef = useRef<number | null>(null);
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});

  const [n, setN] = useState(3);
  const [state, setState] = useState<StateN>(stateRef.current);
  const [queued, setQueued] = useState<Queued[]>([]);
  const [history, setHistory] = useState<Move[]>([]);
  const [solution, setSolution] = useState<Group[] | null>(null);
  const [speed, setSpeed] = useState(180);
  const [depth, setDepth] = useState(1);
  const [prime, setPrime] = useState(false);
  const [coach, setCoach] = useState(false);
  const [blind, setBlind] = useState(false);
  const [message, setMessage] = useState("");
  const [solving, setSolving] = useState(false);
  const [scrambleText, setScrambleText] = useState("");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [lastMs, setLastMs] = useState<number | null>(null);
  const [inspectAt, setInspectAt] = useState<number | null>(null);
  const [times, setTimes] = useState<number[]>(() => loadTimes(3));
  const [replayAt, setReplayAt] = useState<number | null>(null);
  const [drill, setDrill] = useState<DrillRun | null>(null);
  const [drillPick, setDrillPick] = useState(DRILL_CASES[0]?.name ?? "");
  const [colors, setColors] = useState<number[]>(() => loadColors());
  const [sessionName, setSessionName] = useState<string>(() => loadName(3, false));
  const [theme, setTheme] = useState<Theme>(() => loadTheme());
  const drillRef = useRef<DrillRun | null>(null);
  // The ref mirrors the state for the async playback loop; one setter keeps them equal.
  const setDrillRun = (d: DrillRun | null): void => {
    drillRef.current = d;
    setDrill(d);
  };

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    coachRef.current = coach;
  }, [coach]);

  useEffect(() => {
    blindRef.current = blind;
    setTimes(loadTimes(n, blind));
    setSessionName(loadName(n, blind));
  }, [blind, n]);

  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  useEffect(() => {
    replayAtRef.current = replayAt;
  }, [replayAt]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // storage is a convenience, never a dependency
    }
    sceneRef.current?.setBackground(theme === "light" ? 0xf6f7f9 : 0x0d0f12);
  }, [theme]);

  useEffect(() => {
    const scene = new CubeScene(hostRef.current!);
    scene.setColors(colors);
    scene.setBackground(loadTheme() === "light" ? 0xf6f7f9 : 0x0d0f12);
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  const pump = async (): Promise<void> => {
    if (playingRef.current) return;
    playingRef.current = true;
    const session = sessionRef.current;
    while (queueRef.current.length > 0 && session === sessionRef.current) {
      const item = queueRef.current.shift()!;
      setQueued([...queueRef.current]);
      await sceneRef.current?.animate(item.m, speedRef.current);
      if (session !== sessionRef.current) break;
      stateRef.current = cubeRef.current.apply(stateRef.current, item.m);
      setState(stateRef.current);
      sceneRef.current?.setStickers(stateRef.current);
      if (item.undo) setHistory((h) => h.slice(0, -1));
      else setHistory((h) => [...h, item.m]);
      if (coachRef.current && cubeRef.current.n === 3) {
        try {
          setSolution(solvePhases(stateRef.current).map((p) => ({ name: p.name, moves: p.moves.map(codeToMove) })));
          setMessage("");
        } catch (e) {
          setMessage(e instanceof Error ? e.message : String(e));
        }
      }
      const solved = stateRef.current.every((v, i) => v === createCube(cubeRef.current.n)[i]);
      if (!item.auto && startedAtRef.current === null && !solved) {
        startedAtRef.current = Date.now();
        setStartedAt(startedAtRef.current);
        setLastMs(null);
        // WCA inspection: over 15s is +2, over 17s is a DNF.
        const ins = inspectRef.current;
        penaltyRef.current = ins === null ? 0 : Date.now() - ins > 17000 ? -1 : Date.now() - ins > 15000 ? 2000 : 0;
        inspectRef.current = null;
        setInspectAt(null);
      }
      if (startedAtRef.current !== null && solved) {
        const ms = Date.now() - startedAtRef.current;
        const rec = penaltyRef.current < 0 ? -1 : ms + penaltyRef.current;
        startedAtRef.current = null;
        penaltyRef.current = 0;
        setStartedAt(null);
        setLastMs(rec);
        const run = drillRef.current;
        if (run !== null && run.phase === "run") {
          // Drill results belong to the case, never to the session time list.
          if (rec >= 0) saveDrillTime(run.name, rec);
          setDrillRun({ name: run.name, phase: "done", lastMs: rec });
        } else {
          saveTime(cubeRef.current.n, rec, blindRef.current);
          setTimes((t) => [...t, rec]);
        }
      }
    }
    playingRef.current = false;
  };

  const enqueue = (moves: Move[], auto = false): void => {
    if (replayAtRef.current !== null) {
      setReplayAt(null);
      sceneRef.current?.build(n, stateRef.current);
    }
    queueRef.current.push(...moves.map((m) => ({ m, auto })));
    setQueued([...queueRef.current]);
    void pump();
  };

  // Big-cube reduction blocks for tens of seconds, so n >= 4 runs in a worker.
  const solveInWorker = (snapshot: StateN, size: number): Promise<Move[]> => {
    if (!workerRef.current) {
      const w = new Worker(new URL("./solver.worker.ts", import.meta.url), { type: "module" });
      w.onmessage = (e: MessageEvent<{ id: number; moves?: Move[]; error?: string }>) => {
        const p = pendingRef.current.get(e.data.id);
        if (!p) return;
        pendingRef.current.delete(e.data.id);
        if (e.data.moves) p.resolve(e.data.moves);
        else p.reject(new Error(e.data.error ?? "solver failed"));
      };
      workerRef.current = w;
    }
    const id = nextIdRef.current++;
    return new Promise((resolve, reject) => {
      pendingRef.current.set(id, { resolve, reject });
      workerRef.current?.postMessage({ id, state: snapshot, n: size });
    });
  };

  const enqueueUndo = (m: Move): void => {
    queueRef.current.push({ m, auto: true, undo: true });
    setQueued([...queueRef.current]);
    void pump();
  };

  const reset = (size: number): void => {
    sessionRef.current++;
    queueRef.current = [];
    playingRef.current = false;
    startedAtRef.current = null;
    inspectRef.current = null;
    penaltyRef.current = 0;
    setDrillRun(null);
    cubeRef.current = new Cube(size);
    const s = createCube(size);
    stateRef.current = s;
    setN(size);
    setState(s);
    setQueued([]);
    setHistory([]);
    setSolution(null);
    setMessage("");
    setScrambleText("");
    setStartedAt(null);
    setLastMs(null);
    setInspectAt(null);
    setReplayAt(null);
    setDepth(1);
    setTimes(loadTimes(size, blindRef.current));
    setSessionName(loadName(size, blindRef.current));
    sceneRef.current?.build(size, s);
  };

  const scramble = (): void => {
    setDrillRun(null);
    const moves: Move[] = [];
    let last = -1;
    const maxDepth = Math.min(2, n - 1);
    for (let k = 0; k < (SCRAMBLE_LEN[n] ?? 20); k++) {
      let face = Math.floor(Math.random() * 6);
      while (face === last) face = Math.floor(Math.random() * 6);
      const depth = n > 3 && Math.random() < 0.35 ? 1 + Math.floor(Math.random() * maxDepth) : 1;
      moves.push({ face, depth, turn: Math.floor(Math.random() * 3) });
      last = face;
    }
    setSolution(null);
    setMessage("");
    setScrambleText(moves.map(moveNameN).join(" "));
    startedAtRef.current = null;
    inspectRef.current = null;
    setStartedAt(null);
    setLastMs(null);
    setInspectAt(null);
    enqueue(moves, true);
  };

  const startDrill = (name: string): void => {
    const c = DRILL_CASES.find((d) => d.name === name) ?? DRILL_CASES[Math.floor(Math.random() * DRILL_CASES.length)];
    if (!c) return;
    reset(3);
    setDrillPick(c.name);
    setDrillRun({ name: c.name, phase: "run", lastMs: null });
    // The case state is the alg's inverse from solved, so playing it is the setup.
    enqueue([...c.moves].reverse().map(inverse), true);
  };

  const nextDrill = (): void => {
    const others = DRILL_CASES.filter((c) => c.name !== drill?.name);
    if (others.length > 0) startDrill(others[Math.floor(Math.random() * others.length)].name);
  };

  const solveNow = (): void => {
    setDrillRun(null);
    const snapshot = stateRef.current;
    void (async (): Promise<void> => {
      try {
        if (n === 3) {
          const phases = solvePhases(snapshot);
          const groups = phases.map((p) => ({ name: p.name, moves: p.moves.map(codeToMove) }));
          setSolution(groups);
          setMessage(groups.every((g) => g.moves.length === 0) ? "already solved" : "");
          enqueue(groups.flatMap((g) => g.moves), true);
          return;
        }
        setSolving(true);
        setMessage(`solving ${n}x${n}…`);
        const moves = n >= 4 ? await solveInWorker(snapshot, n) : solveAny(snapshot, n);
        if (stateRef.current !== snapshot) {
          setMessage("cube changed while solving, solution discarded");
          return;
        }
        setSolution([{ name: n === 2 ? "corners" : "solve", moves }]);
        if (moves.length > 300) {
          // Big-cube solutions run to thousands of moves; animating them would
          // take hours, so jump to solved and keep the list for reference.
          queueRef.current = [];
          setQueued([]);
          stateRef.current = cubeRef.current.applyAll(snapshot, moves);
          setState(stateRef.current);
          sceneRef.current?.setStickers(stateRef.current);
          startedAtRef.current = null;
          setStartedAt(null);
          setMessage(`solution applied (${moves.length} moves, too long to animate)`);
          return;
        }
        setMessage(moves.length === 0 ? "already solved" : "");
        enqueue(moves, true);
      } catch (e) {
        setMessage(e instanceof Error ? e.message : String(e));
      } finally {
        setSolving(false);
      }
    })();
  };

  const stop = (): void => {
    queueRef.current = [];
    setQueued([]);
    startedAtRef.current = null;
    setStartedAt(null);
    setLastMs(null);
  };

  const undo = (): void => {
    const last = history[history.length - 1];
    if (!last) return;
    enqueueUndo(inverse(last));
  };

  // Replay never mutates the live state: the view at step k is the current
  // state with history[k..] inverse-applied.
  const replayState = (): StateN | null => {
    if (replayAt === null) return null;
    let s = stateRef.current;
    for (let i = history.length - 1; i >= replayAt; i--) s = cubeRef.current.apply(s, inverse(history[i]));
    return s;
  };
  const viewed = replayState() ?? state;

  const applyColors = (next: number[]): void => {
    setColors(next);
    try {
      localStorage.setItem(COLORS_KEY, JSON.stringify(next));
    } catch {
      // storage is a convenience, never a dependency
    }
    sceneRef.current?.setColors(next);
  };

  const doMove = (face: number, primeMove = prime): void => {
    enqueue([{ face, depth: Math.min(depth, Math.floor(n / 2)), turn: primeMove ? 2 : 0 }]);
  };

  const hintNow = (): void => {
    const snapshot = stateRef.current;
    void (async (): Promise<void> => {
      try {
        if (n === 3) {
          const groups = solvePhases(snapshot).map((p) => ({ name: p.name, moves: p.moves.map(codeToMove) }));
          setSolution(groups);
          setMessage(groups.every((g) => g.moves.length === 0) ? "already solved" : "hint");
        } else if (solvable) {
          setSolving(true);
          setMessage(`thinking ${n}x${n}…`);
          const moves = n >= 4 ? await solveInWorker(snapshot, n) : solveAny(snapshot, n);
          if (stateRef.current !== snapshot) {
            setMessage("cube changed while solving, hint discarded");
            return;
          }
          setSolution([{ name: n === 2 ? "corners" : "solve", moves }]);
          setMessage(moves.length === 0 ? "already solved" : "hint");
        }
      } catch (e) {
        setMessage(e instanceof Error ? e.message : String(e));
      } finally {
        setSolving(false);
      }
    })();
  };

  const penalize = (kind: "+2" | "dnf" | "del" | "clear"): void => {
    if (kind === "clear") {
      saveTimes(n, [], blindRef.current);
      setTimes([]);
      return;
    }
    if (times.length === 0) return;
    const last = times[times.length - 1];
    let next: number[];
    if (kind === "del") next = times.slice(0, -1);
    else if (kind === "dnf") next = [...times.slice(0, -1), -1];
    else next = [...times.slice(0, -1), last < 0 ? last : last + 2000];
    saveTimes(n, next, blindRef.current);
    setTimes(next);
  };

  const exportTimes = (): void => {
    const data = localStorage.getItem(TIMES_KEY) ?? "{}";
    const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "rubiks-twin-times.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const importTimes = async (file: File): Promise<void> => {
    try {
      const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
      const clean: Record<string, number[]> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (Array.isArray(v) && v.every((x) => typeof x === "number" && Number.isFinite(x))) clean[k] = v as number[];
      }
      localStorage.setItem(TIMES_KEY, JSON.stringify(clean));
      setTimes(loadTimes(n, blindRef.current));
    } catch {
      // A malformed file changes nothing.
    }
  };

  keyRef.current = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
    if (e.key === "ArrowLeft") {
      const len = historyRef.current.length;
      if (len === 0) return;
      e.preventDefault();
      const at = replayAtRef.current;
      setReplayAt(at === null ? len - 1 : Math.max(0, at - 1));
      return;
    }
    if (e.key === "ArrowRight") {
      const at = replayAtRef.current;
      if (at === null) return;
      e.preventDefault();
      const len = historyRef.current.length;
      if (at >= len - 1) {
        setReplayAt(null);
        sceneRef.current?.build(n, stateRef.current);
      } else {
        setReplayAt(at + 1);
      }
      return;
    }
    if (e.key === " ") {
      e.preventDefault();
      if (startedAtRef.current !== null) return;
      if (inspectRef.current === null) {
        inspectRef.current = Date.now();
        setInspectAt(inspectRef.current);
      } else {
        inspectRef.current = null;
        setInspectAt(null);
      }
      return;
    }
    const face = KEY_FACES[e.key.toLowerCase()];
    if (face === undefined) return;
    e.preventDefault();
    doMove(face, e.shiftKey);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (replayAt === null) return;
    let s = stateRef.current;
    for (let i = history.length - 1; i >= replayAt; i--) s = cubeRef.current.apply(s, inverse(history[i]));
    sceneRef.current?.build(n, s);
  }, [replayAt, history, n]);

  const busy = queued.length > 0;
  const solvable = n <= 7;
  const blindfolded = blind && startedAt !== null;
  const drillTimes = drill ? loadDrillTimes(drill.name) : [];
  const bestDrill = drillTimes.some((t) => t >= 0) ? Math.min(...drillTimes.filter((t) => t >= 0)) : null;

  return (
    <div className="app">
      <header>
        <h1>Rubik's Twin</h1>
        <div className="row">
          <nav className="sizes">
            {SIZES.map((s) => (
              <button key={s} className={s === n ? "on" : ""} onClick={() => reset(s)}>
                {s}x{s}
              </button>
            ))}
          </nav>
          <button onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}>
            {theme === "dark" ? "Light" : "Dark"}
          </button>
        </div>
      </header>

      <main>
        <div ref={hostRef} className="viewport">
          {blindfolded && <div className="blind-cover">blindfolded</div>}
        </div>

        <aside>
          <div className="row">
            <button onClick={scramble}>Scramble</button>
            <button onClick={solveNow} disabled={!solvable || solving} title={solvable ? "" : "solving is not available for this size"}>
              Solve
            </button>
            <button onClick={hintNow} disabled={!solvable || solving}>Hint</button>
          </div>
          <div className="row">
            <button onClick={undo} disabled={!history.length || busy}>Undo</button>
            <button onClick={stop} disabled={!busy}>Stop</button>
            <button className={coach ? "on" : ""} onClick={() => setCoach(!coach)} disabled={n !== 3} title={n === 3 ? "" : "coach speaks the 3x3 phase solver"}>
              Coach
            </button>
            <button className={blind ? "on" : ""} onClick={() => setBlind(!blind)} title="hide the cube while the clock runs; separate blind time list">
              Blind
            </button>
          </div>
          <div className="row">
            <label className="speed">
              Speed
              <input type="range" min={60} max={600} step={20} value={660 - speed} onChange={(e) => setSpeed(660 - Number(e.target.value))} />
            </label>
          </div>
          <div className="row pad">
            {["U", "R", "F", "D", "L", "B"].map((k, face) => (
              <button key={k} onClick={() => doMove(face)}>{k}{prime ? "′" : ""}</button>
            ))}
            <button className={prime ? "on" : ""} onClick={() => setPrime(!prime)}>′</button>
          </div>
          {n > 2 && (
            <div className="row">
              <label className="speed">
                Layer
                <input type="range" min={1} max={Math.floor(n / 2)} value={Math.min(depth, Math.floor(n / 2))} onChange={(e) => setDepth(Number(e.target.value))} />
                <span>{Math.min(depth, Math.floor(n / 2))}</span>
              </label>
            </div>
          )}
          <div className="row colors">
            {["U", "R", "F", "D", "L", "B"].map((k, face) => (
              <label key={k} className="color">
                {k}
                <input type="color" value={hexOf(colors[face])} onChange={(e) => applyColors(colors.map((c, i) => (i === face ? parseInt(e.target.value.slice(1), 16) : c)))} />
              </label>
            ))}
            <button onClick={() => applyColors([...DEFAULT_STICKER])} title="default palette">Reset</button>
          </div>
          <div className="timer">
            <Clock startedAt={startedAt} lastMs={lastMs} inspectAt={inspectAt} />
            <div className="stats">
              <span>best {times.some((t) => t >= 0) ? formatMs(Math.min(...times.filter((t) => t >= 0))) : "–"}</span>
              <span>ao5 {averageOf(times, 5) !== null ? formatMs(averageOf(times, 5)!) : "–"}</span>
              <span>ao12 {averageOf(times, 12) !== null ? formatMs(averageOf(times, 12)!) : "–"}</span>
              <span>ao50 {averageOf(times, 50) !== null ? formatMs(averageOf(times, 50)!) : "–"}</span>
              <span>ao100 {averageOf(times, 100) !== null ? formatMs(averageOf(times, 100)!) : "–"}</span>
              <span>mean {meanOf(times) !== null ? formatMs(meanOf(times)!) : "–"}</span>
              <span>{sessionName ? `${sessionName} · ` : ""}{times.length} {blind ? "BLD" : "solves"}</span>
            </div>
          </div>
          <div className="row">
            <label className="speed">
              Drill
              <select value={drillPick} onChange={(e) => setDrillPick(e.target.value)}>
                {DRILL_SUBSETS.map((subset) => (
                  <optgroup key={subset} label={subset}>
                    {DRILL_CASES.filter((c) => c.subset === subset).map((c) => (
                      <option key={c.name} value={c.name}>{c.name}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <button onClick={() => startDrill(drillPick)} disabled={busy}>Start</button>
            {drill && <button onClick={() => setDrillRun(null)}>Exit</button>}
          </div>
          {drill && (
            <div className="row">
              <span className="chip">{drill.phase === "done" ? drill.name : "case ?"}</span>
              {drill.phase === "done" && drill.lastMs !== null && (
                <span className="chip">{drill.lastMs < 0 ? "DNF" : formatMs(drill.lastMs)}</span>
              )}
              <span className="chip">best {bestDrill !== null ? formatMs(bestDrill) : "–"}</span>
              <span className="chip">{drillTimes.length} runs</span>
              {drill.phase === "done" && <button onClick={nextDrill}>Next</button>}
            </div>
          )}
          <div className="row">
            <button onClick={() => penalize("+2")} disabled={!times.length}>+2</button>
            <button onClick={() => penalize("dnf")} disabled={!times.length}>DNF</button>
            <button onClick={() => penalize("del")} disabled={!times.length}>Del</button>
            <button onClick={() => penalize("clear")} disabled={!times.length}>Clear</button>
          </div>
          <div className="row">
            <label className="speed">
              Session
              <input
                className="session-input"
                value={sessionName}
                placeholder={`${n}x${n}${blind ? " blind" : ""}`}
                onChange={(e) => {
                  setSessionName(e.target.value);
                  saveName(n, e.target.value, blind);
                }}
              />
            </label>
          </div>
          <div className="row">
            <button onClick={exportTimes}>Export</button>
            <button onClick={() => importRef.current?.click()} title="replaces the stored time lists">
              Import
            </button>
            <input
              ref={importRef}
              type="file"
              accept="application/json,.json"
              style={{ display: "none" }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importTimes(f);
                e.target.value = "";
              }}
            />
          </div>
          {times.length > 0 && (
            <div className="chips">
              {times.slice(-12).map((t, i) => (
                <span key={i} className="chip">{formatMs(t)}</span>
              ))}
            </div>
          )}
          <TimesChart times={times} />
          {scrambleText && <p className="scramble">{scrambleText}</p>}
          {history.length > 0 && (
            <div className="row">
              <label className="speed">
                Replay
                <input type="range" min={0} max={history.length} value={replayAt ?? history.length} onChange={(e) => setReplayAt(Number(e.target.value))} />
                <span>{replayAt ?? history.length}/{history.length}</span>
              </label>
              {replayAt !== null && <button onClick={() => { setReplayAt(null); sceneRef.current?.build(n, stateRef.current); }}>Live</button>}
            </div>
          )}
          {message && <p className="message">{message}</p>}

          {!blindfolded && <Net state={viewed} n={n} colors={colors.map(hexOf)} theme={theme} />}

          <section className="moves">
            {solution ? (
              solution.map((g) => (
                <div key={g.name} className="group">
                  <h3>{g.name}</h3>
                  <div className="chips">
                    {g.moves.length === 0 ? <span className="muted">done</span> : null}
                    {g.moves.slice(0, 120).map((m, i) => (
                      <span key={i} className="chip">{moveNameN(m)}</span>
                    ))}
                    {g.moves.length > 120 ? <span className="chip muted">+{g.moves.length - 120} more</span> : null}
                  </div>
                </div>
              ))
            ) : (
              <div className="chips">
                {history.length === 0 ? <span className="muted">no moves yet</span> : null}
                {history.slice(-40).map((m, i) => (
                  <span key={i} className="chip">{moveNameN(m)}</span>
                ))}
              </div>
            )}
          </section>

          <p className="hint">
            Keys: U R F D L B, hold Shift for prime. Space starts inspection. Drag to orbit, scroll to zoom. Left/Right arrows scrub timeline.
          </p>
          <p className="hint muted">
            {n <= 6 ? `Solver ready for ${n}x${n}.` : `Playable ${n}x${n}; the reduction solver does not finish 7x7 yet.`}
          </p>
        </aside>
      </main>
    </div>
  );
}
