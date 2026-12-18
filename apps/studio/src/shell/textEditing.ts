const inTextBox = () =>
  document.activeElement instanceof HTMLInputElement && /^(text|search)$/.test(document.activeElement.type);

/** The text box's own undo, which the Undo command would otherwise take over. */
export const undoTyping = {
  active: inTextBox,
  // Deprecated with nothing to replace it, and supported by every web view the app runs in.
  run: (action: "undo" | "redo") => void document.execCommand(action),
};
