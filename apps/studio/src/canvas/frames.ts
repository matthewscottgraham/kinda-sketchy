// What the canvas shows while a sequence is open: the current frame, its neighbours faintly, and where new artwork goes.
import {
  frameGroup,
  hiddenByFrame,
  hideItems,
  newId,
  regionOf,
  sequenceKind,
  type Canvas,
  type FramePlace,
  type Id,
  type Region,
} from "@kinda-sketchy/document";
import { scopeCanvas } from "@kinda-sketchy/exchange";
import type { OnionSkin } from "@kinda-sketchy/render";
import type { OnionSettings, ShownFrame } from "./editing";

/** Earlier frames are warm and later ones cool, so it is clear which way the motion goes. */
export const ONION_BEFORE = "#e0703a";
export const ONION_AFTER = "#3a8fe0";
const NEAREST = 0.45;
const FALLOFF = 0.6;

/** Keeps one answer for each canvas, so the renderer can tell when nothing changed. */
function remember<T>(make: (c: Canvas, key: string) => T): (c: Canvas, key: string) => T {
  const kept = new WeakMap<Canvas, { key: string; value: T }>();
  return (c, key) => {
    const hit = kept.get(c);
    if (hit?.key === key) return hit.value;
    const value = make(c, key);
    kept.set(c, { key, value });
    return value;
  };
}

const frameKey = (f: ShownFrame | null) => (f ? `${f.sequence}/${f.frame}` : "");

const find = (c: Canvas, shown: ShownFrame | null) => {
  const sequence = shown && c.sequences.find((s) => s.id === shown.sequence);
  const at = sequence ? sequence.frames.findIndex((f) => f.id === shown!.frame) : -1;
  return sequence && at >= 0 ? { sequence, at } : null;
};

const shown = remember((c, key) => {
  const [sequence, frame] = key.split("/");
  const s = c.sequences.find((q) => q.id === sequence);
  return s ? hideItems(c, hiddenByFrame(c, s, frame!)) : c;
});

/** The canvas as the pane shows it: other frames of the open sequence hidden. The document is not changed. */
export const shownCanvas = (c: Canvas, frame: ShownFrame | null): Canvas => (frame ? shown(c, frameKey(frame)) : c);

const anchor = (r: Region) => ({ x: r.x + (r.pivot?.x ?? 0), y: r.y + (r.pivot?.y ?? 0) });

const skins = remember((c, key): readonly OnionSkin[] => {
  const [sequence, frame, before, after] = key.split("/");
  const found = find(c, { sequence: sequence!, frame: frame! });
  if (!found) return [];
  const { sequence: s, at } = found;
  const current = regionOf(c, s.frames[at]!.region);
  if (!current) return [];
  const place = sequenceKind(c, s) === "place";
  const out: OnionSkin[] = [];
  const add = (step: number, count: number, tint: string) => {
    for (let n = 1; n <= count; n++) {
      const region = regionOf(c, s.frames[at + step * n]?.region);
      // A hold of the same region would only darken the current frame.
      if (!region || region.id === current.id) continue;
      const a = anchor(current);
      const b = anchor(region);
      out.push({
        canvas: place && region.scope ? scopeCanvas(c, region.scope) : c,
        clip: region,
        offset: { x: a.x - b.x, y: a.y - b.y },
        tint,
        opacity: NEAREST * FALLOFF ** (n - 1),
      });
    }
  };
  add(-1, Number(before), ONION_BEFORE);
  add(1, Number(after), ONION_AFTER);
  // Furthest first, so the nearest frames sit on top.
  return out.sort((x, y) => x.opacity - y.opacity);
});

const NONE: readonly OnionSkin[] = [];

/** Neighbouring frames to show under the current one. The same list comes back until something changes. */
export function onionSkins(c: Canvas, frame: ShownFrame | null, onion: OnionSettings): readonly OnionSkin[] {
  if (!frame || !onion.on) return NONE;
  return skins(c, `${frameKey(frame)}/${onion.before}/${onion.after}`);
}

/** Where new artwork on a layer goes while a frame drawn in place is shown: into that frame's group there. */
export function framePlace(c: Canvas, frame: ShownFrame | null, layer: Id): FramePlace | undefined {
  const found = find(c, frame);
  if (!found || sequenceKind(c, found.sequence) !== "place") return undefined;
  const region = regionOf(c, found.sequence.frames[found.at]!.region);
  if (!region?.scope) return undefined;
  return { region: region.id, group: frameGroup(c, region, layer)?.id ?? newId(), name: region.name };
}
