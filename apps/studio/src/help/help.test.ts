import { describe, expect, it, vi } from "vitest";
import { createCommands } from "../commands/commands";
import { allCommands } from "../commands/testing";
import { parseInline, parseTopic, type Inline } from "./markdown";
import { heldKey, shortcutSections } from "./shortcutList";
import { helpEntries, searchHelp, TOPICS } from "./topics";

const commands = allCommands();
const inlines = TOPICS.flatMap((t) =>
  t.sections.flatMap((s) => s.blocks.flatMap((b) => (b.kind === "paragraph" ? b.content : b.items.flat()))),
);
const all = <K extends Inline["kind"]>(kind: K) =>
  inlines.filter((i): i is Extract<Inline, { kind: K }> => i.kind === kind);

describe("the help text", () => {
  it("names only commands, keys and topics that exist", () => {
    all("command").forEach((i) => commands.get(i.id));
    all("key").forEach((i) => heldKey(i.key, true));
    const topics = TOPICS.map((t) => t.id);
    expect(all("link").filter((l) => !topics.includes(l.topic))).toEqual([]);
    expect(new Set(topics).size).toBe(topics.length);
  });

  it("covers every tool, and every command in the File, Canvas and Frame menus", () => {
    const named = new Set(all("command").map((i) => i.id));
    const wanted = commands.all.map((c) => c.id).filter((id) => /^(tool|project|canvas|region|frame)\./.test(id));
    expect(wanted.filter((id) => !named.has(id))).toEqual([]);
  });
});

describe("reading Markdown", () => {
  it("reads headings, lists and the marks inside a line", () => {
    const [top, next] = parseTopic("# Title\n\nOne\ntwo.\n\n## More\n\n1. **a** `b`\n2. [c](d)");
    expect(top).toEqual({
      title: "Title",
      blocks: [{ kind: "paragraph", content: [{ kind: "text", text: "One two." }] }],
    });
    expect(next!.blocks[0]).toMatchObject({ kind: "list", ordered: true });
    expect(parseInline("Hold {key:alt}, {tool.pen}.")).toEqual([
      { kind: "text", text: "Hold " },
      { kind: "key", key: "alt" },
      { kind: "text", text: ", " },
      { kind: "command", id: "tool.pen" },
      { kind: "text", text: "." },
    ]);
  });

  it("refuses what it does not know", () => {
    expect(() => parseTopic("No title")).toThrow("starts with its title");
    expect(() => parseTopic("# A\n\n### B")).toThrow("Not understood");
    expect(() => parseTopic("# A\n\ntext\n- item")).toThrow("Not understood");
  });
});

describe("searching", () => {
  const entries = helpEntries(commands, true);
  const top = (query: string) => searchHelp(entries, query)[0];

  it.each([
    ["backups", "projects"],
    ["onion", "animation"],
    ["pivot feet", "regions"],
    ["cannot draw", "problems"],
    ["atlas", "export"],
    ["multiply", "layers"],
  ])("finds %s", (query, topic) => expect(searchHelp(entries, query).map((f) => f.topic)).toContain(topic));

  it("puts matching titles first and needs every word", () => {
    expect(top("gradients")!.title).toBe("Gradients");
    expect(searchHelp(entries, "gradients zebra")).toEqual([]);
    expect(searchHelp(entries, "  ")).toEqual([]);
  });

  it("finds shortcuts by what they do", () => {
    expect(searchHelp(entries, "bring forward").some((f) => f.topic === "shortcuts")).toBe(true);
  });
});

describe("the shortcut list", () => {
  it("has every shortcut once", () => {
    const keys = shortcutSections(commands, true)
      .filter((s) => s.title !== "With the pointer")
      .flatMap((s) => s.rows.map((r) => r.keys));
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.length).toBe(commands.all.filter((c) => c.shortcut).length + 3);
  });

  it("leaves out menus with none", () => {
    const one = createCommands(commands.all.map((c) => ({ ...c, shortcut: undefined, run: vi.fn() })));
    expect(shortcutSections(one, true).map((s) => s.title)).toEqual(["Edit", "With the pointer"]);
  });
});
