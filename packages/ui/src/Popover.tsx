import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { swallowClosingPress } from "./closingPress";

const EDGE = 4;

interface Props {
  /** The control that opened this. The popover sits under it, and a second press on it closes. */
  anchor: HTMLElement;
  onClose: () => void;
  children: ReactNode;
}

/** A floating panel. A press outside or Escape closes it, and it stays on screen. */
export function Popover({ anchor, onClose, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    const from = anchor.getBoundingClientRect();
    const { width, height } = ref.current!.getBoundingClientRect();
    const fit = (at: number, size: number, room: number) => Math.max(EDGE, Math.min(at, room - size - EDGE));
    setPlace({ left: fit(from.left, width, innerWidth), top: fit(from.bottom + EDGE, height, innerHeight) });
  }, [anchor]);

  useEffect(() => {
    const onPress = (e: PointerEvent) => {
      const target = e.target as Node;
      if (anchor.contains(target) || ref.current?.contains(target)) return;
      swallowClosingPress(e);
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
      anchor.focus();
    };
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onPress, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div ref={ref} className="popover" style={place}>
      {children}
    </div>,
    document.body,
  );
}
