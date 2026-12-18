// Hands fills to a worker. Where workers are not available, such as in tests, the fill runs here instead.
import { bucketFill, type FillResult, type InkLine } from "@kinda-sketchy/fill";

let worker: Worker | null | undefined;
let next = 0;
const waiting = new Map<number, (result: FillResult) => void>();

function start(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL("./fillWorker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; result: FillResult }>) => {
      waiting.get(e.data.id)?.(e.data.result);
      waiting.delete(e.data.id);
    };
  } catch {
    worker = null;
  }
  return worker;
}

export function runFill(lines: readonly InkLine[], at: { x: number; y: number }, gap: number): Promise<FillResult> {
  const w = typeof Worker === "undefined" ? null : start();
  if (!w) return Promise.resolve(bucketFill(lines, at, { gap }));
  const id = next++;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    w.postMessage({ id, lines, at, gap });
  });
}
