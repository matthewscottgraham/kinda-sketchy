// Draws a screen's panels in three docks around its work: a column each side and a strip along the foot.
// Each panel's header is its grip, so panels can be dragged from one dock to another and reordered.
import { useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { Divider } from "./Divider";
import type { PanelDocksStore } from "./docksStore";
import { dropIndex, EMPTY_DOCK, movePanel, PANEL_MIME, resolveDocks, type DockId, type PanelSpec } from "./panelLayout";
import { LIMITS, type LayoutStore } from "./layout";

/** A panel the screen has declared, with what goes in it. */
export interface Panel extends PanelSpec {
  content: ReactNode;
  /** Whether the body is shown. Left out, the dock remembers it, starting from `startFolded`. */
  open?: boolean;
  onToggle?: () => void;
  /** A button on the right of the header, such as Add. */
  action?: ReactNode;
}

interface Props {
  panels: readonly (Panel | false | null | undefined)[];
  docks: PanelDocksStore;
  layout: LayoutStore;
  /** The work the docks sit around. */
  children: ReactNode;
}

const DOCK_LABELS: Record<DockId, string> = { left: "Left panels", right: "Right panels", bottom: "Foot panels" };
const SIZE_OF: Record<DockId, "left" | "right" | "bottom"> = { left: "left", right: "right", bottom: "bottom" };

export function PanelDocks({ panels, docks, layout, children }: Props) {
  const stored = useStore(docks.store, (s) => s.docks);
  const folds = useStore(docks.store, (s) => s.folds);
  const sizes = useStore(layout.store);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<{ dock: DockId; index: number } | null>(null);

  const declared = panels.filter((p): p is Panel => !!p);
  const placed = resolveDocks(stored, declared);
  const byId = new Map(declared.map((p) => [p.id, p]));

  const finish = () => {
    setDragging(null);
    setOver(null);
  };

  /** Where along the dock a panel would drop, from the panels already in it. */
  const indexAt = (dock: DockId, element: HTMLElement, point: { x: number; y: number }) => {
    const along = dock === "bottom" ? point.x : point.y;
    const edges = [...element.children]
      .filter((c): c is HTMLElement => c instanceof HTMLElement && c.dataset.panel !== undefined)
      .map((c) => {
        const r = c.getBoundingClientRect();
        return dock === "bottom" ? { start: r.left, end: r.right } : { start: r.top, end: r.bottom };
      });
    return dropIndex(edges, along);
  };

  const dock = (id: DockId) => {
    const ids = placed[id];
    if (!ids.length && !dragging) return null;
    const showing = over?.dock === id ? over.index : null;
    return (
      <section
        className={`dock dock-${id}${dragging ? " dropping" : ""}${ids.length ? "" : " empty"}`}
        aria-label={DOCK_LABELS[id]}
        onDragOver={(e) => {
          if (!dragging || !e.dataTransfer.types.includes(PANEL_MIME)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          setOver({ dock: id, index: indexAt(id, e.currentTarget, { x: e.clientX, y: e.clientY }) });
        }}
        onDrop={(e) => {
          const moved = e.dataTransfer.getData(PANEL_MIME) || dragging;
          if (!moved) return;
          e.preventDefault();
          docks.set(movePanel(placed, moved, id, indexAt(id, e.currentTarget, { x: e.clientX, y: e.clientY })));
          finish();
        }}
      >
        {ids.map((panelId, i) => {
          const panel = byId.get(panelId);
          if (!panel) return null;
          const open = isOpen(panel);
          return (
            <div
              key={panelId}
              data-panel={panelId}
              className={`panel${open && panel.fill ? " fill" : ""}${open ? "" : " folded"}${
                dragging === panelId ? " lifted" : ""
              }${showing === i ? " before" : ""}`}
            >
              <header
                draggable
                title="Drag to move this panel"
                onDragStart={(e) => {
                  e.dataTransfer.setData(PANEL_MIME, panelId);
                  e.dataTransfer.effectAllowed = "move";
                  setDragging(panelId);
                }}
                onDragEnd={finish}
              >
                <span className="grip" aria-hidden="true" />
                <button
                  type="button"
                  className="panel-title"
                  aria-expanded={open}
                  onClick={toggle(panel)}
                  onDragStart={(e) => e.preventDefault()}
                >
                  <span className="disclosure" aria-hidden="true">
                    {open ? "\u25be" : "\u25b8"}
                  </span>
                  {panel.title}
                </button>
                {panel.action}
              </header>
              {open && <div className="panel-body">{panel.content}</div>}
            </div>
          );
        })}
        {showing === ids.length && <div className="drop-line" />}
      </section>
    );
  };

  /** Whether a panel's body is shown: what the screen says, else what was last folded, else its own start. */
  const isOpen = (panel: Panel) => panel.open ?? folds[panel.id] ?? !panel.startFolded;
  const toggle = (panel: Panel) => panel.onToggle ?? (() => docks.fold(panel.id, !isOpen(panel)));

  /** A foot with everything folded away is only as tall as its headers, so there is nothing to resize. */
  const footOpen = placed.bottom.some((id) => {
    const panel = byId.get(id);
    return !!panel && isOpen(panel);
  });

  const divider = (side: DockId) => {
    if (!placed[side].length && !dragging) return null;
    if (side === "bottom" && !footOpen) return null;
    const key = SIZE_OF[side];
    return (
      <Divider
        label={`Resize ${side === "bottom" ? "foot" : side} panels`}
        value={sizes[key]}
        min={LIMITS[key][0]}
        max={LIMITS[key][1]}
        axis={side === "bottom" ? "y" : "x"}
        direction={side === "left" ? 1 : -1}
        onChange={(v) => layout.store.setState({ [key]: v })}
        onDone={layout.keep}
      />
    );
  };

  const width = (side: "left" | "right") =>
    placed[side].length ? `${sizes[side]}px` : dragging ? `${EMPTY_DOCK}px` : "0px";

  return (
    <div className="docked" style={{ gridTemplateColumns: `${width("left")} auto 1fr auto ${width("right")}` }}>
      {dock("left")}
      {divider("left")}
      <div className="docked-work">
        {children}
        {divider("bottom")}
        {placed.bottom.length || dragging ? (
          <div
            className="docked-foot"
            style={{
              height: !placed.bottom.length ? `${EMPTY_DOCK}px` : footOpen ? `${sizes.bottom}px` : undefined,
            }}
          >
            {dock("bottom")}
          </div>
        ) : null}
      </div>
      {divider("right")}
      {dock("right")}
    </div>
  );
}
