// The theme's colours are set on the root element's style, so a change there means the canvas should repaint.
import { useSyncExternalStore } from "react";

const subscribe = (listener: () => void) => {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class"] });
  return () => observer.disconnect();
};
const background = () => getComputedStyle(document.documentElement).getPropertyValue("--bg");

/** Changes whenever the theme does. */
export const useThemeKey = () => useSyncExternalStore(subscribe, background);
