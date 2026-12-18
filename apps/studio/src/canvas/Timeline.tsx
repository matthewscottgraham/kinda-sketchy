// The timeline along the bottom of the canvas area: the focused pane's open sequence, a strip of its frames, and a
// preview that plays it. See decision 0006.
import {
  changeSequence,
  deleteSequence,
  frameAt,
  holdOf,
  moveFrame,
  newId,
  renameSequence,
  setHold,
  type Canvas,
  type Edit,
  type Sequence,
} from "@kinda-sketchy/document";
import { createRenderer, type Renderer } from "@kinda-sketchy/render";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  DuplicateIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  StepBackIcon,
  StepForwardIcon,
  TrashIcon,
} from "@kinda-sketchy/ui";
import type { CanvasKit } from "canvaskit-wasm";
import { useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";
import type { Commands } from "../commands/commands";
import type { OpenProject } from "../project/workspace";
import type { Editing } from "./editing";
import { drawSequencePictures, type FramePicture, type SequencePictures } from "./framePictures";
import type { CanvasPreferences } from "./preferences";

interface Props {
  kit: CanvasKit;
  project: OpenProject;
  editing: Editing;
  preferences: StoreApi<CanvasPreferences>;
  commands: Commands;
}

/** The width of a frame held for one frame, in screen pixels. */
const CELL = 56;
const THUMB = 44;
const PREVIEW = 132;
/** Pictures are drawn again this long after the artwork stops changing, so drawing stays smooth. */
const SETTLE_MS = 250;
const PICTURE_SIDE = 192;

/** Draws a frame's picture into a canvas element, fitted inside it, or the whole preview with the frame in place. */
function Picture({
  picture,
  frame,
  width,
  height,
}: {
  picture: SequencePictures | null;
  frame?: FramePicture;
  width: number;
  height: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    const c = el?.getContext("2d");
    if (!el || !c) return;
    const ratio = window.devicePixelRatio || 1;
    el.width = Math.round(width * ratio);
    el.height = Math.round(height * ratio);
    c.clearRect(0, 0, el.width, el.height);
    if (!picture || !frame || !picture.width || !picture.height) return;
    const scratch = document.createElement("canvas");
    scratch.width = frame.image.width;
    scratch.height = frame.image.height;
    scratch.getContext("2d")!.putImageData(frame.image, 0, 0);
    // The whole preview fits, so every frame sits at the same place and scale.
    const fit = Math.min(el.width / picture.width, el.height / picture.height);
    const x = (el.width - picture.width * fit) / 2 + frame.x * fit;
    const y = (el.height - picture.height * fit) / 2 + frame.y * fit;
    c.imageSmoothingQuality = "high";
    c.drawImage(scratch, x, y, frame.image.width * fit, frame.image.height * fit);
  }, [picture, frame, width, height]);
  return <canvas ref={ref} className="frame-picture" style={{ width, height }} aria-hidden />;
}

