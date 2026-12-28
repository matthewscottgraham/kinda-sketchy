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
  children: ReactNode;
}

export function Fold({ id, title, docks, startFolded, children }: Props) {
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
      </h3>
      {open && <div className="fold-body">{children}</div>}
    </section>
  );
}
