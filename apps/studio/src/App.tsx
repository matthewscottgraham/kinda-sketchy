import { lazy, Suspense } from "react";
import { useStore, type StoreApi } from "zustand";
import { Acknowledgements } from "./about/Acknowledgements";
import { CanvasSettingsDialog } from "./canvas/CanvasSettingsDialog";
import { ExportDialog } from "./canvas/ExportDialog";
import { ExportProjectDialog } from "./canvas/ExportProjectDialog";
import { RemapColoursDialog } from "./colour/RemapColoursDialog";
import { SliceSheetDialog } from "./canvas/SliceSheetDialog";
import { SequenceDialog } from "./canvas/SequenceDialog";
import type { CanvasParts } from "./canvas/parts";
import type { Commands } from "./commands/commands";
import { CommandsDialog } from "./commands/CommandsDialog";
import { HelpDialog } from "./help/HelpDialog";
import { SHORTCUTS } from "./help/topics";
import { CanvasesCard } from "./project/CanvasesCard";
import { ProjectDialogs } from "./project/ProjectDialogs";
import { ProjectScreen } from "./project/ProjectScreen";
import { QuestionDialog } from "./project/QuestionDialog";
import { StartScreen } from "./project/StartScreen";
import type { Workspace } from "./project/workspace";
import { MenuButton } from "./shell/MenuButton";
import { SaveStatus } from "./project/SaveStatus";
import { VersionTag } from "./shell/version";
import { UpdateNotice } from "./updates/UpdateNotice";
import type { UpdateChecks } from "./updates/updates";
import type { View } from "./view";

const ControlsPage = import.meta.env.DEV ? lazy(() => import("./controls/ControlsPage")) : null;

interface Props {
  commands: Commands;
  view: StoreApi<View>;
  workspace: Workspace;
  canvas: CanvasParts;
  updates: UpdateChecks;
}

export function App({ commands, view, workspace, canvas, updates }: Props) {
  const { dialog, canvases, nativeMenu } = useStore(view);
  const { project, recent, question, error } = useStore(workspace.store);
  const closeDialog = () => view.setState({ dialog: null });
  const canvasName = project?.state.project.canvases.find((c) => c.id === project.canvas)?.name;
  const parts = { commands, workspace };
  return (
    <div className="app">
      {/* One bar for the whole window: the project, the canvas being worked on, and anything amiss. */}
      <header className="top-bar">
        {!nativeMenu && <MenuButton commands={commands} />}
        <strong className="bar-project">
          {project ? project.state.project.name : "Kinda Sketchy"}
          {project && project.save.kind !== "saved" && (
            <span className="bar-unsaved" aria-label="Unsaved changes" title="Unsaved changes" />
          )}
        </strong>
        {project && (
          <button
            className="canvas-switcher"
            aria-haspopup="dialog"
            aria-expanded={canvases}
            // Named apart from the canvases it lists, so it is not mistaken for one of them.
            aria-label={canvasName ? `Canvases: ${canvasName}` : "Canvases"}
            title="Canvases"
            onClick={() => view.setState({ canvases: !canvases })}
          >
            {canvasName ?? "Canvases"}
          </button>
        )}
        <div className="bar-end">
          {project && <SaveStatus project={project} workspace={workspace} />}
          <VersionTag />
        </div>
      </header>
      {error !== null && (
        <div className="notice warn error-bar" role="alert">
          <p>{error}</p>
          <button onClick={workspace.dismissError}>Dismiss</button>
        </div>
      )}
      {ControlsPage && location.hash === "#controls" ? (
        <main className="stage">
          <Suspense>
            <ControlsPage />
          </Suspense>
        </main>
      ) : project ? (
        // With the system menu bar there is no bar above, so the project bar carries the version instead.
        <ProjectScreen project={project} parts={canvas} {...parts} />
      ) : (
        <main className="stage">
          <StartScreen recent={recent} {...parts} />
        </main>
      )}
      {project && (
        <ProjectDialogs
          dialog={dialog}
          project={project}
          workspace={workspace}
          editing={canvas.editing}
          onClose={closeDialog}
        />
      )}
      {project && dialog === "canvas-settings" && project.canvas && project.state.canvases[project.canvas] && (
        <CanvasSettingsDialog
          project={project}
          canvas={project.state.canvases[project.canvas]!}
          preferences={canvas.preferences}
          onClose={closeDialog}
        />
      )}
      {project && dialog === "export" && project.canvas && project.state.canvases[project.canvas] && (
        <ExportDialog
          key={project.canvas}
          project={project}
          canvas={project.state.canvases[project.canvas]!}
          canvasName={project.state.project.canvases.find((c) => c.id === project.canvas)?.name ?? "Canvas"}
          storage={workspace.exports}
          loadKit={canvas.loadKit}
          onClose={closeDialog}
        />
      )}
      {project && dialog === "export-project" && (
        <ExportProjectDialog
          project={project}
          storage={workspace.exports}
          loadKit={canvas.loadKit}
          onClose={closeDialog}
        />
      )}
      {project && dialog === "slice-sheet" && project.canvas && project.state.canvases[project.canvas] && (
        <SliceSheetDialog
          project={project}
          canvas={project.state.canvases[project.canvas]!}
          editing={canvas.editing}
          onClose={closeDialog}
        />
      )}
      {project && dialog === "remap-colours" && project.canvas && project.state.canvases[project.canvas] && (
        <RemapColoursDialog
          project={project}
          canvas={project.state.canvases[project.canvas]!}
          editing={canvas.editing}
          onClose={closeDialog}
        />
      )}
      {project && dialog === "sequence-from-regions" && project.canvas && project.state.canvases[project.canvas] && (
        <SequenceDialog
          project={project}
          canvas={project.state.canvases[project.canvas]!}
          editing={canvas.editing}
          preferences={canvas.preferences}
          onClose={closeDialog}
        />
      )}
      {(dialog === "help" || dialog === "shortcuts") && (
        <HelpDialog
          key={dialog}
          commands={commands}
          topic={dialog === "shortcuts" ? SHORTCUTS : undefined}
          onClose={closeDialog}
        />
      )}
      {project && canvases && (
        <CanvasesCard
          project={project}
          commands={commands}
          workspace={workspace}
          editing={canvas.editing}
          onClose={() => view.setState({ canvases: false })}
        />
      )}
      {dialog === "commands" && <CommandsDialog commands={commands} onClose={closeDialog} />}
      {dialog === "acknowledgements" && <Acknowledgements onClose={closeDialog} />}
      {question && <QuestionDialog key={question.title} question={question} onAnswer={workspace.answer} />}
      <UpdateNotice checks={updates} />
    </div>
  );
}
