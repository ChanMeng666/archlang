/**
 * What `describe()` and an intent say of a plan's keeps.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import type { KeepNode, KeepRef } from "./ast.js";
import type { RRoom, ResolvedPlan } from "./ir.js";
import { fmt3 } from "./num-format.js";
import { halfOf, mmNumber, refsOf, wallScan, clearSpan } from "./keep.js";
import { siteRowOf } from "./keep-rows.js";
import type { KeepResult, WallScan, KeepSummary } from "./keep.js";

/** {@link halfOf}, for the static facts: a literal on the same scale as a keep's residuals. */
export const keepHalfOf = halfOf;

/** The refs a keep names, in the order it names them (read by `impact` and the static facts). */
export const keepRefsOf = (n: KeepNode): KeepRef[] => refsOf(n);

/** A brief needs four actual bounding faces. A keep can also report the free interval
 *  up to a bare room edge, or one computed despite unread segments. Only the brief
 *  refuses those. Build the joined runs once per requested storey, on its caller's meter. */
export function storeyClearSpans(ir: ResolvedPlan) {
  let scan: WallScan | undefined;
  const bounded = (cuts: [number, number][], lo: number, hi: number) =>
    cuts.some(([a]) => a <= lo) && cuts.some(([, b]) => b >= hi);
  return (room: RRoom): number | string => {
    if (room.circle || room.poly) return "a clear span needs a rectangular size room, not a circle or polygon";
    scan ??= wallScan(ir);
    const s = clearSpan(room, scan);
    if (s.skipped)
      return `the wall scan skipped segments (skipped_walls: ${fmt3(s.skipped)}${s.why.not_spanning ? ", not spanning the room" : ""})`;
    if (!s.xCuts.length && !s.yCuts.length)
      return "no spanning walls reach inside the room's outline (a wall that only touches its edge is not read)";
    if (!bounded(s.xCuts, s.X0, s.X1) || !bounded(s.yCuts, s.Y0, s.Y1))
      return "the room is open on at least one side (no spanning wall there, or one that only touches the room's edge)";
    return mmNumber(s.clear);
  };
}

/** A result as `describe()` lists it. */
export function keepSummary(r: KeepResult): KeepSummary {
  return {
    keep: r.keep,
    form: r.form,
    grade: r.grade,
    ...(r.level !== undefined ? { level: r.level } : {}),
    targets: r.targets,
    holds: r.holds,
    residual_mm: r.ratio ? 0 : mmNumber(r.h),
    ...(r.at ? { at: r.at } : {}),
    ...(r.measuredH !== undefined ? { measured_mm: mmNumber(r.measuredH) } : {}),
    ...siteRowOf(r),
    ...(r.residuals
      ? {
          residuals: r.residuals.map((x) => ({
            target: x.target,
            ...(x.level !== undefined ? { level: x.level } : {}),
            ...(x.edge !== undefined ? { edge: x.edge } : {}),
            residual_mm: mmNumber(x.h),
          })),
        }
      : {}),
    ...(r.skippedWalls !== undefined ? { skipped_walls: r.skippedWalls } : {}),
    ...(r.skipped ? { skipped: r.skipped } : {}),
  };
}
