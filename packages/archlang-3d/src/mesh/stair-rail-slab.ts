/**
 * Where the slab of the storey above stands beside a stair's railing (card RM9.288). A newel is wider than the
 * stringer it is centred on and is centred on the end of its flight, and a handrail is wider than a narrow stringer,
 * so each can pass the edge of the opening the stair climbs through. `stairDetail` asks here and stands the railing
 * inside the flight instead.
 */
import type { Polygon, Pt, Um } from "../scene3d/types.js";
import { BoxIndex, ringReader } from "./plan-index.js";
import { boxOf, type Rect } from "./slab.js";

/** A level layer of the slab above and its finish: from `z0` to `z1` (µm). */
export interface SlabOver {
  z0: Um;
  z1: Um;
  /**
   * Whether it shares any plan area with the rectangle; one that only touches it does not. `undefined` once a read
   * could not be paid for, then and ever after.
   */
  covers(box: Rect): boolean | undefined;
}

/** Whether the segment `ab` passes through the open rectangle `r`: along its side or at its corner it does not. */
function entersRect(a: Pt, b: Pt, r: Rect): boolean {
  let [t0, t1] = [0, 1];
  for (const k of [0, 1] as const) {
    const [lo, hi] = [r[k], r[k + 2] as number];
    const d = b[k] - a[k];
    if (d === 0) {
      if (a[k] <= lo || a[k] >= hi) return false;
      continue;
    }
    const [u, v] = [(lo - a[k]) / d, (hi - a[k]) / d];
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return t1 > t0;
}

/** A ring of the slab's plan, read by its rows (`ringReader`), and the number of its polygon. */
interface Filed {
  box: Rect;
  holds?: (p: Pt) => boolean | null;
  /** An edge, where it is one and no ring. */
  edge?: readonly [Pt, Pt];
  hole?: true;
  corners: number;
  of: number;
}

/**
 * The plan `polys` of a slab standing from `z0` to `z1`, read near a rectangle at a time: its edges and its rings are
 * filed once, by their boxes. Every read is paid for before it is made; once `pay` refuses, it answers no more.
 */
export function slabOver(polys: readonly Polygon[], z0: Um, z1: Um, pay: (n: number) => boolean): SlabOver {
  let refused = false;
  const paid = (n: number): boolean => {
    refused ||= !pay(n);
    return !refused;
  };
  let index: BoxIndex<Filed> | undefined;
  const filed = (): BoxIndex<Filed> | undefined => {
    if (index) return index;
    const made = new BoxIndex<Filed>(paid);
    for (const [of, poly] of polys.entries())
      for (const [k, ring] of [poly.outer, ...(poly.holes ?? [])].entries()) {
        // Each corner is read for the ring's box and for its edge, and `ringReader` files an edge in up to √n rows.
        if (!paid(ring.length * (2 + Math.ceil(Math.sqrt(ring.length))))) return undefined;
        made.add({
          box: boxOf(ring),
          holds: ringReader(ring),
          of,
          corners: ring.length,
          ...(k > 0 ? { hole: true as const } : {}),
        });
        ring.forEach((p, i) => {
          const edge = [p, ring[(i + 1) % ring.length] as Pt] as const;
          made.add({ box: boxOf(edge), edge, of, corners: 0 });
        });
      }
    index = made;
    return index;
  };
  return {
    z0,
    z1,
    covers(r) {
      if (refused) return undefined;
      const near = filed()?.near(r);
      if (!near) return undefined;
      if (near.some(({ edge }) => edge && entersRect(edge[0], edge[1], r))) return true;
      // A ring's rows can each hold every edge of it.
      if (!paid(near.reduce((n, x) => n + x.corners, 0))) return undefined;
      // No edge passes through it, so of each polygon it lies wholly in or wholly out.
      const centre: Pt = [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
      const outer = new Set<number>();
      const inHole = new Set<number>();
      for (const { holds, hole, of } of near) if (holds?.(centre)) (hole ? inHole : outer).add(of);
      return [...outer].some((of) => !inHole.has(of));
    },
  };
}
