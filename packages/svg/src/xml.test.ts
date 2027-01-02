import { describe, expect, it } from "vitest";
import { local, parseXml, unescapeXml, walk } from "./xml";

describe("reading XML", () => {
  it("reads elements, attributes and nesting", () => {
    const root = parseXml(`<svg width="10" height='20'><g id="a"><rect/></g></svg>`);
    expect(root.local).toBe("svg");
    expect(root.attributes).toEqual({ width: "10", height: "20" });
    expect(root.children[0]?.attributes.id).toBe("a");
    expect(root.children[0]?.children[0]?.local).toBe("rect");
    expect([...walk(root)].map((e) => e.local)).toEqual(["svg", "g", "rect"]);
  });

  it("skips the prolog, doctypes and comments, wherever they sit", () => {
    const root = parseXml(`<?xml version="1.0"?>
      <!-- drawn by hand -->
      <!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">
      <svg><!-- inside too --><rect/></svg>`);
    expect(root.children.map((c) => c.local)).toEqual(["rect"]);
  });

  it("skips a doctype holding an internal subset", () => {
    const root = parseXml(`<!DOCTYPE svg [ <!ENTITY ns "http://example.test"> ]><svg><g/></svg>`);
    expect(root.children).toHaveLength(1);
  });

  it("keeps a prefix on the name and matches on the local one", () => {
    const root = parseXml(`<svg:svg xmlns:svg="http://www.w3.org/2000/svg"><svg:g inkscape:label="Ink"/></svg:svg>`);
    expect(root.name).toBe("svg:svg");
    expect(root.local).toBe("svg");
    expect(root.children[0]?.attributes["inkscape:label"]).toBe("Ink");
    expect(local("xlink:href")).toBe("href");
  });

  it("gathers the text of an element, CDATA included, and leaves its children out", () => {
    const root = parseXml(
      `<svg><style>.a{fill:red}</style><style><![CDATA[.b{fill:#0f0}]]></style><g>x<t/>y</g></svg>`,
    );
    expect(root.children[0]?.text).toBe(".a{fill:red}");
    expect(root.children[1]?.text).toBe(".b{fill:#0f0}");
    expect(root.children[2]?.text).toBe("xy");
  });

  it("turns entities back into characters", () => {
    expect(unescapeXml("a &amp; b &lt;c&gt; &quot;d&quot; &apos;e&apos; &#64; &#x41;")).toBe(`a & b <c> "d" 'e' @ A`);
    expect(unescapeXml("&nosuch; &amp;")).toBe("&nosuch; &");
    expect(parseXml(`<svg title="a &amp; b"/>`).attributes.title).toBe("a & b");
  });

  it("says what is wrong rather than guessing", () => {
    expect(() => parseXml("   ")).toThrow(/no element/);
    expect(() => parseXml("<svg><g></svg>")).toThrow(/<g> is closed by <\/svg>/);
    expect(() => parseXml("<svg><g>")).toThrow(/never closed/);
    expect(() => parseXml("not a file")).toThrow(/Unexpected text/);
  });
});
