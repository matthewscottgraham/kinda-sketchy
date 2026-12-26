import { useMemo } from "react";
import { useStore } from "zustand";
import { ColourSourcesContext } from "../colour/ColourPicker";
import { PalettesPanel } from "../colour/PalettesPanel";
import { SidePanels } from "../canvas/SidePanels";
import { GuidesPanel } from "../canvas/GuidesPanel";
import { ReferencesPanel } from "../canvas/ReferencesPanel";
import { RegionsPanel } from "../canvas/RegionsPanel";
import { Divider } from "../canvas/Divider";
import { LayersPanel } from "../canvas/LayersPanel";
import { LIMITS } from "../canvas/layout";
import type { CanvasParts } from "../canvas/parts";
import { Stage } from "../canvas/Stage";
import { useThemeKey } from "../canvas/theme";
import { ToolBar } from "../canvas/ToolBar";
import type { Commands } from "../commands/commands";
import { CanvasList } from "./CanvasList";
import { SaveStatus } from "./SaveStatus";
import type { OpenProject, Workspace } from "./workspace";

const SHOWN_PROBLEMS = 20;

export function ProjectScreen({
  project,
  commands,
  workspace,
  parts,
}: {
  project: OpenProject;
  commands: Commands;
  workspace: Workspace;
  parts: CanvasParts;
}) {
  const { problems, readOnly } = project;
  const sizes = useStore(parts.layout.store);
  const theme = useThemeKey();
  const panel = (key: "canvases" | "layers", label: string, direction: 1 | -1) => (
    <Divider
      label={label}
      value={sizes[key]}
      min={LIMITS[key][0]}
      max={LIMITS[key][1]}
      direction={direction}
      tall={key === "canvases"}
      onChange={(v) => parts.layout.store.setState({ [key]: v })}
      onDone={parts.layout.keep}
    />
  );
  const palettes = project.state.project.palettes;
  const colours = useMemo(
    () => ({
      recent: parts.colours,
      groups: palettes.flatMap((p) =>
        p.groups.map((g) => ({
          key: g.id,
          name: palettes.length > 1 || p.groups.length > 1 ? `${p.name}: ${g.name}` : p.name,
          swatches: g.swatches,
        })),
      ),
    }),
    [parts.colours, palettes],
  );
  return (
    <ColourSourcesContext.Provider value={colours}>
      <div className="project" style={{ gridTemplateColumns: `${sizes.canvases}px auto 1fr auto ${sizes.layers}px` }}>
        <div className="project-bar">
          <strong>{project.state.project.name}</strong>
          <SaveStatus project={project} workspace={workspace} />
        </div>
        {readOnly !== null && (
          <section className="notice" aria-label="Why this project is read-only">
            <p>This project is read-only. {readOnly}</p>
            {problems.length > 0 && (
              <ul>
                {problems.slice(0, SHOWN_PROBLEMS).map((p, i) => (
                  <li key={i}>
                    <code>
                      {p.file}
                      {p.line !== undefined && `, line ${p.line}`}
                    </code>{" "}
                    {p.message}
                  </li>
                ))}
                {problems.length > SHOWN_PROBLEMS && <li>and {problems.length - SHOWN_PROBLEMS} more</li>}
              </ul>
            )}
          </section>
        )}
        <CanvasList project={project} commands={commands} workspace={workspace} />
        {panel("canvases", "Resize canvas list", 1)}
        <ToolBar project={project} editing={parts.editing} brushes={parts.brushes} commands={commands} />
        <Stage project={project} workspace={workspace} theme={theme} commands={commands} {...parts} />
        {panel("layers", "Resize layers panel", -1)}
        <div className="side">
          <LayersPanel project={project} editing={parts.editing} />
          <SidePanels
            panels={[
              {
                key: "palettes",
                label: "Palettes",
                content: (
                  <PalettesPanel
                    project={project}
                    editing={parts.editing}
                    brushes={parts.brushes}
                    colours={parts.colours}
                  />
                ),
              },
              {
                key: "references",
                label: "References",
                content: (
                  <ReferencesPanel
                    project={project}
                    editing={parts.editing}
                    onImport={() => commands.run("canvas.import-reference")}
                  />
                ),
              },
              {
                key: "regions",
                label: "Regions",
                content: <RegionsPanel project={project} editing={parts.editing} commands={commands} />,
              },
              {
                key: "guides",
                label: "Guides",
                content: <GuidesPanel project={project} editing={parts.editing} preferences={parts.preferences} />,
              },
            ]}
          />
        </div>
      </div>
    </ColourSourcesContext.Provider>
  );
}