/** Keeps pictures of the open sequence's frames, drawn again once the artwork settles. */
function usePictures(kit: CanvasKit, canvas: Canvas | undefined, sequence: Sequence | undefined) {
  const [pictures, setPictures] = useState<SequencePictures | null>(null);
  const renderer = useRef<Renderer | null>(null);
  useEffect(() => {
    const surface = kit.MakeSurface(1, 1);
    renderer.current = surface && createRenderer(kit, surface);
    return () => {
      renderer.current?.dispose();
      surface?.delete();
      renderer.current = null;
    };
  }, [kit]);
  useEffect(() => {
    if (!canvas || !sequence) return;
    const timer = setTimeout(() => {
      if (renderer.current) setPictures(drawSequencePictures(renderer.current, canvas, sequence, PICTURE_SIDE));
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [canvas, sequence]);
  return sequence ? pictures : null;
}

export function Timeline({ kit, project, editing, preferences, commands }: Props) {
  const index = useStore(editing.store, (s) => s.focused);
  const pane = useStore(editing.store, (s) => s.panes[s.focused]);
  const playing = useStore(editing.store, (s) => s.playing);
  const onion = useStore(editing.store, (s) => s.onion);
  const open = useStore(preferences, (s) => s.timeline);
  const canvas = pane?.canvas ? project.state.canvases[pane.canvas] : undefined;
  const sequence = canvas?.sequences.find((s) => s.id === pane?.frame?.sequence);
  const at = sequence ? sequence.frames.findIndex((f) => f.id === pane?.frame?.frame) : -1;
  const pictures = usePictures(kit, canvas, sequence);
  const [played, setPlayed] = useState(-1);
  const [dragging, setDragging] = useState<number | null>(null);
  const readOnly = project.readOnly !== null;

  const edit = (e: Edit<Canvas>, gesture?: string) => {
    if (canvas && !readOnly) project.doc.editCanvas(canvas.id, e, gesture);
  };
  const show = (sequenceId: string, frame: string) => {
    editing.setPlaying(false);
    editing.showFrame(index, { sequence: sequenceId, frame });
  };

  // Plays from the shown frame, at the sequence's rate. Stopping leaves the canvas on the frame it stopped at.
  const live = useRef({ sequence, at });
  useEffect(() => {
    live.current = { sequence, at };
  });
  useEffect(() => {
    const s = live.current.sequence;
    if (!playing || !s?.frames.length) {
      setPlayed(-1);
      if (playing) editing.setPlaying(false);
      return;
    }
    const before = s.frames.slice(0, Math.max(live.current.at, 0)).reduce((n, f) => n + holdOf(f), 0);
    const start = performance.now() - (before / s.fps) * 1000;
    let last = -1;
    let frame = 0;
    const tick = (now: number) => {
      const shown = live.current.sequence ?? s;
      const seconds = (now - start) / 1000;
      const i = frameAt(shown, seconds);
      if (i !== last) setPlayed((last = i));
      const total = shown.frames.reduce((n, f) => n + holdOf(f), 0);
      if (!shown.loop && seconds * shown.fps >= total) return editing.setPlaying(false);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      const shown = live.current.sequence;
      const stopped = shown?.frames[last];
      if (shown && stopped) editing.showFrame(index, { sequence: shown.id, frame: stopped.id });
    };
    // Only starting and stopping restart the clock. Edits while playing are read through `live`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, sequence?.id, index]);

  if (!canvas) return null;
  const showing = playing && played >= 0 ? played : at;
  const current = sequence?.frames[showing];

  const head = (
    <div className="timeline-head">
      <button
        type="button"
        className="icon-only ghost small"
        aria-label={open ? "Fold timeline away" : "Open timeline"}
        aria-expanded={open}
        onClick={() => preferences.setState({ timeline: !open })}
      >
        {open ? <ChevronDownIcon /> : <ChevronUpIcon />}
      </button>
      <label className="timeline-sequence">
        <select
          aria-label="Sequence"
          value={sequence?.id ?? ""}
          onChange={(e) => {
            const s = canvas.sequences.find((q) => q.id === e.target.value);
            if (s?.frames[0]) show(s.id, s.frames[0].id);
            else editing.showFrame(index, null);
          }}
        >
          <option value="">{canvas.sequences.length ? "No sequence open" : "No sequences"}</option>
          {canvas.sequences.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="icon-only ghost small"
        aria-label="New sequence"
        title="New Sequence"
        disabled={readOnly}
        onClick={() => commands.run("frame.new-sequence")}
      >
        <PlusIcon />
      </button>
      {sequence && open && (
        <>
          <label className="timeline-field">
            Name
            <input
              key={sequence.name}
              type="text"
              defaultValue={sequence.name}
              disabled={readOnly}
              onBlur={(e) => {
                const name = e.target.value.trim();
                if (name && name !== sequence.name) edit(renameSequence(sequence.id, name));
                else e.target.value = sequence.name;
              }}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
          </label>
          <label className="timeline-field">
            <input
              key={sequence.fps}
              type="number"
              min={1}
              max={120}
              defaultValue={sequence.fps}
              disabled={readOnly}
              onBlur={(e) => {
                const fps = Math.min(120, Math.max(1, Number(e.target.value) || sequence.fps));
                if (fps !== sequence.fps)
                  edit(changeSequence("Change Frame Rate", sequence.id, (s) => void (s.fps = fps)));
                else e.target.value = String(sequence.fps);
              }}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
            fps
          </label>
          <label className="timeline-field">
            <input
              type="checkbox"
              checked={sequence.loop}
              disabled={readOnly}
              onChange={(e) => {
                const loop = e.target.checked;
                edit(changeSequence(loop ? "Loop" : "Play Once", sequence.id, (s) => void (s.loop = loop)));
              }}
            />
            Loop
          </label>
          <span className="timeline-transport">
            <button
              type="button"
              className="icon-only ghost small"
              aria-label="Previous frame"
              title="Previous Frame (,)"
              onClick={() => commands.run("frame.previous")}
            >
              <StepBackIcon />
            </button>
            <button
              type="button"
              className="icon-only ghost small"
              aria-label={playing ? "Pause" : "Play"}
              title={playing ? "Pause (Enter)" : "Play (Enter)"}
              disabled={!sequence.frames.length}
              onClick={() => commands.run("frame.play")}
            >
              {playing ? <PauseIcon /> : <PlayIcon />}
            </button>
            <button
              type="button"
              className="icon-only ghost small"
              aria-label="Next frame"
              title="Next Frame (.)"
              onClick={() => commands.run("frame.next")}
            >
              <StepForwardIcon />
            </button>
          </span>
          <label className="timeline-field" title="Onion Skin (Shift+O)">
            <input type="checkbox" checked={onion.on} onChange={(e) => editing.setOnion({ on: e.target.checked })} />
            Onion
          </label>
          {onion.on && (
            <>
              <label className="timeline-field">
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={onion.before}
                  onChange={(e) =>
                    editing.setOnion({ before: Math.min(5, Math.max(0, Math.round(Number(e.target.value)))) })
                  }
                />
                before
              </label>
              <label className="timeline-field">
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={onion.after}
                  onChange={(e) =>
                    editing.setOnion({ after: Math.min(5, Math.max(0, Math.round(Number(e.target.value)))) })
                  }
                />
                after
              </label>
            </>
          )}
          <button
            type="button"
            className="icon-only ghost small timeline-delete"
            aria-label={`Delete sequence ${sequence.name}`}
            title="Delete Sequence. Its regions and artwork stay."
            disabled={readOnly}
            onClick={() => {
              edit(deleteSequence(sequence.id));
              editing.showFrame(index, null);
            }}
          >
            <TrashIcon />
          </button>
        </>
      )}
    </div>
  );

  if (!open)
    return (
      <section className="timeline folded" aria-label="Timeline">
        {head}
      </section>
    );

  if (!sequence)
    return (
      <section className="timeline" aria-label="Timeline">
        {head}
        <p className="timeline-empty">
          Select artwork and choose New Sequence to animate it in place, or make a sequence from the regions on a sheet.
          <button
            type="button"
            disabled={readOnly || !canvas.regions.some((r) => r.include)}
            onClick={() => commands.run("frame.sequence-from-regions")}
          >
            From Regions
          </button>
        </p>
      </section>
    );

  /** Dragging a frame's right edge changes how long it is held. */
  const holdDrag = (e: React.PointerEvent, frameId: string, hold: number) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const gesture = newId();
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) =>
      edit(setHold(sequence.id, frameId, hold + Math.round((m.clientX - startX) / CELL)), gesture);
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", up);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
  };

  return (
    <section className="timeline" aria-label="Timeline">
      {head}
      <div className="timeline-body">
        <div className="timeline-preview" title="Preview, lined up by each frame's pivot">
          <Picture
            picture={pictures}
            frame={current && pictures?.frames.get(current.region)}
            width={PREVIEW}
            height={PREVIEW}
          />
        </div>
        <ol className="timeline-strip" aria-label={`Frames of ${sequence.name}`}>
          {sequence.frames.map((f, i) => {
            const hold = holdOf(f);
            const picture = pictures?.frames.get(f.region);
            return (
              <li
                key={f.id}
                className={`timeline-cell${i === at ? " current" : ""}${i === showing && playing ? " playing" : ""}${dragging === i ? " dragging" : ""}`}
                style={{ width: CELL * hold }}
                draggable={!readOnly}
                onDragStart={(e) => {
                  setDragging(i);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", f.id);
                }}
                onDragEnd={() => setDragging(null)}
                onDragOver={(e) => {
                  if (dragging === null) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragging !== null && dragging !== i)
                    edit(moveFrame(sequence.id, sequence.frames[dragging]!.id, i));
                  setDragging(null);
                }}
              >
                <button
                  type="button"
                  className="timeline-frame"
                  aria-current={i === at ? "true" : undefined}
                  aria-label={`Frame ${i + 1}${hold > 1 ? `, held for ${hold} frames` : ""}`}
                  onClick={() => show(sequence.id, f.id)}
                >
                  <Picture picture={pictures} frame={picture} width={THUMB} height={THUMB} />
                  <span className="timeline-number">
                    {i + 1}
                    {hold > 1 && <span className="timeline-hold"> ×{hold}</span>}
                  </span>
                </button>
                {!readOnly && (
                  <span
                    className="timeline-grip"
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={`Length of frame ${i + 1}`}
                    aria-valuenow={hold}
                    aria-valuemin={1}
                    tabIndex={0}
                    title="Drag to hold this frame longer"
                    onPointerDown={(e) => holdDrag(e, f.id, hold)}
                    onKeyDown={(e) => {
                      const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                      if (!by) return;
                      e.preventDefault();
                      edit(setHold(sequence.id, f.id, hold + by));
                    }}
                  />
                )}
              </li>
            );
          })}
        </ol>
        <div className="timeline-actions">
          <button
            type="button"
            className="icon-only ghost small"
            aria-label="New frame"
            title="New Frame"
            disabled={readOnly}
            onClick={() => commands.run("frame.new")}
          >
            <PlusIcon />
          </button>
          <button
            type="button"
            className="icon-only ghost small"
            aria-label="Duplicate frame"
            title="Duplicate Frame"
            disabled={readOnly || at < 0}
            onClick={() => commands.run("frame.duplicate")}
          >
            <DuplicateIcon />
          </button>
          <button
            type="button"
            className="icon-only ghost small"
            aria-label="Delete frame"
            title="Delete Frame"
            disabled={readOnly || at < 0}
            onClick={() => commands.run("frame.delete")}
          >
            <TrashIcon />
          </button>
        </div>
      </div>
    </section>
  );
}
