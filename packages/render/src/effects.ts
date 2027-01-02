// Effects as the drawing engine wants them: one image filter for a list, used on the layer an object is drawn
// into. Every radius is in the space the object is drawn in, so an effect follows its object's transform and
// comes out the same at any zoom or export scale, which the engine does by stretching the filter with the matrix.
import { adjustMatrix, type Effect } from "@kinda-sketchy/document";
import type * as CK from "canvaskit-wasm";

/** A Gaussian of this many radii looks like the blur radius people expect, and is what the web uses. */
const SIGMA = 0.5;

/** Keeps every filter made along the way, so the ones that were only steps can be let go of afterwards. */
class Chain {
  private readonly made: CK.ImageFilter[] = [];
  constructor(private readonly ck: CK.CanvasKit) {}

  keep(filter: CK.ImageFilter): CK.ImageFilter {
    this.made.push(filter);
    return filter;
  }

  /** Paints what comes out of `filter` in one colour, keeping its softness. */
  colour(filter: CK.ImageFilter, colour: string): CK.ImageFilter {
    const flat = this.ck.ColorFilter.MakeBlend(this.ck.parseColorString(colour), this.ck.BlendMode.SrcIn);
    const out = this.keep(this.ck.ImageFilter.MakeColorFilter(flat, filter));
    flat.delete();
    return out;
  }

  /** Frees the steps, leaving the one that was returned. The engine keeps its own hold on what it is made of. */
  done(last: CK.ImageFilter | null): CK.ImageFilter | null {
    for (const f of this.made) if (f !== last) f.delete();
    return last;
  }
}

/**
 * One effect applied to what is in `input`, which is null for the object as it was drawn. Every size is in the
 * space the object is drawn in: the engine stretches each filter by the matrix in force, which is what makes an
 * effect come out the same at any zoom or export scale.
 */
function oneEffect(ck: CK.CanvasKit, chain: Chain, e: Effect, input: CK.ImageFilter | null): CK.ImageFilter | null {
  const { ImageFilter: F, BlendMode: B } = ck;
  switch (e.kind) {
    case "blur": {
      const sigma = e.radius * SIGMA;
      return sigma ? chain.keep(F.MakeBlur(sigma, sigma, ck.TileMode.Decal, input)) : input;
    }
    case "shadow": {
      const sigma = e.radius * SIGMA;
      const cast = e.spread ? chain.keep(F.MakeDilate(e.spread, e.spread, input)) : input;
      const shadow = chain.keep(F.MakeDropShadowOnly(e.x, e.y, sigma, sigma, ck.parseColorString(e.colour), cast));
      return chain.keep(F.MakeBlend(B.SrcOver, shadow, input));
    }
    case "glow": {
      const sigma = e.radius * SIGMA;
      if (!sigma) return input;
      if (!e.inside) {
        const glow = chain.keep(F.MakeDropShadowOnly(0, 0, sigma, sigma, ck.parseColorString(e.colour), input));
        return chain.keep(F.MakeBlend(B.SrcOver, glow, input));
      }
      // Inside: the band between the shape and the shape pulled in, softened, coloured, and kept inside the shape.
      const shrunk = chain.keep(F.MakeErode(e.radius, e.radius, input));
      const band = chain.keep(F.MakeBlend(B.SrcOut, shrunk, input));
      const soft = chain.keep(F.MakeBlur(sigma, sigma, ck.TileMode.Decal, band));
      return chain.keep(F.MakeBlend(B.SrcATop, input, chain.colour(soft, e.colour)));
    }
    case "outline": {
      if (!e.width) return input;
      const wider = chain.keep(F.MakeDilate(e.width, e.width, input));
      return chain.keep(F.MakeBlend(B.SrcOver, chain.colour(wider, e.colour), input));
    }
    default: {
      const matrix = ck.ColorFilter.MakeMatrix(Float32Array.from(adjustMatrix(e)));
      const out = chain.keep(F.MakeColorFilter(matrix, input));
      matrix.delete();
      return out;
    }
  }
}

/** The filter for a list of effects, or null when nothing in it changes the picture. */
export function effectFilter(ck: CK.CanvasKit, list: readonly Effect[]): CK.ImageFilter | null {
  const chain = new Chain(ck);
  let filter: CK.ImageFilter | null = null;
  for (const e of list) if (e.on) filter = oneEffect(ck, chain, e, filter);
  return chain.done(filter);
}
