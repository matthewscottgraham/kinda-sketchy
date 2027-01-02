// What is in the menus. The native menu bar and the in-app menu are both made from this.
import { TOOL_LIST } from "./canvasCommands";

/** Items the system provides and runs itself. */
export type SystemItem = "About" | "Hide" | "HideOthers" | "Cut" | "Copy" | "Paste" | "Minimize" | "Fullscreen";

export type MenuEntry = { command: string } | { system: SystemItem } | { submenu: MenuGroup } | "separator";

export interface MenuGroup {
  title: string;
  entries: MenuEntry[];
  /** The group macOS shows under the app's name. Elsewhere it is an ordinary menu. */
  role?: "app" | "window" | "help";
}

const align: MenuGroup = {
  title: "Align",
  entries: [
    { command: "object.align-left" },
    { command: "object.align-centre" },
    { command: "object.align-right" },
    "separator",
    { command: "object.align-top" },
    { command: "object.align-middle" },
    { command: "object.align-bottom" },
    "separator",
    { command: "object.distribute-across" },
    { command: "object.distribute-down" },
  ],
};

const appearance: MenuGroup = {
  title: "Appearance",
  entries: ["system", "light", "dark"].map((v) => ({ command: `appearance.${v}` })),
};

export const MENUS: MenuGroup[] = [
  {
    title: "Kinda Sketchy",
    role: "app",
    entries: [
      { system: "About" },
      { command: "help.acknowledgements" },
      "separator",
      { command: "app.check-updates" },
      { command: "app.automatic-updates" },
      "separator",
      { submenu: appearance },
      "separator",
      { system: "Hide" },
      { system: "HideOthers" },
      "separator",
      { command: "app.quit" },
    ],
  },
  {
    title: "File",
    entries: [
      { command: "project.new" },
      { command: "project.open" },
      "separator",
      { command: "project.save" },
      { command: "project.rename" },
      { command: "project.backups" },
      { command: "project.clean-up-references" },
      { command: "project.import-palette" },
      { command: "project.export-palette" },
      "separator",
      { command: "project.export" },
      "separator",
      { command: "project.close" },
    ],
  },
  {
    title: "Edit",
    entries: [
      { command: "edit.undo" },
      { command: "edit.redo" },
      "separator",
      { system: "Cut" },
      { system: "Copy" },
      { system: "Paste" },
      { command: "edit.duplicate" },
      { command: "edit.delete" },
      "separator",
      { command: "edit.select-all" },
      { command: "edit.deselect" },
      "separator",
      { command: "point.corner" },
      { command: "point.curve" },
    ],
  },
  {
    title: "Object",
    entries: [
      { command: "object.group" },
      { command: "object.ungroup" },
      "separator",
      { command: "object.flip-across" },
      { command: "object.flip-down" },
      { command: "object.rotate-clockwise" },
      { command: "object.rotate-anticlockwise" },
      "separator",
      { command: "stroke.smooth" },
      { command: "stroke.simplify" },
      { command: "stroke.outline" },
      { command: "text.outline" },
      "separator",
      { submenu: align },
      "separator",
      { command: "object.forward" },
      { command: "object.backward" },
      { command: "object.front" },
      { command: "object.back" },
    ],
  },
  {
    title: "Tools",
    entries: [
      ...TOOL_LIST.map((t) => ({ command: `tool.${t.id}` })),
      "separator",
      { command: "brush.smaller" },
      { command: "brush.larger" },
    ],
  },
  {
    title: "View",
    entries: [
      { command: "view.zoom-in" },
      { command: "view.zoom-out" },
      { command: "view.fit-canvas" },
      { command: "view.actual-size" },
      "separator",
      { command: "view.grid" },
      { command: "view.snap" },
      { command: "view.regions" },
      { command: "view.measurements" },
      { command: "view.selection-size" },
      { command: "view.onion" },
      { command: "view.timeline" },
      { command: "view.guides" },
      { command: "view.guide-vertical" },
      { command: "view.guide-from-selection" },
      { command: "view.guide-horizontal" },
      { command: "view.clear-guides" },
      "separator",
      { command: "view.perspective-1" },
      { command: "view.perspective-2" },
      { command: "view.perspective-3" },
      { command: "view.perspective" },
      { command: "view.lock-guides" },
      { command: "view.clear-perspective" },
      "separator",
      { command: "view.symmetry-vertical" },
      { command: "view.symmetry-horizontal" },
      { command: "view.symmetry-quadrant" },
      { command: "view.symmetry-radial" },
      { command: "view.clear-symmetry" },
      "separator",
      { command: "view.reset-panels" },
    ],
  },
  {
    title: "Canvas",
    entries: [
      { command: "canvas.new" },
      { command: "canvas.rename" },
      "separator",
      { command: "canvas.up" },
      { command: "canvas.down" },
      "separator",
      { command: "canvas.new-group" },
      { command: "canvas.rename-group" },
      { command: "canvas.ungroup" },
      "separator",
      { command: "canvas.settings" },
      { command: "canvas.remap-colours" },
      { command: "canvas.import-reference" },
      { command: "canvas.import-svg" },
      { command: "canvas.export-svg" },
      "separator",
      { command: "region.from-selection" },
      { command: "region.slice-sheet" },
      { command: "region.delete" },
      { command: "canvas.export" },
      "separator",
      { command: "canvas.delete-group" },
      { command: "canvas.delete" },
    ],
  },
  {
    title: "Frame",
    entries: [
      { command: "frame.new-sequence" },
      { command: "frame.sequence-from-regions" },
      "separator",
      { command: "frame.new" },
      { command: "frame.duplicate" },
      { command: "frame.delete" },
      "separator",
      { command: "frame.earlier" },
      { command: "frame.later" },
      "separator",
      { command: "frame.play" },
      { command: "frame.previous" },
      { command: "frame.next" },
    ],
  },
  { title: "Window", role: "window", entries: [{ system: "Minimize" }, { system: "Fullscreen" }] },
  {
    title: "Help",
    role: "help",
    entries: [{ command: "help.open" }, { command: "help.shortcuts" }, { command: "help.commands" }],
  },
];

/** Every command in a menu, at any depth. */
export const menuCommands = (groups: MenuGroup[]): string[] =>
  groups.flatMap((g) =>
    g.entries.flatMap((e) =>
      e === "separator" ? [] : "command" in e ? [e.command] : "submenu" in e ? menuCommands([e.submenu]) : [],
    ),
  );
