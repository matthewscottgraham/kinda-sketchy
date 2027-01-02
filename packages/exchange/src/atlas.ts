// Atlas pictures: trimmed images packed together, with see-through padding between them and their edge pixels copied
// outward, so a game sampling near an edge picks up the image's own colour rather than a neighbour's.
import { pack } from "./pack";

export interface AtlasOptions {
  readonly maxSize: number;
  readonly padding: number;
  readonly extrude: number;
  readonly powerOfTwo: boolean;
}

export interface AtlasImage {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  /** Unpremultiplied RGBA rows. */
  readonly pixels: Uint8Array;
  /** Where its own pixels go, set by hand. The packer lays everything else out around it. */
  readonly at?: { readonly page: number; readonly x: number; readonly y: number };
}

export interface AtlasPage {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;
}

export interface Atlas {
  readonly pages: readonly AtlasPage[];
  /** Where each image's own pixels are, not counting the copied edge. */
  readonly places: ReadonlyMap<string, { page: number; x: number; y: number }>;
}

const nextPowerOfTwo = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(1, n)));

export function buildAtlas(images: readonly AtlasImage[], options: AtlasOptions): Atlas {
  const { maxSize, padding, extrude, powerOfTwo } = options;
  // Each image takes its edge on both sides and padding after it. The last padding on a page is cut off again.
  const cell = (i: AtlasImage) => ({
    id: i.id,
    width: i.width + 2 * extrude + padding,
    height: i.height + 2 * extrude + padding,
    // A place set by hand says where the picture's own pixels go, so the cell starts where its copied edge does.
    ...(i.at ? { at: { page: i.at.page, x: i.at.x - extrude, y: i.at.y - extrude } } : {}),
  });
  const packed = pack(images.map(cell), maxSize + padding);
  const pages = packed.pages.map((p) => {
    let width = Math.max(1, p.width - padding);
    let height = Math.max(1, p.height - padding);
    if (powerOfTwo) [width, height] = [nextPowerOfTwo(width), nextPowerOfTwo(height)];
    return { width, height, pixels: new Uint8Array(width * height * 4) };
  });
  const places = new Map<string, { page: number; x: number; y: number }>();
  for (const image of images) {
    const spot = packed.places.get(image.id)!;
    const page = pages[spot.page]!;
    const x = spot.x + extrude;
    const y = spot.y + extrude;
    places.set(image.id, { page: spot.page, x, y });
    for (let dy = -extrude; dy < image.height + extrude; dy++) {
      const sy = Math.min(Math.max(dy, 0), image.height - 1);
      for (let dx = -extrude; dx < image.width + extrude; dx++) {
        const sx = Math.min(Math.max(dx, 0), image.width - 1);
        const from = (sy * image.width + sx) * 4;
        const to = ((y + dy) * page.width + (x + dx)) * 4;
        page.pixels.set(image.pixels.subarray(from, from + 4), to);
      }
    }
  }
  return { pages, places };
}
