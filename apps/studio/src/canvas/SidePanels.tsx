// The panels under the layers: palettes, references and regions. One shows at a time, and the row can fold away.
import { Segmented } from "@kinda-sketchy/ui";
import { useState, type ReactNode } from "react";
import { loadRemembered, saveRemembered } from "../shell/remembered";

export interface SidePanel {
  key: string;
  label: string;
  content: ReactNode;
}

type Shown = { tab: string; open: boolean };
const KEY = "side-panels";
const valid = (v: unknown): v is Shown =>
  typeof v === "object" && v !== null && typeof (v as Shown).tab === "string" && typeof (v as Shown).open === "boolean";

export function SidePanels({ panels }: { panels: readonly SidePanel[] }) {
  const [shown, setShown] = useState<Shown>(() => loadRemembered(KEY, { tab: panels[0]!.key, open: true }, valid));
  const show = (next: Shown) => {
    setShown(next);
    saveRemembered(KEY, next);
  };
  const panel = panels.find((p) => p.key === shown.tab) ?? panels[0]!;
  return (
    <section className={`side-panels${shown.open ? "" : " folded"}`} aria-label="Palettes, references and regions">
      <header>
        <Segmented
          label="Panel"
          value={panel.key}
          options={panels.map((p) => ({ value: p.key, label: p.label }))}
          onChange={(tab) => show({ tab, open: true })}
        />
        <button
          type="button"
          className="icon-only ghost small disclosure"
          aria-label={shown.open ? "Fold Panel" : "Unfold Panel"}
          aria-expanded={shown.open}
          onClick={() => show({ ...shown, open: !shown.open })}
        >
          {shown.open ? "▾" : "▸"}
        </button>
      </header>
      {shown.open && <div className="side-panel-body">{panel.content}</div>}
    </section>
  );
}
