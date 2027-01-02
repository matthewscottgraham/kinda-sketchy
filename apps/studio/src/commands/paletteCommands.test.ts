import { addPalette } from "@kinda-sketchy/document";
import { describe, expect, it, vi } from "vitest";
import { isEnabled } from "./commands";
import { testApp } from "./testing";

const GPL = "GIMP Palette\nName: Skin\nColumns: 2\n255 224 189\tLight\n141 85 36\tDeep\n";

/** The app with a project open, and a palette file waiting in the picker. */
async function ready(file?: { name: string; text: string }) {
  const app = testApp();
  await app.workspace.newProject();
  if (file) app.storage.queuedPalette = file;
  const project = () => app.workspace.store.getState().project!;
  return {
    ...app,
    project,
    palettes: () => project().state.project.palettes,
    error: () => app.workspace.store.getState().error,
    async answer(choice: string) {
      await vi.waitFor(() => expect(app.workspace.store.getState().question).not.toBeNull());
      const { question } = app.workspace.store.getState();
      app.workspace.answer(choice);
      return question!;
    },
  };
}

describe("importing a palette", () => {
  it("adds what the file holds to the project", async () => {
    const app = await ready({ name: "skin", text: GPL });
    await app.commands.run("project.import-palette");
    await vi.waitFor(() => expect(app.palettes()).toHaveLength(1));
    const palette = app.palettes()[0]!;
    expect(palette.name).toBe("Skin");
    expect(palette.groups[0]!.swatches).toEqual([
      { colour: "#ffe0bd", name: "Light" },
      { colour: "#8d5524", name: "Deep" },
    ]);
    expect(app.error()).toBeNull();
  });

  it("says what is wrong with a file it cannot read, and adds nothing", async () => {
    const app = await ready({ name: "bad", text: "nothing here at all\n" });
    await app.commands.run("project.import-palette");
    await vi.waitFor(() => expect(app.error()).toContain("No colours"));
    expect(app.palettes()).toHaveLength(0);
  });

  it("does nothing when the picker is closed", async () => {
    const app = await ready();
    await app.commands.run("project.import-palette");
    expect(app.palettes()).toHaveLength(0);
    expect(app.error()).toBeNull();
  });
});

describe("exporting a palette", () => {
  const added = async () => {
    const app = await ready();
    app.project().doc.editProject(
      addPalette({
        id: "p1",
        name: "Skin",
        groups: [{ id: "g1", name: "All", swatches: [{ colour: "#ffe0bd", name: "Light" }] }],
      }),
    );
    return app;
  };

  it("is offered only once there is a palette", async () => {
    const app = await ready();
    expect(isEnabled(app.commands.get("project.export-palette"))).toBe(false);
    const withOne = await added();
    expect(isEnabled(withOne.commands.get("project.export-palette"))).toBe(true);
  });

  it("writes the format the user picks, under a matching file name", async () => {
    const app = await added();
    void app.commands.run("project.export-palette");
    await app.answer("gpl");
    await vi.waitFor(() => expect(app.storage.exportedPalettes.size).toBe(1));
    expect(app.storage.exportedPalettes.get("Skin.gpl")).toContain("255 224 189");
  });

  it("writes nothing when the format question is cancelled", async () => {
    const app = await added();
    void app.commands.run("project.export-palette");
    await app.answer("cancel");
    expect(app.storage.exportedPalettes.size).toBe(0);
  });
});
