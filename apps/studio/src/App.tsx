import { lazy, Suspense } from "react";
import { useStore, type StoreApi } from "zustand";
import { Acknowledgements } from "./about/Acknowledgements";
import type { Commands } from "./commands/commands";
import { CommandsDialog } from "./commands/CommandsDialog";
import { ProjectDialogs } from "./project/ProjectDialogs";
import { ProjectScreen } from "./project/ProjectScreen";
import { QuestionDialog } from "./project/QuestionDialog";
import { StartScreen } from "./project/StartScreen";
import type { Workspace } from "./project/workspace";
import { MenuButton } from "./shell/MenuButton";
import type { View } from "./view";

const ControlsPage = import.meta.env.DEV ? lazy(() => import("./controls/ControlsPage")) : null;

interface Props {
  commands: Commands;
  view: StoreApi<View>;
  workspace: Workspace;
}

export function App({ commands, view, workspace }: Props) {
  const { dialog, nativeMenu } = useStore(view);
  const { project, recent, question, error } = useStore(workspace.store);
  const closeDialog = () => view.setState({ dialog: null });
  const parts = { commands, workspace };
  return (
    <div className="app">
      {!nativeMenu && (
        <header className="top-bar">
          <MenuButton commands={commands} />
          <strong>Kinda Sketchy</strong>
        </header>
      )}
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
        <ProjectScreen project={project} {...parts} />
      ) : (
        <main className="stage">
          <StartScreen recent={recent} {...parts} />
        </main>
      )}
      {project && <ProjectDialogs dialog={dialog} project={project} workspace={workspace} onClose={closeDialog} />}
      {dialog === "commands" && <CommandsDialog commands={commands} onClose={closeDialog} />}
      {dialog === "acknowledgements" && <Acknowledgements onClose={closeDialog} />}
      {question && <QuestionDialog key={question.title} question={question} onAnswer={workspace.answer} />}
    </div>
  );
}
