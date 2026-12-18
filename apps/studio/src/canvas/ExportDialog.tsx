// Exports the canvas on screen as PNG files: one for each included region, or the whole canvas when there are none.
// The settings are saved with the canvas, so exporting again gives the same files.
import { newId, setExportSettings, type Canvas, type ExportSettings } from "@kinda-sketchy/document";
import { MAX_SIDE, planExport } from "@kinda-sketchy/exchange";
import { Dialog } from "@kinda-sketchy/ui";
import type { CanvasKit } from "canvaskit-wasm";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ExportStorage } from "../project/storage";
import type { OpenProject } from "../project/workspace";
import { exportCanvas, exportName } from "./exporting";

interface Props {
  project: OpenProject;
  canvas: Canvas;
  canvasName: string;
  storage: ExportStorage;
  loadKit: () => Promise<CanvasKit>;
  onClose: () => void;
}

type Status =
  | { kind: "ready" }
  | { kind: "working"; done: number; total: number }
  | { kind: "done"; written: number; skipped: number }
  | { kind: "failed"; message: string };

const SHOWN = 8;

export function ExportDialog({ project, canvas, canvasName, storage, loadKit, onClose }: Props) {
  const readOnly = project.readOnly !== null;
  const [settings, setSettings] = useState<ExportSettings>(canvas.export);
  const [folder, setFolder] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "ready" });
  const gesture = useRef(newId());
  const stop = useRef(false);
  const name = exportName(canvasName);
  const plan = useMemo(() => planExport(canvasName, { ...canvas, export: settings }), [canvas, canvasName, settings]);
  const working = status.kind === "working";

  const failed = (error: unknown) =>
    setStatus({ kind: "failed", message: error instanceof Error ? error.message : String(error) });

  useEffect(() => {
    storage.exportFolder(name).then(setFolder, failed);
  }, [storage, name]);

  const change = (next: Partial<ExportSettings>) => {
    const value = { ...settings, ...next };
    setSettings(value);
    if (status.kind !== "working") setStatus({ kind: "ready" });
    if (!readOnly) project.doc.editCanvas(canvas.id, setExportSettings(value), gesture.current);
  };

  async function run() {
    stop.current = false;
    setStatus({ kind: "working", done: 0, total: plan.images.length });
    try {
      const kit = await loadKit();
      const outcome = await exportCanvas({
        kit,
        storage,
        canvasName,
        canvas: { ...canvas, export: settings },
        progress: (done, total) => setStatus({ kind: "working", done, total }),
        stopped: () => stop.current,
      });
      setStatus(outcome ? { kind: "done", ...outcome } : { kind: "ready" });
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
      title="Export Images"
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
            disabled={working || plan.images.length === 0 || folder === null}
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
        <fieldset className="plain-fieldset" disabled={working}>
          <div className="pair">
            <label className="number-field">
              Scale
              <input
                type="number"
                min={0.1}
                max={16}
                step={0.5}
                value={settings.scale}
                onChange={(e) => {
                  const v = e.target.valueAsNumber;
                  if (v >= 0.1 && v <= 16) change({ scale: v });
                }}
              />
              ×
            </label>
            <label className="swatch-field">
              <input
                type="checkbox"
                checked={settings.byLayer}
                onChange={(e) => change({ byLayer: e.target.checked })}
              />
              One image for each layer
            </label>
          </div>
          <label className="text-field">
            File names
            <input
              type="text"
              value={settings.pattern}
              spellCheck={false}
              onChange={(e) => change({ pattern: e.target.value })}
            />
          </label>
          <p className="hint">
            {"{region}"}, {"{canvas}"}, {"{layer}"}, {"{tag}"}, {"{scale}"} and {"{index}"} are filled in.
          </p>
        </fieldset>
        <div className="export-plan" aria-live="polite">
          <p>
            {plan.images.length === 1 ? "1 image" : `${plan.images.length} images`}
            {canvas.regions.some((r) => r.include) ? "" : ", the whole canvas"}:
          </p>
          <ul>
            {plan.images.slice(0, SHOWN).map((i) => (
              <li key={i.file}>{i.file}</li>
            ))}
            {plan.images.length > SHOWN && <li className="hint">and {plan.images.length - SHOWN} more</li>}
          </ul>
          {plan.notes.map((n) => (
            <p key={n} className="warn">
              {n}
            </p>
          ))}
          {settings.byLayer && <p className="hint">Layers that come out empty are left out.</p>}
          <p className="hint">
            References are never exported. Images larger than {MAX_SIDE.toLocaleString()} pixels across are refused.
          </p>
        </div>
        {status.kind === "working" && (
          <div className="export-progress">
            <progress value={status.done} max={Math.max(1, status.total)} />
            <span>
              Writing {Math.min(status.done + 1, status.total)} of {status.total}…
            </span>
          </div>
        )}
        {status.kind === "done" && (
          <p className="success">
            Wrote {status.written === 1 ? "1 image" : `${status.written} images`}
            {status.skipped ? `, leaving out ${status.skipped} empty` : ""}.
          </p>
        )}
        {status.kind === "failed" && <p className="warn">{status.message} The last export was left as it was.</p>}
      </div>
    </Dialog>
  );
}
