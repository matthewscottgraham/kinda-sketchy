// The help that ships with the app, and searching it. Nothing here needs a connection.
import type { Commands } from "../commands/commands";
import { shortcutLabel } from "../commands/shortcuts";
import { commandPlace } from "./commandPlace";
import { parseTopic, type Inline, type Section } from "./markdown";
import { heldKey, shortcutSections } from "./shortcutList";

export interface Topic {
  id: string;
  title: string;
  sections: Section[];
}

export const SHORTCUTS = "shortcuts";

/** File names start with a number, which sets the order. The rest is the name links use. */
const written: Topic[] = Object.entries(
  import.meta.glob<string>("./topics/*.md", { query: "?raw", import: "default", eager: true }),
)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([file, source]) => {
    const sections = parseTopic(source);
    return { id: file.replace(/^.*\/\d+-|\.md$/g, ""), title: sections[0]!.title, sections };
  });

export const TOPICS: readonly Topic[] = [
  ...written,
  // Filled in from the commands themselves when shown.
  { id: SHORTCUTS, title: "Keyboard shortcuts", sections: [{ title: "Keyboard shortcuts", blocks: [] }] },
];

/** What a piece of help reads as, for searching. */
export function plain(content: readonly Inline[], commands: Commands, mac: boolean): string {
  return content
    .map((i) => {
      if (i.kind === "key") return heldKey(i.key, mac);
      if (i.kind !== "command") return i.text;
      const { shortcut } = commands.get(i.id);
      return `${commandPlace(i.id, commands)}${shortcut ? ` (${shortcutLabel(shortcut, mac)})` : ""}`;
    })
    .join("");
}

export interface Entry {
  topic: string;
  topicTitle: string;
  /** Which section of the topic. */
  section: number;
  title: string;
  lines: string[];
}

/** Every section as plain text. Made once each time help opens. */
export function helpEntries(commands: Commands, mac: boolean): Entry[] {
  return TOPICS.flatMap((t) => {
    const entry = (section: number, title: string, lines: string[]): Entry => ({
      topic: t.id,
      topicTitle: t.title,
      section,
      title,
      lines,
    });
    if (t.id === SHORTCUTS)
      return shortcutSections(commands, mac).map((s, i) =>
        entry(
          i,
          s.title,
          s.rows.map((r) => `${r.what} (${r.keys})`),
        ),
      );
    return t.sections.map((s, i) =>
      entry(
        i,
        s.title,
        s.blocks.flatMap((b) =>
          b.kind === "paragraph" ? [plain(b.content, commands, mac)] : b.items.map((x) => plain(x, commands, mac)),
        ),
      ),
    );
  });
}

export interface Found extends Entry {
  /** The line that matches best. */
  line: string;
}

/** Sections holding every word, those with the words in their titles first, then in the order of the help. */
export function searchHelp(entries: readonly Entry[], query: string): Found[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const count = (text: string) => words.filter((w) => text.toLowerCase().includes(w)).length;
  return entries
    .filter((e) => count([e.topicTitle, e.title, ...e.lines].join("\n")) === words.length)
    .map((e) => ({
      entry: { ...e, line: e.lines.reduce((best, l) => (count(l) > count(best) ? l : best), e.lines[0] ?? "") },
      score: count(e.title) * 2 + count(e.topicTitle),
    }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.entry);
}
