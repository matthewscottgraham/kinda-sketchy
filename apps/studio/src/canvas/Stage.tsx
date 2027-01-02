// The canvas pane, with the tools down the side. CanvasKit is started by the screen, so the timeline
// can share it.
import type { CanvasKit } from "canvaskit-wasm";
import type { StoreApi } from "zustand/vanilla";
import type { Commands } from "../commands/commands";
import type { OpenProject, Workspace } from "../project/workspace";
import { CanvasPane } from "./CanvasPane";
import type { Brushes } from "./brushes";
import type { ReferencePictures } from "./references";
import type { FontLibrary } from "./fonts";
import type { RecentColours } from "../colour/recent";
import type { Editing } from "./editing";
import { ToolPalette } from "./ToolPalette";
import type { CanvasPreferences } from "./preferences";

interface Props {
  /** Null until CanvasKit has started. */
  kit: CanvasKit | null;
  /** Why it could not start, if it could not. */
  failed: string | null;
  commands: Commands;
  project: OpenProject;
  workspace: Workspace;
  editing: Editing;
  brushes: Brushes;
  colours: RecentColours;
  pictures: ReferencePictures;
  fonts: FontLibrary;
  preferences: StoreApi<CanvasPreferences>;
  theme: string;
}

export function Stage({
  kit,
  failed,
  commands,
  project,
  workspace,
  editing,
  brushes,
  colours,
  pictures,
  fonts,
  preferences,
  theme,
}: Props) {
  // The tools are there whatever the pane is showing, even while the canvas is still starting.
  const panesOrMessage =
    failed || !kit || !project.state.project.canvases.length ? (
      <div className="stage-message" aria-busy={!failed && !kit}>
        {failed ? `The canvas could not be started: ${failed}` : kit ? "This project has no canvases" : null}
      </div>
    ) : (
      <div className="panes">
        <CanvasPane
          kit={kit}
          commands={commands}
          project={project}
          workspace={workspace}
          editing={editing}
          brushes={brushes}
          colours={colours}
          pictures={pictures}
          fonts={fonts}
          preferences={preferences}
          theme={theme}
        />
      </div>
    );

  return (
    <main className="stage working">
      <ToolPalette editing={editing} commands={commands} />
      {panesOrMessage}
    </main>
  );
}
