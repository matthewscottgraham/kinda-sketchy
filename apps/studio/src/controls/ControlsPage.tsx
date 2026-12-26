// Every shared control on one page, for checking the look. Open /#controls while developing. Not in release builds.
import { Segmented, Slider } from "@kinda-sketchy/ui";
import { useState } from "react";
import { noUpdates } from "../updates/api";
import { UpdateNotice } from "../updates/UpdateNotice";
import { createUpdateChecks, type UpdateStatus } from "../updates/updates";

const NOTES = "## Fixed\n\n- Regions are named on the canvas\n- A canvas can be resized after it is made";

/** The update notice in each of its states, so the look of all of them can be checked. */
const UPDATE_STATES: Record<string, UpdateStatus> = {
  Offered: {
    kind: "available",
    info: { version: "0.3.0", currentVersion: "0.2.0", notes: NOTES },
  },
  Downloading: {
    kind: "downloading",
    info: { version: "0.3.0", currentVersion: "0.2.0", notes: null },
    fraction: 0.4,
  },
  "Up to date": { kind: "latest" },
  Problem: { kind: "error", message: "Could not look for updates. The server could not be reached.", info: null },
  None: { kind: "idle" },
};

const FITS = [
  { value: "fit", label: "Fit" },
  { value: "fill", label: "Fill" },
  { value: "actual", label: "Actual size" },
] as const;

export default function ControlsPage() {
  const [fit, setFit] = useState<(typeof FITS)[number]["value"]>("fit");
  const [size, setSize] = useState(40);
  // Nothing real behind it: the notice is here to be looked at, not used.
  const [checks] = useState(() => createUpdateChecks({ api: noUpdates, settle: async () => false }));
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
      <div>
        {Object.entries(UPDATE_STATES).map(([label, status]) => (
          <button key={label} onClick={() => checks.store.setState({ status })}>
            {label}
          </button>
        ))}
      </div>
      <UpdateNotice checks={checks} />
    </div>
  );
}
