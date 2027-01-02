// The lines drawn to work against: the grid, the straight guides and the perspective, each folding away on its
// own. None of them is exported. The grid belongs to the app; the guides and the perspective belong to the canvas.
import {
  addGuide,
  changePerspective,
  deleteGuides,
  GUIDE_ANGLE_MAX,
  guideAngle,
  guideCrossing,
  newId,
  RAYS_MAX,
  RAYS_MIN,
  setPerspective,
  setRays,
  setVanishingColour,
  type Canvas,
  type Edit,
} from "@kinda-sketchy/document";
import { createPerspective, frameCentre, selectionFrame, vanishingColour } from "@kinda-sketchy/editor";
import { EyeIcon, EyeOffIcon, LockIcon, MagnetIcon, Slider, TrashIcon, UnlockIcon } from "@kinda-sketchy/ui";
import type { StoreApi } from "zustand/vanilla";
import { useState } from "react";
import { useStore } from "zustand";
import type { Commands } from "../commands/commands";
import type { OpenProject } from "../project/workspace";
import type { PanelDocksStore } from "./docksStore";
import type { Editing } from "./editing";
import { Fold, FoldToggle } from "./Fold";
import {
  GRID_MAX,
  GRID_MIN,
  GRID_PARTS_MAX,
  GRID_PARTS_MIN,
  type CanvasPreferences,
  type GridPreferences,
  type GuidePreferences,
} from "./preferences";

interface Props {
  project: OpenProject;
  editing: Editing;
  preferences: StoreApi<CanvasPreferences>;
  docks: PanelDocksStore;
  commands: Commands;
}

const KINDS: readonly { kind: 1 | 2 | 3; label: string; note: string }[] = [
  { kind: 1, label: "One point", note: "Looking straight at a wall, with depth running to one point." },
  { kind: 2, label: "Two points", note: "Looking at a corner, with each wall running to its own point." },
  { kind: 3, label: "Three points", note: "Looking up or down as well, so uprights lean towards a third point." },
];

/** A share of one as a whole number of per cent, which is how the sliders show it. */
const perCent = (share: number) => Math.round(share * 100);

/** The switches a section's header carries: whether it is drawn, snapped to, and able to be changed. */
function HeaderSwitches({
  what,
  shown,
  snap,
  locked,
  disabled,
  onShow,
  onSnap,
  onLock,
}: {
  what: string;
  shown: boolean;
  snap: boolean;
  locked: boolean;
  disabled?: boolean;
  onShow: (on: boolean) => void;
  onSnap: (on: boolean) => void;
  onLock: (on: boolean) => void;
}) {
  return (
    <>
      <FoldToggle
        label={shown ? `Hide the ${what}` : `Show the ${what}`}
        on={shown}
        disabled={disabled}
        onChange={onShow}
      >
        {shown ? <EyeIcon /> : <EyeOffIcon />}
      </FoldToggle>
      <FoldToggle
        label={snap ? `Stop snapping to the ${what}` : `Snap to the ${what}`}
        on={snap}
        disabled={disabled}
        onChange={onSnap}
      >
        <MagnetIcon />
      </FoldToggle>
      <FoldToggle
        label={locked ? `Unlock the ${what}` : `Lock the ${what}`}
        on={locked}
        disabled={disabled}
        onChange={onLock}
      >
        {locked ? <LockIcon /> : <UnlockIcon />}
      </FoldToggle>
    </>
  );
}

