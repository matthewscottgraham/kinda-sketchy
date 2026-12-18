// Commands for measuring the app while developing it. Only in development builds, and only in the command list.
import type { Canvas, Edit } from "@kinda-sketchy/document";
import type { Editing } from "../canvas/editing";
import type { Workspace } from "../project/workspace";
import type { Command } from "./commands";

const SHAPES = 5000;
const FRAMES = 240;

/** Frame times from a run of wheel events, one per frame, sent the way a trackpad sends them. */
async function wheelRun(target: HTMLCanvasElement, event: (i: number) => WheelEventInit): Promise<number[]> {
  const times: number[] = [];
  let last = performance.now();
  for (let i = 0; i < FRAMES; i++) {
    target.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, ...event(i) }));
    await new Promise(requestAnimationFrame);
    const now = performance.now();
    times.push(now - last);
    last = now;
  }
  return times.slice(5); // the first frames include setting up
}

function summary(name: string, times: number[]) {
  const sorted = [...times].sort((a, b) => a - b);
  const at = (share: number) => sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))]!.toFixed(1);
  const fps = (1000 / (times.reduce((a, b) => a + b, 0) / times.length)).toFixed(0);
  return `${name}: ${fps} fps, middle ${at(0.5)} ms, 95% under ${at(0.95)} ms, slowest ${at(1)} ms`;
}

export function devCommands(workspace: Workspace, editing: Editing): Command[] {
  const focused = () => {
    const project = workspace.store.getState().project;
    const id = editing.current().canvas;
    return project && id && project.state.canvases[id] && project.readOnly === null ? { project, id } : null;
  };
  return [
    {
      id: "dev.shapes",
      title: `Add ${SHAPES.toLocaleString()} Test Shapes`,
      group: "Develop",
      isEnabled: () => !!focused(),
      run: async () => {
        const { project, id } = focused()!;
        const { shape } = await import("@kinda-sketchy/document/testing");
        const canvas = project.state.canvases[id]!;
        const layer = editing.layerOf(canvas)!;
        const edit: Edit<Canvas> = {
          label: "Add Test Shapes",
          change: (c) => {
            const target = c.layers.find((l) => l.id === layer)!;
            for (let i = 0; i < SHAPES; i++) {
              const s = shape(i + 1, `t${Date.now().toString(36)}${i.toString(36)}`);
              const x = (i * 37) % canvas.width;
              const y = (i * 53) % canvas.height;
              target.objects.push({
                ...s,
                visible: true,
                locked: false,
                transform: [0.3, 0, 0, 0.3, x, y],
              } as (typeof target.objects)[number]);
            }
          },
        };
        project.doc.editCanvas(id, edit);
      },
    },
    {
      id: "dev.speed",
      title: "Run Speed Test",
      group: "Develop",
      isEnabled: () => !!focused(),
      run: async () => {
        const target =
          document.querySelectorAll<HTMLCanvasElement>(".canvas-surface")[editing.store.getState().focused];
        if (!target) return;
        const box = target.getBoundingClientRect();
        const middle = { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 };
        const pan = await wheelRun(target, (i) => ({
          ...middle,
          deltaX: Math.sin(i / 20) * 12,
          deltaY: Math.cos(i / 20) * 12,
        }));
        const zoom = await wheelRun(target, (i) => ({ ...middle, ctrlKey: true, deltaY: i % 80 < 40 ? -6 : 6 }));
        const text = `Speed test. ${summary("Pan", pan)}. ${summary("Zoom", zoom)}.`;
        console.info(text);
        workspace.store.setState({ error: text });
      },
    },
  ];
}
