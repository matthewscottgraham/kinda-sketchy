// Profiles: named sets of export settings. A canvas names one and keeps any setting it changed. Profiles hold
// settings only. See docs/decisions/0007-asset-package.md.
import { ASSET_KINDS, type AssetKind, type ExportSettings } from "@kinda-sketchy/document";

/** Every export setting, with nothing left to a profile. */
export interface ResolvedExport {
  readonly profile: string;
  readonly scale: number;
  readonly pattern: string;
  readonly byLayer: boolean;
  readonly atlas: boolean;
  readonly maxSize: number;
  readonly padding: number;
  readonly extrude: number;
  readonly powerOfTwo: boolean;
  readonly kinds: readonly AssetKind[];
  /** The kind a region of no kind of its own takes, or null to work it out from the region. */
  readonly defaultKind: AssetKind | null;
}

export interface Profile extends ResolvedExport {
  readonly name: string;
  readonly description: string;
}

const IMAGES: Profile = {
  profile: "images",
  name: "Images",
  description: "Loose PNG files, one for each region.",
  scale: 1,
  pattern: "{region}",
  byLayer: false,
  atlas: false,
  maxSize: 2048,
  padding: 2,
  extrude: 1,
  powerOfTwo: false,
  kinds: ASSET_KINDS,
  defaultKind: null,
};

export const PROFILES: readonly Profile[] = [
  IMAGES,
  {
    ...IMAGES,
    profile: "sprites",
    name: "Sprites",
    description: "Packed into shared pictures, for a game or an app that plays sequences.",
    atlas: true,
  },
];

/** The profile a canvas names, or Images for a name this version does not know. */
export const profileOf = (id: string): Profile => PROFILES.find((p) => p.profile === id) ?? IMAGES;

const KEYS = [
  "scale",
  "pattern",
  "byLayer",
  "atlas",
  "maxSize",
  "padding",
  "extrude",
  "powerOfTwo",
  "kinds",
  "defaultKind",
] as const;
type Key = (typeof KEYS)[number];

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The settings an export uses: the profile's, with the canvas's own changes on top. */
export function resolveExport(settings: ExportSettings): ResolvedExport {
  const base = profileOf(settings.profile);
  const own = Object.fromEntries(KEYS.flatMap((k) => (settings[k] === undefined ? [] : [[k, settings[k]]])));
  const { name, description, ...rest } = base;
  void name;
  void description;
  return { ...rest, ...own, profile: base.profile };
}

/**
 * The settings to keep for a canvas: its profile and only what differs from it, so a later change to the profile
 * reaches every canvas that did not change that setting. Unknown fields stay.
 */
export function settingsFor(resolved: ResolvedExport, extra?: ExportSettings["extra"]): ExportSettings {
  const base = profileOf(resolved.profile);
  const own: Partial<Record<Key, unknown>> = {};
  for (const k of KEYS) if (!same(resolved[k], base[k])) own[k] = resolved[k];
  return { profile: base.profile, ...own, ...(extra ? { extra } : {}) } as ExportSettings;
}
