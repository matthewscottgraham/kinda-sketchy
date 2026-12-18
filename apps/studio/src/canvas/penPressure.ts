// Pen pressure passed in by the native side of the app, for systems whose web view drops it. On macOS, WebKit
// reports a tablet pen as a mouse with pressure fixed at 0.5. See apps/studio/src-tauri/src/pen.rs.

/** A reading older than this belongs to an earlier stroke, so the pointer is treated as a mouse. */
const FRESH_MS = 100;

let last = { pressure: 0, at: -Infinity };

declare global {
  interface Window {
    kindaSketchyPen?: (pressure: number) => void;
  }
}

/** Starts listening for readings from the native side. */
export function listenForPen() {
  window.kindaSketchyPen = (pressure) => {
    if (Number.isFinite(pressure)) last = { pressure: Math.max(0, Math.min(1, pressure)), at: performance.now() };
  };
}

/** The latest pen pressure if a pen is pressing now, or null. */
export function nativePenPressure(now = performance.now()): number | null {
  return now - last.at < FRESH_MS ? last.pressure : null;
}
