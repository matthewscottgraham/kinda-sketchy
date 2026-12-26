// Nothing in the app takes a file dropped on the window, and the web view would navigate to one if it were
// let through, losing whatever was unsaved. So every drop that is not the app's own is refused.
//
// This is needed because the window sets `dragDropEnabled: false` in tauri.conf.json. With Tauri's own handler
// on, a drag started inside the page fires dragstart and dragend and nothing in between, so the panels could
// not be dragged between docks at all. No test can show that: it only happens in the shell.
import { PANEL_MIME } from "../canvas/panelLayout";

/** Whether a drag is one of the app's own, which the page handles itself. */
const ours = (e: DragEvent) => !!e.dataTransfer?.types.includes(PANEL_MIME);

export function refuseFileDrops() {
  for (const type of ["dragover", "drop"] as const)
    window.addEventListener(
      type,
      (e: DragEvent) => {
        if (ours(e)) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "none";
      },
      // Last, so anything in the page that does want the drag has already had it.
      false,
    );
}
