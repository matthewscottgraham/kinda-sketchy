import { describe, expect, it } from "vitest";
import { fitStroke, smoothLine, type Sample } from "./index";
import { cubicAt } from "./path";

/** A pen drawing a loop and a sharp turn at 200 samples a second, with a little hand shake. */
function drawn(): Sample[] {
  let seed = 7;
  const shake = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.6;
  const out: Sample[] = [];
  for (let i = 0; i <= 200; i++) {
    const a = (i / 200) * Math.PI * 2;
    out.push({
      x: 100 + Math.cos(a) * 60 + shake(),
      y: 100 + Math.sin(a) * 40 + shake(),
      p: 0.3 + 0.4 * (i / 200),
      t: i * 5,
    });
  }
  // A sharp corner: straight right, then straight down.
  for (let i = 1; i <= 60; i++) out.push({ x: 160 + i, y: 100, p: 0.7, t: 1000 + i * 5 });
  for (let i = 1; i <= 60; i++) out.push({ x: 220, y: 100 + i, p: 0.7, t: 1300 + i * 5 });
  return out;
}

/** The furthest any sample is from the fitted curve. */
function stray(samples: readonly Sample[], nodes: ReturnType<typeof fitStroke>) {
  const curve = nodes.slice(1).flatMap((b, i) => {
    const a = nodes[i]!;
    return Array.from({ length: 101 }, (_, k) =>
      cubicAt(a, { x: a.x + a.outX, y: a.y + a.outY }, { x: b.x + b.inX, y: b.y + b.inY }, b, k / 100),
    );
  });
  return Math.max(...samples.map((s) => Math.min(...curve.map((c) => Math.hypot(c.x - s.x, c.y - s.y)))));
}

describe("stroke fitting", () => {
  it("stores far fewer points than came in, and stays close to the smoothed line", () => {
    const raw = drawn();
    const smooth = smoothLine(raw, 0.4);
    const nodes = fitStroke(smooth);
    expect(nodes.length * 5).toBeLessThan(raw.length);
    expect(stray(smooth, nodes)).toBeLessThan(0.6);
  });

  it("keeps a sharp corner sharp", () => {
    const nodes = fitStroke(smoothLine(drawn(), 0.4));
    const corner = nodes.find((n) => Math.abs(n.x - 220) < 1.5 && Math.abs(n.y - 100) < 1.5);
    expect(corner).toBeTruthy();
  });

  it("follows pressure as well as position", () => {
    const nodes = fitStroke(drawn());
    expect(nodes[0]!.pressure).toBeCloseTo(0.3, 1);
    expect(nodes.at(-1)!.pressure).toBeCloseTo(0.7, 1);
  });

  it("copes with one sample and with none", () => {
    expect(fitStroke([])).toEqual([]);
    expect(fitStroke([{ x: 1, y: 2, p: 0.5, t: 0 }])).toHaveLength(1);
  });
});
