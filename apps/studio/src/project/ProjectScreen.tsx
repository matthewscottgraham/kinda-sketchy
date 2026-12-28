import { useEffect, useMemo, useState } from "react";
import type { CanvasKit } from "canvaskit-wasm";
import { useStore } from "zustand";
import { ColourSourcesContext } from "../colour/ColourPicker";
import { NewPaletteButton, PalettesPanel } from "../colour/PalettesPanel";
import { ArrangeFields } from "../canvas/ArrangeFields";
import { GuidesPanel } from "../canvas/GuidesPanel";
import { PanelAddButton } from "../canvas/PanelAddButton";
import { ToolOptionsPanel } from "../canvas/ToolOptionsPanel";
import { SymmetryPanel } from "../canvas/SymmetryPanel";
import { ReferencesPanel } from "../canvas/ReferencesPanel";
import { RegionsPanel } from "../canvas/RegionsPanel";
import { LayersPanel, NewLayerButton } from "../canvas/LayersPanel";
import { PanelDocks, type Panel } from "../canvas/PanelDocks";
import type { CanvasParts } from "../canvas/parts";
import { Stage } from "../canvas/Stage";
import { Timeline } from "../canvas/Timeline";
import { useThemeKey } from "../canvas/theme";
import type { Commands } from "../commands/commands";
import { VersionTag } from "../shell/version";
import { CanvasList, NewCanvasButton } from "./CanvasList";
import { SaveStatus } from "./SaveStatus";
import type { OpenProject, Workspace } from "./workspace";

const SHOWN_PROBLEMS = 20;

export function ProjectScreen({
  project,
  commands,
  workspace,
  parts,
  version,
}: {
  project: OpenProject;
  commands: Commands;
  workspace: Workspace;
  parts: CanvasParts;
  /** The app's version, when there is no bar above this one to show it. */
  version?: string | null;
}) {
  const { problems, readOnly } = project;
  const theme = useThemeKey();
  const timelineOpen = useStore(parts.preferences, (s) => s.timeline);
  const [kit, setKit] = useState<CanvasKit | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const { loadKit } = parts;

  useEffect(() => {
    let live = true;
    loadKit().then(
      (k) => live && setKit(k),
      (e: unknown) => live && setFailed(e instanceof Error ? e.message : String(e)),
    );
    return () => void (live = false);
  }, [loadKit]);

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

  const panels: readonly (Panel | false)[] = [
    {
      id: "tool-options",
      title: "Tool options",
      home: "left",
      content: (
        <ToolOptionsPanel project={project} editing={parts.editing} brushes={parts.brushes} commands={commands} />
      ),
    },
    {
      id: "arrange",
      title: "Position and size",
      home: "left",
      content: <ArrangeFields project={project} editing={parts.editing} />,
    },
    {
      id: "canvases",
      title: "Canvases",
      home: "left",
      fill: true,
      action: <NewCanvasButton project={project} commands={commands} />,
      content: (
        <CanvasList
          project={project}
          commands={commands}
          workspace={workspace}
          editing={parts.editing}
          heading={false}
        />
      ),
    },
    {
      id: "layers",
      title: "Layers",
      home: "right",
      fill: true,
      action: <NewLayerButton project={project} editing={parts.editing} />,
      content: <LayersPanel project={project} editing={parts.editing} heading={false} />,
    },
    {
      id: "palettes",
      title: "Palettes",
      home: "right",
      action: <NewPaletteButton project={project} editing={parts.editing} />,
      content: (
        <PalettesPanel project={project} editing={parts.editing} brushes={parts.brushes} colours={parts.colours} />
      ),
    },
    {
      id: "references",
      startFolded: true,
      title: "References",
      home: "right",
      action: (
        <PanelAddButton
          command="canvas.import-reference"
          commands={commands}
          editing={parts.editing}
          label="Import Reference…"
        />
      ),
      content: <ReferencesPanel project={project} editing={parts.editing} />,
    },
    {
      id: "regions",
      startFolded: true,
      title: "Regions",
      home: "right",
      action: (
        <PanelAddButton
          command="region.from-selection"
          commands={commands}
          editing={parts.editing}
          label="Region from Selection"
        />
      ),
      content: <RegionsPanel project={project} editing={parts.editing} commands={commands} />,
    },
    {
      id: "guides",
      startFolded: true,
      title: "Guides",
      home: "right",
      content: (
        <GuidesPanel project={project} editing={parts.editing} preferences={parts.preferences} docks={parts.docks} />
      ),
    },
    {
      id: "symmetry",
      startFolded: true,
      title: "Symmetry",
      home: "right",
      content: <SymmetryPanel project={project} editing={parts.editing} />,
    },
    !!kit && {
      id: "timeline",
      title: "Timeline",
      home: "bottom",
      action: <PanelAddButton command="frame.new-sequence" commands={commands} editing={parts.editing} />,
      open: timelineOpen,
      onToggle: () => parts.preferences.setState({ timeline: !timelineOpen }),
      content: <Timeline kit={kit} project={project} editing={parts.editing} commands={commands} />,
    },
  ];

  return (
    <ColourSourcesContext.Provider value={colours}>
      <div className="project">
        <div className="project-bar">
          <strong>{project.state.project.name}</strong>
          <div className="bar-end">
            <SaveStatus project={project} workspace={workspace} />
            <VersionTag version={version} />
          </div>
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
        <PanelDocks panels={panels} docks={parts.docks} layout={parts.layout}>
          <Stage
            kit={kit}
            failed={failed}
            commands={commands}
            project={project}
            workspace={workspace}
            theme={theme}
            editing={parts.editing}
            brushes={parts.brushes}
            colours={parts.colours}
            pictures={parts.pictures}
            preferences={parts.preferences}
          />
        </PanelDocks>
      </div>
    </ColourSourcesContext.Provider>
  );
}
