// The region tool. Drag on the canvas to make a region, drag a region to move it, drag its handles to resize it, and
// drag its pivot to say where the image is held. Regions keep to whole canvas pixels, so exports never blur.
import {
  addRegion,
  changeRegion,
  createRegion,
  newId,
  type Canvas,
  type Id,
  type Region,
} from "@kinda-sketchy/document";
import { between, type Point, type Rect } from "@kinda-sketchy/geometry";
import { SNAP_REACH, snapBox, snapPoint, snapTargets, type SnapLine, type SnapTargets } from "./snap";
import { CLICK, snapsNow, type Cursor, type Pointer, type Tool, type ToolContext } from "./tools";
import { toCanvas, toScreen } from "./view";

export type RegionHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

const HANDLES: readonly RegionHandle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
/** How close, in screen pixels, the pointer must be to grab a handle or the pivot. */
const GRAB = 7;

/** Where a handle sits on the canvas. */
export function regionHandlePoint(r: Rect, h: RegionHandle): Point {
  const x = h.includes("w") ? r.x : h.includes("e") ? r.x + r.width : r.x + r.width / 2;
  const y = h.startsWith("n") ? r.y : h.startsWith("s") ? r.y + r.height : r.y + r.height / 2;
  return { x, y };
}

export const regionHandles = (): readonly RegionHandle[] => HANDLES;

export const pivotPoint = (r: Region): Point | null => (r.pivot ? { x: r.x + r.pivot.x, y: r.y + r.pivot.y } : null);

/** The region under a canvas point: the picked one if it is there, else the smallest, so a small frame inside a
 * larger one can still be picked. */
export function regionAt(canvas: Canvas, at: Point, picked: Id | null): Region | null {
  const inside = canvas.regions.filter(
    (r) => at.x >= r.x && at.y >= r.y && at.x <= r.x + r.width && at.y <= r.y + r.height,
  );
  return (
    inside.find((r) => r.id === picked) ?? inside.sort((a, b) => a.width * a.height - b.width * b.height)[0] ?? null
  );
}

const CURSORS: Record<RegionHandle, Cursor> = {
  n: "resize-90",
  s: "resize-90",
  e: "resize-0",
  w: "resize-0",
  ne: "resize-45",
  sw: "resize-45",
  nw: "resize-135",
  se: "resize-135",
};

type Drag =
  | { kind: "new"; start: Point; now: Point }
  | { kind: "move"; origin: Region; start: Point; moved: boolean }
  | { kind: "resize"; origin: Region; handle: RegionHandle; offset: Point }
  | { kind: "pivot"; origin: Region; offset: Point };

