// File names from a pattern, safe on macOS and Windows.

export interface NameValues {
  readonly canvas: string;
  readonly region: string;
  readonly layer: string;
  readonly tag: string;
  readonly scale: string;
  readonly index: string;
}

export const PATTERN_TOKENS: readonly (keyof NameValues)[] = ["canvas", "region", "layer", "tag", "scale", "index"];

/** Fills in {canvas}, {region} and the rest. Unknown words in braces are kept as they are. */
export function fillPattern(pattern: string, values: NameValues): string {
  return pattern.replace(/\{(\w+)\}/g, (all, word: string) =>
    PATTERN_TOKENS.includes(word as keyof NameValues) ? values[word as keyof NameValues] : all,
  );
}

const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
const LONGEST = 100;

/**
 * A name that every system accepts: no slashes, colons or other characters Windows refuses, no leading or trailing dots
 * and spaces, and not one of the names Windows keeps for devices.
 */
export function safeName(text: string): string {
  let name = text
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, "-")
    .replace(/^[\s.\-_]+|[\s.\-_]+$/g, "");
  if (name.length > LONGEST) name = name.slice(0, LONGEST).replace(/[\s.\-_]+$/, "");
  if (!name) return "image";
  return RESERVED.test(name) ? `${name}_` : name;
}

/**
 * The same names, made different where two match. Names that differ only in case count as the same, as they do on
 * macOS and Windows. Later ones get "-2", "-3" and so on, so the first keeps its name.
 */
export function uniqueNames(names: readonly string[]): string[] {
  const taken = new Set<string>();
  return names.map((name) => {
    let out = name;
    for (let n = 2; taken.has(out.toLowerCase()); n++) out = `${name}-${n}`;
    taken.add(out.toLowerCase());
    return out;
  });
}
