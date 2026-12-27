import { sheetColumns } from "@kinda-sketchy/document";
import type { AssetKind } from "@kinda-sketchy/document";
import { Dialog } from "@kinda-sketchy/ui";
import { useState } from "react";

/**
 * The kinds of picture a game needs, each with a size and a background to start from.
 * The size and the background can still be changed afterwards.
 */
export interface CanvasKind {
  id: string;
  label: string;
  width: number;
  height: number;
  /** A scene or a tile starts on white. Anything meant to sit over the game starts see-through. */
  opaque: boolean;
  /** What its regions export as, where the choice says. A tile and an icon are plain images. */
  asset: AssetKind | null;
  note: string;
}

export const CANVAS_KINDS: readonly CanvasKind[] = [
  {
    id: "background",
    label: "Background",
    width: 1920,
    height: 1080,
    opaque: true,
    asset: "background",
    note: "A whole scene for the game to play out in front of.",
  },
  {
    id: "portrait",
    label: "Portrait",
    width: 768,
    height: 1024,
    opaque: false,
    asset: "portrait",
    note: "A character, head and shoulders or head to toe.",
  },
  {
    id: "sprite",
    label: "Sprite",
    width: 512,
    height: 512,
    opaque: false,
    asset: "sprite",
    note: "A character or an effect, usually drawn as frames to animate.",
  },
  {
    id: "prop",
    label: "Prop",
    width: 512,
    height: 512,
    opaque: false,
    asset: "prop",
    note: "An object in the world, such as a crate, a tree or a weapon.",
  },
  {
    id: "tile",
    label: "Tile",
    width: 256,
    height: 256,
    opaque: true,
    asset: null,
    note: "A piece of ground or wall meant to sit beside copies of itself.",
  },
  {
    id: "icon",
    label: "Icon",
    width: 128,
    height: 128,
    opaque: false,
    asset: null,
    note: "A small picture for the interface, such as an item or a button.",
  },
];

/** The largest image graphics cards can be relied on to hold. */
export const MAX_CANVAS = 16384;
/** More regions than this on one sheet is almost always a mistake, and the canvas would be enormous. */
const MOST_REGIONS = 64;

const parse = (text: string) => {
  const n = Number(text);
  return Number.isInteger(n) && n >= 1 && n <= MAX_CANVAS ? n : null;
};

interface Props {
  suggestedName: string;
  /** `regions` is how many named regions the canvas is laid out for, 1 being a plain canvas. */
  onCreate: (made: {
    name: string;
    width: number;
    height: number;
    opaque: boolean;
    regions: number;
    /** What the canvas's regions export as, or null to work it out from each region. */
    kind: AssetKind | null;
  }) => void;
  onClose: () => void;
}

const sheetOf = (count: number, w: number, h: number) => {
  const columns = sheetColumns(count, w, h);
  const rows = Math.ceil(count / columns);
  return { columns, rows, width: columns * w, height: rows * h };
};

export function NewCanvasDialog({ suggestedName, onCreate, onClose }: Props) {
  const first = CANVAS_KINDS[0]!;
  const [name, setName] = useState(suggestedName);
  const [kind, setKind] = useState<CanvasKind | null>(first);
  const [width, setWidth] = useState(String(first.width));
  const [height, setHeight] = useState(String(first.height));
  const [regions, setRegions] = useState("1");
  const [w, h] = [parse(width), parse(height)];
  const n = Number(regions);
  const count = Number.isInteger(n) && n >= 1 && n <= MOST_REGIONS ? n : null;
  // A sheet of regions is a canvas of its own size, which still has to fit on a graphics card.
  const sheet = w !== null && h !== null && count !== null && count > 1 ? sheetOf(count, w, h) : null;
  const tooBig = !!sheet && (sheet.width > MAX_CANVAS || sheet.height > MAX_CANVAS);
  const ready = name.trim() !== "" && w !== null && h !== null && count !== null && !tooBig;
  const create = () => {
    if (!ready) return;
    onCreate({
      name: name.trim(),
      width: w,
      height: h,
      opaque: kind?.opaque ?? true,
      regions: count,
      kind: kind?.asset ?? null,
    });
    onClose();
  };
  // Typing a size of your own leaves the kind behind, so the choices never say something untrue.
  const resize = (set: (v: string) => void) => (value: string) => {
    set(value);
    setKind(null);
  };

  return (
    <Dialog
      title="New Canvas"
      onClose={onClose}
      buttons={
        <>
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!ready} onClick={create}>
            Create
          </button>
        </>
      }
    >
      <form className="form" onSubmit={(e) => (e.preventDefault(), create())}>
        <label>
          Name
          <input
            type="text"
            data-autofocus
            value={name}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <fieldset className="plain-fieldset kinds">
          <legend>What is it for?</legend>
          <div className="kind-choices">
            {CANVAS_KINDS.map((k) => (
              <button
                key={k.id}
                type="button"
                className={`kind${k === kind ? " on" : ""}`}
                aria-pressed={k === kind}
                title={k.note}
                onClick={() => {
                  setKind(k);
                  setWidth(String(k.width));
                  setHeight(String(k.height));
                }}
              >
                <strong>{k.label}</strong>
                <small>
                  {k.width} × {k.height}
                </small>
              </button>
            ))}
          </div>
          <p className="hint" aria-live="polite">
            {kind
              ? `${kind.note} It starts ${kind.opaque ? "on white" : "see-through"}.`
              : "A size of your own. It starts on white."}
          </p>
        </fieldset>
        <div className="pair">
          <label>
            Width
            <input
              type="text"
              inputMode="numeric"
              aria-invalid={w === null}
              value={width}
              onChange={(e) => resize(setWidth)(e.target.value)}
            />
          </label>
          <label>
            Height
            <input
              type="text"
              inputMode="numeric"
              aria-invalid={h === null}
              value={height}
              onChange={(e) => resize(setHeight)(e.target.value)}
            />
          </label>
        </div>
        <label className="text-field">
          Regions
          <input
            type="text"
            inputMode="numeric"
            aria-invalid={count === null}
            value={regions}
            onChange={(e) => setRegions(e.target.value)}
          />
        </label>
        <p className="hint" aria-live="polite">
          {count === null
            ? `A whole number of regions, from 1 to ${MOST_REGIONS}.`
            : sheet
              ? `${count} named regions of ${w} × ${h}, laid out ${sheet.columns} across and ${sheet.rows} down ` +
                `on a ${sheet.width} × ${sheet.height} canvas, each exporting as its own image.`
              : "One region, so the canvas is just the size above."}
        </p>
        {(w === null || h === null) && (
          <p role="alert">Width and height are whole numbers from 1 to {MAX_CANVAS.toLocaleString()} pixels.</p>
        )}
        {tooBig && (
          <p role="alert">
            That many regions at that size makes a canvas larger than {MAX_CANVAS.toLocaleString()} pixels. Use fewer
            regions or a smaller size.
          </p>
        )}
        {/* Lets Enter create the canvas from any field. */}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
