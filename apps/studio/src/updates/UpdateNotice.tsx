// The update notice: offers a newer version with its notes, shows the download and the install, and
// answers Check for Updates… with "up to date" or what went wrong. It sits over the work without a
// scrim, so the app carries on behind it. Nothing shows while there is nothing to say.
import { Fragment, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { parseNotes, type Block, type Inline } from "./notes";
import type { UpdateChecks } from "./updates";

export function UpdateNotice({ checks }: { checks: UpdateChecks }) {
  const status = useStore(checks.store, (s) => s.status);
  // Open to start with. Kept here so a redraw does not reopen what was folded away.
  const [notesOpen, setNotesOpen] = useState(true);
  if (status.kind === "idle") return null;

  const install = () => void checks.install();
  const percent = (fraction: number) => `${Math.round(fraction * 100)}%`;

  return (
    <section className="update-notice" role="status" aria-live="polite" aria-label="Software update">
      {status.kind === "looking" && <p className="update-title">Looking for updates…</p>}

      {status.kind === "latest" && (
        <>
          <p className="update-title">Kinda Sketchy is up to date</p>
          <p className="update-detail">This is the latest version.</p>
          <div className="update-actions">
            <button className="primary" onClick={checks.dismiss} data-autofocus>
              OK
            </button>
          </div>
        </>
      )}

      {status.kind === "available" && (
        <>
          <p className="update-title">Kinda Sketchy {status.info.version} is available</p>
          <p className="update-detail">
            You have {status.info.currentVersion}. Installing saves your work, closes the project and starts Kinda
            Sketchy again.
          </p>
          {status.info.notes && (
            <details className="update-notes" open={notesOpen} onToggle={(e) => setNotesOpen(e.currentTarget.open)}>
              <summary>What changed</summary>
              <ReleaseNotes source={status.info.notes} />
            </details>
          )}
          <div className="update-actions">
            <button onClick={checks.dismiss} title="Offer it again next time Kinda Sketchy opens">
              Later
            </button>
            <button className="primary" onClick={install}>
              Install and Restart
            </button>
          </div>
        </>
      )}

      {status.kind === "downloading" && (
        <>
          <p className="update-title">Downloading Kinda Sketchy {status.info.version}…</p>
          <div
            className="update-progress"
            role="progressbar"
            aria-label="Download"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={status.fraction === null ? undefined : Math.round(status.fraction * 100)}
          >
            <div
              className={status.fraction === null ? "unknown" : ""}
              style={status.fraction === null ? undefined : { width: percent(status.fraction) }}
            />
          </div>
          <p className="update-detail">{status.fraction === null ? "Starting…" : percent(status.fraction)}</p>
        </>
      )}

      {status.kind === "installing" && (
        <>
          <p className="update-title">Installing Kinda Sketchy {status.info.version}…</p>
          <p className="update-detail">Kinda Sketchy will start again in a moment.</p>
        </>
      )}

      {status.kind === "error" && (
        <>
          <p className="update-title">Update problem</p>
          <p className="update-detail warn">{status.message}</p>
          <div className="update-actions">
            <button onClick={checks.dismiss}>Close</button>
            <button className="primary" onClick={status.info ? install : () => void checks.check(true)}>
              Try Again
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** The notes as elements, never as HTML (notes.ts). */
function ReleaseNotes({ source }: { source: string }) {
  return <div className="update-notes-body">{parseNotes(source).map(block)}</div>;
}

function block(b: Block, i: number): ReactNode {
  switch (b.kind) {
    // A heading inside a small card reads as a bold line rather than a title.
    case "heading":
      return (
        <p key={i} className="update-notes-heading">
          {inline(b.content)}
        </p>
      );
    case "paragraph":
      return <p key={i}>{inline(b.content)}</p>;
    case "code":
      return <pre key={i}>{b.text}</pre>;
    case "list": {
      const items = b.items.map((item, j) => <li key={j}>{inline(item)}</li>);
      return b.ordered ? <ol key={i}>{items}</ol> : <ul key={i}>{items}</ul>;
    }
  }
}

function inline(nodes: readonly Inline[]): ReactNode {
  return nodes.map((n, i) => {
    switch (n.kind) {
      case "text":
        return <Fragment key={i}>{n.text}</Fragment>;
      case "code":
        return <code key={i}>{n.text}</code>;
      case "strong":
        return <strong key={i}>{inline(n.children)}</strong>;
      case "em":
        return <em key={i}>{inline(n.children)}</em>;
    }
  });
}
