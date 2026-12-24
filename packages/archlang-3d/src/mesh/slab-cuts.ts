/**
 * The allowance for finding what of a storey stands under the one above and cutting it there (`stopped`, `partOf`
 * and `clearOf` in `build.ts`), and for the boards of a wing's cheeks, one for the whole build. It stands apart from the roof's `RoofCuts`, which charges a cut the square of its crossings: `cutUnder` reads its
 * points through `plan-index.ts`, so a cut costs little more than its crossings times the edges it was given.
 */
import { DEFAULT_CURVE_TOL_MM } from "../curves.js";
import { type Tri, triangles, trianglesOverlap } from "../scene3d/overlap.js";
import type { Level, Polygon, Pt, Wall } from "../scene3d/types.js";
import { boxOf, boxesNear, coveredBy, crossingCount, cutUnder, sharedLoop, type SlabSplit, toCentre } from "./slab.js";

/**
 * What a build may spend. A wall folded 40 times under a room with 100 teeth (16,000 crossings) takes about a quarter
 * of it.
 */
export const MAX_SLAB_CUT_WORK = 200_000_000;

/**
 * What two edges cost whose boxes meet, crossing or not: they are read in full by the count and again by the cut,
 * and the points of each are looked for along the other. Measured against the rest of the charge.
 */
const PAIR_WORK = 8;

/** What lies this near (µm) a polygon's box goes into its cut: more than any point is moved by. */
const NEAR_UM = 5;

/** A polygon as this allowance reads it, worked out once. */
interface Read {
  corners: number;
  lo: Pt;
  hi: Pt;
  tris?: Tri[];
}

export class SlabCuts {
  constructor(readonly curveTolMm = DEFAULT_CURVE_TOL_MM) {}

  /** The current storey's wall samples, indexed lazily on its first partial cut. */
  private arcIndex?: { samples: readonly Pt[]; points: Set<string> };

  /** How often {@link charge} has refused. */
  refused = 0;
  private remaining = MAX_SLAB_CUT_WORK;
  private readonly known = new Map<Polygon, Read>();

