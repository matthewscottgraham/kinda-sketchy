// Picks up a colour from the artwork. Click, or drag to look for the right one: the colour under the pointer when it
// comes up is taken. Shift takes it for outlines instead.
import type { Point } from "@kinda-sketchy/geometry";
import type { Tool, ToolContext } from "./tools";
import { toCanvas } from "./view";

export function eyedropperTool(): Tool {
  let sample: { at: Point; colour: string | null } | null = null;
  const look = (ctx: ToolContext, screen: Point) => {
    const at = toCanvas(ctx.view(), screen);
    sample = { at, colour: ctx.colourAt(at) };
  };
  return {
    id: "eyedropper",
    down: (ctx, p) => look(ctx, p.screen),
    move(ctx, p) {
      if (sample) look(ctx, p.screen);
    },
    up(ctx, p) {
      look(ctx, p.screen);
      if (sample?.colour) ctx.pickColour(sample.colour, p.shift ? "outline" : "fill");
      else ctx.tell("There is no colour there to pick up.");
      sample = null;
    },
    cancel() {
      sample = null;
    },
    overlay: () => ({ sample }),
  };
}
