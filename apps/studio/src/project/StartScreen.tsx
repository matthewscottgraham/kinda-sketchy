import type { Commands } from "../commands/commands";
import type { ProjectLocation } from "./storage";
import type { Workspace } from "./workspace";

export function StartScreen({
  recent,
  commands,
  workspace,
  version,
}: {
  recent: ProjectLocation[];
  commands: Commands;
  workspace: Workspace;
  /** The app's version, when there is no bar above to show it. */
  version?: string | null;
}) {
  return (
    <div className="start">
      <div className="start-actions">
        <button className="primary" onClick={() => commands.run("project.new")}>
          New Project
        </button>
        <button onClick={() => commands.run("project.open")}>Open Project</button>
      </div>
      {recent.length > 0 && (
        <section aria-labelledby="recent">
          <h2 id="recent">Recent</h2>
          <ul className="plain-list">
            {recent.map((p) => (
              <li key={p.path} className="recent-row">
                <button className="row" onClick={() => void workspace.openProject(p.path)}>
                  <span>{p.name}</span>
                  <small>{p.folder}</small>
                </button>
                <button
                  className="ghost"
                  aria-label={`Remove ${p.name} from this list`}
                  title="Remove from this list. The project is not deleted."
                  onClick={() => void workspace.forget(p.path)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {version && <p className="start-version">Kinda Sketchy {version}</p>}
    </div>
  );
}
