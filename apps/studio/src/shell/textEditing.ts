const inTextBox = () =>
  document.activeElement instanceof HTMLInputElement && /^(text|search)$/.test(document.activeElement.type);

/** The text box's own undo, which the Undo command would otherwise take over. */
export const undoTyping = {
  active: inTextBox,
  // Deprecated with nothing to replace it, and supported by every web view the app runs in.
  run: (action: "undo" | "redo") => void document.execCommand(action),
};

const NOT_TYPING = /^(checkbox|radio|color|range|button|submit|reset|file)$/;

/** Whether something is a field text can be typed into, such as what a press landed on. */
export function isTextField(el: EventTarget | null): boolean {
  if (el instanceof HTMLInputElement) return !NOT_TYPING.test(el.type);
  return el instanceof HTMLTextAreaElement || (el as HTMLElement | null)?.isContentEditable === true;
}

/** Keys go to a text field, so single-key shortcuts and Backspace must leave them alone. */
export function isTyping(): boolean {
  const el = document.activeElement;
  return el instanceof HTMLSelectElement || isTextField(el);
}
