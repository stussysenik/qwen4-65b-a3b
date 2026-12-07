// Big-cube reduction runs for tens of seconds; a worker keeps the UI alive.
import { solveAny, type Move, type StateN } from "@rubiks/engine";

interface Request {
  id: number;
  state: StateN;
  n: number;
}

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<Request>) => void) | null;
  postMessage: (msg: unknown) => void;
};

ctx.onmessage = (e): void => {
  const { id, state, n } = e.data;
  try {
    const moves: Move[] = solveAny(state, n);
    ctx.postMessage({ id, moves });
  } catch (err) {
    ctx.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