  charge(n: number): boolean {
    if (n > this.remaining) {
      this.refused++;
      return false;
    }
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

  /** The polygons of `region` whose boxes meet `own`'s, and their corners; `undefined` when it cannot be paid. */
  private near(own: Read, region: readonly Polygon[]): { polys: Polygon[]; corners: number } | undefined {
    if (!this.charge(region.length)) return undefined;
    const out = { polys: [] as Polygon[], corners: 0 };
    for (const r of region) {
      const b = this.read(r);
      if (!b) return undefined;
      if ([0, 1].some((k) => (b.lo[k] as number) > (own.hi[k] as number) + NEAR_UM)) continue;
      if ([0, 1].some((k) => (b.hi[k] as number) < (own.lo[k] as number) - NEAR_UM)) continue;
      out.polys.push(r);
      out.corners += b.corners;
    }
    return out;
  }

  /** `coveredBy`, paid for as it goes; `false` too when the allowance does not reach ({@link refused} tells). */
  covers(ring: readonly Pt[], region: readonly Polygon[]): boolean {
    const own = this.read({ outer: [...ring] });
    const near = own && this.near(own, region);
    return near !== undefined && coveredBy(ring, near.polys, (n) => this.charge(n));
  }

  /**
   * `cutUnder` along the polygons of `region` near `poly`, `null` when it does not resolve or cannot be paid. It is
   * charged first: every edge is read against every other to find the crossings, most of them by their boxes alone (so
   * eight count as one) and the rest in full ({@link PAIR_WORK}), then every stretch between crossings is read against the edges at its height.
   */
  cut(
    poly: Polygon,
    region: readonly Polygon[],
    mode: "slab" | "roof" = "slab",
    samples?: readonly Pt[],
  ): SlabSplit | null {
    if (samples && samples !== this.arcIndex?.samples) {
      if (!this.charge(samples.length)) return null;
      const points = new Set<string>();
      for (const p of samples) points.add(p.join(","));
      this.arcIndex = { samples, points };
    }
    const own = this.read(poly);
    const near = own && this.near(own, region);
    if (!near) return null;
    const edges = own.corners + near.corners;
    if (!this.charge(Math.ceil(edges ** 2 / 8))) return null;
    // Past this many crossings the charge below could not be paid, so the count stops there.
    const most = Math.ceil(this.remaining / edges);
    const count = crossingCount(poly, near.polys, most, (pairs) => this.charge(PAIR_WORK * pairs));
    const stretches = edges + 2 * count;
    if (!this.charge(stretches * (edges + Math.ceil(Math.sqrt(stretches))))) return null;
    return cutUnder(poly, near.polys, mode, this.curveTolMm, samples && this.arcIndex?.points);
  }
}

/** Stack checks share the calling roof or slab allowance. The geometry
 * primitives in slab.ts take a callback for each additional scan. */
type Meter = { charge(n: number): boolean };

/** An exterior flue has another exterior ring around it. The building
 * shell itself cannot supply the missing side of a flue. */
export function nestedExterior(w: Wall, lv: Level, cuts: Meter): boolean | undefined {
  const piece = w.footprint[0];
  if (!piece || !cuts.charge(lv.walls.length)) return;
  for (const other of lv.walls) {
    const p = other.footprint[0];
    if (other === w || other.category !== "exterior" || p?.holes?.length !== 1) continue;
    const nested = stackCovers(piece.outer, { outer: p.holes[0] as Pt[] }, cuts);
    if (nested !== false) return nested;
  }
  return false;
}

/** Follow the missing sides back to a closed stack. Two open walls
 * alone cannot establish a chimney. No recursion on the length of a row. */
export function sharedStack(
  w: Wall,
  lv: Level,
  cuts: Meter,
): { plan: Polygon; on: string; reason: string } | undefined {
  let next = w;
  const seen = new Set<Wall>();
  let first: { plan: Polygon; on: string; reason: string } | undefined;
  while (cuts.charge(1 + lv.walls.length) && !seen.has(next)) {
    seen.add(next);
    const piece = next.footprint[0];
    if (!piece) return;
    if (piece.holes?.length === 1) return first;
    if (!cuts.charge(piece.outer.length)) return;
    const bounds = boxOf(piece.outer);
    let owner: Wall | undefined;
    for (const other of lv.walls) {
      const p = other.footprint[0];
      if (seen.has(other) || !other.heightAuthored || other.cuts.length || other.footprint.length !== 1 || !p) continue;
      if ((p.holes?.length ?? 0) > 1) continue;
      // Sharing a side requires touching boxes. Distant low partitions
      // should cost a scan, never a full comparison of their edges.
      if (!cuts.charge(p.outer.length)) return;
      if (!boxesNear(bounds, boxOf(p.outer), 0)) continue;
      if (!cuts.charge((piece.outer.length + p.outer.length) ** 2)) return;
      const loop = sharedLoop(piece.outer, p.outer);
      if (!loop) continue;
      if (other.category === "exterior") {
        const nested = nestedExterior(other, lv, cuts);
        if (nested === undefined) return;
        if (!nested) continue;
      }
      if (!cuts.charge(lv.floors.length + loop.outer.length)) return;
      const enclosure = toCentre(loop, other.thickness);
      first ??= { plan: loop, on: other.id, reason: "shared wall leaves no independent loop" };
      for (const f of lv.floors) {
        const room = stackCovers(f.polygon.outer, enclosure, cuts);
        if (room === undefined) return { ...first, reason: "room check exceeds geometry budget" };
        if (room) return;
      }
      owner = other;
      break;
    }
    if (!owner) return;
    next = owner;
  }
  return;
}

/** Keep the original edge-pair reservation for a stack check. A comb can need
 * more than that: pay for every further stretch before asking about it. */
export function stackCovers(ring: Pt[], plan: Polygon, cuts: Meter): boolean | undefined {
  const edges = ring.length + plan.outer.length;
  if (!cuts.charge(edges ** 2)) return;
  let left = edges ** 2 - edges;
  let paid = true;
  const covered = coveredBy(ring, [plan], (n) => {
    if (left < n) paid = cuts.charge(n - left);
    left = Math.max(0, left - n);
    return paid;
  });
  return paid ? covered : undefined;
}
