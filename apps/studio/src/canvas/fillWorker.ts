// Works out fills away from the main thread, so a slow one never holds up drawing.
import { bucketFill, type InkLine } from "@kinda-sketchy/fill";

interface Request {
  id: number;
  lines: InkLine[];
  at: { x: number; y: number };
  gap: number;
}

self.onmessage = (e: MessageEvent<Request>) => {
  const { id, lines, at, gap } = e.data;
  self.postMessage({ id, result: bucketFill(lines, at, { gap }) });
};
