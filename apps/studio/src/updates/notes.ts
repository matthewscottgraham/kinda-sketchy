// Release notes for the update notice: the small part of Markdown GitHub's release notes use
// (headings, lists, paragraphs, bold, italics, code, links), read into plain data that the notice
// draws as elements. Nothing is ever put in as HTML, so notes cannot bring markup with them.
// Links show as text, since the app opens no web pages; GitHub pull request and issue links
// shorten to "#12", compare links to their range. An unclosed mark stays as typed, as the notes
// may have been cut short (src-tauri/src/updates.rs).

export type Inline =
  { kind: "text"; text: string } | { kind: "strong" | "em"; children: Inline[] } | { kind: "code"; text: string };

export type Block =
  | { kind: "heading"; content: Inline[] }
  | { kind: "paragraph"; content: Inline[] }
  | { kind: "list"; ordered: boolean; items: Inline[][] }
  | { kind: "code"; text: string };

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const FENCE = /^\s*(```|~~~)/;

export function parseNotes(source: string): Block[] {
  const lines = source
    .replace(/<!--[\s\S]*?(-->|$)/g, "")
    .replace(/\r\n?/g, "\n")
    .split("\n");
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flush = () => {
    if (paragraph.length) blocks.push({ kind: "paragraph", content: parseInline(paragraph.join(" ")) });
    if (list) blocks.push({ kind: "list", ordered: list.ordered, items: list.items.map(parseInline) });
    paragraph = [];
    list = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (FENCE.test(line)) {
      flush();
      const code: string[] = [];
      for (i++; i < lines.length && !FENCE.test(lines[i]!); i++) code.push(lines[i]!);
      blocks.push({ kind: "code", text: code.join("\n") });
      continue;
    }
    if (!line.trim() || RULE.test(line)) {
      flush();
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      blocks.push({ kind: "heading", content: parseInline(heading[2]!) });
      continue;
    }
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    const item = bullet ?? numbered;
    if (item) {
      const ordered = !!numbered;
      if (paragraph.length || (list && list.ordered !== ordered)) flush();
      list ??= { ordered, items: [] };
      list.items.push(item[1]!);
      continue;
    }
    // A line under a list item carries it on; anything else is paragraph text.
    if (list && /^\s/.test(line)) list.items[list.items.length - 1] += ` ${line.trim()}`;
    else {
      if (list) flush();
      paragraph.push(line.trim());
    }
  }
  flush();
  return blocks;
}

/** Shorter text for a link: GitHub pull requests and issues as "#12", compares as their range. */
export function linkText(url: string): string {
  const numbered = /^https?:\/\/github\.com\/[^/\s]+\/[^/\s]+\/(?:pull|issues)\/(\d+)\/?$/.exec(url);
  if (numbered) return `#${numbered[1]}`;
  const compare = /^https?:\/\/github\.com\/[^/\s]+\/[^/\s]+\/compare\/(\S+?)\/?$/.exec(url);
  if (compare) return compare[1]!;
  return url;
}

const URL_AT = /^<?(https?:\/\/[^\s<>]+?)>?(?=[\s)]|[.,;:!?](?:\s|$)|$)/;

export function parseInline(source: string): Inline[] {
  const out: Inline[] = [];
  let text = "";
  const push = (node: Inline) => {
    if (text) out.push({ kind: "text", text });
    text = "";
    out.push(node);
  };

  for (let i = 0; i < source.length;) {
    const rest = source.slice(i);
    const c = source[i]!;
    if (c === "\\" && i + 1 < source.length && /[\\`*_[\]()#+\-.!<>~]/.test(source[i + 1]!)) {
      text += source[i + 1];
      i += 2;
      continue;
    }
    if (c === "`") {
      const end = source.indexOf("`", i + 1);
      if (end > i) {
        push({ kind: "code", text: source.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if ((c === "*" || c === "_") && source[i + 1] === c) {
      const end = source.indexOf(c + c, i + 2);
      if (end > i + 2) {
        push({ kind: "strong", children: parseInline(source.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }
    // Italics: one mark before a letter, closed at a word boundary, so snake_case stays as it is.
    const italic =
      (c === "*" || c === "_") &&
      source[i + 1] &&
      source[i + 1] !== " " &&
      source[i + 1] !== c &&
      (c === "*" || !/\w/.test(source[i - 1] ?? ""));
    if (italic) {
      let end = i + 1;
      while (
        (end = source.indexOf(c, end)) > 0 &&
        (source[end - 1] === " " || source[end + 1] === c || (c === "_" && /\w/.test(source[end + 1] ?? "")))
      )
        end++;
      if (end > i + 1) {
        push({ kind: "em", children: parseInline(source.slice(i + 1, end)) });
        i = end + 1;
        continue;
      }
    }
    // A picture becomes its description.
    if (c === "!" && source[i + 1] === "[") {
      const m = /^!\[([^\]]*)\]\(([^)\s]*)[^)]*\)/.exec(rest);
      if (m) {
        text += m[1];
        i += m[0].length;
        continue;
      }
    }
    if (c === "[") {
      const m = /^\[([^\]]+)\]\(([^)\s]*)[^)]*\)/.exec(rest);
      if (m) {
        const label = parseInline(m[1]!);
        const only = label.length === 1 ? label[0]! : null;
        const bare = only?.kind === "text" && only.text === m[2];
        if (bare) text += linkText(m[2]!);
        else {
          if (text) out.push({ kind: "text", text });
          text = "";
          out.push(...label);
        }
        i += m[0].length;
        continue;
      }
    }
    if ((c === "h" || c === "<") && !/\w/.test(source[i - 1] ?? "")) {
      const m = URL_AT.exec(rest);
      if (m) {
        text += linkText(m[1]!);
        i += m[0].length;
        continue;
      }
    }
    // A stray HTML tag, such as <br> or <details>, is dropped rather than drawn.
    if (c === "<") {
      const m = /^<\/?[a-zA-Z][^>]*>/.exec(rest);
      if (m) {
        i += m[0].length;
        continue;
      }
    }
    text += c;
    i++;
  }
  if (text) out.push({ kind: "text", text });
  return out;
}
