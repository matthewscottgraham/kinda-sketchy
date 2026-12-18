// The canvas panes, one or two side by side, with the timeline under them.
import type { CanvasKit } from "canvaskit-wasm";
import { Fragment, useEffect, useState } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";
import type { OpenProject, Workspace } from "../project/workspace";
import { CanvasPane } from "./CanvasPane";
import { Divider } from "./Divider";
import type { Brushes } from "./brushes";
import type { ReferencePictures } from "./references";
import type { RecentColours } from "../colour/recent";
import type { Editing } from "./editing";
import { LIMITS, type LayoutStore } from "./layout";
import type { CanvasPreferences } from "./preferences";
import { Timeline } from "./Timeline";
import type { Commands } from "../commands/commands";

interface Props {
  project: OpenProject;
  workspace: Workspace;
  editing: Editing;
  brushes: Brushes;
  colours: RecentColours;
  pictures: ReferencePictures;
  preferences: StoreApi<CanvasPreferences>;
  layout: LayoutStore;
  loadKit: () => Promise<CanvasKit>;
  theme: string;
  commands: Commands;
}

export function Stage({
  project,
  workspace,
  editing,
  brushes,
  colours,
  pictures,
  preferences,
  layout,
  loadKit,
  theme,
  commands,
}: Props) {
  const [kit, setKit] = useState<CanvasKit | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const panes = useStore(editing.store, (s) => s.panes.length);
  const split = useStore(layout.store, (s) => s.split);
  const [width, setWidth] = useState(1);

  useEffect(() => {
    let live = true;
    loadKit().then(
      (k) => live && setKit(k),
      (e: unknown) => live && setFailed(e instanceof Error ? e.message : String(e)),
    );
    return () => void (live = false);
  }, [loadKit]);

  if (failed) return <main className="stage">The canvas could not be started: {failed}</main>;
  if (!kit) return <main className="stage" aria-busy />;
  if (!project.state.project.canvases.length) return <main className="stage">This project has no canvases</main>;

  return (
    <div className="stage-column">
      <main
        ref={(el) => {
          if (!el) return;
          const observer = new ResizeObserver(() => setWidth(el.clientWidth || 1));
          observer.observe(el);
          return () => observer.disconnect();
        }}
        className="stage panes"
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
      </main>
      <Timeline kit={kit} project={project} editing={editing} preferences={preferences} commands={commands} />
    </div>
  );
}
