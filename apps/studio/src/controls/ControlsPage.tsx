// Every shared control on one page, for checking the look. Open /#controls while developing. Not in release builds.
import { Segmented, Slider } from "@kinda-sketchy/ui";
import { useState } from "react";

const FITS = [
  { value: "fit", label: "Fit" },
  { value: "fill", label: "Fill" },
  { value: "actual", label: "Actual size" },
] as const;

export default function ControlsPage() {
  const [fit, setFit] = useState<(typeof FITS)[number]["value"]>("fit");
  const [size, setSize] = useState(40);
  return (
    <div className="controls-page">
      <div>
        <button className="primary">Primary</button>
        <button>Button</button>
        <button className="on">Switched on</button>
        <button className="ghost">Quiet</button>
        <button disabled>Disabled</button>
      </div>
      <Segmented label="Zoom" options={FITS} value={fit} onChange={setFit} />
      <div>
        <Slider label="Size" value={size} onChange={setSize} />
        <Slider label="Disabled" value={60} disabled onChange={setSize} />
      </div>
      <div>
        <input type="text" aria-label="Name" placeholder="Name" />
        <label className="field">
          <input type="checkbox" defaultChecked /> Snap to grid
        </label>
      </div>
    </div>
  );
}
