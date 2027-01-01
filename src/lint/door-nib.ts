/**
 * The tightest corner nib a door leaves: the test `W_DOOR_NEAR_CORNER` reports by, shared with
 * `W_OPENING_AT_JUNCTION` and its move search. Apart from `src/corner-nib.ts`, whose `isCorner` the
 * resolver reads too, because the playground's compiler chunk takes whole files (`src/compile-path.ts`).
 */

import type { Point } from "../ast.js";
import { isCorner } from "../corner-nib.js";
import type { WallSegment } from "../geometry.js";
import { arcLength } from "../geometry/arc.js";
import { arcOpeningVoid } from "../geometry/arc-opening.js";
import { VERTEX_EPS } from "../geometry/polygon.js";
import type { RDoor } from "../ir.js";

/**
 * The tightest CORNER end of a door's host run whose nib is under `need` (the one
 * `W_DOOR_NEAR_CORNER` reports), or null when that rule is silent for the door. Exported so
 * `W_OPENING_AT_JUNCTION` defers to this rule by the same test, never a restatement of it.
 */
export function tightestCorner(
  d: Pick<RDoor, "at" | "width" | "jambs">,
  seg: WallSegment,
  wallSegs: readonly WallSegment[],
  need: number,
  ownRun?: (s: WallSegment) => boolean,
): { have: number; corner: Point } | null {
  const runs = jambRuns(d, seg);
  if (!runs || !(need > 0)) return null;
  let worst: { have: number; corner: Point } | null = null;
  for (const end of ["a", "b"] as const) {
    const have = Math.max(0, end === "a" ? runs.toA : runs.toB);
    if (have >= need - VERTEX_EPS) continue;
    if (!isCorner(seg, end, wallSegs, ownRun)) continue;
    if (!worst || have < worst.have) worst = { have, corner: seg[end] };
  }
  return worst;
}

/**
 * Along-run distance (mm) from each of a door's jambs to the two ends of its host
 * segment — arc length on a curve, projection on a straight run. `null` when the door is
 * not on this segment at all (a degenerate run, or an `at (x,y)` door off its own wall,
 * which `W_DOOR_OFF_WALL` owns).
 *
 * A negative result means the opening runs PAST that end; the caller floors it at zero,
 * so the warning reports the nib that exists rather than a negative length.
 */
export function jambRuns(
  d: Pick<RDoor, "at" | "width" | "jambs">,
  seg: WallSegment,
): { toA: number; toB: number } | null {
  if (seg.arc) {
    // `arcOpeningVoid` is the single existing answer for where an opening lands along a
    // curve — the same one the curved band measurement uses — so the jamb positions here
    // cannot disagree with the ones the drawing cuts.
    const span = arcOpeningVoid(seg.arc, d.at, d.width, seg.thickness, d.jambs, true);
    if (!span) return null;
    const scale = d.jambs === "parallel" ? 1 - seg.thickness / (2 * seg.arc.r) : 1;
    return { toA: scale * span[0], toB: scale * (arcLength(seg.arc) - span[1]) };
  }
  const vx = seg.b.x - seg.a.x;
  const vy = seg.b.y - seg.a.y;
  const len = Math.hypot(vx, vy);
  if (!(len > 0)) return null;
  const u = ((d.at.x - seg.a.x) * vx + (d.at.y - seg.a.y) * vy) / len;
  return { toA: u - d.width / 2, toB: len - u - d.width / 2 };
}
