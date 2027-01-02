// Laying a text box out with the font it asks for. The fonts live in the app, so this is where the renderer,
// the tools and the overlay all come for the same answer.
import type { TextBox } from "@kinda-sketchy/document";
import { layoutText, type TextLayout } from "@kinda-sketchy/text";
import type { FontLibrary } from "./fonts";

/** The box laid out, or null while its font is still loading. */
export function layoutOf(fonts: FontLibrary, o: TextBox): TextLayout | null {
  const font = fonts.get(o.font);
  if (!font) return null;
  return layoutText(font.face, o.text, {
    size: o.size,
    lineHeight: o.lineHeight,
    letterSpacing: o.letterSpacing,
    align: o.align,
    width: o.width,
  });
}
