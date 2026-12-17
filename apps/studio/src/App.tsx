import { lazy, Suspense } from "react";
import { useStore, type StoreApi } from "zustand";
import { Acknowledgements } from "./about/Acknowledgements";
import type { Commands } from "./commands/commands";
import { CommandsDialog } from "./commands/CommandsDialog";
import { MenuButton } from "./shell/MenuButton";
import type { View } from "./view";

const ControlsPage = import.meta.env.DEV ? lazy(() => import("./controls/ControlsPage")) : null;

export function App({ commands, view }: { commands: Commands; view: StoreApi<View> }) {
  const { dialog, nativeMenu } = useStore(view);
  const closeDialog = () => view.setState({ dialog: null });
  return (
    <div className="app">
      {!nativeMenu && (
        <header className="top-bar">
          <MenuButton commands={commands} />
          <strong>Kinda Sketchy</strong>
        </header>
      )}
      <main className="stage">
        {ControlsPage && location.hash === "#controls" ? (
          <Suspense>
            <ControlsPage />
          </Suspense>
        ) : (
          <p>No project open</p>
        )}
      </main>
      {dialog === "commands" && <CommandsDialog commands={commands} onClose={closeDialog} />}
      {dialog === "acknowledgements" && <Acknowledgements onClose={closeDialog} />}
    </div>
  );
}
