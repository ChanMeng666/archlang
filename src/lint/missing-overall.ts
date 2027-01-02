/**
 * Which overall dimensions `dims auto overall` and `dims auto all` leave off the sheet
 * (`W_OVERALL_NOT_DIMENSIONED`), asked of the same facade model the chains are drawn from
 * (`src/facade.ts`). Apart from it, so a compile does not load what only lint asks.
 */

import type { RDim, ResolvedPlan, RWall } from "../ir.js";
import { emptyBounds, extendBounds, segmentFaceExtremes, segmentsOfWall } from "../geometry.js";
import { measureExtent, sideGeoms, TICK_TOL } from "../facade.js";

export interface MissingOverall {
  /** The direction the missing span runs in. */
  axis: "x" | "y";
  /** The curved wall standing furthest out at an end the drawing could not place. */
  wall: RWall;
}

/**
 * The directions without an overall span, x first. Only a curved outline leaves one out, so there is
 * always a curved wall to name. A hand-written `dim` along the axis that spans the building says what
 * the drawing does not, and ends the report. A building whose walls are all arcs is not read: it has no
 * corner to measure from, and its radii and diameters say its size. Work: one pass over the walls and dims per direction.
 */
export function missingOveralls(ir: ResolvedPlan): MissingOverall[] {
  const curved = ir.walls.filter((w) => w.arcs);
  const ext = curved.length ? measureExtent(ir) : null;
  if (!ext) return [];
  const geoms = sideGeoms(ir, ext);
  const dims = ir.elements.filter((el): el is RDim => el.kind === "dim" && !el._curve);
  const out: MissingOverall[] = [];
  for (const [axis, cross, side, min, max] of [
    ["x", "y", "bottom", "minX", "maxX"],
    ["y", "x", "left", "minY", "maxY"],
  ] as const) {
    const g = geoms[side];
    if (g.low !== null && g.high !== null) continue;
    const stated = dims.some(
      (d) =>
        Math.abs(d.from[cross] - d.to[cross]) <= TICK_TOL &&
        Math.min(d.from[axis], d.to[axis]) <= ext[min] + TICK_TOL &&
        Math.max(d.from[axis], d.to[axis]) >= ext[max] - TICK_TOL,
    );
    if (stated) continue;
    const both = g.low === g.high;
    let wall = curved[0]!;
    let furthest = Number.NEGATIVE_INFINITY;
    for (const w of curved) {
      const b = emptyBounds();
      for (const s of segmentsOfWall(w))
        if (s.arc) for (const p of [s.a, s.b, ...segmentFaceExtremes(s, s.thickness)]) extendBounds(b, p.x, p.y);
      const low = ext[min] - b[min];
      const high = b[max] - ext[max];
      const reach = both ? Math.max(low, high) : g.low === null ? low : high;
      // A tie goes to the wall written first, whichever way the plan is turned.
      if (reach > furthest + TICK_TOL) {
        furthest = reach;
        wall = w;
      }
    }
    out.push({ axis, wall });
  }
  return out;
}
