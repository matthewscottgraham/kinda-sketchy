// The help: topics on the left, the one being read on the right. Searching replaces the list of topics with what was
// found. Closing and opening help again goes back to the same place, as it is often read a step at a time.
import { Dialog } from "@kinda-sketchy/ui";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { Commands } from "../commands/commands";
import { shortcutLabel } from "../commands/shortcuts";
import { IS_MAC } from "../shell/platform";
import { commandPlace } from "./commandPlace";
import type { Block, Inline } from "./markdown";
import { heldKey, shortcutSections } from "./shortcutList";
import { helpEntries, searchHelp, SHORTCUTS, TOPICS } from "./topics";

/** Where help was last left, for as long as the app is open. */
let last = { topic: TOPICS[0]!.id, scroll: 0 };
const leaveAt = (topic: string, scroll: number) => void (last = { topic, scroll });

interface Place {
  topic: string;
  /** The section to bring into view, or null to keep `scroll`. */
  section: number | null;
  scroll: number;
}

export function HelpDialog({
  commands,
  topic,
  onClose,
}: {
  commands: Commands;
  /** Opens here instead of where help was last left. */
  topic?: string;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [place, setPlace] = useState<Place>(() =>
    topic ? { topic, section: null, scroll: 0 } : { ...last, section: null },
  );
  const article = useRef<HTMLElement>(null);
  const entries = useMemo(() => helpEntries(commands, IS_MAC), [commands]);
  const searching = query.trim() !== "";
  const found = useMemo(() => searchHelp(entries, query), [entries, query]);
  const shown = TOPICS.find((t) => t.id === place.topic)!;
  const go = (to: string, section = 0) => setPlace({ topic: to, section, scroll: 0 });

  useEffect(() => {
    const el = article.current!;
    const heading = place.section ? el.querySelector<HTMLElement>(`[data-section="${place.section}"]`) : null;
    el.scrollTop = heading ? heading.offsetTop - el.offsetTop : place.scroll;
    leaveAt(place.topic, el.scrollTop);
  }, [place]);

  const inline = (content: readonly Inline[]) =>
    content.map((i, n) => {
      switch (i.kind) {
        case "bold":
          return <strong key={n}>{i.text}</strong>;
        case "code":
          return <code key={n}>{i.text}</code>;
        case "key":
          return <kbd key={n}>{heldKey(i.key, IS_MAC)}</kbd>;
        case "link":
          return (
            <button key={n} type="button" className="link" onClick={() => go(i.topic)}>
              {i.text}
            </button>
          );
        case "command": {
          const { shortcut } = commands.get(i.id);
          return (
            <Fragment key={n}>
              <strong>{commandPlace(i.id, commands)}</strong>
              {shortcut && (
                <>
                  {" "}
                  <kbd>{shortcutLabel(shortcut, IS_MAC)}</kbd>
                </>
              )}
            </Fragment>
          );
        }
        default:
          return i.text;
      }
    });

  const block = (b: Block, n: number) => {
    if (b.kind === "paragraph") return <p key={n}>{inline(b.content)}</p>;
    const items = b.items.map((x, i) => <li key={i}>{inline(x)}</li>);
    return b.ordered ? <ol key={n}>{items}</ol> : <ul key={n}>{items}</ul>;
  };

  return (
    <Dialog title="Help" wide onClose={onClose}>
      <div className="help">
        <nav className="help-topics" aria-label="Help topics">
          <form onSubmit={(e) => (e.preventDefault(), found[0] && go(found[0].topic, found[0].section))}>
            <input
              type="search"
              placeholder="Search help"
              aria-label="Search help"
              data-autofocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </form>
          <p className="hint" role="status">
            {searching && (found.length ? `${found.length} found` : "Nothing found. Try fewer or other words.")}
          </p>
          <ul className="plain-list">
            {searching
              ? found.map((f) => (
                  <li key={`${f.topic}-${f.section}`}>
                    <button type="button" className="row help-found" onClick={() => go(f.topic, f.section)}>
                      <span>{f.title}</span>
                      {f.title !== f.topicTitle && <small>{f.topicTitle}</small>}
                      <small className="help-line">{f.line}</small>
                    </button>
                  </li>
                ))
              : TOPICS.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      className={`row${t.id === shown.id ? " on" : ""}`}
                      aria-current={t.id === shown.id || undefined}
                      onClick={() => go(t.id)}
                    >
                      {t.title}
                    </button>
                  </li>
                ))}
          </ul>
        </nav>
        <article
          ref={article}
          className="help-text"
          tabIndex={0}
          aria-label={shown.title}
          onScroll={(e) => leaveAt(shown.id, e.currentTarget.scrollTop)}
        >
          <h3>{shown.title}</h3>
          {shown.id === SHORTCUTS
            ? shortcutSections(commands, IS_MAC).map((s, i) => (
                <section key={s.title}>
                  <h4 data-section={i}>{s.title}</h4>
                  <table>
                    <tbody>
                      {s.rows.map((r) => (
                        <tr key={r.what}>
                          <th scope="row">{r.what}</th>
                          <td>
                            <kbd>{r.keys}</kbd>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              ))
            : shown.sections.map((s, i) => (
                <section key={s.title}>
                  {i > 0 && <h4 data-section={i}>{s.title}</h4>}
                  {s.blocks.map(block)}
                </section>
              ))}
        </article>
      </div>
    </Dialog>
  );
}
