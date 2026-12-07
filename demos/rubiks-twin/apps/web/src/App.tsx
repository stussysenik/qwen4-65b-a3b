import { useEffect, useRef, useState } from "react";
import {
  Cube, createCube, moveNameN, solveAny, solvePhases, codeToMove,
  type Move, type StateN,
} from "@rubiks/engine";
import { CubeScene } from "./scene";
import { Net } from "./Net";

const SIZES = [2, 3, 4, 5];
const KEY_FACES: Record<string, number> = { u: 0, r: 1, f: 2, d: 3, l: 4, b: 5 };

interface Group {
  name: string;
  moves: Move[];
}

export default function App() {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<CubeScene | null>(null);
  const cubeRef = useRef<Cube>(new Cube(3));
  const stateRef = useRef<StateN>(createCube(3));
  const queueRef = useRef<Move[]>([]);
  const playingRef = useRef(false);
  const speedRef = useRef(180);
  const sessionRef = useRef(0);

  const [n, setN] = useState(3);
  const [state, setState] = useState<StateN>(stateRef.current);
  const [queued, setQueued] = useState<Move[]>([]);
  const [history, setHistory] = useState<Move[]>([]);
  const [solution, setSolution] = useState<Group[] | null>(null);
  const [speed, setSpeed] = useState(180);
  const [message, setMessage] = useState("");

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    const scene = new CubeScene(hostRef.current!);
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
      const m = queueRef.current.shift()!;
      setQueued([...queueRef.current]);
      await sceneRef.current?.animate(m, speedRef.current);
      if (session !== sessionRef.current) break;
      stateRef.current = cubeRef.current.apply(stateRef.current, m);
      setState(stateRef.current);
      setHistory((h) => [...h, m]);
    }
    playingRef.current = false;
  };

  const enqueue = (moves: Move[]): void => {
    queueRef.current.push(...moves);
    setQueued([...queueRef.current]);
    void pump();
  };

  const reset = (size: number): void => {
    sessionRef.current++;
    queueRef.current = [];
    playingRef.current = false;
    cubeRef.current = new Cube(size);
    const s = createCube(size);
    stateRef.current = s;
    setN(size);
    setState(s);
    setQueued([]);
    setHistory([]);
    setSolution(null);
    setMessage("");
    sceneRef.current?.build(size, s);
  };

  const scramble = (): void => {
    const moves: Move[] = [];
    let last = -1;
    const maxDepth = Math.min(2, n - 1);
    for (let k = 0; k < 20; k++) {
      let face = Math.floor(Math.random() * 6);
      while (face === last) face = Math.floor(Math.random() * 6);
      const depth = n > 3 && Math.random() < 0.35 ? 1 + Math.floor(Math.random() * maxDepth) : 1;
      moves.push({ face, depth, turn: Math.floor(Math.random() * 3) });
      last = face;
    }
    setSolution(null);
    setMessage("");
    enqueue(moves);
  };

  const solveNow = (): void => {
    try {
      if (n === 3) {
        const phases = solvePhases(stateRef.current);
        const groups = phases.map((p) => ({ name: p.name, moves: p.moves.map(codeToMove) }));
        setSolution(groups);
        setMessage(groups.every((g) => g.moves.length === 0) ? "already solved" : "");
        enqueue(groups.flatMap((g) => g.moves));
      } else {
        const moves = solveAny(stateRef.current, n);
        setSolution([{ name: n === 2 ? "corners" : "solve", moves }]);
        setMessage(moves.length === 0 ? "already solved" : "");
        enqueue(moves);
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    }
  };

  const stop = (): void => {
    queueRef.current = [];
    setQueued([]);
  };

  const doMove = (face: number, prime: boolean): void => {
    enqueue([{ face, depth: 1, turn: prime ? 2 : 0 }]);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const face = KEY_FACES[e.key.toLowerCase()];
      if (face === undefined) return;
      e.preventDefault();
      doMove(face, e.shiftKey);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const busy = queued.length > 0;
  const solvable = n === 2 || n === 3 || n === 4;

  return (
    <div className="app">
      <header>
        <h1>Rubik's Twin</h1>
        <nav className="sizes">
          {SIZES.map((s) => (
            <button key={s} className={s === n ? "on" : ""} onClick={() => reset(s)}>
              {s}x{s}
            </button>
          ))}
        </nav>
      </header>

      <main>
        <div ref={hostRef} className="viewport" />

        <aside>
          <div className="row">
            <button onClick={scramble}>Scramble</button>
            <button onClick={solveNow} disabled={!solvable} title={solvable ? "" : "reduction solver for 5x5+ is next"}>
              Solve
            </button>
            <button onClick={stop} disabled={!busy}>Stop</button>
          </div>
          <div className="row">
            <label className="speed">
              Speed
              <input type="range" min={60} max={600} step={20} value={660 - speed} onChange={(e) => setSpeed(660 - Number(e.target.value))} />
            </label>
          </div>
          {message && <p className="message">{message}</p>}

          <Net state={state} n={n} />

          <section className="moves">
            {solution ? (
              solution.map((g) => (
                <div key={g.name} className="group">
                  <h3>{g.name}</h3>
                  <div className="chips">
                    {g.moves.length === 0 ? <span className="muted">done</span> : null}
                    {g.moves.map((m, i) => (
                      <span key={i} className="chip">{moveNameN(m)}</span>
                    ))}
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
            Keys: U R F D L B, hold Shift for prime. Drag to orbit, scroll to zoom.
          </p>
          <p className="hint muted">
            {n <= 4 ? `Solver ready for ${n}x${n}.` : `Playable ${n}x${n}; the reduction solver for big cubes is next.`}
          </p>
        </aside>
      </main>
    </div>
  );
}
