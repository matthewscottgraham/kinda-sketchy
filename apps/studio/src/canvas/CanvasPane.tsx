// One view onto a canvas. Draws with CanvasKit and passes the pointer to the current tool.
import {
  createTool,
  handTool,
  fitView,
  hitTest,
  isEmptyText,
  overlayMarks,
  typeKey,
  panBy,
  REACH,
  toCanvas,
  viewMatrix,
  zoomAt,
  type Cursor,
  type Pointer,
  type TypingOverlay,
  type Tool,
  type ToolContext,
  type ToolId,
  type View,
} from "@kinda-sketchy/editor";
import { deleteObjects, findObject, type TextBox } from "@kinda-sketchy/document";
import { apply, multiply, scaling, transformPath } from "@kinda-sketchy/geometry";
import { createRenderer, type Renderer } from "@kinda-sketchy/render";
import { Menu, Popover } from "@kinda-sketchy/ui";
import type { CanvasKit, GrDirectContext, Surface } from "canvaskit-wasm";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";
import type { Commands } from "../commands/commands";
import type { OpenProject, Workspace } from "../project/workspace";
import type { ReferencePictures } from "./references";
import { layoutOf } from "./textLayout";
import type { RecentColours } from "../colour/recent";
import type { Editing } from "./editing";
import { canvasMenu } from "./canvasMenu";
import { selectionMeasure } from "./measures";
import { RegionNames } from "./RegionNames";
import { onionSkins, shownCanvas } from "./frames";
import { layerProblem } from "./layerProblem";
import { lookOf } from "./look";
import type { Brushes } from "./brushes";
import { runFill } from "./fillRunner";
import { nativePenPressure } from "./penPressure";
import type { CanvasPreferences } from "./preferences";
import type { FontLibrary } from "./fonts";
import { IS_MAC } from "../shell/platform";
import { spaceHeld } from "./spaceHeld";

interface Props {
  kit: CanvasKit;
  commands: Commands;
  project: OpenProject;
  workspace: Workspace;
  editing: Editing;
  brushes: Brushes;
  colours: RecentColours;
  pictures: ReferencePictures;
  fonts: FontLibrary;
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
  lasso: "crosshair",
  point: "default",
  rect: "crosshair",
  ellipse: "crosshair",
  polygon: "crosshair",
  line: "crosshair",
  brush: "crosshair",
  eraser: "crosshair",
  nudge: "crosshair",
  width: "default",
  opacity: "default",
  eyedropper: "crosshair",
  gradient: "crosshair",
  fill: "crosshair",
  region: "crosshair",
  text: "text",
};

/** Tools where holding Alt picks up a colour instead. Shape tools use Alt to draw from the middle. */
const ALT_PICKS = new Set<ToolId>(["brush", "fill"]);

/** A curved arrow for turning, drawn here as CSS has none. Its middle is the hot spot. */
const ROTATE = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">' +
    '<path d="M6 15a7 7 0 1 0 2-9.5" stroke="white" stroke-width="4" stroke-linecap="round"/>' +
    '<path d="M6 15a7 7 0 1 0 2-9.5" stroke="black" stroke-width="2" stroke-linecap="round"/>' +
    '<path d="M3 3.5l6 1-2.5 5.5z" fill="black" stroke="white" stroke-width="1"/></svg>',
)}") 12 12, crosshair`;

const HOVER_CURSORS: Record<Cursor, string> = {
  move: "move",
  rotate: ROTATE,
  "resize-0": "ew-resize",
  "resize-45": "nwse-resize",
  "resize-90": "ns-resize",
  "resize-135": "nesw-resize",
  "guide-x": "col-resize",
  "guide-y": "row-resize",
  vanishing: "move",
  point: "pointer",
  "add-point": "copy",
};

/** Two presses closer together than this are a double click. */
const DOUBLE_CLICK_MS = 400;

