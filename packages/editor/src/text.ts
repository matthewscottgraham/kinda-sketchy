/**
 * The Text tool: drawing a box, and typing into it.
 *
 * Typing is handled here rather than in the app so that the caret, the selection and what each key does are
 * tested without a window. The app turns its own key events into a {@link KeyPress} and passes them on, and
 * keeps the typing state the tool asks for.
 */
import {
  addObject,
  changeObject,
  newId,
  type Id,
  type TextAlign,
  type TextBox,
  type TextFont,
} from "@kinda-sketchy/document";
import { invert, apply, translation, type Point } from "@kinda-sketchy/geometry";
import {
  caretAt,
  deleteBack,
  deleteForward,
  hasSelection,
  indexAt,
  insertText,
  moveCaret,
  selectAll,
  selected,
  wordAround,
  type Caret,
  type Motion,
} from "@kinda-sketchy/text";
import { far, type Pointer, type Tool, type ToolContext } from "./tools";
import { toCanvas } from "./view";

/** What new text boxes are made with. */
export interface TextChoice {
  readonly font: TextFont;
  readonly size: number;
  readonly lineHeight: number;
  readonly letterSpacing: number;
  readonly align: TextAlign;
}

/** The box being typed into, where the caret is, and which undo step the typing belongs to. */
export interface Typing {
  readonly id: Id;
  readonly caret: Caret;
  /** Keeps a run of keys in one undo step. A new one starts each time the caret is moved or put down. */
  readonly gesture: string;
}

/** A key press, as the app hands it over. `mod` is Command on a Mac and Control elsewhere. */
export interface KeyPress {
  readonly key: string;
  readonly shift: boolean;
  readonly mod: boolean;
  readonly alt: boolean;
}

/** A box typed into and left empty is not worth keeping. */
export const isEmptyText = (o: { type: string; text?: string }) => o.type === "text" && (o.text ?? "") === "";

/** A point on the canvas, in the box's own space. */
function intoBox(o: TextBox, at: Point): Point {
  const back = invert(o.transform);
  return back ? apply(back, at) : at;
}

const boxOf = (ctx: ToolContext, id: Id): TextBox | null => {
  const found = ctx.findObject(id);
  return found && found.type === "text" ? found : null;
};

/** Where in the text a point on the canvas lands. */
function indexOfPoint(ctx: ToolContext, o: TextBox, at: Point): number {
  const layout = ctx.layoutText(o);
  return layout ? indexAt(layout, intoBox(o, at)) : 0;
}

const MOTIONS: Record<string, Motion> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
  Home: "line-start",
  End: "line-end",
};

/** Keys that move the caret rather than change the text, with what they do when held with a word key. */
function motionOf(press: KeyPress): Motion | null {
  const motion = MOTIONS[press.key];
  if (!motion) return null;
  if (press.mod) {
    if (motion === "left" || motion === "line-start") return "start";
    if (motion === "right" || motion === "line-end") return "end";
    if (motion === "up") return "start";
    if (motion === "down") return "end";
  }
  if (press.alt && motion === "left") return "word-left";
  if (press.alt && motion === "right") return "word-right";
  return motion;
}

/** A key that puts a letter in, rather than one that does something. */
const isLetter = (press: KeyPress) => !press.mod && !press.alt && [...press.key].length === 1;

/**
 * Handles one key while a text box is being typed into. Returns whether the key was used, which tells the app
 * whether to keep it from the shortcuts.
 */
export function typeKey(ctx: ToolContext, press: KeyPress): boolean {
  const typing = ctx.typing();
  if (!typing) return false;
  const o = boxOf(ctx, typing.id);
  if (!o) {
    ctx.setTyping(null);
    return false;
  }
  const { caret } = typing;
  const move = (at: number) =>
    ctx.setTyping({ id: typing.id, caret: { at, anchor: press.shift ? caret.anchor : at }, gesture: newId() });
  const write = (text: string, next: Caret) => {
    // A box grows downwards as the words fill it, which is what a text box does everywhere else.
    const grown = ctx.layoutText({ ...o, text })?.height ?? 0;
    ctx.edit(
      changeObject("Type", typing.id, (draft) => {
        if (draft.type !== "text") return;
        draft.text = text;
        draft.height = Math.max(draft.height, grown);
      }),
      typing.gesture,
    );
    ctx.setTyping({ id: typing.id, caret: next, gesture: typing.gesture });
  };

  if (press.key === "Escape") {
    ctx.setTyping(null);
    return true;
  }
  const motion = motionOf(press);
  if (motion) {
    const layout = ctx.layoutText(o);
    if (!layout) return true;
    // A plain arrow with text selected puts the caret at that end, as every text box does.
    if (!press.shift && hasSelection(caret) && (motion === "left" || motion === "right")) {
      const { from, to } = selected(caret);
      move(motion === "left" ? from : to);
      return true;
    }
    move(moveCaret(layout, caret.at, motion));
    return true;
  }
  if (press.key === "Backspace") {
    const next = deleteBack(o.text, caret);
    write(next.text, next.caret);
    return true;
  }
  if (press.key === "Delete") {
    const next = deleteForward(o.text, caret);
    write(next.text, next.caret);
    return true;
  }
  if (press.key === "Enter" && !press.mod) {
    const next = insertText(o.text, caret, "\n");
    write(next.text, next.caret);
    return true;
  }
  if (press.mod && press.key.toLowerCase() === "a") {
    ctx.setTyping({ id: typing.id, caret: selectAll(o.text), gesture: newId() });
    return true;
  }
  if (isLetter(press)) {
    const next = insertText(o.text, caret, press.key);
    write(next.text, next.caret);
    return true;
  }
  return false;
}

