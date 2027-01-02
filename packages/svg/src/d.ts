// The `d` attribute, both ways. SVG's M, L, C and Z are geometry's move, line, cubic and close, so the only real
// work is the shorthands: H and V, the smooth S and T, quadratics, and arcs, which all become cubics on the way in.
import type { Path, Point, Segment } from "@kinda-sketchy/geometry";

/** Three decimals is a thousandth of a canvas pixel, which is far below anything anyone can see. */
const PLACES = 3;

function num(n: number, places: number): string {
  const s = n.toFixed(places);
  const trimmed = s.includes(".") ? s.replace(/\.?0+$/, "") : s;
  return trimmed === "-0" ? "0" : trimmed;
}

/** Writes a path as a `d` attribute. Points are left in the path's own space; the transform goes on the element. */
export function pathToD(path: Path, places = PLACES): string {
  const n = (v: number) => num(v, places);
  const at = (p: Point) => `${n(p.x)} ${n(p.y)}`;
  return path
    .map((s) => {
      switch (s.kind) {
        case "move":
          return `M ${at(s.to)}`;
        case "line":
          return `L ${at(s.to)}`;
        case "cubic":
          return `C ${at(s.c1)} ${at(s.c2)} ${at(s.to)}`;
        case "close":
          return "Z";
      }
    })
    .join(" ");
}

/** Reads the numbers, flags and letters of a `d` attribute one at a time, in the order they are written. */
class Reader {
  private i = 0;
  constructor(private readonly text: string) {}

  /** Whitespace and commas separate values, and either may be left out where the next value cannot be mistaken. */
  private skip() {
    while (this.i < this.text.length && /[\s,]/.test(this.text[this.i]!)) this.i++;
  }

  done(): boolean {
    this.skip();
    return this.i >= this.text.length;
  }

  /**
   * The next letter, or null where a number follows instead and the last command repeats. A letter that is not a
   * command comes back as it is, and the path ends there, which is what a browser does with it.
   */
  command(): string | null {
    this.skip();
    const c = this.text[this.i];
    if (c && /[A-Za-z]/.test(c)) {
      this.i++;
      return c;
    }
    return null;
  }

  number(): number {
    this.skip();
    const m = /^[+-]?(?:\d*\.\d+|\d+\.?)(?:[eE][+-]?\d+)?/.exec(this.text.slice(this.i));
    if (!m) throw new Error(`Expected a number at ${this.i} of "${this.text}".`);
    this.i += m[0].length;
    return Number(m[0]);
  }

  /** An arc's two flags are one digit each, and may be run together with what follows, as in "a1 1 0 011 1". */
  flag(): boolean {
    this.skip();
    const c = this.text[this.i];
    if (c !== "0" && c !== "1") throw new Error(`Expected 0 or 1 at ${this.i} of "${this.text}".`);
    this.i++;
    return c === "1";
  }
}

/** A quadratic drawn as a cubic. The two curves are the same line, so nothing is lost. */
function quadratic(from: Point, q: Point, to: Point): Segment {
  const third = (a: Point, b: Point): Point => ({ x: a.x + (2 / 3) * (b.x - a.x), y: a.y + (2 / 3) * (b.y - a.y) });
  return { kind: "cubic", c1: third(from, q), c2: third(to, q), to };
}

interface Arc {
  readonly rx: number;
  readonly ry: number;
  /** Degrees, as the attribute is written. */
  readonly rotation: number;
  readonly large: boolean;
  readonly sweep: boolean;
}

/**
 * An elliptical arc as cubics, by the conversion in the SVG specification's implementation notes. Radii too small
 * to reach are grown until they do, and an arc to where it started, or with no radius, is a straight line.
 */