export function GuidesPanel({ project, editing, preferences, docks, commands }: Props) {
  const pane = useStore(editing.store, (s) => s.pane);
  const prefs = useStore(preferences);
  /** The angle a new guide is added at. Kept while the panel is open, since several usually share one angle. */
  const [angle, setAngle] = useState(30);
  const canvas = pane?.canvas ? project.state.canvases[pane.canvas] : undefined;
  const readOnly = project.readOnly !== null;
  if (!canvas) return null;
  const edit = (e: Edit<Canvas>) => !readOnly && project.doc.editCanvas(canvas.id, e);
  const perspective = canvas.perspective;
  const grid = prefs.grid;
  const setGrid = (change: Partial<GridPreferences>) =>
    preferences.setState((s) => ({ grid: { ...s.grid, ...change } }));
  const guides = prefs.guides;
  const setGuides = (change: Partial<GuidePreferences>) =>
    preferences.setState((s) => ({ guides: { ...s.guides, ...change } }));
  // Snapping can also be turned off altogether, from the View menu. A magnet shows what dragging will
  // actually do, so it reads as off while that is off, and turning one on turns snapping back on with it.
  const snapsNow = (on: boolean) => on && prefs.snap;
  const turnSnap = (set: (on: boolean) => void) => (on: boolean) => {
    if (on && !prefs.snap) preferences.setState({ snap: true });
    set(on);
  };
  const selection = pane?.selection ?? [];

  /** A guide at the typed angle, through the middle of the selection or else the middle of the canvas. */
  const addTurned = () => {
    const frame = selection.length ? selectionFrame(canvas, selection) : null;
    const middle = frame ? frameCentre(frame) : { x: canvas.width / 2, y: canvas.height / 2 };
    // Measured down the canvas, since a guide typed in degrees is read as leaning away from straight down.
    const at = Math.round(guideCrossing("x", middle, angle));
    edit(addGuide({ id: newId(), axis: "x", at, ...(angle ? { angle } : {}) }));
  };

  return (
    <div className="guides-panel">
      <Fold
        id="guides/grid"
        title="Grid"
        docks={docks}
        action={
          <HeaderSwitches
            what="grid"
            shown={grid.show}
            snap={snapsNow(grid.snap)}
            locked={grid.locked}
            onShow={(show) => setGrid({ show })}
            onSnap={turnSnap((snap) => setGrid({ snap }))}
            onLock={(locked) => setGrid({ locked })}
          />
        }
      >
        <div className="field-row">
          <label className="text-field">
            Spacing
            <input
              type="number"
              min={GRID_MIN}
              max={GRID_MAX}
              value={grid.size}
              disabled={grid.locked}
              onChange={(e) => {
                const size = Number(e.target.value);
                if (size >= GRID_MIN && size <= GRID_MAX) setGrid({ size });
              }}
            />
          </label>
          <label className="text-field">
            Subdivisions
            <input
              type="number"
              min={GRID_PARTS_MIN}
              max={GRID_PARTS_MAX}
              value={grid.subdivisions}
              disabled={grid.locked}
              onChange={(e) => {
                const parts = Number(e.target.value);
                if (parts >= GRID_PARTS_MIN && parts <= GRID_PARTS_MAX) setGrid({ subdivisions: parts });
              }}
            />
          </label>
        </div>
        <Slider
          label="Opacity"
          min={0}
          max={100}
          step={1}
          value={perCent(grid.opacity)}
          disabled={grid.locked}
          onChange={(v) => setGrid({ opacity: v / 100 })}
        />
        <label className="swatch-field">
          Colour
          <input
            type="color"
            value={grid.colour}
            disabled={grid.locked}
            onChange={(e) => setGrid({ colour: e.target.value })}
          />
        </label>
      </Fold>

      <Fold
        id="guides/guides"
        title="Straight guides"
        docks={docks}
        action={
          <HeaderSwitches
            what="guides"
            shown={guides.show}
            snap={snapsNow(guides.snap)}
            locked={prefs.guidesLocked}
            onShow={(show) => setGuides({ show })}
            onSnap={turnSnap((snap) => setGuides({ snap }))}
            onLock={(guidesLocked) => preferences.setState({ guidesLocked })}
          />
        }
      >
        <div className="field-row">
          <button
            type="button"
            className="small"
            disabled={readOnly}
            onClick={() => commands.run("view.guide-vertical")}
          >
            Add down
          </button>
          <button
            type="button"
            className="small"
            disabled={readOnly}
            onClick={() => commands.run("view.guide-horizontal")}
          >
            Add across
          </button>
        </div>
        <div className="field-row">
          <label className="number-field compact" title="How far a new guide leans, in degrees">
            <span className="field-name">Angle</span>
            <input
              type="number"
              aria-label="Guide angle"
              min={-GUIDE_ANGLE_MAX}
              max={GUIDE_ANGLE_MAX}
              step={1}
              value={angle}
              disabled={readOnly}
              onChange={(e) => {
                const v = e.target.valueAsNumber;
                if (Number.isFinite(v)) setAngle(guideAngle(v));
              }}
            />
            <span>&deg;</span>
          </label>
          <button
            type="button"
            className="small"
            disabled={readOnly || !canvas}
            title="A guide at this angle, through the middle of the selection or of the view"
            onClick={() => addTurned()}
          >
            Add at angle
          </button>
        </div>
        <div className="field-row">
          <button
            type="button"
            className="small"
            disabled={readOnly || !selection.length}
            title="A guide along the selection, at its own angle"
            onClick={() => commands.run("view.guide-from-selection")}
          >
            From selection
          </button>
        </div>
        <Slider
          label="Opacity"
          min={0}
          max={100}
          step={1}
          value={perCent(guides.opacity)}
          disabled={prefs.guidesLocked}
          onChange={(v) => setGuides({ opacity: v / 100 })}
        />
        <label className="swatch-field">
          Colour
          <input
            type="color"
            value={guides.colour}
            disabled={prefs.guidesLocked}
            onChange={(e) => setGuides({ colour: e.target.value })}
          />
        </label>
        {canvas.guides.length > 0 && (
          <button
            type="button"
            className="ghost small"
            disabled={readOnly}
            onClick={() => edit(deleteGuides(canvas.guides.map((g) => g.id)))}
          >
            <TrashIcon /> Clear guides
          </button>
        )}
      </Fold>

      <Fold
        id="guides/perspective"
        title="Perspective"
        docks={docks}
        action={
          <HeaderSwitches
            what="perspective"
            shown={prefs.perspective}
            snap={snapsNow(!!perspective?.snap)}
            locked={!!perspective?.locked}
            disabled={!perspective || readOnly}
            onShow={(on) => preferences.setState({ perspective: on })}
            onSnap={turnSnap((on) => edit(changePerspective("Perspective Snapping", (p) => void (p.snap = on))))}
            onLock={(on) => edit(changePerspective("Lock Perspective", (p) => void (p.locked = on)))}
          />
        }
      >
        <div className="kind-choices small">
          {KINDS.map((k) => (
            <button
              key={k.kind}
              type="button"
              className="kind"
              disabled={readOnly}
              title={k.note}
              onClick={() => {
                preferences.setState({ perspective: true });
                edit(setPerspective(createPerspective(k.kind, canvas)));
              }}
            >
              <strong>{k.label}</strong>
            </button>
          ))}
        </div>
        {perspective && (
          <>
            <Slider
              label="Lines"
              min={RAYS_MIN}
              max={RAYS_MAX}
              step={1}
              value={perspective.rays}
              disabled={readOnly || perspective.locked}
              onChange={(rays) => edit(setRays(Math.round(rays)))}
            />
            <Slider
              label="Opacity"
              min={0}
              max={100}
              step={1}
              value={perCent(perspective.opacity)}
              disabled={readOnly || perspective.locked}
              onChange={(v) => edit(changePerspective("Perspective Opacity", (p) => void (p.opacity = v / 100)))}
            />
            <div className="point-colours swatch-field">
              <span>Colours</span>
              {perspective.points.map((v, i) => (
                <input
                  key={v.id}
                  type="color"
                  aria-label={`Point ${i + 1} colour`}
                  title={`Point ${i + 1}`}
                  value={vanishingColour(perspective, v) ?? "#808080"}
                  disabled={readOnly || perspective.locked}
                  onChange={(e) => edit(setVanishingColour(v.id, e.target.value))}
                />
              ))}
            </div>
          </>
        )}
      </Fold>
    </div>
  );
}
