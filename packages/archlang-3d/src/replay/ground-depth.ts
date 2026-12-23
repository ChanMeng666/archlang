/**
 * How far back in depth the viewer draws each site surface and slab (card RM9.437), browser-safe and pure.
 *
 * Where two site surfaces overlap, or one lies over a slab, the upper top stands only 0.5 mm higher
 * (`outdoor-overlap-lift`). A rasteriser moves every corner to a fraction of a pixel, and seen at a slant from
 * across a site one pixel is a long way in depth: far more than 0.5 mm, and than any fixed number of depth
 * steps. The lower surface then covers the upper one, whole or in part. So a surface goes back one pixel's
 * slope (`polygonOffsetFactor`) and a few steps more for each surface stacked over it. The uppermost keeps its place.
 */
import type { ReplayNode } from "./payload.js";

/** three.js's `polygonOffsetFactor` and `polygonOffsetUnits`. */
export interface DepthOffset {
  factor: number;
  units: number;
}

/** A site surface that nothing overlaps, a slab, and the ground plane, which lies behind both. */
export const OUTDOOR_DEPTH: DepthOffset = { factor: 1, units: 8 };
export const SLAB_DEPTH: DepthOffset = { factor: 1, units: 4 };
/**
 * Twice the slope term every other face takes, not only more units: seen at a slant a quad this size and a lawn
 * in its plane rasterise to depths that differ by more than a few units, and a units-only margin let the ground
 * win over whole lawns (rendered, card RM8.3).
 */
export const GROUND_DEPTH: DepthOffset = { factor: 2, units: 16 };
/** What each surface over it adds. */
const LEVEL: DepthOffset = { factor: 1, units: 8 };
/**
 * The most surfaces counted in one stack. Each shifts the ones under it by about a pixel against what stands on
 * the ground, so a stack without a bound would show the feet of walls through a lawn.
 */
export const MAX_LEVELS = 32;

/** `base` with `level` surfaces over it. */
export const pushedBack = (base: DepthOffset, level: number): DepthOffset => ({
  factor: base.factor + LEVEL.factor * level,
  units: base.units + LEVEL.units * level,
});

/** A node's box in plan and height (µm), and the height of its top where that is one level. */
interface Laid {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
  /** Whether every face looking up lies at `y1`. */
  level: boolean;
  slab: boolean;
}

function laidOf(n: ReplayNode): Laid {
  const p = n.positions;
  const box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity };
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = [p[i] as number, p[i + 1] as number, p[i + 2] as number];
    if (x < box.x0) box.x0 = x;
    if (x > box.x1) box.x1 = x;
    if (y < box.y0) box.y0 = y;
    if (y > box.y1) box.y1 = y;
    if (z < box.z0) box.z0 = z;
    if (z > box.z1) box.z1 = z;
  }
  let level = true;
  for (let i = 0; level && i < n.indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => 3 * (n.indices[i + k] as number)) as [number, number, number];
    const at = (v: number, k: number) => p[v + k] as number;
    // The normal's upward part.
    const up = (at(b, 2) - at(a, 2)) * (at(c, 0) - at(a, 0)) - (at(b, 0) - at(a, 0)) * (at(c, 2) - at(a, 2));
    if (up > 0) level = at(a, 1) === box.y1 && at(b, 1) === box.y1 && at(c, 1) === box.y1;
  }
  return { ...box, level, slab: n.kind === "slab" };
}

/** Whether `b`, a site surface built after `a`, may lie over it. Boxes that only touch do not overlap. */
function over(b: Laid, a: Laid): boolean {
  if (a.x1 <= b.x0 || b.x1 <= a.x0 || a.z1 <= b.z0 || b.z1 <= a.z0 || a.y1 < b.y0 || b.y1 < a.y0) return false;
  // A later surface is always laid over an earlier one, so level tops at one height do not overlap.
  if (a.level && b.level) return b.y1 > a.y1;
  // A slab that is not level is the land of a `terrain`, which is open under them.
  return !a.slab;
}

/**
 * How many surfaces are stacked over each site surface and slab of `nodes`, by its index there; one with none is
 * left out. `rank` is the build order (`ReplayEvent.rank`): `nodes` themselves are in the order of their keys.
 * It compares every two of them by their boxes, so one inside another's box but clear of it counts too, which
 * only pushes the other back further.
 */
export function stackLevels(nodes: readonly ReplayNode[], rank: ReadonlyMap<string, number>): Map<number, number> {
  // The slabs, then the surfaces as they were built.
  const laid = nodes
    .flatMap((n, i) =>
      n.kind === "outdoor" || n.kind === "slab" ? [{ i, rank: rank.get(n.key) ?? 0, ...laidOf(n) }] : [],
    )
    .sort((a, b) => Number(b.slab) - Number(a.slab) || a.rank - b.rank || a.i - b.i);
  const levels = new Array<number>(laid.length).fill(0);
  const out = new Map<number, number>();
  // The last built first: all that lies over a surface is counted before it.
  for (let i = laid.length - 1; i >= 0; i--) {
    const under = laid[i]!;
    let level = 0;
    for (let j = i + 1; j < laid.length; j++)
      if (levels[j]! >= level && !laid[j]!.slab && over(laid[j]!, under)) level = levels[j]! + 1;
    levels[i] = level = Math.min(level, MAX_LEVELS);
    if (level > 0) out.set(under.i, level);
  }
  return out;
}