/** Cmd on macOS and Ctrl elsewhere holds snapping off. */
const snapKey = (e: { metaKey: boolean; ctrlKey: boolean }) => (IS_MAC ? e.metaKey : e.ctrlKey);

export function CanvasPane({
  kit,
  commands,
  project,
  workspace,
  editing,
  brushes,
  colours,
  pictures,
  fonts,
  preferences,
  theme,
}: Props) {
  const element = useRef<HTMLCanvasElement>(null);
  const pane = useStore(editing.store, (s) => s.pane);
  const toolId = useStore(editing.store, (s) => s.tool);
  const prefs = useStore(preferences);
  const onion = useStore(editing.store, (s) => s.onion);
  const space = useSyncExternalStore(spaceHeld.subscribe, spaceHeld.now);
  const canvasId = pane?.canvas ?? null;
  const canvas = canvasId ? project.state.canvases[canvasId] : undefined;

  // Everything the drawing loop reads, kept current without restarting it.
  const typing = useStore(editing.store, (s) => s.typing);
  const live = useRef({ project, pane, prefs, theme, onion, typing });
  live.current = { project, pane, prefs, theme, onion, typing };

  const gpu = useRef<{ gr: GrDirectContext; surface: Surface; renderer: Renderer; ratio: number } | null>(null);
  const redraw = useRef<() => void>(() => {});
  /** What a tool last told the user, so it can be taken away again without hiding anything else. */
  const told = useRef<string | null>(null);
  const size = useRef({ width: 0, height: 0 });
  const tool = useRef<Tool>(createTool(toolId));
  const hand = useRef<Tool>(handTool());
  const dropper = useRef<Tool>(createTool("eyedropper"));
  const dragging = useRef<Tool | null>(null);
  const [hover, setHover] = useState<Cursor | null>(null);
  /** The last press, for telling a double click. */
  const lastPress = useRef({ time: 0, x: 0, y: 0, clicks: 0 });
  /** Where the canvas menu was asked for, in the window, or null while it is closed. */
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  /** The pane's size, for the marks drawn as elements over the canvas rather than on it. */
  const [paneSize, setPaneSize] = useState({ width: 0, height: 0 });
  /** Numbers shown beside the work, in screen pixels. Set from the draw loop, and only when they change. */
  const [measures, setMeasures] = useState<{ x: number; y: number; text: string }[]>([]);
  const shownMeasures = useRef("");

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
    editing.setView(p.canvas, fitted);
    return fitted;
  }

  function context(): ToolContext {
    const open = live.current.project;
    const id = live.current.pane?.canvas ?? "";
    // Tools see the canvas as it is shown, so hidden frames cannot be picked or filled against.
    const shown = () => shownCanvas(open.state.canvases[id]!, editing.store.getState().pane.frame);
    return {
      canvas: shown,
      view: () => viewNow() ?? { x: 0, y: 0, zoom: 1 },
      setView: (v) => editing.setView(id, v),
      paneSize: () => size.current,
      selection: () => editing.store.getState().pane.selection,
      select: (ids) => editing.select(ids),
      points: () => editing.store.getState().pane.points,
      selectPoints: (indexes) => editing.selectPoints(indexes),
      region: () => editing.store.getState().pane.region,
      selectRegion: (region) => editing.selectRegion(region),
      snapping: () => {
        const { snap, grid, guides } = live.current.prefs;
        // The grid snaps to its finest line, so subdivisions are snapped to as the cells are.
        const step = grid.size / Math.max(1, Math.round(grid.subdivisions));
        return { enabled: snap, grid: grid.show && grid.snap ? step : null, guides: guides.show && guides.snap };
      },
      guides: () => ({ perspective: live.current.prefs.perspective, locked: live.current.prefs.guidesLocked }),
      edit: (edit, gesture) => {
        if (open.readOnly === null) open.doc.editCanvas(id, edit, gesture);
      },
      targetLayer: () =>
        layerProblem(workspace.store.getState().project ?? open, editing, id, editing.store.getState().pane.frame),
      style: () => editing.store.getState().style,
      brush: () => brushes.choice(),
      eraser: () => brushes.eraser(),
      nudge: () => brushes.nudge(),
      gradient: () => editing.store.getState().gradient,
      tell: (message) => {
        told.current = message;
        workspace.store.setState({ error: message });
      },
      untell: () => {
        if (workspace.store.getState().error === told.current) workspace.store.setState({ error: null });
      },
      fillGap: () => editing.store.getState().fillGap,
      runFill: (lines, at, gap) =>
        runFill(lines, at, gap).then((result) => {
          // The joins of an open area are shown once the answer comes back.
          redraw.current();
          return result;
        }),
      colourAt: (at) => gpu.current?.renderer.colourAt(shown(), at) ?? null,
      pickColour: (colour, use) => {
        if (use === "outline") editing.setStyle({ stroke: colour });
        else {
          editing.setStyle({ fill: colour });
          brushes.setColor(colour);
        }
        colours.remember(colour);
      },
      textStyle: () => editing.store.getState().text,
      typing: () => editing.store.getState().typing,
      setTyping: (typing) => {
        const last = editing.store.getState().typing;
        editing.setTyping(typing);
        // A box left without a word in it is not worth keeping.
        if (last && last.id !== typing?.id) {
          const found = findObject(shown(), last.id);
          if (found && isEmptyText(found.object) && open.readOnly === null)
            open.doc.editCanvas(id, deleteObjects([last.id]));
        }
      },
      findObject: (objectId) => findObject(shown(), objectId)?.object ?? null,
      layoutText: (o) => layoutOf(fonts, o),
    };
  }

  // Keys go to the caret while a text box is being typed into, so typing "b" writes a letter rather than
  // taking the brush. Cut, Copy, Paste, Undo and the other command keys are left to the commands.
  useEffect(() => {
    if (!typing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !editing.store.getState().typing) return;
      const mod = IS_MAC ? e.metaKey : e.ctrlKey;
      if (mod && /^[xcvzy]$/i.test(e.key)) return;
      const used = typeKey(context(), { key: e.key, shift: e.shiftKey, mod, alt: e.altKey });
      if (!used) return;
      e.preventDefault();
      e.stopPropagation();
      redraw.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // The context is rebuilt on every call, so it never goes stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typing]);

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
      const { pane: p, project: open, prefs: pr, onion: skin } = live.current;
      const whole = p?.canvas ? open.state.canvases[p.canvas] : undefined;
      const c = whole && shownCanvas(whole, p!.frame);
      if (!g) return;
      if (!c || !view || !p) {
        g.surface.getCanvas().clear(kit.parseColorString(lookOf(pr).look.pasteboard));
        g.surface.flush();
        return;
      }
      const ratio = scaling(g.ratio);
      const { look, overlay } = lookOf(pr);
      const active = dragging.current ?? tool.current;
      const typed = live.current.typing;
      const typedBox = typed && findObject(c, typed.id);
      const typing: TypingOverlay | null =
        typed && typedBox && typedBox.object.type === "text"
          ? (() => {
              const box = typedBox.object as TextBox;
              const layout = layoutOf(fonts, box);
              return layout ? { object: box, matrix: typedBox.matrix, layout, caret: typed.caret } : null;
            })()
          : null;
      const marks = overlayMarks({
        canvas: c,
        view,
        size: size.current,
        selection: p.selection,
        points: p.points,
        tool: active.overlay(),
        colours: overlay,
        grid: pr.grid.show ? pr.grid : null,
        region: p.region,
        showRegions: pr.regions,
        guides: pr.guides.show ? pr.guides : null,
        perspective: pr.perspective,
        guidesLocked: pr.guidesLocked,
        typing,
      }).map((m) => ({
        ...m,
        path: transformPath(ratio, m.path),
        width: (m.width ?? 1) * g.ratio,
        dash: m.dash && ([m.dash[0] * g.ratio, m.dash[1] * g.ratio] as const),
      }));
      const spent = g.renderer.draw(
        {
          canvas: c,
          view: multiply(ratio, viewMatrix(view)),
          look,
          preview: active.overlay().preview,
          live: active.overlay().live,
          onion: onionSkins(whole!, p.frame, skin),
          marks,
        },
        quick && lastCost > SLOW_MS ? "quick" : "full",
      );
      if (spent) lastCost = spent;

      // The labels are HTML over the pane, not marks, so the renderer never has to draw text.
      const wanted =
        pr.measure || pr.measureSelection
          ? [
              ...(pr.measure ? (active.overlay().measures ?? []) : []),
              ...(pr.measureSelection && !dragging.current ? selectionMeasure(c, p.selection) : []),
            ].map((m) => {
              const at = apply(viewMatrix(view), m.at);
              return { x: Math.round(at.x), y: Math.round(at.y), text: m.text };
            })
          : [];
      const same = JSON.stringify(wanted);
      if (same !== shownMeasures.current) {
        shownMeasures.current = same;
        setMeasures(wanted);
      }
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
        editing.setView(id, {
          ...known,
          x: known.x + (before.width - width) / 2 / known.zoom,
          y: known.y + (before.height - height) / 2 / known.zoom,
        });
      size.current = { width, height };
      editing.size = size.current;
      setPaneSize(size.current);
      const [w, h] = [Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio))];
      if (gpu.current && el.width === w && el.height === h && gpu.current.ratio === ratio) return;
      el.width = w;
      el.height = h;
      const surface = kit.MakeOnScreenGLSurface(gr, w, h, kit.ColorSpace.SRGB)!;
      if (gpu.current) {
        gpu.current.renderer.resize(surface);
        gpu.current.surface.delete();
        gpu.current = { ...gpu.current, surface, ratio };
      } else {
        const options = { picture: pictures.get, font: fonts.get };
        gpu.current = { gr, surface, renderer: createRenderer(kit, surface, options), ratio };
      }
      draw();
    };
    // A reference picture that finishes loading is drawn in place of the box that stood in for it.
    const stopPictures = pictures.onLoad(() => {
      gpu.current?.renderer.refresh();
      request();
    });
    // Text stands empty until its font has been read, so the canvas is drawn again once it arrives.
    const stopFonts = fonts.onLoad(() => {
      gpu.current?.renderer.refresh();
      request();
    });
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
      editing.setView(id, next);
    };
    el.addEventListener("wheel", wheel, { passive: false });

    return () => {
      observer.disconnect();
      stopPictures();
      stopFonts();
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
  useEffect(() => void redraw.current(), [project.state, pane, prefs, theme, canvas, onion]);

  // Region names follow the view, so they are drawn as elements over the canvas rather than as paths on it.
  const regionNames =
    canvas && (toolId === "region" || prefs.regions) && canvasId ? (pane?.views[canvasId] ?? null) : null;

  const pointer = (e: React.PointerEvent, withEarlier = false): Pointer => {
    const rect = element.current!.getBoundingClientRect();
    // A pen the web view reports as a mouse still has its pressure, passed in by the native side.
    const native = nativePenPressure();
    const one = (q: PointerEvent): Pointer => {
      const asPen = q.pointerType === "mouse" && native !== null;
      return {
        screen: { x: q.clientX - rect.left, y: q.clientY - rect.top },
        shift: q.shiftKey,
        alt: q.altKey,
        mod: snapKey(q),
        clicks: lastPress.current.clicks,
        pressure: asPen ? native : q.pressure,
        pen: q.pointerType === "pen" || asPen,
        time: q.timeStamp,
      };
    };
    const now = one(e.nativeEvent);
    if (!withEarlier) return now;
    // Readings the browser gathered between frames. The last one is this event itself.
    const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
    return { ...now, between: all.slice(0, -1).map(one) };
  };

  return (
    <div className="canvas-pane">
      {measures.map((m, i) => (
        <span key={i} className="measure-label" style={{ left: m.x, top: m.y }}>
          {m.text}
        </span>
      ))}
      <canvas
        ref={element}
        className="canvas-surface"
        tabIndex={0}
        // Arrow keys and letters reach the app here, rather than being taken for reading.
        role="application"
        aria-label={project.state.project.canvases.find((c) => c.id === canvasId)?.name ?? "No canvas"}
        style={{ cursor: space ? "grab" : hover ? HOVER_CURSORS[hover] : CURSORS[toolId] }}
        onPointerDown={(e) => {
          // A tool shortcut pressed while drawing would otherwise bring up the keyboard focus ring.
          e.currentTarget.dataset.pressed = "";
          e.currentTarget.focus();
          // Holding Control and pressing is how a Mac asks for the menu, so no tool takes it.
          if (!canvas || dragging.current || (e.button !== 0 && e.button !== 1) || (IS_MAC && e.ctrlKey)) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const last = lastPress.current;
          const again =
            e.timeStamp - last.time < DOUBLE_CLICK_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 5;
          lastPress.current = { time: e.timeStamp, x: e.clientX, y: e.clientY, clicks: again ? last.clicks + 1 : 1 };
          // The middle button and a held Space always pan, whatever the tool.
          dragging.current =
            e.button === 1 || spaceHeld.now()
              ? hand.current
              : e.altKey && ALT_PICKS.has(toolId)
                ? dropper.current
                : tool.current;
          dragging.current.down(context(), pointer(e));
          redraw.current();
        }}
        onPointerMove={(e) => {
          if (!dragging.current) {
            const next = canvas && !spaceHeld.now() ? (tool.current.hover?.(context(), pointer(e)) ?? null) : null;
            if (next !== hover) setHover(next);
            // Tools that show their size follow the pointer.
            const shown = tool.current.overlay();
            if (shown.ring || shown.dots !== undefined) redraw.current();
            return;
          }
          dragging.current.move(context(), pointer(e, true));
          redraw.current();
        }}
        onPointerUp={(e) => {
          if (!dragging.current) return;
          dragging.current.up(context(), pointer(e, true));
          dragging.current = null;
          redraw.current();
        }}
        onPointerLeave={() => {
          if (dragging.current) return;
          tool.current.leave?.();
          redraw.current();
        }}
        onPointerCancel={() => {
          dragging.current?.cancel(context());
          dragging.current = null;
          redraw.current();
        }}
        onContextMenu={(e) => {
          // The web view's own menu is refused everywhere (shell/webViewMenu.ts). This one takes its place.
          e.preventDefault();
          if (!canvas || dragging.current) return;
          e.currentTarget.focus();
          const view = viewNow();
          const ctx = context();
          const rect = e.currentTarget.getBoundingClientRect();
          const at = view ? toCanvas(view, { x: e.clientX - rect.left, y: e.clientY - rect.top }) : null;
          const hit = view && at ? hitTest(ctx.canvas(), at, REACH / view.zoom) : null;
          // A press on artwork that is not selected picks it, so the menu is about what was pressed.
          if (hit && !ctx.selection().includes(hit)) editing.select([hit]);
          setMenuAt({ x: e.clientX, y: e.clientY });
        }}
        onBlur={(e) => delete e.currentTarget.dataset.pressed}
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
      {regionNames && <RegionNames canvas={canvas!} view={regionNames} size={paneSize} picked={pane?.region ?? null} />}
      {menuAt && element.current && (
        <Popover anchor={element.current} at={menuAt} onClose={() => setMenuAt(null)}>
          <Menu entries={canvasMenu(commands, !!pane?.selection.length)} onClose={() => setMenuAt(null)} />
        </Popover>
      )}
    </div>
  );
}
