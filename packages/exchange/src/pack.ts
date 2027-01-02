// Packs boxes into as few pictures as it can, with the MaxRects method and best short side fit. The order is fixed,
// so the same boxes always land in the same places.

export interface PackItem {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  /** A place set by hand, which the packer keeps and lays the rest out around. */
  readonly at?: PackPlace;
}

export interface PackPlace {
  readonly page: number;
  readonly x: number;
  readonly y: number;
}

export interface PackResult {
  /** The space each page uses, from its top left. */
  readonly pages: readonly { width: number; height: number }[];
  readonly places: ReadonlyMap<string, PackPlace>;
}

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Taller first, then wider, then by ID, so ties never depend on the order the boxes came in. */
const order = (a: PackItem, b: PackItem) =>
  b.height - a.height || b.width - a.width || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const contains = (a: Rect, b: Rect) =>
  b.x >= a.x && b.y >= a.y && b.x + b.width <= a.x + a.width && b.y + b.height <= a.y + a.height;

class Bin {
  free: Rect[];
  used: Rect[] = [];
  constructor(width: number, height: number) {
    this.free = [{ x: 0, y: 0, width, height }];
  }

  /** The free spot that leaves the least on its shorter side, then its longer side, then the highest and leftmost. */
  find(width: number, height: number): Rect | null {
    let best: Rect | null = null;
    let score = [Infinity, Infinity, Infinity, Infinity];
    for (const f of this.free) {
      if (width > f.width || height > f.height) continue;
      const dw = f.width - width;
      const dh = f.height - height;
      const next = [Math.min(dw, dh), Math.max(dw, dh), f.y, f.x];
      const better = next.findIndex((v, i) => v !== score[i]!);
      if (better >= 0 && next[better]! < score[better]!) {
        best = { x: f.x, y: f.y, width, height };
        score = next;
      }
    }
    return best;
  }

  place(r: Rect) {
    const next: Rect[] = [];
    for (const f of this.free) {
      const apart = r.x >= f.x + f.width || r.x + r.width <= f.x || r.y >= f.y + f.height || r.y + r.height <= f.y;
      if (apart) {
        next.push(f);
        continue;
      }
      // What is left of the free space on each side of the new box.
      if (r.x > f.x) next.push({ x: f.x, y: f.y, width: r.x - f.x, height: f.height });
      if (r.x + r.width < f.x + f.width)
        next.push({ x: r.x + r.width, y: f.y, width: f.x + f.width - r.x - r.width, height: f.height });
      if (r.y > f.y) next.push({ x: f.x, y: f.y, width: f.width, height: r.y - f.y });
      if (r.y + r.height < f.y + f.height)
        next.push({ x: f.x, y: r.y + r.height, width: f.width, height: f.y + f.height - r.y - r.height });
    }
    // Free spaces inside other free spaces add nothing.
    this.free = next.filter((a, i) => !next.some((b, j) => j !== i && contains(b, a) && (!contains(a, b) || j < i)));
    this.used.push(r);
  }

  extent() {
    return {
      width: Math.max(0, ...this.used.map((u) => u.x + u.width)),
      height: Math.max(0, ...this.used.map((u) => u.y + u.height)),
    };
  }
}

/**
 * Packs boxes into pages no larger than `size` square. A box larger than that gets a page of its own. Boxes with a
 * place of their own are put there first, and the rest are laid out around them. A place that overlaps another, or
 * reaches outside the page, is not this function's to refuse: the plan checks places before it gets here.
 */
export function pack(items: readonly PackItem[], size: number): PackResult {
  const bins: Bin[] = [];
  const places = new Map<string, PackPlace>();
  const binAt = (n: number) => {
    while (bins.length <= n) bins.push(new Bin(size, size));
    return bins[n]!;
  };
  for (const item of [...items].filter((i) => i.at).sort(order)) {
    const { page, x, y } = item.at!;
    binAt(page).place({ x, y, width: item.width, height: item.height });
    places.set(item.id, { page, x, y });
  }
  for (const item of [...items].filter((i) => !i.at).sort(order)) {
    if (item.width > size || item.height > size) {
      const bin = new Bin(item.width, item.height);
      bin.place({ x: 0, y: 0, width: item.width, height: item.height });
      places.set(item.id, { page: bins.push(bin) - 1, x: 0, y: 0 });
      continue;
    }
    let page = bins.findIndex((b) => b.find(item.width, item.height) !== null);
    if (page < 0) page = bins.push(new Bin(size, size)) - 1;
    const spot = bins[page]!.find(item.width, item.height)!;
    bins[page]!.place(spot);
    places.set(item.id, { page, x: spot.x, y: spot.y });
  }
  return { pages: bins.map((b) => b.extent()), places };
}