export function regionTool(): Tool {
  let drag: Drag | null = null;
  let gesture = "";
  let targets: SnapTargets | null = null;
  let snaps: SnapLine[] = [];

  const picked = (ctx: ToolContext) => ctx.canvas().regions.find((r) => r.id === ctx.region()) ?? null;

  /** The handle or pivot of the picked region under a screen point. */
  function grabAt(ctx: ToolContext, screen: Point): RegionHandle | "pivot" | null {
    const r = picked(ctx);
    if (!r) return null;
    const near = (p: Point) => {
      const s = toScreen(ctx.view(), p);
      return Math.hypot(s.x - screen.x, s.y - screen.y) <= GRAB;
    };
    const pivot = pivotPoint(r);
    const handle = HANDLES.find((h) => near(regionHandlePoint(r, h))) ?? null;
    if (!pivot || !near(pivot)) return handle;
    // A pivot often sits on an edge, such as at the feet. Just inside the box takes the pivot, just outside the handle.
    const at = toCanvas(ctx.view(), screen);
    const inside = at.x > r.x && at.y > r.y && at.x < r.x + r.width && at.y < r.y + r.height;
    return handle && !inside ? handle : "pivot";
  }

  /** The pointer on the canvas, moved by `offset`, then pulled onto edges, corners and guides nearby. */
  function place(ctx: ToolContext, p: Pointer, offset: Point = { x: 0, y: 0 }): Point {
    const pointer = toCanvas(ctx.view(), p.screen);
    const at = { x: pointer.x + offset.x, y: pointer.y + offset.y };
    if (!snapsNow(ctx, p)) {
      snaps = [];
      return at;
    }
    targets ??= snapTargets(ctx.canvas(), new Set(), ctx.snapping().grid);
    const s = snapPoint(at, targets, SNAP_REACH / ctx.view().zoom);
    snaps = s.lines;
    return s.point;
  }

  const change = (ctx: ToolContext, id: Id, label: string, values: Partial<Region>) =>
    ctx.edit(
      changeRegion(label, id, (r) => void Object.assign(r, values)),
      gesture,
    );

  function resized(o: Region, h: RegionHandle, at: Point): Partial<Region> {
    let [left, top, right, bottom] = [o.x, o.y, o.x + o.width, o.y + o.height];
    if (h.includes("w")) left = Math.min(Math.round(at.x), right - 1);
    if (h.includes("e")) right = Math.max(Math.round(at.x), left + 1);
    if (h.startsWith("n")) top = Math.min(Math.round(at.y), bottom - 1);
    if (h.startsWith("s")) bottom = Math.max(Math.round(at.y), top + 1);
    // The pivot stays where it is on the canvas, so the artwork it marks does not move under it.
    const pivot = o.pivot && { x: o.pivot.x + o.x - left, y: o.pivot.y + o.y - top };
    return { x: left, y: top, width: right - left, height: bottom - top, ...(pivot ? { pivot } : {}) };
  }

  const reset = () => {
    drag = null;
    targets = null;
    snaps = [];
  };

  return {
    id: "region",
    hover(ctx, p) {
      const grab = grabAt(ctx, p.screen);
      if (grab === "pivot") return "point";
      if (grab) return CURSORS[grab];
      return regionAt(ctx.canvas(), toCanvas(ctx.view(), p.screen), ctx.region()) ? "move" : null;
    },
    down(ctx, p) {
      reset();
      gesture = newId();
      const grab = grabAt(ctx, p.screen);
      const current = picked(ctx);
      const at = toCanvas(ctx.view(), p.screen);
      if (current && grab) {
        // Where it was grabbed stays under the pointer, so a handle never jumps.
        const point = grab === "pivot" ? pivotPoint(current)! : regionHandlePoint(current, grab);
        const offset = { x: point.x - at.x, y: point.y - at.y };
        drag =
          grab === "pivot"
            ? { kind: "pivot", origin: current, offset }
            : { kind: "resize", origin: current, handle: grab, offset };
        return;
      }
      const hit = regionAt(ctx.canvas(), at, ctx.region());
      if (hit) {
        ctx.selectRegion(hit.id);
        drag = { kind: "move", origin: hit, start: at, moved: false };
        return;
      }
      const start = place(ctx, p);
      drag = { kind: "new", start, now: start };
    },
    move(ctx, p) {
      if (!drag) return;
      if (drag.kind === "new") {
        drag.now = place(ctx, p);
        return;
      }
      const { origin } = drag;
      if (drag.kind === "pivot") {
        const pointer = toCanvas(ctx.view(), p.screen);
        const at = { x: pointer.x + drag.offset.x, y: pointer.y + drag.offset.y };
        change(ctx, origin.id, "Move Pivot", {
          pivot: { x: Math.round(at.x) - origin.x, y: Math.round(at.y) - origin.y },
        });
        return;
      }
      if (drag.kind === "resize") {
        change(ctx, origin.id, "Resize Region", resized(origin, drag.handle, place(ctx, p, drag.offset)));
        return;
      }
      const at = toCanvas(ctx.view(), p.screen);
      if (!drag.moved && Math.hypot(at.x - drag.start.x, at.y - drag.start.y) * ctx.view().zoom <= CLICK) return;
      drag.moved = true;
      let [dx, dy] = [at.x - drag.start.x, at.y - drag.start.y];
      if (snapsNow(ctx, p)) {
        const leaveOut = new Set<Id>();
        targets ??= snapTargets(ctx.canvas(), leaveOut, ctx.snapping().grid);
        const box = { x: origin.x + dx, y: origin.y + dy, width: origin.width, height: origin.height };
        const s = snapBox(box, targets, SNAP_REACH / ctx.view().zoom);
        [dx, dy, snaps] = [dx + s.dx, dy + s.dy, s.lines];
      } else snaps = [];
      change(ctx, origin.id, "Move Region", { x: origin.x + Math.round(dx), y: origin.y + Math.round(dy) });
    },
    up(ctx, p) {
      if (drag?.kind === "new") {
        const box = between(drag.start, place(ctx, p));
        const wide = Math.max(box.width, box.height) * ctx.view().zoom > CLICK;
        if (wide && Math.round(box.width) >= 1 && Math.round(box.height) >= 1) {
          const rounded = {
            x: Math.round(box.x),
            y: Math.round(box.y),
            width: Math.round(box.x + box.width) - Math.round(box.x),
            height: Math.round(box.y + box.height) - Math.round(box.y),
          };
          const region = createRegion(nextName(ctx.canvas()), rounded);
          ctx.edit(addRegion(region));
          ctx.selectRegion(region.id);
        } else ctx.selectRegion(null);
      } else if (drag) this.move(ctx, p);
      reset();
    },
    cancel(ctx) {
      if (drag && drag.kind !== "new") {
        const { x, y, width, height, pivot } = drag.origin;
        change(ctx, drag.origin.id, "Move Region", { x, y, width, height, pivot });
      }
      reset();
    },
    overlay: () => ({
      regions: true,
      box: drag?.kind === "new" ? between(drag.start, drag.now) : null,
      snaps,
    }),
  };
}

/** "Region 1", "Region 2" and so on, the first number not taken. */
export function nextName(canvas: Canvas, base = "Region"): string {
  const taken = new Set(canvas.regions.map((r) => r.name));
  for (let n = canvas.regions.length + 1; ; n++) if (!taken.has(`${base} ${n}`)) return `${base} ${n}`;
}
