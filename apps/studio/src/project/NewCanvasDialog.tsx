import { rowsSize, sheetColumns, type SheetRow } from "@kinda-sketchy/document";
import type { AssetKind } from "@kinda-sketchy/document";
import { Dialog } from "@kinda-sketchy/ui";
import { useState } from "react";

/**
 * The jobs a canvas is made for, each laying out the whole canvas: its size, its regions, what they export as and,
 * for a character, a sequence over each row. Everything a preset sets can be changed afterwards.
 */
export interface CanvasPreset {
  id: string;
  label: string;
  /** The box each region starts at. A background's box is the canvas itself. */
  width: number;
  height: number;
  /** A scene starts on white. Anything meant to sit over the game starts see-through. */
  opaque: boolean;
  /** What its regions export as, where the job says. A canvas of your own leaves it to each region. */
  asset: AssetKind | null;
  note: string;
}

export const CANVAS_PRESETS: readonly CanvasPreset[] = [
  {
    id: "background",
    label: "Background",
    width: 1920,
    height: 1080,
    opaque: true,
    asset: "background",
    note: "A whole scene for the game to play out in front of, in one region.",
  },
  {
    id: "portraits",
    label: "Portraits",
    width: 768,
    height: 1024,
    opaque: false,
    asset: "portrait",
    note: "A character's face, one region per emotion.",
  },
  {
    id: "character",
    label: "Character",
    width: 512,
    height: 512,
    opaque: false,
    asset: "sprite",
    note: "A character in the world, walking and standing still, in four views.",
  },
  {
    id: "props",
    label: "Props",
    width: 512,
    height: 512,
    opaque: false,
    asset: "prop",
    note: "Objects in the world, such as a crate, a tree or a weapon.",
  },
  {
    id: "other",
    label: "Something else",
    width: 512,
    height: 512,
    opaque: true,
    asset: null,
    note: "A size and a count of regions of your own, such as a tile or an icon.",
  },
];

/** How a new canvas is laid out, once the choices are made. */
export type NewCanvasLayout =
  { shape: "grid"; names: readonly string[] } | { shape: "rows"; rows: readonly SheetRow[]; sequences: boolean };

/** The largest image graphics cards can be relied on to hold. */
export const MAX_CANVAS = 16384;
/** More regions than this on one sheet is almost always a mistake, and the canvas would be enormous. */
const MOST_REGIONS = 64;
/** Frames in one row. A longer walk than this belongs in a canvas of its own. */
const MOST_FRAMES = 24;
/** The emotions a scene needs first. The rest are typed in beside them. */
const EMOTIONS = "Neutral, Happy, Sad, Angry";
/** Which way a character is drawn, and the order the rows go in. */
const VIEWS = ["Front", "Back", "Left", "Right"] as const;
/** With one side drawn, the other is the game's to mirror, so the left row is the one left out. */
const ONE_SIDE = ["Front", "Back", "Right"] as const;

const parse = (text: string, least = 1, most = MAX_CANVAS) => {
  const n = Number(text);
  return Number.isInteger(n) && n >= least && n <= most ? n : null;
};
/** The names typed into a list, in order, without the blanks. */
const listOf = (text: string) =>
  text
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");

interface Props {
  suggestedName: string;
  onCreate: (made: {
    name: string;
    /** The box each region takes, which for one region over the whole canvas is the canvas. */
    width: number;
    height: number;
    opaque: boolean;
    /** What the canvas's regions export as, or null to work it out from each region. */
    kind: AssetKind | null;
    layout: NewCanvasLayout;
  }) => void;
  onClose: () => void;
}

const gridOf = (count: number, w: number, h: number) => {
  const columns = sheetColumns(count, w, h);
  const rows = Math.ceil(count / columns);
  return { columns, rows, width: columns * w, height: rows * h };
};

/** The rows a character's sheet is laid out in: walking, then standing still, a view to a row. */
export function characterRows(walk: number, idle: number, oneSide: boolean): SheetRow[] {
  const views = oneSide ? ONE_SIDE : VIEWS;
  return [
    ...views.map((view) => ({ name: `Walk ${view}`, count: walk })),
    ...views.map((view) => ({ name: `Idle ${view}`, count: idle })),
  ];
}

