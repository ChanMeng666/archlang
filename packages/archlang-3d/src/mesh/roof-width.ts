/** The flat roof's width limit applies to a return attached to a wider
 * slab too. An edge and a facing edge (possibly of a hole) bound a strip
 * over the interval where they run alongside one another. Remove just
 * those strips, then apply the area limit to any isolated corners. */
import type { Polygon, Pt } from "../scene3d/types.js";
import { edgesOf, OVERLAP_MIN_UM2, thinStrip } from "./roof.js";
import { cornersOf, planArea } from "./slab.js";
import type { SlabCuts } from "./slab-cuts.js";

const MM = 1000;

/** Rings after a cut have solid on their left, including at a hole. */
function strip(a: Pt, b: Pt, c: Pt, d: Pt): Polygon | undefined {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  const offset = (p: Pt) => dx * (p[1] - a[1]) - dy * (p[0] - a[0]);
  const across = offset(c);
  if (!(across > 0 && across < MM * len && across === offset(d))) return;
  const along = (p: Pt) => dx * (p[0] - a[0]) + dy * (p[1] - a[1]);
  const lo = Math.max(0, along(d));
  const hi = Math.min(along(b), along(c));
  if (lo >= hi) return;
  const at = (t: number, h: number): Pt => [
    a[0] + Math.round((t * dx - h * dy) / along(b)),
    a[1] + Math.round((t * dy + h * dx) / along(b)),
  ];
  return { outer: [at(lo, 0), at(hi, 0), at(hi, across), at(lo, across)] };
}

/** A failed width check leaves the same decision to the caller as a failed cut. */
export function wideParts(p: Polygon, cuts: SlabCuts, omit: (p: Polygon) => void): Polygon[] | null {
  if (!cuts.charge(1 + (p.holes?.length ?? 0))) return null;
  const n = cornersOf([p]);
  if (!cuts.charge(n * n)) return null;
  if (planArea([p]) <= OVERLAP_MIN_UM2 || thinStrip(p)) {
    omit(p);
    return [];
  }
  if (!cuts.charge(n * n)) return null;
  const edges = [p.outer, ...(p.holes ?? [])].flatMap(edgesOf);
  const strips: Polygon[] = [];
  for (const [i, [a, b]] of edges.entries())
    for (let j = i + 1; j < edges.length; j++) {
      const [c, d] = edges[j] as [Pt, Pt];
      const part = strip(a, b, c, d);
      if (part) strips.push(part);
    }
  if (!strips.length) return [p];
  const split = cuts.cut(p, strips, "roof");
  if (!split || !cuts.charge(split.clear.length + split.under.length)) return null;
  if (!cuts.charge(cornersOf(split.clear) ** 2)) return null;
  for (const q of split.under) omit(q);
  return split.clear.filter((q) => {
    if (planArea([q]) > OVERLAP_MIN_UM2 && !thinStrip(q)) return true;
    omit(q);
    return false;
  });
}
