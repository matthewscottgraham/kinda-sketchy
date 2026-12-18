import { Dialog, Segmented } from "@kinda-sketchy/ui";
import { useState } from "react";

const SIZES = [
  { label: "Full HD", width: 1920, height: 1080 },
  { label: "Square", width: 1024, height: 1024 },
  { label: "Sprite", width: 512, height: 512 },
];
/** The largest image graphics cards can be relied on to hold. */
const MAX = 16384;

const parse = (text: string) => {
  const n = Number(text);
  return Number.isInteger(n) && n >= 1 && n <= MAX ? n : null;
};

interface Props {
  suggestedName: string;
  onCreate: (name: string, width: number, height: number) => void;
  onClose: () => void;
}

export function NewCanvasDialog({ suggestedName, onCreate, onClose }: Props) {
  const [name, setName] = useState(suggestedName);
  const [width, setWidth] = useState(String(SIZES[0]!.width));
  const [height, setHeight] = useState(String(SIZES[0]!.height));
  const [w, h] = [parse(width), parse(height)];
  const ready = name.trim() !== "" && w !== null && h !== null;
  const create = () => {
    if (!ready) return;
    onCreate(name.trim(), w, h);
    onClose();
  };
  const preset = SIZES.findIndex((s) => s.width === w && s.height === h);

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
        <Segmented
          label="Common sizes"
          value={String(preset)}
          options={SIZES.map((s, i) => ({ value: String(i), label: s.label }))}
          onChange={(i) => {
            const size = SIZES[Number(i)]!;
            setWidth(String(size.width));
            setHeight(String(size.height));
          }}
        />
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
        {(w === null || h === null) && (
          <p role="alert">Width and height are whole numbers from 1 to {MAX.toLocaleString()} pixels.</p>
        )}
        {/* Lets Enter create the canvas from any field. */}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
