// Dragging a number field sideways to change it, the way the sliders elsewhere work. It saves reaching for the
// tiny spinner arrows or selecting the text to retype a value, and it reads live, so a size or an angle can be
// felt rather than guessed at.
//
// One listener stands for every number field in the app, rather than each one wiring itself up: the behaviour
// belongs to the kind of field, not to the place it is used.

/** Fields this works on: a number field, and the text fields that hold nothing but a number. */
const SELECTOR = 'input[type="number"], input[inputmode="decimal"]';
/** Pixels dragged before it counts as a drag rather than a click, so a press still puts the cursor in. */
const SLACK = 4;
/** Pixels of dragging for one step. */
const PER_STEP = 6;

const numberOf = (text: string) => {
  const n = Number(text);
  return Number.isFinite(n) ? n : 0;
};

/** How much one step is worth: the field's own, finer with Alt and coarser with Shift. */
function stepOf(input: HTMLInputElement, e: PointerEvent | MouseEvent) {
  const own = numberOf(input.step) || 1;
  if (e.altKey) return own / 10;
  return e.shiftKey ? own * 10 : own;
}

/** Keeps a value inside the field's own bounds, and off the ragged end of floating point. */
function tidy(input: HTMLInputElement, value: number, step: number) {
  const low = input.min === "" ? -Infinity : numberOf(input.min);
  const high = input.max === "" ? Infinity : numberOf(input.max);
  const places = (String(step).split(".")[1] ?? "").length;
  return Math.min(high, Math.max(low, Number(value.toFixed(places))));
}

/** React keeps its own copy of a field's value, so setting it has to go through the DOM's own setter. */
const nativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
function put(input: HTMLInputElement, value: number) {
  nativeValue.call(input, String(value));
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Whether this field is being dragged right now, and which drag it is. Fields that otherwise wait for Return
 * or for the cursor to leave read this and keep up instead: a dragged value is always a whole number, which is
 * the only reason they wait. The name is the same for the whole drag, so what it changes is one undo step.
 */
export const numberDragOf = (input: HTMLInputElement) => input.dataset.numberDrag ?? null;

let drags = 0;

export function installNumberDrag() {
  document.addEventListener("pointerdown", (e: PointerEvent) => {
    if (e.button !== 0 || e.defaultPrevented) return;
    const input = (e.target as Element | null)?.closest<HTMLInputElement>(SELECTOR);
    if (!input || input.disabled || input.readOnly) return;
    // The spinner arrows sit at the right-hand end and do their own job.
    if (e.offsetX > input.clientWidth - 14 && input.type === "number") return;

    const startX = e.clientX;
    const from = numberOf(input.value);
    let dragging = false;

    const move = (m: PointerEvent) => {
      const by = m.clientX - startX;
      if (!dragging) {
        if (Math.abs(by) < SLACK) return;
        dragging = true;
        input.dataset.numberDrag = `drag-${++drags}`;
        try {
          input.setPointerCapture(e.pointerId);
        } catch {
          // A pointer that has already gone: the drag still follows the window's own events.
        }
        document.body.classList.add("dragging-number");
      }
      const step = stepOf(input, m);
      put(input, tidy(input, from + Math.round(by / PER_STEP) * step, step));
    };
    const done = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", done);
      window.removeEventListener("pointercancel", done);
      if (!dragging) return;
      document.body.classList.remove("dragging-number");
      delete input.dataset.numberDrag;
      if (input.hasPointerCapture(e.pointerId)) input.releasePointerCapture(e.pointerId);
      // The fields that wait for Enter or for the cursor to leave hear the same here.
      input.dispatchEvent(new Event("change", { bubbles: true }));
      input.blur();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", done);
    window.addEventListener("pointercancel", done);
  });
}
