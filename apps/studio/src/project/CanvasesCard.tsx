// The canvases of the open project, as a card in the middle of the screen. It is summoned by the button in the
// bar along the top, which carries the name of the canvas being worked on. The list itself is the same one that
// used to stand in a panel down the side (CanvasList.tsx); opening a canvas closes the card.
import { Dialog } from "@kinda-sketchy/ui";
import type { Editing } from "../canvas/editing";
import type { Commands } from "../commands/commands";
import { CanvasList } from "./CanvasList";
import type { OpenProject, Workspace } from "./workspace";

interface Props {
  project: OpenProject;
  commands: Commands;
  workspace: Workspace;
  editing: Editing;
  onClose: () => void;
}

export function CanvasesCard({ project, commands, workspace, editing, onClose }: Props) {
  return (
    <Dialog
      title="Canvases"
      onClose={onClose}
      buttons={
        <>
          <button
            disabled={project.readOnly !== null}
            onClick={() => {
              // The card stands aside rather than stacking its own dialog on top of itself.
              onClose();
              commands.run("canvas.new");
            }}
          >
            New Canvas
          </button>
          <button className="primary" data-autofocus onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <div className="canvases-card">
        <CanvasList
          project={project}
          commands={commands}
          workspace={workspace}
          editing={editing}
          heading={false}
          onOpen={onClose}
        />
      </div>
    </Dialog>
  );
}
