// Exports every canvas of the project at once, into one folder named after it: a package for each canvas, under a
// folder for its group where it is in one, and an index naming them all. Each canvas keeps its own export settings,
// so this dialog has none of its own.
import { planFolder, type FolderCanvas } from "@kinda-sketchy/exchange";
import { Dialog } from "@kinda-sketchy/ui";
import type { CanvasKit } from "canvaskit-wasm";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ExportStorage } from "../project/storage";
import type { OpenProject } from "../project/workspace";
import { exportName, exportProject } from "./exporting";

interface Props {
  project: OpenProject;
  storage: ExportStorage;
  loadKit: () => Promise<CanvasKit>;
  onClose: () => void;
}

type Status =
  | { kind: "ready" }
  | { kind: "working"; done: number; total: number }
  | { kind: "done"; packages: number; written: number; left: readonly string[] }
  | { kind: "failed"; message: string };

const SHOWN = 10;
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export function ExportProjectDialog({ project, storage, loadKit, onClose }: Props) {
  const [folder, setFolder] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "ready" });
  const stop = useRef(false);
  const state = project.state;
  const name = exportName(state.project.name);

  const canvases = useMemo((): FolderCanvas[] => {
    const groups = new Map(state.project.groups.map((g) => [g.id, g]));
    return state.project.canvases.flatMap((entry) => {
      const canvas = state.canvases[entry.id];
      if (!canvas) return [];
      const group = entry.group === undefined ? undefined : groups.get(entry.group);
      return [{ canvas, name: entry.name, ...(group ? { group: { id: group.id, name: group.name } } : {}) }];
    });
  }, [state]);
  const plan = useMemo(
    () => planFolder({ project: { id: state.project.id, name: state.project.name }, canvases }),
    [state.project.id, state.project.name, canvases],
  );
  const packages = plan.packages.filter((p) => p.plan.assets.length > 0);
  const total = packages.reduce((n, p) => n + p.plan.assets.length, 0);
  const working = status.kind === "working";

  const failed = (error: unknown) =>
    setStatus({ kind: "failed", message: error instanceof Error ? error.message : String(error) });

  useEffect(() => {
    storage.exportFolder(name).then(setFolder, failed);
  }, [storage, name]);

  async function run() {
    stop.current = false;
    setStatus({ kind: "working", done: 0, total });
    try {
      const kit = await loadKit();
      const outcome = await exportProject({
        kit,
        storage,
        project: { id: state.project.id, name: state.project.name },
        canvases,
        now: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
        progress: (done, all) => setStatus({ kind: "working", done, total: all }),
        stopped: () => stop.current,
      });
      setStatus(
        outcome
          ? { kind: "done", packages: outcome.packages, written: outcome.written, left: outcome.left }
          : { kind: "ready" },
      );
    } catch (error) {
      failed(error);
    }
  }

  const close = () => {
    stop.current = true;
    onClose();
  };

  return (
    <Dialog
      title="Export All Canvases"
      onClose={close}
      buttons={
        <>
          {working ? (
            <button onClick={() => (stop.current = true)}>Stop</button>
          ) : (
            <button onClick={close}>{status.kind === "done" ? "Done" : "Cancel"}</button>
          )}
          <button
            className="primary"
            data-autofocus
            disabled={working || packages.length === 0 || folder === null}
            onClick={() => void run()}
          >
            {status.kind === "done" ? "Export Again" : "Export"}
          </button>
        </>
      }
    >
      <div className="form export-form">
        <div className="export-folder">
          <span className="hint">Into</span>
          <code title={folder ?? ""}>
            <bdi>{folder ?? "…"}</bdi>
          </code>
          <button
            type="button"
            className="small"
            disabled={working}
            onClick={async () => {
              try {
                if (await storage.chooseExportFolder()) setFolder(await storage.exportFolder(name));
              } catch (error) {
                failed(error);
              }
            }}
          >
            Choose…
          </button>
          <button type="button" className="small" onClick={() => storage.showExport(name).catch(failed)}>
            Show
          </button>
        </div>
        <div className="export-plan" aria-live="polite">
          <p>
            {plural(packages.length, "canvas", "canvases")} as {plural(total, "asset")}, each with its own settings.
          </p>
          <ul>
            {packages.slice(0, SHOWN).map((p) => (
              <li key={p.path}>
                {p.path}
                <span className="hint"> {plural(p.plan.assets.length, "asset")}</span>
              </li>
            ))}
            {packages.length > SHOWN && <li className="hint">and {packages.length - SHOWN} more</li>}
          </ul>
          {plan.packages.length > packages.length && (
            <p className="hint">
              {plural(plan.packages.length - packages.length, "canvas", "canvases")} with nothing to export
              {plan.packages.length - packages.length === 1 ? " is" : " are"} left out.
            </p>
          )}
          {plan.notes.map((n) => (
            <p key={n} className="warn">
              {n}
            </p>
          ))}
          <p className="hint">
            Beside the folders is export.json, naming every package below it, so an app importing the folder can file
            them by group and kind. Canvas folders the index does not name are taken away.
          </p>
        </div>
        {status.kind === "working" && (
          <div className="export-progress">
            <progress aria-label="Export progress" value={status.done} max={Math.max(1, status.total)} />
            <span>
              Writing {Math.min(status.done + 1, status.total)} of {status.total}…
            </span>
          </div>
        )}
        {status.kind === "done" && (
          <p className="success" role="status">
            Wrote {plural(status.packages, "canvas", "canvases")} as {plural(status.written, "asset")}
            {status.left.length ? `, leaving out ${status.left.join(", ")}` : ""}.
          </p>
        )}
        {status.kind === "failed" && (
          <p className="warn" role="alert">
            {status.message}
          </p>
        )}
      </div>
    </Dialog>
  );
}
