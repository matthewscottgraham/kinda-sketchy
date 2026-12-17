import { useEffect, useRef, type KeyboardEvent } from "react";
import { CheckIcon } from "./icons";

export interface MenuItem {
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  danger?: boolean;
  shortcut?: string;
  /** Set for one-of-several choices. True shows a tick. */
  checked?: boolean;
}

/** A heading groups the items below it. */
export type MenuEntry = MenuItem | { heading: string } | "separator";

export function Menu({ entries, onClose }: { entries: MenuEntry[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const items = () => [...ref.current!.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
  useEffect(() => items()[0]?.focus(), []);

  const onKeyDown = (e: KeyboardEvent) => {
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    all.at(to % all.length)?.focus();
  };

  return (
    <div ref={ref} className="menu" role="menu" onKeyDown={onKeyDown}>
      {entries.map((entry, i) => {
        if (entry === "separator") return <div key={i} className="menu-separator" role="separator" />;
        if ("heading" in entry)
          return (
            <div key={i} className="menu-heading">
              {entry.heading}
            </div>
          );
        const choice = entry.checked !== undefined;
        return (
          <button
            key={i}
            role={choice ? "menuitemradio" : "menuitem"}
            aria-checked={entry.checked}
            className={`menu-item${entry.danger ? " danger" : ""}`}
            disabled={entry.disabled}
            onClick={() => {
              onClose();
              entry.onSelect();
            }}
          >
            {choice && <span className="menu-check">{entry.checked && <CheckIcon size={12} />}</span>}
            <span>{entry.label}</span>
            {entry.shortcut && <kbd>{entry.shortcut}</kbd>}
          </button>
        );
      })}
    </div>
  );
}
