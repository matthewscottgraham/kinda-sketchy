// Holding Space pans with any tool, as in most drawing apps. Ignored while typing.
import { isTyping } from "../shell/textEditing";

let held = false;
const listeners = new Set<() => void>();

window.addEventListener("keydown", (e) => {
  if (e.code !== "Space" || isTyping() || held) return;
  e.preventDefault();
  held = true;
  listeners.forEach((l) => l());
});
const release = () => {
  if (!held) return;
  held = false;
  listeners.forEach((l) => l());
};
window.addEventListener("keyup", (e) => e.code === "Space" && release());
window.addEventListener("blur", release);

export const spaceHeld = {
  now: () => held,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};
