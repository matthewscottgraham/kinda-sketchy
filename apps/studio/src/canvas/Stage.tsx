// The canvas panes, one or two side by side, with the tools down the side. CanvasKit is started by the screen,
// so the timeline can share it.
import type { CanvasKit } from "canvaskit-wasm";
import { Fragment, useState } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";
import type { Commands } from "../commands/commands";
import type { OpenProject, Workspace } from "../project/workspace";
import { CanvasPane } from "./CanvasPane";
import { Divider } from "./Divider";
import type { Brushes } from "./brushes";
import type { ReferencePictures } from "./references";
import type { RecentColours } from "../colour/recent";
import type { Editing } from "./editing";
import { LIMITS, type LayoutStore } from "./layout";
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
  preferences: StoreApi<CanvasPreferences>;
  layout: LayoutStore;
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
  preferences,
  layout,
  theme,
}: Props) {
  const panes = useStore(editing.store, (s) => s.panes.length);
  const split = useStore(layout.store, (s) => s.split);
  const [width, setWidth] = useState(1);

  // The tools are there whatever the panes are showing, even while the canvas is still starting.
  const panesOrMessage =
    failed || !kit || !project.state.project.canvases.length ? (
      <div className="stage-message" aria-busy={!failed && !kit}>
        {failed ? `The canvas could not be started: ${failed}` : kit ? "This project has no canvases" : null}
      </div>
    ) : (
      <div
        ref={(el) => {
          if (!el) return;
          const observer = new ResizeObserver(() => setWidth(el.clientWidth || 1));
          observer.observe(el);
          return () => observer.disconnect();
        }}
        className="panes"
        style={{ gridTemplateColumns: panes > 1 ? `${split}fr auto ${1 - split}fr` : "1fr" }}
      >
        {Array.from({ length: panes }, (_, i) => (
          <Fragment key={i}>
            {i > 0 && (
              <Divider
                label="Resize split view"
                value={split * width}
                min={LIMITS.split[0] * width}
                max={LIMITS.split[1] * width}
                direction={1}
                onChange={(px) => layout.store.setState({ split: px / width })}
                onDone={layout.keep}
              />
            )}
            <CanvasPane
              index={i}
              kit={kit}
              commands={commands}
              project={project}
              workspace={workspace}
              editing={editing}
              brushes={brushes}
              colours={colours}
              pictures={pictures}
              preferences={preferences}
              theme={theme}
            />
          </Fragment>
        ))}
      </div>
    );

  return (
    <main className="stage working">
      <ToolPalette editing={editing} commands={commands} />
      {panesOrMessage}
    </main>
  );
}
