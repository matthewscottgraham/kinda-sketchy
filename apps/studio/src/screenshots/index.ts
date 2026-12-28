/**
 * Scenes for the marketing screenshots (scripts/screenshots.sh). Built only in the "screenshots" mode and picked
 * with ?shot=<name>: each one opens the demo project (demo.ts) and sets the screen up through the app's own state,
 * in the theme given by &theme=light|dark.
 *
 * Adding a scene: write it here, then add a `shot` line to scripts/screenshots.sh.
 */
import { isAppearance, type AppearanceSetting } from "@kinda-sketchy/ui";
import { writeProject } from "@kinda-sketchy/document";
import type { CanvasParts } from "../canvas/parts";
import type { Commands } from "../commands/commands";
import type { MemoryStorage } from "../project/memoryStorage";
import type { Workspace } from "../project/workspace";
import type { View } from "../view";
import { saveRemembered } from "../shell/remembered";
import { canvasNamed, demoProject } from "./demo";
import type { StoreApi } from "zustand/vanilla";

export interface Stage {
  storage: MemoryStorage;
  workspace: Workspace;
  view: StoreApi<View>;
  canvas: CanvasParts;
  commands: Commands;
  appearance: AppearanceSetting;
}

const PATH = "/Lantern Hollow";

/** Sets one screen up, with the demo project already open. */
type Scene = (stage: Stage) => void;

const open = (stage: Stage, name: string) => stage.workspace.selectCanvas(canvasNamed(state(stage), name));
const state = (stage: Stage) => stage.workspace.store.getState().project!.state;
const canvasOf = (stage: Stage, name: string) => state(stage).canvases[canvasNamed(state(stage), name)]!;

const SCENES: Record<string, Scene> = {
  /** The whole app on a finished background, with the brush ready. */
  drawing: (stage) => {
    open(stage, "Forest Path");
    stage.canvas.editing.setTool("brush");
  },
  /** Layers and blending, on the portrait, with the palette beside them. */
  layers: (stage) => {
    open(stage, "Wren");
    stage.canvas.editing.setTool("select");
    const canvas = canvasOf(stage, "Wren");
    stage.canvas.editing.select(0, [canvas.layers[2]!.objects[0]!.id]);
  },
  /** A sheet of props cut into named regions, which is how a sprite sheet is exported. */
  regions: (stage) => {
    saveRemembered("side-panels", { tab: "regions", open: true });
    stage.canvas.preferences.setState({ regions: true });
    open(stage, "Props");
    stage.canvas.editing.setTool("region");
    const canvas = canvasOf(stage, "Props");
    stage.canvas.editing.selectRegion(0, canvas.regions[0]!.id);
  },
  /** The timeline, playing a four frame sequence with onion skin on. */
  animation: (stage) => {
    stage.canvas.preferences.setState({ timeline: true });
    open(stage, "Spark");
    stage.canvas.editing.setTool("brush");
    const canvas = canvasOf(stage, "Spark");
    const sequence = canvas.sequences[0]!;
    stage.canvas.editing.showFrame(0, { sequence: sequence.id, frame: sequence.frames[2]!.id });
    stage.canvas.editing.setOnion({ on: true, before: 2, after: 1 });
  },
  /** Two canvases of one project side by side. The second pane opens on the next canvas by itself. */
  split: (stage) => {
    open(stage, "Forest Path");
    stage.canvas.editing.setTool("select");
    stage.canvas.editing.toggleSplit();
    stage.canvas.editing.focus(0);
  },
  /** Export, where a canvas becomes images a game can read. */
  export: (stage) => {
    open(stage, "Props");
    stage.view.setState({ dialog: "export" });
  },
  /** Starting a picture: the jobs a canvas is made for, as the dialog first opens. */
  "new-canvas": (stage) => {
    open(stage, "Forest Path");
    stage.view.setState({ dialog: "new-canvas" });
  },
};

/** The names a scene can be asked for, for the script to check against. */
export const SCENE_NAMES = Object.keys(SCENES);

/**
 * Opens the demo and sets up the scene named in the URL. Called before the app is drawn; the app reads these
 * stores, so the first frame is already the finished scene.
 */
export async function stageScreenshot(stage: Stage) {
  const params = new URLSearchParams(location.search);
  const name = params.get("shot");
  const theme = params.get("theme");
  if (isAppearance(theme)) stage.appearance.set(theme);
  const scene = name ? SCENES[name] : undefined;
  if (!scene) return;
  // Panel sizes and open panels are remembered between runs; a screenshot starts from the usual ones.
  for (const key of ["layout", "side-panels", "canvas"]) localStorage.removeItem(`kinda-sketchy.${key}`);
  const { files } = writeProject(demoProject());
  stage.storage.disk.set(PATH, new Map(files));
  await stage.workspace.openProject(PATH);
  scene(stage);
  document.documentElement.dataset.shot = name!;
}
