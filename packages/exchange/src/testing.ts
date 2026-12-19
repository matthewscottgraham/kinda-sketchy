// A stand-in for the renderer, for tests and the sample packages: it paints each rectangle as solid pixels of its fill.
import type { Canvas, KnownObject, Rectangle } from "@kinda-sketchy/document";
import type { ExportJob } from "./run";
import type { Box } from "./trim";

const rgba = (hex: string | null) => {
  const n = parseInt((hex ?? "#000000").slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
};

export function fakeJob(): ExportJob & { files: Map<string, Uint8Array> } {
  const files = new Map<string, Uint8Array>();
  return {
    files,
    render(draw: Canvas, box: Box, scale: number) {
      const w = Math.round(box.width * scale);
      const h = Math.round(box.height * scale);
      const out = new Uint8Array(w * h * 4);
      const paint = (o: Rectangle) => {
        const colour = rgba(typeof o.fill === "string" ? o.fill : null);
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const cx = box.x + (x + 0.5) / scale - o.transform[4];
            const cy = box.y + (y + 0.5) / scale - o.transform[5];
            if (cx >= 0 && cy >= 0 && cx < o.width && cy < o.height) out.set(colour, (y * w + x) * 4);
          }
      };
      const walk = (list: readonly KnownObject[]): void =>
        list.forEach((o) => {
          if (!o.visible) return;
          if (o.type === "group") walk(o.children as KnownObject[]);
          else if (o.type === "rect") paint(o);
        });
      draw.layers.forEach((l) => l.visible && walk(l.objects as KnownObject[]));
      return out;
    },
    async write(file, bytes) {
      files.set(file, bytes);
    },
  };
}
