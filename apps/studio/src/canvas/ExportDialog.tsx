// Exports the canvas on screen as an asset package: PNG files, loose or packed into atlas pictures, and export.json.
// One asset for each included region, or the whole canvas when there are none. The settings are saved with the
// canvas, so exporting again gives the same files.
import {
  ASSET_KINDS,
  newId,
  setExportSettings,
  type AssetKind,
  type Canvas,
  type ExportSettings,
} from "@kinda-sketchy/document";
import {
  MAX_SIDE,
  planExport,
  PROFILES,
  profileOf,
  resolveExport,
  settingsFor,
  type ResolvedExport,
} from "@kinda-sketchy/exchange";
import { Dialog } from "@kinda-sketchy/ui";
import { KIND_NAMES } from "./assetKinds";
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
  | { kind: "done"; written: number; pictures: number; skipped: number }
  | { kind: "failed"; message: string };

const SHOWN = 8;
const ATLAS_SIZES = [512, 1024, 2048, 4096, 8192];
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export function ExportDialog({ project, canvas, canvasName, storage, loadKit, onClose }: Props) {
  const readOnly = project.readOnly !== null;
  const [settings, setSettings] = useState<ExportSettings>(canvas.export);
  const [folder, setFolder] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "ready" });
  const gesture = useRef(newId());
  const stop = useRef(false);
  const name = exportName(canvasName);
  const projectInfo = useMemo(
    () => ({ id: project.state.project.id, name: project.state.project.name }),
    [project.state.project.id, project.state.project.name],
  );
  const resolved = resolveExport(settings);
  /** The group the canvas is in, which the package names so an importing app can file what it reads. */
  const groupId = project.state.project.canvases.find((c) => c.id === canvas.id)?.group;
  const groupName = project.state.project.groups.find((g) => g.id === groupId)?.name;
  const group = useMemo(
    () => (groupId !== undefined && groupName !== undefined ? { id: groupId, name: groupName } : undefined),
    [groupId, groupName],
  );
  const plan = useMemo(
    () =>
      planExport({
        project: projectInfo,
        ...(group ? { group } : {}),
        canvasName,
        canvas: { ...canvas, export: settings },
      }),
    [canvas, canvasName, settings, projectInfo, group],
  );
  const changed = Object.keys(settings).some((k) => k !== "profile" && k !== "extra");
  const working = status.kind === "working";

  const failed = (error: unknown) =>
    setStatus({ kind: "failed", message: error instanceof Error ? error.message : String(error) });

  useEffect(() => {
    storage.exportFolder(name).then(setFolder, failed);
  }, [storage, name]);

  const save = (value: ExportSettings) => {
    setSettings(value);
    if (status.kind !== "working") setStatus({ kind: "ready" });
    if (!readOnly) project.doc.editCanvas(canvas.id, setExportSettings(value), gesture.current);
  };
  /** Only what differs from the profile is kept, so the rest follows it. */
  const change = (next: Partial<ResolvedExport>) => save(settingsFor({ ...resolved, ...next }, settings.extra));

  async function run() {
    stop.current = false;
    setStatus({ kind: "working", done: 0, total: plan.assets.length });
    try {
      const kit = await loadKit();
      const outcome = await exportCanvas({
        kit,
        storage,
        project: projectInfo,
        ...(group ? { group } : {}),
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
      title="Export"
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
            disabled={working || plan.assets.length === 0 || folder === null}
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
            <label className="select-field">
              Profile
              <select value={resolved.profile} onChange={(e) => save({ ...settings, profile: e.target.value })}>
                {PROFILES.map((p) => (
                  <option key={p.profile} value={p.profile}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            {changed && (
              <button
                type="button"
                className="small"
                onClick={() =>
                  save({ profile: resolved.profile, ...(settings.extra ? { extra: settings.extra } : {}) })
                }
              >
                Use Profile Settings
              </button>
            )}
          </div>
          <p className="hint">{profileOf(resolved.profile).description}</p>
          <div className="pair">
            <label className="number-field">
              Scale
              <input
                type="number"
                min={0.1}
                max={16}
                step={0.5}
                value={resolved.scale}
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
                checked={resolved.byLayer}
                onChange={(e) => change({ byLayer: e.target.checked })}
              />
              One image for each layer
            </label>
          </div>
          {!resolved.atlas && (
            <>
              <label className="text-field">
                File names
                <input
                  type="text"
                  value={resolved.pattern}
                  spellCheck={false}
                  onChange={(e) => change({ pattern: e.target.value })}
                />
              </label>
              <p className="hint">
                {"{region}"}, {"{canvas}"}, {"{layer}"}, {"{tag}"}, {"{scale}"} and {"{index}"} are filled in.
              </p>
            </>
          )}
          <label className="swatch-field">
            <input type="checkbox" checked={resolved.atlas} onChange={(e) => change({ atlas: e.target.checked })} />
            Pack into atlas pictures
          </label>
          {resolved.atlas && (
            <div className="export-atlas">
              <label className="select-field">
                Largest
                <select value={resolved.maxSize} onChange={(e) => change({ maxSize: Number(e.target.value) })}>
                  {ATLAS_SIZES.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label className="number-field">
                Padding
                <input
                  type="number"
                  min={0}
                  max={32}
                  value={resolved.padding}
                  onChange={(e) => {
                    const v = e.target.valueAsNumber;
                    if (Number.isInteger(v) && v >= 0 && v <= 32) change({ padding: v });
                  }}
                />
              </label>
              <label className="number-field" title="Pixels each image's edge is copied outward">
                Edge
                <input
                  type="number"
                  min={0}
                  max={8}
                  value={resolved.extrude}
                  onChange={(e) => {
                    const v = e.target.valueAsNumber;
                    if (Number.isInteger(v) && v >= 0 && v <= 8) change({ extrude: v });
                  }}
                />
              </label>
              <label className="swatch-field">
                <input
                  type="checkbox"
                  checked={resolved.powerOfTwo}
                  onChange={(e) => change({ powerOfTwo: e.target.checked })}
                />
                Power of two
              </label>
            </div>
          )}
          <div className="export-kinds" role="group" aria-label="Kinds to export">
            {ASSET_KINDS.map((k) => (
              <label key={k} className="swatch-field">
                <input
                  type="checkbox"
                  checked={resolved.kinds.includes(k)}
                  onChange={(e) =>
                    change({
                      kinds: e.target.checked
                        ? ASSET_KINDS.filter((x) => x === k || resolved.kinds.includes(x))
                        : resolved.kinds.filter((x) => x !== k),
                    })
                  }
                />
                {KIND_NAMES[k]}
              </label>
            ))}
          </div>
          <label className="select-field">
            Regions set to Automatic are
            <select
              value={resolved.defaultKind ?? ""}
              onChange={(e) => change({ defaultKind: (e.target.value || null) as AssetKind | null })}
            >
              <option value="">Sprites in a sequence, images elsewhere</option>
              {ASSET_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_NAMES[k]}
                </option>
              ))}
            </select>
          </label>
          <p className="hint">
            A region set to a kind of its own keeps it. The Regions panel sets one region at a time, and shows what
            Automatic gives it.
          </p>
        </fieldset>
        <div className="export-plan" aria-live="polite">
          <p>
            {plural(plan.assets.length, "asset")}
            {canvas.regions.some((r) => r.include) ? "" : ", the whole canvas"}
            {resolved.atlas ? `, packed into ${plan.pictureName(1)} and more if they do not fit.` : ":"}
          </p>
          {!resolved.atlas && (
            <ul>
              {plan.assets.slice(0, SHOWN).map((a) => (
                <li key={a.file}>{a.file}</li>
              ))}
              {plan.assets.length > SHOWN && <li className="hint">and {plan.assets.length - SHOWN} more</li>}
            </ul>
          )}
          {plan.notes.map((n) => (
            <p key={n} className="warn">
              {n}
            </p>
          ))}
          {resolved.byLayer && <p className="hint">Layers that come out empty are left out.</p>}
          <p className="hint">
            References are never exported. Images larger than {MAX_SIDE.toLocaleString()} pixels across are refused.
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
            Wrote {plural(status.written, "asset")}
            {resolved.atlas ? ` in ${plural(status.pictures, "picture")}` : ""}
            {status.skipped ? `, leaving out ${status.skipped} empty` : ""}.
          </p>
        )}
        {status.kind === "failed" && (
          <p className="warn" role="alert">
            {status.message} The last export was left as it was.
          </p>
        )}
      </div>
    </Dialog>
  );
}
