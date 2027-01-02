import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { CanvasKit } from "canvaskit-wasm";
import { useStore } from "zustand";
import { ColourSourcesContext } from "../colour/ColourPicker";
import { NewPaletteButton, PalettesPanel } from "../colour/PalettesPanel";
import { ArrangeFields } from "../canvas/ArrangeFields";
import { EffectsPanel } from "../canvas/EffectsPanel";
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
  // Fonts a drawing asks for that this computer has not got. The list grows as text is drawn, so it is watched.
  const missingFonts = useSyncExternalStore(parts.fonts.onLoad, parts.fonts.missing);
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
        <ToolOptionsPanel
          project={project}
          editing={parts.editing}
          brushes={parts.brushes}
          fonts={parts.fonts}
          commands={commands}
        />
      ),
    },
    {
      id: "arrange",
      title: "Position and size",
      home: "left",
      content: <ArrangeFields project={project} editing={parts.editing} />,
    },
    {
      id: "palettes",
      startFolded: true,
      title: "Palettes",
      home: "left",
      fill: true,
      action: <NewPaletteButton project={project} editing={parts.editing} />,
      content: (
        <PalettesPanel project={project} editing={parts.editing} brushes={parts.brushes} colours={parts.colours} />
      ),
    },
    {
      id: "effects",
      startFolded: true,
      title: "Effects",
      home: "left",
      content: <EffectsPanel project={project} editing={parts.editing} />,
    },
    {
      id: "guides",
      startFolded: true,
      title: "Guides",
      home: "left",
      content: (
        <GuidesPanel
          project={project}
          editing={parts.editing}
          preferences={parts.preferences}
          docks={parts.docks}
          commands={commands}
        />
      ),
    },
    {
      id: "symmetry",
      startFolded: true,
      title: "Symmetry",
      home: "left",
      content: <SymmetryPanel project={project} editing={parts.editing} />,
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
        {missingFonts.length > 0 && (
          <section className="notice" aria-label="Fonts this computer has not got">
            <p>
              Not on this computer: {missingFonts.join(", ")}. That text is drawn in the nearest font there is, and
              keeps the font it asks for, so it comes back when the font is installed.
            </p>
          </section>
        )}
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
            fonts={parts.fonts}
            preferences={parts.preferences}
          />
        </PanelDocks>
      </div>
    </ColourSourcesContext.Provider>
  );
}
