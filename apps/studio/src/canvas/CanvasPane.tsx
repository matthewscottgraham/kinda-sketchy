// One view onto a canvas. Draws with CanvasKit and passes the pointer to the current tool.
import type { Id } from "@kinda-sketchy/document";
import {
  createTool,
  fitView,
  overlayMarks,
  panBy,
  viewMatrix,
  zoomAt,
  type Pointer,
  type Tool,
  type ToolContext,
  type ToolId,
  type View,
} from "@kinda-sketchy/editor";
import { multiply, scaling, transformPath } from "@kinda-sketchy/geometry";
import { createRenderer, type Renderer } from "@kinda-sketchy/render";
import type { CanvasKit, GrDirectContext, Surface } from "canvaskit-wasm";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";
import type { OpenProject, Workspace } from "../project/workspace";
import type { Editing } from "./editing";
import { lookOf } from "./look";
import type { CanvasPreferences } from "./preferences";
import { spaceHeld } from "./spaceHeld";

interface Props {
  index: number;
  kit: CanvasKit;
  project: OpenProject;
  workspace: Workspace;
  editing: Editing;
  preferences: StoreApi<CanvasPreferences>;
  /** Changes when the theme changes, so the colours are read again. */
  theme: string;
}

/** A full redraw slower than this is replaced by a stretched picture while panning and zooming. */
const SLOW_MS = 10;
/** How long after the last pan or zoom the picture is drawn sharp again. */
const SETTLE_MS = 140;

const CURSORS: Record<ToolId, string> = {
  select: "default",
  hand: "grab",
  rect: "crosshair",
  ellipse: "crosshair",
  polygon: "crosshair",
  line: "crosshair",
};

/** Why a new shape cannot go where it would go. */
function layerProblem(project: OpenProject, editing: Editing, canvas: Id): { id: Id } | { problem: string } {
  if (project.readOnly !== null) return { problem: "This project is read-only." };
  const c = project.state.canvases[canvas];
  const id = c && editing.layerOf(c);
  const layer = c?.layers.find((l) => l.id === id);
  if (!layer) return { problem: "Add a layer to draw on." };
  if (!layer.visible) return { problem: `${layer.name} is hidden. Show it to draw on it.` };
  if (layer.locked) return { problem: `${layer.name} is locked. Unlock it to draw on it.` };
  return { id: layer.id };
}

