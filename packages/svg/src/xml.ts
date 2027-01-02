// A small XML reader, enough for SVG and nothing more. The app could borrow the web view's DOMParser, but then the
// tests could not read a file without a browser standing in, and the package is meant to run anywhere.

export interface XmlElement {
  /** As written, prefix and all, such as `rect` or `svg:rect`. */
  readonly name: string;
  /** The name with any prefix taken off, which is what the reader matches on. */
  readonly local: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly children: readonly XmlElement[];
  /** The text written directly inside this element, with its children left out. Only `style` and `title` want it. */
  readonly text: string;
}

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

/** Turns `&amp;`, `&#64;` and `&#x40;` back into characters. An entity it does not know is left as it is. */
export function unescapeXml(text: string): string {
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : Number(body.slice(1));
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[body] ?? whole;
  });
}

const NAME = /^[^\s/>]+/;
const ATTRIBUTE = /^([^\s=/>]+)\s*=\s*("([^"]*)"|'([^']*)')/;

class Scanner {
  i = 0;
  constructor(readonly text: string) {}

  at(what: string) {
    return this.text.startsWith(what, this.i);
  }

  /** Moves past `what`, or throws saying where it should have been. */
  expect(what: string) {
    const found = this.text.indexOf(what, this.i);
    if (found < 0) throw new Error(`"${what}" was never closed, from ${this.i}.`);
    this.i = found + what.length;
  }

  skipSpace() {
    while (this.i < this.text.length && /\s/.test(this.text[this.i]!)) this.i++;
  }

  match(re: RegExp): RegExpExecArray | null {
    const m = re.exec(this.text.slice(this.i));
    if (m) this.i += m[0].length;
    return m;
  }
}

/** A doctype may carry an internal subset in brackets, which can itself hold a closing angle bracket. */
function skipDoctype(s: Scanner) {
  const open = s.text.indexOf("[", s.i);
  const end = s.text.indexOf(">", s.i);
  if (open >= 0 && open < end) {
    s.expect("]");
    s.expect(">");
  } else s.expect(">");
}

/** Skips comments, processing instructions and doctypes, and says whether it skipped anything. */
function skipAside(s: Scanner): boolean {
  if (s.at("<!--")) {
    s.i += 4;
    s.expect("-->");
    return true;
  }
  if (s.at("<?")) {
    s.i += 2;
    s.expect("?>");
    return true;
  }
  if (s.at("<!DOCTYPE") || s.at("<!doctype")) {
    s.i += 9;
    skipDoctype(s);
    return true;
  }
  return false;
}

function readElement(s: Scanner): XmlElement {
  s.i++; // the opening angle bracket
  const name = s.match(NAME)?.[0];
  if (!name) throw new Error(`A tag has no name, at ${s.i}.`);
  const attributes: Record<string, string> = {};
  for (;;) {
    s.skipSpace();
    if (s.at("/>")) {
      s.i += 2;
      return { name, local: local(name), attributes, children: [], text: "" };
    }
    if (s.at(">")) {
      s.i++;
      break;
    }
    const a = s.match(ATTRIBUTE);
    if (!a) throw new Error(`Expected an attribute of <${name}> at ${s.i}.`);
    attributes[a[1]!] = unescapeXml(a[3] ?? a[4] ?? "");
  }

  const children: XmlElement[] = [];
  let text = "";
  for (;;) {
    if (s.i >= s.text.length) throw new Error(`<${name}> was never closed.`);
    if (s.at("<![CDATA[")) {
      s.i += 9;
      const end = s.text.indexOf("]]>", s.i);
      if (end < 0) throw new Error("A CDATA section was never closed.");
      text += s.text.slice(s.i, end);
      s.i = end + 3;
      continue;
    }
    if (s.at("</")) {
      s.i += 2;
      const closing = s.match(NAME)?.[0];
      if (closing !== name) throw new Error(`<${name}> is closed by </${closing ?? ""}>.`);
      s.expect(">");
      return { name, local: local(name), attributes, children, text };
    }
    if (skipAside(s)) continue;
    if (s.at("<")) {
      children.push(readElement(s));
      continue;
    }
    const next = s.text.indexOf("<", s.i);
    const upTo = next < 0 ? s.text.length : next;
    text += unescapeXml(s.text.slice(s.i, upTo));
    s.i = upTo;
  }
}

/** The name without its namespace prefix. `svg:rect` and `rect` are the same element. */
export const local = (name: string) => name.slice(name.indexOf(":") + 1);

/** Reads a whole document and gives back its root element. Throws on anything it cannot make sense of. */
export function parseXml(text: string): XmlElement {
  const s = new Scanner(text);
  for (;;) {
    s.skipSpace();
    if (skipAside(s)) continue;
    if (s.at("<")) return readElement(s);
    throw new Error(s.i >= text.length ? "There is no element in this file." : `Unexpected text at ${s.i}.`);
  }
}

/** Every element in the tree, the root first, each before its children. */
export function* walk(element: XmlElement): Generator<XmlElement> {
  yield element;
  for (const child of element.children) yield* walk(child);
}
