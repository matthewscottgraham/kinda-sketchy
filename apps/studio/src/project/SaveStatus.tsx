import type { OpenProject, Workspace } from "./workspace";

export function SaveStatus({ project, workspace }: { project: OpenProject; workspace: Workspace }) {
  const { save, readOnly } = project;
  if (save.kind === "conflict")
    return (
      <p className="save-status warn" role="alert">
        Changed outside the app
        <button onClick={() => void workspace.resolveConflict()}>Choose a Version</button>
      </p>
    );
  if (readOnly !== null) return <p className="save-status">Read-only</p>;
  if (save.kind === "failed")
    return (
      <p className="save-status warn" role="alert">
        Not saved. {save.message}
        <button onClick={() => void workspace.saveNow()}>Try Again</button>
      </p>
    );
  // Saved, saving and unsaved say nothing worth a line along the top: the title carries the dot instead.
  return null;
}
