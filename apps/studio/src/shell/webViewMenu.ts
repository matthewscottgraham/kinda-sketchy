// The web view's own menu offers Reload and Back, which would throw away everything unsaved, so the app refuses
// it. Text fields keep theirs, where it offers Cut, Copy, Paste and the system's own writing tools.
import { isTextField } from "./textEditing";

export function refuseWebViewMenu() {
  window.addEventListener("contextmenu", (e) => {
    if (!isTextField(e.target)) e.preventDefault();
  });
}