export function CanvasPane({ index, kit, project, workspace, editing, preferences, theme }: Props) {
  const element = useRef<HTMLCanvasElement>(null);
  const pane = useStore(editing.store, (s) => s.panes[index]);
  const toolId = useStore(editing.store, (s) => s.tool);
  const focused = useStore(editing.store, (s) => s.focused === index && s.panes.length > 1);
  const prefs = useStore(preferences);
  const space = useSyncExternalStore(spaceHeld.subscribe, spaceHeld.now);
  const canvasId = pane?.canvas ?? null;
  const canvas = canvasId ? project.state.canvases[canvasId] : undefined;

  // Everything the drawing loop reads, kept current without restarting it.
  const live = useRef({ project, pane, prefs, theme });
  live.current = { project, pane, prefs, theme };

  const gpu = useRef<{ gr: GrDirectContext; surface: Surface; renderer: Renderer; ratio: number } | null>(null);
  const redraw = useRef<() => void>(() => {});
  const size = useRef({ width: 0, height: 0 });
  const tool = useRef<Tool>(createTool(toolId));
  const hand = useRef<Tool>(createTool("hand"));
  const dragging = useRef<Tool | null>(null);

  useEffect(() => {
    tool.current.cancel(context());
    tool.current = createTool(toolId);
    redraw.current();
    // The context is rebuilt on every call, so it never goes stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toolId]);

  /** The view, fitting the canvas the first time it is shown. */
  function viewNow(): View | null {
    const { pane: p, project: open } = live.current;
    const c = p?.canvas ? open.state.canvases[p.canvas] : undefined;
    if (!p?.canvas || !c || !size.current.width) return null;
    const known = p.views[p.canvas];
    if (known) return known;
    const fitted = fitView(c, size.current);
    editing.setView(index, p.canvas, fitted);
    return fitted;
  }

  function context(): ToolContext {
    const open = live.current.project;
    const id = live.current.pane?.canvas ?? "";
    return {
      canvas: () => open.state.canvases[id]!,
      view: () => viewNow() ?? { x: 0, y: 0, zoom: 1 },
      setView: (v) => editing.setView(index, id, v),
      selection: () => editing.store.getState().panes[index]?.selection ?? [],
      select: (ids) => editing.select(index, ids),
      edit: (edit, gesture) => {
        if (open.readOnly === null) open.doc.editCanvas(id, edit, gesture);
      },
      targetLayer: () => layerProblem(workspace.store.getState().project ?? open, editing, id),
      style: () => editing.store.getState().style,
      tell: (message) => workspace.store.setState({ error: message }),
    };
  }

  // Sets up the surface once, and keeps it the size of the element in device pixels.
  useEffect(() => {
    const el = element.current!;
    const glContext = kit.GetWebGLContext(el, { antialias: 1, preserveDrawingBuffer: 0 });
    const gr = kit.MakeWebGLContext(glContext);
    if (!gr) {
      workspace.store.setState({ error: "This computer could not start drawing the canvas (WebGL is unavailable)." });
      return;
    }
    let frame = 0;
    let settle = 0;
    let quick = false;
    let lastCost = 0;

    const draw = () => {
      frame = 0;
      const g = gpu.current;
      const view = viewNow();
      const { pane: p, project: open, prefs: pr } = live.current;
      const c = p?.canvas ? open.state.canvases[p.canvas] : undefined;
      if (!g) return;
      if (!c || !view || !p) {
        g.surface.getCanvas().clear(kit.parseColorString(lookOf(pr).look.pasteboard));
        g.surface.flush();
        return;
      }
      const ratio = scaling(g.ratio);
      const { look, overlay } = lookOf(pr);
      const active = dragging.current ?? tool.current;
      const marks = overlayMarks(c, view, p.selection, active.overlay(), overlay).map((m) => ({
        ...m,
        path: transformPath(ratio, m.path),
        width: (m.width ?? 1) * g.ratio,
        dash: m.dash && ([m.dash[0] * g.ratio, m.dash[1] * g.ratio] as const),
      }));
      const spent = g.renderer.draw(
        { canvas: c, view: multiply(ratio, viewMatrix(view)), look, preview: active.overlay().preview, marks },
        quick && lastCost > SLOW_MS ? "quick" : "full",
      );
      if (spent) lastCost = spent;
    };
    const request = () => void (frame ||= requestAnimationFrame(draw));
    redraw.current = request;

    const resize = () => {
      const ratio = window.devicePixelRatio || 1;
      const { width, height } = el.getBoundingClientRect();
      // The middle of the view stays put when the pane changes size, such as when split view opens.
      const before = size.current;
      const id = live.current.pane?.canvas;
      const known = id ? live.current.pane?.views[id] : undefined;
      if (id && known && before.width && (before.width !== width || before.height !== height))
        editing.setView(index, id, {
          ...known,
          x: known.x + (before.width - width) / 2 / known.zoom,
          y: known.y + (before.height - height) / 2 / known.zoom,
        });
      size.current = { width, height };
      editing.sizes.set(index, size.current);
      const [w, h] = [Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio))];
      if (gpu.current && el.width === w && el.height === h && gpu.current.ratio === ratio) return;
      el.width = w;
      el.height = h;
      const surface = kit.MakeOnScreenGLSurface(gr, w, h, kit.ColorSpace.SRGB)!;
      if (gpu.current) {
        gpu.current.renderer.resize(surface);
        gpu.current.surface.delete();
        gpu.current = { ...gpu.current, surface, ratio };
      } else gpu.current = { gr, surface, renderer: createRenderer(kit, surface), ratio };
      draw();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();

    /** Pans and zooms draw a quick picture, then a sharp one once they stop. */
    const moving = () => {
      quick = true;
      clearTimeout(settle);
      settle = window.setTimeout(() => {
        quick = false;
        request();
      }, SETTLE_MS);
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const view = viewNow();
      const id = live.current.pane?.canvas;
      if (!view || !id) return;
      const rect = el.getBoundingClientRect();
      const at = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const lines = e.deltaMode === 1 ? 16 : 1;
      // A pinch on a trackpad arrives as a wheel with Ctrl held, as does Ctrl and a mouse wheel.
      const next =
        e.ctrlKey || e.metaKey
          ? zoomAt(view, at, view.zoom * Math.exp((-e.deltaY * lines) / 300))
          : panBy(view, -e.deltaX * lines, -e.deltaY * lines);
      moving();
      editing.setView(index, id, next);
    };
    el.addEventListener("wheel", wheel, { passive: false });

    return () => {
      observer.disconnect();
      el.removeEventListener("wheel", wheel);
      cancelAnimationFrame(frame);
      clearTimeout(settle);
      redraw.current = () => {};
      gpu.current?.renderer.dispose();
      gpu.current?.surface.delete();
      gpu.current = null;
      gr.delete();
    };
    // Set up once per element. Everything else is read through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kit]);

  // Anything on screen changed.
  useEffect(() => void redraw.current(), [project.state, pane, prefs, theme, canvas]);

  const pointer = (e: React.PointerEvent): Pointer => {
    const rect = element.current!.getBoundingClientRect();
    return { screen: { x: e.clientX - rect.left, y: e.clientY - rect.top }, shift: e.shiftKey, alt: e.altKey };
  };

  return (
    <div className={`canvas-pane${focused ? " focused" : ""}`}>
      <canvas
        ref={element}
        className="canvas-surface"
        tabIndex={0}
        aria-label={canvas ? "Canvas" : "No canvas"}
        style={{ cursor: space ? "grab" : CURSORS[toolId] }}
        onPointerDown={(e) => {
          editing.focus(index);
          e.currentTarget.focus();
          if (!canvas || dragging.current || (e.button !== 0 && e.button !== 1)) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          // The middle button and a held Space always pan, whatever the tool.
          dragging.current = e.button === 1 || spaceHeld.now() ? hand.current : tool.current;
          dragging.current.down(context(), pointer(e));
          redraw.current();
        }}
        onPointerMove={(e) => {
          if (!dragging.current) return;
          dragging.current.move(context(), pointer(e));
          redraw.current();
        }}
        onPointerUp={(e) => {
          if (!dragging.current) return;
          dragging.current.up(context(), pointer(e));
          dragging.current = null;
          redraw.current();
        }}
        onPointerCancel={() => {
          dragging.current?.cancel(context());
          dragging.current = null;
          redraw.current();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && dragging.current) {
            e.preventDefault();
            e.stopPropagation();
            dragging.current.cancel(context());
            dragging.current = null;
            redraw.current();
          }
        }}
      />
    </div>
  );
}