/** Puts text in at the caret, for Paste. */
export function typeText(ctx: ToolContext, added: string): boolean {
  const typing = ctx.typing();
  const o = typing && boxOf(ctx, typing.id);
  if (!typing || !o) return false;
  const next = insertText(o.text, typing.caret, added);
  const grown = ctx.layoutText({ ...o, text: next.text })?.height ?? 0;
  ctx.edit(
    changeObject("Type", typing.id, (draft) => {
      if (draft.type !== "text") return;
      draft.text = next.text;
      draft.height = Math.max(draft.height, grown);
    }),
    typing.gesture,
  );
  ctx.setTyping({ id: typing.id, caret: next.caret, gesture: typing.gesture });
  return true;
}

/** The text a Copy or Cut would take, or null when none is selected. */
export function typedSelection(ctx: ToolContext): string | null {
  const typing = ctx.typing();
  const o = typing && boxOf(ctx, typing.id);
  if (!typing || !o || !hasSelection(typing.caret)) return null;
  const { from, to } = selected(typing.caret);
  return o.text.slice(from, to);
}

/** A box tall enough for one line, for a click that draws no box of its own. */
const CLICKED_WIDTH = 200;

export function textTool(): Tool {
  let start: Point | null = null;
  let box: TextBox | null = null;
  /** Set while a drag is picking text inside the box being typed into. */
  let picking: { id: Id; anchor: number } | null = null;

  const reset = () => {
    start = null;
    box = null;
    picking = null;
  };

  /** The box the tool is typing into, if the pointer is in it. */
  function pickedBox(ctx: ToolContext, p: Pointer): TextBox | null {
    const typing = ctx.typing();
    if (!typing) return null;
    const o = boxOf(ctx, typing.id);
    if (!o) return null;
    const at = intoBox(o, toCanvas(ctx.view(), p.screen));
    const inside = at.x >= -2 && at.y >= -2 && at.x <= o.width + 2 && at.y <= o.height + 2;
    return inside ? o : null;
  }

  function build(ctx: ToolContext, p: Pointer): TextBox | null {
    if (!start) return null;
    const at = toCanvas(ctx.view(), p.screen);
    const style = ctx.textStyle();
    const width = Math.abs(at.x - start.x);
    const height = Math.abs(at.y - start.y);
    const line = style.size * style.lineHeight;
    return {
      type: "text",
      id: box?.id ?? newId(),
      transform: translation(Math.min(start.x, at.x), Math.min(start.y, at.y)),
      opacity: 1,
      visible: true,
      locked: false,
      text: "",
      font: style.font,
      size: style.size,
      lineHeight: style.lineHeight,
      letterSpacing: style.letterSpacing,
      align: style.align,
      width: Math.max(width, CLICKED_WIDTH * Number(!far(start, at))),
      height: Math.max(height, line),
      fill: ctx.style().fill ?? "#000000",
      stroke: null,
      strokeWidth: ctx.style().strokeWidth,
    };
  }

  return {
    id: "text",
    down(ctx, p) {
      // A press inside the box being typed into puts the caret there instead of starting a new box.
      const inside = pickedBox(ctx, p);
      if (inside) {
        const at = indexOfPoint(ctx, inside, toCanvas(ctx.view(), p.screen));
        picking = { id: inside.id, anchor: at };
        ctx.setTyping({ id: inside.id, caret: caretAt(at), gesture: newId() });
        return;
      }
      const target = ctx.targetLayer();
      if ("problem" in target) {
        ctx.tell(target.problem);
        return;
      }
      ctx.setTyping(null);
      start = toCanvas(ctx.view(), p.screen);
      box = null;
    },
    move(ctx, p) {
      if (picking) {
        const o = boxOf(ctx, picking.id);
        if (!o) return;
        const at = indexOfPoint(ctx, o, toCanvas(ctx.view(), p.screen));
        ctx.setTyping({ id: picking.id, caret: { at, anchor: picking.anchor }, gesture: newId() });
        return;
      }
      if (start) box = build(ctx, p);
    },
    up(ctx, p) {
      if (picking) {
        picking = null;
        return;
      }
      if (!start) return;
      const made = build(ctx, p);
      const target = ctx.targetLayer();
      if (made && "id" in target) {
        ctx.edit(addObject(target, made));
        ctx.select([made.id]);
        ctx.setTyping({ id: made.id, caret: caretAt(0), gesture: newId() });
      }
      reset();
    },
    cancel(ctx) {
      ctx.setTyping(null);
      reset();
    },
    overlay: () => ({ preview: box ? { object: box, matrix: [1, 0, 0, 1, 0, 0] } : null }),
  };
}

/** The word a double click takes, as a caret with it selected. */
export function wordCaret(text: string, at: number): Caret {
  const { from, to } = wordAround(text, at);
  return { at: to, anchor: from };
}
