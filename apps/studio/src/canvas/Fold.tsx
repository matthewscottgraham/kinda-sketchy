// A section inside a panel that folds away on its own. Whether it is open is kept on this computer
// alongside the panels' own folds, so a panel opens the way it was left.
import type { ReactNode } from "react";
import { useStore } from "zustand";
import type { PanelDocksStore } from "./docksStore";

interface Props {
  /** Its own name for the fold store, such as "guides/grid". Never a panel's id. */
  id: string;
  title: string;
  docks: PanelDocksStore;
  /** Starts folded away, until it is opened by hand. */
  startFolded?: boolean;
  /** Switches that belong beside the title, such as showing or locking what the section sets up. */
  action?: ReactNode;
  children: ReactNode;
}

export function Fold({ id, title, docks, startFolded, action, children }: Props) {
  const folds = useStore(docks.store, (s) => s.folds);
  const open = folds[id] ?? !startFolded;
  return (
    <section className={`fold${open ? "" : " folded"}`}>
      <h3>
        <button type="button" aria-expanded={open} onClick={() => docks.fold(id, !open)}>
          <span className="disclosure" aria-hidden="true">
            {open ? "\u25be" : "\u25b8"}
          </span>
          {title}
        </button>
        {action && <span className="fold-actions">{action}</span>}
      </h3>
      {open && <div className="fold-body">{children}</div>}
    </section>
  );
}

/** A switch in a fold's header, drawn as an icon that stands out while it is on. */
export function FoldToggle({
  label,
  on,
  disabled,
  onChange,
  children,
}: {
  label: string;
  on: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="icon-only ghost small"
      aria-label={label}
      aria-pressed={on}
      title={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
    >
      {children}
    </button>
  );
}
