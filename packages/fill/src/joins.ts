// Closing gaps in line art. From each line end, look the way the line was heading and join it to what it was aiming
// at. Two ends that point at a shared corner are joined through that corner. See docs/decisions/0003-bucket-fill.md.
import type { InkLine, InkPoint } from "./grid";

export type Join = readonly [InkPoint, InkPoint];

interface Spot {
  p: InkPoint;
  /** Which line it is on, and how far along it. */
  line: number;
  along: number;
  end: boolean;
  /** The way the line was heading at an end, as a unit vector pointing out of the line. */
  tx?: number;
  ty?: number;
}

/** Joins of up to `gap` between the edges of lines, measured in drawing units. */
export function lineEndJoins(lines: readonly InkLine[], gap: number): Join[] {
  const spots: Spot[] = [];
  const ends: Spot[] = [];
  lines.forEach((line, k) => {
    const pts = line.points;
    const n = pts.length;
    let along = 0;
    pts.forEach((p, i) => {
      if (i) along += Math.hypot(p.x - pts[i - 1]!.x, p.y - pts[i - 1]!.y);
      const spot: Spot = { p, line: k, along, end: i === 0 || i === n - 1 };
      spots.push(spot);
      if (!spot.end || n < 2) return;
      // The heading is taken from a little way back, so a wobble at the very end does not throw it off.
      const step = i ? -1 : 1;
      let j = i;
      let far = 0;
      while (j + step >= 0 && j + step < n && far < Math.max(8, p.w * 2)) {
        j += step;
        far = Math.hypot(pts[j]!.x - p.x, pts[j]!.y - p.y);
      }
      spot.tx = (p.x - pts[j]!.x) / (far || 1);
      spot.ty = (p.y - pts[j]!.y) / (far || 1);
      ends.push(spot);
    });
  });

  /** A point on the same line close to the end, which the end would always find. */
  const sameLine = (e: Spot, q: Spot, d: number) =>
    q.line === e.line && Math.abs(q.along - e.along) < Math.max(d * 2.5, e.p.w * 2, 8);
  /** The space between two points' ink. */
  const space = (e: Spot, q: Spot, d: number) => d - (q.p.w + e.p.w) / 2;

  // Points are sorted into cells a gap wide, so each end looks only at its neighbours.
  const widest = spots.reduce((w, q) => Math.max(w, q.p.w), 0);
  const cell = gap + widest + 1;
  const key = (x: number, y: number) => x * 100003 + y;
  const cells = new Map<number, Spot[]>();
  for (const q of spots) {
    const k = key(Math.floor(q.p.x / cell), Math.floor(q.p.y / cell));
    const list = cells.get(k);
    if (list) list.push(q);
    else cells.set(k, [q]);
  }
  const around = (p: InkPoint) => {
    const [cx, cy] = [Math.floor(p.x / cell), Math.floor(p.y / cell)];
    const found: Spot[] = [];
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) found.push(...(cells.get(key(cx + a, cy + b)) ?? []));
    return found;
  };

  const joins: Join[] = [];
  for (const e of ends) {
    let aimed: { g: number; q: Spot } | null = null;
    let paired: { g: number; q: Spot } | null = null;
    let touching = false;
    for (const q of around(e.p)) {
      if (q === e) continue;
      const dx = q.p.x - e.p.x;
      const dy = q.p.y - e.p.y;
      const d = Math.hypot(dx, dy);
      const g = space(e, q, d);
      if (g > gap || sameLine(e, q, d)) continue;
      if (g <= 0) {
        touching = true;
        break;
      }
      const ahead = (dx * e.tx! + dy * e.ty!) / d;
      if (ahead > 0.5 && (!aimed || g < aimed.g)) aimed = { g, q };
      if (q.end && q.tx !== undefined) {
        // Another end that points back this way.
        const back = -(dx * q.tx + dy * q.ty!) / d;
        if (ahead + back > 0.2 && ahead > -0.3 && back > -0.3 && (!paired || g < paired.g)) paired = { g, q };
      }
    }
    if (touching) continue;
    if (paired) {
      const q = paired.q;
      const cross = e.tx! * q.ty! - e.ty! * q.tx!;
      const dx = q.p.x - e.p.x;
      const dy = q.p.y - e.p.y;
      let corner: InkPoint | null = null;
      if (Math.abs(cross) > 0.17 && e.tx! * q.tx! + e.ty! * q.ty! > -0.75) {
        const a = (dx * q.ty! - dy * q.tx!) / cross;
        const b = (dx * e.ty! - dy * e.tx!) / cross;
        if (a > 0 && b > 0 && Math.max(a, b) < Math.min(gap * 1.5, 2 * Math.hypot(dx, dy)))
          corner = { x: e.p.x + e.tx! * a, y: e.p.y + e.ty! * a, w: 0 };
      }
      if (corner) joins.push([e.p, corner], [corner, q.p]);
      else joins.push([e.p, q.p]);
    }
    if (aimed && (!paired || aimed.g < paired.g * 0.7) && aimed.q !== paired?.q) joins.push([e.p, aimed.q.p]);
  }
  return joins;
}
