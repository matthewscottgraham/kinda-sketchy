import { describe, expect, it } from "vitest";
import { linkText, parseInline, parseNotes } from "./notes";

const text = (s: string) => parseInline(s);

describe("reading release notes", () => {
  it("reads headings, lists, paragraphs and fenced code", () => {
    const blocks = parseNotes("## What changed\n\nTwo fixes.\n\n- One\n- Two\n\n```\nnpm run app\n```");
    expect(blocks.map((b) => b.kind)).toEqual(["heading", "paragraph", "list", "code"]);
    expect(blocks[2]).toMatchObject({ ordered: false, items: [[{ text: "One" }], [{ text: "Two" }]] });
    expect(blocks[3]).toEqual({ kind: "code", text: "npm run app" });
  });

  it("joins a wrapped paragraph and a wrapped list item, and splits numbered from bulleted", () => {
    const blocks = parseNotes("One\ntwo.\n\n- First\n  carries on\n\n1. Then\n2. This");
    expect(blocks[0]).toEqual({ kind: "paragraph", content: [{ kind: "text", text: "One two." }] });
    expect(blocks[1]).toMatchObject({ kind: "list", items: [[{ text: "First carries on" }]] });
    expect(blocks[2]).toMatchObject({ kind: "list", ordered: true });
  });

  it("reads bold, italics and code inside a line, and leaves an unclosed mark as typed", () => {
    expect(text("**a** *b* `c`")).toEqual([
      { kind: "strong", children: [{ kind: "text", text: "a" }] },
      { kind: "text", text: " " },
      { kind: "em", children: [{ kind: "text", text: "b" }] },
      { kind: "text", text: " " },
      { kind: "code", text: "c" },
    ]);
    expect(text("snake_case_name")).toEqual([{ kind: "text", text: "snake_case_name" }]);
    expect(text("cut short **here")).toEqual([{ kind: "text", text: "cut short **here" }]);
  });

  it("shows links as text and shortens the GitHub ones", () => {
    expect(text("see [the fix](https://example.com/a)")).toEqual([
      { kind: "text", text: "see " },
      { kind: "text", text: "the fix" },
    ]);
    expect(linkText("https://github.com/o/r/pull/12")).toBe("#12");
    expect(linkText("https://github.com/o/r/compare/v1.0.0...v1.1.0")).toBe("v1.0.0...v1.1.0");
    expect(linkText("https://example.com/a")).toBe("https://example.com/a");
  });

  it("drops HTML tags and comments rather than drawing them", () => {
    expect(parseNotes("<!-- hidden -->\n\nPlain<br> text<details open>")).toEqual([
      { kind: "paragraph", content: [{ kind: "text", text: "Plain text" }] },
    ]);
  });

  it("turns a picture into its description", () => {
    expect(text("![a crate](https://example.com/c.png)")).toEqual([{ kind: "text", text: "a crate" }]);
  });
});
