// Palettes taken from, and given to, other apps. Three formats are read and written:
//   .gpl  GIMP's palette, which Krita, Inkscape, Aseprite and others read.
//   .hex  one colour per line, six or eight hex digits, as Paint.NET and many tools write.
//   .json this app's own, which keeps the groups and the names of the swatches.
// Adobe's .ase is not read or written: it is binary and its colours are in spaces this app does not keep.
import { newId } from "../ids";
import type { Palette, PaletteGroup, Swatch } from "../types";

/** The formats a palette can be written as, by the ending of the file. */
export const PALETTE_FORMATS = ["gpl", "hex", "json"] as const;
export type PaletteFormat = (typeof PALETTE_FORMATS)[number];

const HEX = /^#?([0-9a-f]{6}|[0-9a-f]{8})$/i;

/** "#rrggbb" or "#rrggbbaa", lower case, or null when the text is not a colour. */
const colourOf = (text: string) => (HEX.test(text.trim()) ? `#${text.trim().replace("#", "").toLowerCase()}` : null);

const twoDigits = (n: number) => n.toString(16).padStart(2, "0");

/** A palette of one group, which is what a file without groups gives. */
const oneGroup = (name: string, swatches: Swatch[]): Palette => ({
  id: newId(),
  name,
  groups: [{ id: newId(), name: "All", swatches }],
});

function readGpl(name: string, text: string): Palette {
  const lines = text.split(/\r?\n/);
  if (!lines[0]?.startsWith("GIMP Palette")) throw new Error("This is not a GIMP palette file.");
  let called = name;
  const swatches: Swatch[] = [];
  for (const line of lines.slice(1)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const named = /^Name:\s*(.*)$/i.exec(trimmed);
    if (named) {
      called = named[1]!.trim() || name;
      continue;
    }
    if (/^Columns:/i.test(trimmed)) continue;
    const parts = /^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?:\s+(.*))?$/.exec(trimmed);
    if (!parts) continue;
    const [r, g, b] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
    if (r > 255 || g > 255 || b > 255) continue;
    const swatchName = parts[4]?.trim();
    swatches.push({
      colour: `#${twoDigits(r)}${twoDigits(g)}${twoDigits(b)}`,
      ...(swatchName ? { name: swatchName } : {}),
    });
  }
  return oneGroup(called, swatches);
}

function readHex(name: string, text: string): Palette {
  const swatches: Swatch[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    // A colour starts with "#" here, so only ";" marks a comment, as Paint.NET writes them.
    if (!trimmed || trimmed.startsWith(";")) continue;
    const colour = colourOf(trimmed);
    if (colour) swatches.push({ colour });
  }
  if (!swatches.length) throw new Error("No colours were found in this file.");
  return oneGroup(name, swatches);
}

/** This app's own palette file, which keeps groups and swatch names. */
interface PaletteFile {
  readonly kind: "kinda-sketchy-palette";
  readonly version: 1;
  readonly name: string;
  readonly groups: readonly { readonly name: string; readonly swatches: readonly Swatch[] }[];
}

function readJson(name: string, text: string): Palette {
  let read: unknown;
  try {
    read = JSON.parse(text);
  } catch {
    throw new Error("This file is not the JSON this app writes.");
  }
  const file = read as Partial<PaletteFile>;
  if (file.kind !== "kinda-sketchy-palette" || !Array.isArray(file.groups))
    throw new Error("This file is not a palette this app wrote.");
  const groups: PaletteGroup[] = file.groups.map((g) => ({
    id: newId(),
    name: typeof g.name === "string" && g.name ? g.name : "All",
    swatches: ((Array.isArray(g.swatches) ? g.swatches : []) as Partial<Swatch>[]).flatMap((s) => {
      const colour = typeof s?.colour === "string" ? colourOf(s.colour) : null;
      return colour ? [{ colour, ...(s.name ? { name: String(s.name) } : {}) }] : [];
    }),
  }));
  return { id: newId(), name: typeof file.name === "string" && file.name ? file.name : name, groups };
}

/** Reads a palette file. `name` is the file's own name, used when the file does not say what it is called. */
export function readPalette(name: string, text: string): Palette {
  const trimmed = text.trimStart();
  if (trimmed.startsWith("GIMP Palette")) return readGpl(name, text);
  if (trimmed.startsWith("{")) return readJson(name, text);
  return readHex(name, text);
}

/** Writes a palette out. Only the JSON keeps groups and swatch names; the others are a flat list. */
export function writePalette(palette: Palette, format: PaletteFormat): string {
  const swatches = palette.groups.flatMap((g) => g.swatches);
  if (format === "json") {
    const file: PaletteFile = {
      kind: "kinda-sketchy-palette",
      version: 1,
      name: palette.name,
      groups: palette.groups.map((g) => ({ name: g.name, swatches: g.swatches })),
    };
    return `${JSON.stringify(file, null, 2)}\n`;
  }
  if (format === "hex") return `${swatches.map((s) => s.colour.slice(1)).join("\n")}\n`;
  const lines = ["GIMP Palette", `Name: ${palette.name}`, "Columns: 0", `# Written by Kinda Sketchy`];
  for (const s of swatches) {
    const r = parseInt(s.colour.slice(1, 3), 16);
    const g = parseInt(s.colour.slice(3, 5), 16);
    const b = parseInt(s.colour.slice(5, 7), 16);
    const pad = (n: number) => String(n).padStart(3, " ");
    lines.push(`${pad(r)} ${pad(g)} ${pad(b)}\t${s.name ?? s.colour}`);
  }
  return `${lines.join("\n")}\n`;
}
