import { useEffect, useRef } from "react";
import type { StateN } from "@rubiks/engine";

// Net layout in face units: U above F, L F R B in a row, D below F.
const SLOTS: Array<{ face: number; col: number; row: number }> = [
  { face: 0, col: 1, row: 0 },
  { face: 4, col: 0, row: 1 },
  { face: 2, col: 1, row: 1 },
  { face: 1, col: 2, row: 1 },
  { face: 5, col: 3, row: 1 },
  { face: 3, col: 1, row: 2 },
];

export function Net({ state, n, colors, theme }: { state: StateN; n: number; colors: string[]; theme: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cell = 18;
    const w = 4 * n * cell;
    const h = 3 * n * cell;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    // Never spill out of the side panel on a phone: shrink to fit, keep the
    // drawing's aspect ratio (the attribute size carries it).
    canvas.style.maxWidth = "100%";
    canvas.style.height = "auto";
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = theme === "light" ? "#f6f7f9" : "#0d0f12";
    ctx.fillRect(0, 0, w, h);
    for (const slot of SLOTS) {
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const color = state[slot.face * n * n + r * n + c];
          ctx.fillStyle = colors[color] ?? "#333";
          ctx.fillRect((slot.col * n + c) * cell + 1.5, (slot.row * n + r) * cell + 1.5, cell - 3, cell - 3);
        }
      }
    }
  }, [state, n, colors, theme]);

  return <canvas ref={ref} className="net" aria-label="2D facelet net" />;
}
