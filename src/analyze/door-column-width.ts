/**
 * How much of a doorway a column leaves open (RM9.503). The walk reads the same exposed parts as
 * the landing check. A part within 1 mm of either face, including one inside the reveal, limits the width
 * right at the threshold. Farther away it is a floor obstacle only. A part beside either jamb
 * covers none of the width. This does not change the access graph's estimate for the leaf itself.
 */
import { VERTEX_EPS } from "../geometry/polygon.js";
import type { BBox } from "../geometry/rect.js";
import type { RDoor, ROpening } from "../ir.js";

/** How far past its face a wall still holds a column (mm), for both wall cuts and thresholds. */
export const FLUSH_MM = 1;

/** The column part before the walk snaps coordinates to the grid's frame. A piece of furniture
 *  the author calls `column` is still a piece of furniture. */
export const WALK_COLUMN = Symbol("walk-column");

/** Reads reserved before making two ordered copies and scanning one per door. */
export const columnWidthReads = (parts: number, doors: number): number =>
  parts * (4 + 2 * (32 - Math.clz32(parts)) + doors);

/** Read a sorted union along the host, clipping to the jambs. The column-free span and the
 *  active leaf's estimated clearance are two limits on passage, not two deductions. */
export function doorColumnWidths(parts: readonly BBox[]) {
  const byX = (a: BBox, b: BBox) => a.x - b.x;
  const byY = (a: BBox, b: BBox) => a.y - b.y;
  const xs = [...parts].sort(byX);
  const ys = [...parts].sort(byY);
  return ({ host, at, width }: RDoor | ROpening, inside?: readonly BBox[]): number => {
    if (!host || host.arc) return width;
    const horiz = host.a.y === host.b.y;
    if (horiz === (host.a.x === host.b.x)) return width;
    // As in doorwayBox, the door locates the jambs along the wall. Only the host locates its faces.
    const line = horiz ? host.a.y : host.a.x;
    // Allow for round-off when a decimal face and the end of a post meet exactly at the limit.
    const half = host.thickness / 2 + FLUSH_MM + VERTEX_EPS;
    const lo = (horiz ? at.x : at.y) - width / 2;
    const hi = lo + width;
    const atWall = (r: BBox) => {
      const across = horiz ? r.y : r.x;
      return across <= line + half && across + (horiz ? r.h : r.w) >= line - half;
    };
    // An exit's floor spans the threshold and the furniture inside it. Read their union,
    // since each alone may leave a wide stretch on a different side.
    const sorted = horiz ? xs : ys;
    const covers = inside
      ? sorted
          .filter(atWall)
          .concat(inside)
          .sort(horiz ? byX : byY)
      : sorted;
    let end = lo;
    let best = 0;
    for (const r of covers) {
      const start = horiz ? r.x : r.y;
      if (start >= hi) break;
      const far = start + (horiz ? r.w : r.h);
      if (far <= end || (!inside && !atWall(r))) continue;
      best = Math.max(best, start - end);
      end = far;
      if (end >= hi) return best;
    }
    return end === lo ? width : Math.max(best, hi - end);
  };
}