export function NewCanvasDialog({ suggestedName, onCreate, onClose }: Props) {
  const first = CANVAS_PRESETS[0]!;
  const [name, setName] = useState(suggestedName);
  const [preset, setPreset] = useState<CanvasPreset>(first);
  const [width, setWidth] = useState(String(first.width));
  const [height, setHeight] = useState(String(first.height));
  const [regions, setRegions] = useState("6");
  const [emotions, setEmotions] = useState(EMOTIONS);
  const [walk, setWalk] = useState("4");
  const [idle, setIdle] = useState("2");
  const [oneSide, setOneSide] = useState(false);

  const [w, h] = [parse(width), parse(height)];
  const count = parse(regions, 1, MOST_REGIONS);
  const walked = parse(walk, 1, MOST_FRAMES);
  // None is a character that only walks, which the layout leaves the rows out of.
  const idled = parse(idle, 0, MOST_FRAMES);
  const named = listOf(emotions);
  const canvasName = name.trim();

  /** What the choices lay out, or null while a field they need is not a number. */
  const layout = ((): NewCanvasLayout | null => {
    switch (preset.id) {
      case "background":
        return { shape: "grid", names: [canvasName || preset.label] };
      case "portraits":
        return named.length === 0 ? null : { shape: "grid", names: named };
      case "character":
        return walked === null || idled === null
          ? null
          : { shape: "rows", rows: characterRows(walked, idled, oneSide), sequences: true };
      default: {
        const base = preset.id === "props" ? "Prop" : "Region";
        return count === null
          ? null
          : { shape: "grid", names: Array.from({ length: count }, (_, i) => `${base} ${i + 1}`) };
      }
    }
  })();

  /** The canvas those choices need, which still has to fit on a graphics card. */
  const size =
    w === null || h === null || layout === null
      ? null
      : layout.shape === "rows"
        ? rowsSize(layout.rows, w, h)
        : gridOf(layout.names.length, w, h);
  const tooBig = !!size && (size.width > MAX_CANVAS || size.height > MAX_CANVAS);
  const ready = canvasName !== "" && size !== null && !tooBig;
  const create = () => {
    if (!ready || layout === null || w === null || h === null) return;
    onCreate({ name: canvasName, width: w, height: h, opaque: preset.opaque, kind: preset.asset, layout });
    onClose();
  };

  const choose = (p: CanvasPreset) => {
    setPreset(p);
    setWidth(String(p.width));
    setHeight(String(p.height));
  };

  /** What the canvas will be, in the words of the job it is for. */
  const says = (): string => {
    if (size === null) return preset.note;
    const box = `${w} \u00d7 ${h}`;
    const canvas = `${size.width} \u00d7 ${size.height}`;
    switch (preset.id) {
      case "background":
        return `One region over the whole ${canvas} canvas, named after it and exported as a background.`;
      case "portraits":
        return (
          `${named.length} ${named.length === 1 ? "region" : "regions"} of ${box} on a ${canvas} canvas, ` +
          `named ${named.join(", ")}, each exported as a portrait.`
        );
      case "character": {
        const rows = characterRows(walked!, idled!, oneSide).filter((r) => r.count > 0);
        return (
          `${rows.length} rows of ${box} on a ${canvas} canvas, named ${rows[0]!.name} to ` +
          `${rows.at(-1)!.name}, each with a sequence over it, exported as sprites.`
        );
      }
      case "props":
        return (
          `${count} regions of ${box} on a ${canvas} canvas, named Prop 1 to Prop ${count}, ` +
          `each exported as a prop.`
        );
      default:
        return count === 1
          ? `One region over the whole ${canvas} canvas.`
          : `${count} regions of ${box} on a ${canvas} canvas, each exporting as its own image.`;
    }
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
            {CANVAS_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`kind${p === preset ? " on" : ""}`}
                aria-pressed={p === preset}
                title={p.note}
                onClick={() => choose(p)}
              >
                <strong>{p.label}</strong>
              </button>
            ))}
          </div>
          <p className="hint" aria-live="polite">
            {says()} It starts {preset.opaque ? "on white" : "see-through"}.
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
              onChange={(e) => setWidth(e.target.value)}
            />
          </label>
          <label>
            Height
            <input
              type="text"
              inputMode="numeric"
              aria-invalid={h === null}
              value={height}
              onChange={(e) => setHeight(e.target.value)}
            />
          </label>
        </div>
        {preset.id === "portraits" && (
          <>
            <label className="text-field">
              Emotions
              <input
                type="text"
                aria-invalid={named.length === 0}
                value={emotions}
                onChange={(e) => setEmotions(e.target.value)}
              />
            </label>
            <p className="hint">One region for each, separated by commas, named as you write them.</p>
          </>
        )}
        {preset.id === "character" && (
          <>
            <div className="pair">
              <label>
                Walk frames
                <input
                  type="text"
                  inputMode="numeric"
                  aria-invalid={walked === null}
                  value={walk}
                  onChange={(e) => setWalk(e.target.value)}
                />
              </label>
              <label>
                Idle frames
                <input
                  type="text"
                  inputMode="numeric"
                  aria-invalid={idled === null}
                  value={idle}
                  onChange={(e) => setIdle(e.target.value)}
                />
              </label>
            </div>
            <label className="swatch-field">
              <input type="checkbox" checked={oneSide} onChange={(e) => setOneSide(e.target.checked)} />
              One side only, for a game that mirrors the other
            </label>
            <p className="hint">
              A row of frames for each, from 1 to {MOST_FRAMES}. No idle frames leaves those rows out.
            </p>
          </>
        )}
        {(preset.id === "props" || preset.id === "other") && (
          <>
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
            <p className="hint">A whole number of regions, from 1 to {MOST_REGIONS}.</p>
          </>
        )}
        {(w === null || h === null) && (
          <p role="alert">Width and height are whole numbers from 1 to {MAX_CANVAS.toLocaleString()} pixels.</p>
        )}
        {tooBig && (
          <p role="alert">
            Those choices make a canvas of {size.width.toLocaleString()} × {size.height.toLocaleString()} pixels, over
            the {MAX_CANVAS.toLocaleString()} a graphics card can be relied on to hold. Use fewer regions or a smaller
            size.
          </p>
        )}
        {/* Lets Enter create the canvas from any field. */}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
