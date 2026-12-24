// Reads the small part of Markdown the help uses: headings, paragraphs, lists, bold, code and links to other topics.
// `{tool.brush}` names a command, so its title, menu and shortcut are never out of date. `{key:alt}` names a held key.

export type Inline =
  | { kind: "text" | "bold" | "code"; text: string }
  | { kind: "link"; text: string; topic: string }
  | { kind: "command"; id: string }
  | { kind: "key"; key: string };

export type Block = { kind: "paragraph"; content: Inline[] } | { kind: "list"; ordered: boolean; items: Inline[][] };

export interface Section {
  /** The topic's title for the first section, which is what comes before any heading. */
  title: string;
  blocks: Block[];
}

const INLINE =
  /`(?<code>[^`]+)`|\*\*(?<bold>[^*]+)\*\*|\[(?<text>[^\]]+)\]\((?<topic>[^)]+)\)|\{key:(?<key>\w+)\}|\{(?<id>[\w.-]+)\}/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > at) out.push({ kind: "text", text: text.slice(at, m.index) });
    at = m.index + m[0].length;
    const g = m.groups!;
    if (g.code) out.push({ kind: "code", text: g.code });
    else if (g.bold) out.push({ kind: "bold", text: g.bold });
    else if (g.topic) out.push({ kind: "link", text: g.text!, topic: g.topic });
    else if (g.key) out.push({ kind: "key", key: g.key });
    else out.push({ kind: "command", id: g.id! });
  }
  if (at < text.length) out.push({ kind: "text", text: text.slice(at) });
  return out;
}

const ITEM = /^(?:-|(\d+)\.) (.+)$/;

/** One title, then sections under second level headings. Anything else is refused, so a slip shows up in the tests. */
export function parseTopic(source: string): Section[] {
  const sections: Section[] = [];
  for (const part of source.trim().split(/\n{2,}/)) {
    const heading = /^(##?) (.+)$/.exec(part);
    if (heading) {
      if ((heading[1] === "#") !== (sections.length === 0)) throw new Error(`Misplaced heading: ${part}`);
      sections.push({ title: heading[2]!, blocks: [] });
      continue;
    }
    const section = sections.at(-1);
    if (!section) throw new Error("A topic starts with its title.");
    const lines = part.split("\n");
    const items = lines.map((l) => ITEM.exec(l));
    if (items.every((i) => i !== null))
      section.blocks.push({
        kind: "list",
        ordered: items[0]![1] !== undefined,
        items: items.map((i) => parseInline(i![2]!)),
      });
    else if (items.some((i) => i !== null) || lines.some((l) => /^[#>|\s]/.test(l)))
      throw new Error(`Not understood: ${part}`);
    else section.blocks.push({ kind: "paragraph", content: parseInline(lines.join(" ")) });
  }
  return sections;
}
