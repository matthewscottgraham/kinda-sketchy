// What each kind of asset is called in the interface. The export filter names them as groups of images, and a
// region names the one thing it is.
import type { AssetKind } from "@kinda-sketchy/document";

export const KIND_NAMES: Record<AssetKind, string> = {
  portrait: "Portraits",
  sprite: "Sprites",
  prop: "Props",
  background: "Backgrounds",
  image: "Images",
};

export const KIND_LABELS: Record<AssetKind, string> = {
  portrait: "Portrait",
  sprite: "Sprite",
  prop: "Prop",
  background: "Background",
  image: "Image",
};
