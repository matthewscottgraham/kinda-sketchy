import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { swallowClosingPress } from "./closingPress";

const EDGE = 4;

interface Props {
  /** The control that opened this. The popover sits under it, and a second press on it closes. */
  anchor: HTMLElement;
  /** A point in the window to sit at instead, such as where a right-click landed. */
  at?: { x: number; y: number };
  onClose: () => void;
  children: ReactNode;
}

/** A floating panel. A press outside or Escape closes it, and it stays on screen. Focus inside it goes
 * back to the control that opened it, except after a press outside, which says where to go next. */
export function Popover({ anchor, at, onClose, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const pressedOutside = useRef(false);
  const [place, setPlace] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    const from = anchor.getBoundingClientRect();
    const { width, height } = ref.current!.getBoundingClientRect();
    const fit = (to: number, size: number, room: number) => Math.max(EDGE, Math.min(to, room - size - EDGE));
    setPlace({
      left: fit(at ? at.x : from.left, width, innerWidth),
      top: fit(at ? at.y : from.bottom + EDGE, height, innerHeight),
    });
  }, [anchor, at]);

  useLayoutEffect(() => {
    const el = ref.current!;
    return () => {
      if (!pressedOutside.current && el.contains(document.activeElement)) anchor.focus();
    };
  }, [anchor]);

  useEffect(() => {
    const onPress = (e: PointerEvent) => {
      const target = e.target as Node;
      if (anchor.contains(target) || ref.current?.contains(target)) return;
      pressedOutside.current = true;
      swallowClosingPress(e);
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onPress, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [anchor, onClose]);

  // A popover opened from inside a modal dialog has to live in that dialog: a modal makes the rest of the
  // page inert, so one left in the body would be drawn but take no presses.
  return createPortal(
    <div ref={ref} className="popover" style={place}>
      {children}
    </div>,
    anchor.closest("dialog") ?? document.body,
  );
}
