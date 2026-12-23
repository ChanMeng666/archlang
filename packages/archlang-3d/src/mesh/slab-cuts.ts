/**
 * The allowance for cutting walls along the slab above them (`partOf` in `build.ts`), one for the whole build. It
 * stands apart from the roof's `RoofCuts`, which charges a cut the square of its crossings: `cutUnder` reads its
 * points through `plan-index.ts`, so a cut costs little more than its crossings times the edges it was given.
 */
import { type Tri, triangles, trianglesOverlap } from "../scene3d/overlap.js";
import type { Polygon, Pt } from "../scene3d/types.js";
import { crossingCount } from "./slab.js";

/**
 * What a build may spend. A wall folded 40 times under a room with 100 teeth (16,000 crossings) takes about a quarter
 * of it.
 */
export const MAX_SLAB_CUT_WORK = 200_000_000;

/** A polygon as this allowance reads it, worked out once. */
interface Read {
  corners: number;
  lo: Pt;
  hi: Pt;
  tris?: Tri[];
}

export class SlabCuts {
  private remaining = MAX_SLAB_CUT_WORK;
  private readonly known = new Map<Polygon, Read>();

  charge(n: number): boolean {
    if (n > this.remaining) return false;
    this.remaining -= n;
    return true;
  }

  private read(p: Polygon): Read | undefined {
    const known = this.known.get(p);
    if (known) return known;
    const corners = (p.holes ?? []).reduce((n, h) => n + h.length, p.outer.length);
    if (!this.charge(corners)) return undefined;
    const [lo, hi]: [Pt, Pt] = [
      [Infinity, Infinity],
      [-Infinity, -Infinity],
    ];
    for (const [x, y] of p.outer) {
      lo[0] = Math.min(lo[0], x);
      lo[1] = Math.min(lo[1], y);
      hi[0] = Math.max(hi[0], x);
      hi[1] = Math.max(hi[1], y);
    }
    const made: Read = { corners, lo, hi };
    this.known.set(p, made);
    return made;
  }

  /** The plan area (µm²) `p` and `q` share, or `undefined` when the allowance does not reach to find it. */
  shared(p: Polygon, q: Polygon): number | undefined {
    const [a, b] = [this.read(p), this.read(q)];
    if (!a || !b || !this.charge(1)) return undefined;
    if (!(a.lo[0] < b.hi[0] && b.lo[0] < a.hi[0] && a.lo[1] < b.hi[1] && b.lo[1] < a.hi[1])) return 0;
    for (const [r, poly] of [
      [a, p],
      [b, q],
    ] as const)
      if (!r.tris) {
        if (!this.charge(r.corners ** 2)) return undefined;
        r.tris = triangles(poly);
      }
    return this.charge(a.corners * b.corners) ? trianglesOverlap(a.tris as Tri[], b.tris as Tri[]) : undefined;
  }

  /**
   * Whether it can pay for `cutUnder(poly, region)`, charged first: every edge near `poly` is read against every other
   * to find the crossings, most of them by their boxes alone (so eight count as one), then every stretch between
   * crossings is read against the edges at its height.
   */
  pays(poly: Polygon, region: readonly Polygon[]): boolean {
    const own = this.read(poly);
    if (!own || !this.charge(region.length)) return false;
    const near: Polygon[] = [];
    let edges = own.corners;
    for (const r of region) {
      const b = this.read(r);
      if (!b) return false;
      if (b.lo[0] > own.hi[0] || b.hi[0] < own.lo[0] || b.lo[1] > own.hi[1] || b.hi[1] < own.lo[1]) continue;
      near.push(r);
      edges += b.corners;
    }
    if (!this.charge(Math.ceil(edges ** 2 / 8))) return false;
    // Past this many crossings the charge below could not be paid, so the count stops there.
    const stretches = edges + 2 * crossingCount(poly, near, Math.ceil(this.remaining / edges));
    return this.charge(stretches * (edges + Math.ceil(Math.sqrt(stretches))));
  }
}