export function arcToCubics(from: Point, to: Point, arc: Arc): Segment[] {
  const { large, sweep } = arc;
  let { rx, ry } = arc;
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (!rx || !ry || (from.x === to.x && from.y === to.y)) return [{ kind: "line", to }];

  const phi = (arc.rotation * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (from.x - to.x) / 2;
  const dy = (from.y - to.y) / 2;
  const x1 = cos * dx + sin * dy;
  const y1 = -sin * dx + cos * dy;

  const tooSmall = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (tooSmall > 1) {
    const grow = Math.sqrt(tooSmall);
    rx *= grow;
    ry *= grow;
  }

  const top = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const bottom = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const reach = Math.sqrt(Math.max(0, top / bottom)) * (large === sweep ? -1 : 1);
  const cx1 = (reach * rx * y1) / ry;
  const cy1 = (-reach * ry * x1) / rx;
  const cx = cos * cx1 - sin * cy1 + (from.x + to.x) / 2;
  const cy = sin * cx1 + cos * cy1 + (from.y + to.y) / 2;

  const angle = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const start = angle(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let sweepAngle = angle((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!sweep && sweepAngle > 0) sweepAngle -= 2 * Math.PI;
  if (sweep && sweepAngle < 0) sweepAngle += 2 * Math.PI;

  // A cubic bends convincingly for a quarter turn and no further, so longer arcs are cut into several.
  const pieces = Math.max(1, Math.ceil(Math.abs(sweepAngle) / (Math.PI / 2)));
  const step = sweepAngle / pieces;
  const alpha = (4 / 3) * Math.tan(step / 4);
  const on = (t: number): Point => ({
    x: cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin,
    y: cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos,
  });
  const along = (t: number): Point => ({
    x: -rx * Math.sin(t) * cos - ry * Math.cos(t) * sin,
    y: -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos,
  });

  const out: Segment[] = [];
  for (let i = 0; i < pieces; i++) {
    const t0 = start + i * step;
    const t1 = t0 + step;
    const p0 = on(t0);
    const p1 = i === pieces - 1 ? to : on(t1);
    const d0 = along(t0);
    const d1 = along(t1);
    out.push({
      kind: "cubic",
      c1: { x: p0.x + alpha * d0.x, y: p0.y + alpha * d0.y },
      c2: { x: p1.x - alpha * d1.x, y: p1.y - alpha * d1.y },
      to: p1,
    });
  }
  return out;
}

/**
 * Reads a `d` attribute. Everything becomes moves, lines, cubics and closes, so an arc or a quadratic is converted
 * rather than kept. A command this does not know ends the path there, which is what a browser does.
 */
export function parseD(d: string): Path {
  const read = new Reader(d);
  const out: Segment[] = [];
  let at: Point = { x: 0, y: 0 };
  let startOfSubpath: Point = at;
  let lastCubic: Point | null = null;
  let lastQuadratic: Point | null = null;
  let command = "";

  const lineTo = (to: Point) => {
    out.push({ kind: "line", to });
    at = to;
  };
  const cubicTo = (c1: Point, c2: Point, to: Point) => {
    out.push({ kind: "cubic", c1, c2, to });
    at = to;
    lastCubic = c2;
  };
  /** The control point a smooth S or T carries over: the last one turned about the point it ended on. */
  const mirrored = (last: Point | null): Point => (last ? { x: 2 * at.x - last.x, y: 2 * at.y - last.y } : { ...at });

  while (!read.done()) {
    const next = read.command();
    if (next) command = next;
    else if (!command) throw new Error(`"${d}" starts with something other than a command.`);
    // A repeated moveto draws lines, which is what the specification says.
    else if (command === "M") command = "L";
    else if (command === "m") command = "l";

    const relative = command === command.toLowerCase();
    const here = relative ? at : { x: 0, y: 0 };
    const point = (): Point => {
      const x = read.number();
      const y = read.number();
      return { x: here.x + x, y: here.y + y };
    };

    switch (command.toUpperCase()) {
      case "M": {
        const to = point();
        out.push({ kind: "move", to });
        at = to;
        startOfSubpath = to;
        lastCubic = lastQuadratic = null;
        break;
      }
      case "L":
        lineTo(point());
        lastCubic = lastQuadratic = null;
        break;
      case "H":
        lineTo({ x: here.x + read.number(), y: at.y });
        lastCubic = lastQuadratic = null;
        break;
      case "V":
        lineTo({ x: at.x, y: here.y + read.number() });
        lastCubic = lastQuadratic = null;
        break;
      case "C": {
        const c1 = point();
        const c2 = point();
        cubicTo(c1, c2, point());
        lastQuadratic = null;
        break;
      }
      case "S": {
        const c1 = mirrored(lastCubic);
        const c2 = point();
        cubicTo(c1, c2, point());
        lastQuadratic = null;
        break;
      }
      case "Q": {
        const q = point();
        const to = point();
        out.push(quadratic(at, q, to));
        at = to;
        lastQuadratic = q;
        lastCubic = null;
        break;
      }
      case "T": {
        const q = mirrored(lastQuadratic);
        const to = point();
        out.push(quadratic(at, q, to));
        at = to;
        lastQuadratic = q;
        lastCubic = null;
        break;
      }
      case "A": {
        const rx = read.number();
        const ry = read.number();
        const rotation = read.number();
        const large = read.flag();
        const sweep = read.flag();
        const to = point();
        out.push(...arcToCubics(at, to, { rx, ry, rotation, large, sweep }));
        at = to;
        lastCubic = lastQuadratic = null;
        break;
      }
      case "Z":
        out.push({ kind: "close" });
        at = startOfSubpath;
        lastCubic = lastQuadratic = null;
        break;
      default:
        return out;
    }
  }
  return out;
}
