import type { SceneObject } from "@kinda-sketchy/document";
import type { Commands } from "../commands/commands";
import { CanvasList } from "./CanvasList";
import { SaveStatus } from "./SaveStatus";
import type { OpenProject, Workspace } from "./workspace";

const SHOWN_PROBLEMS = 20;

const count = (objects: readonly SceneObject[]): number =>
  objects.reduce((n, o) => n + (o.type === "group" ? count(o.children) : 1), 0);
const many = (n: number, thing: string) => `${n.toLocaleString()} ${thing}${n === 1 ? "" : "s"}`;

/** Stands in for the canvas until it can be drawn. */
function CanvasSummary({ project }: { project: OpenProject }) {
  const canvas = project.canvas && project.state.canvases[project.canvas];
  if (!canvas) return <p>This project has no canvases</p>;
  const objects = canvas.layers.reduce((n, l) => n + count(l.objects), 0);
  return (
    <div className="canvas-summary">
      <div className="paper" style={{ aspectRatio: `${canvas.width} / ${canvas.height}` }} />
      <p>
        {canvas.width} x {canvas.height} px, {many(canvas.layers.length, "layer")}, {many(objects, "object")}
      </p>
    </div>
  );
}

export function ProjectScreen({
  project,
  commands,
  workspace,
}: {
  project: OpenProject;
  commands: Commands;
  workspace: Workspace;
}) {
  const { problems, readOnly } = project;
  return (
    <div className="project">
      <div className="project-bar">
        <strong>{project.state.project.name}</strong>
        <SaveStatus project={project} workspace={workspace} />
      </div>
      {readOnly !== null && (
        <section className="notice" aria-label="Why this project is read-only">
          <p>This project is read-only. {readOnly}</p>
          {problems.length > 0 && (
            <ul>
              {problems.slice(0, SHOWN_PROBLEMS).map((p, i) => (
                <li key={i}>
                  <code>
                    {p.file}
                    {p.line !== undefined && `, line ${p.line}`}
                  </code>{" "}
                  {p.message}
                </li>
              ))}
              {problems.length > SHOWN_PROBLEMS && <li>and {problems.length - SHOWN_PROBLEMS} more</li>}
            </ul>
          )}
        </section>
      )}
      <CanvasList project={project} commands={commands} workspace={workspace} />
      <main className="stage">
        <CanvasSummary project={project} />
      </main>
    </div>
  );
}
