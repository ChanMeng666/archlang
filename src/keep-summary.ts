/**
 * What `describe()` and an intent say of a plan's keeps.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import type { KeepNode, KeepRef } from "./ast.js";
import { halfOf, mmNumber, refsOf } from "./keep.js";
import type { KeepResult, KeepSummary } from "./keep.js";

/** {@link halfOf}, for the static facts: a literal on the same scale as a keep's residuals. */
export const keepHalfOf = halfOf;

/** The refs a keep names, in the order it names them (read by `impact` and the static facts). */
export const keepRefsOf = (n: KeepNode): KeepRef[] => refsOf(n);

/** A result as `describe()` lists it. */
export function keepSummary(r: KeepResult): KeepSummary {
  return {
    keep: r.keep,
    form: r.form,
    grade: r.grade,
    ...(r.level !== undefined ? { level: r.level } : {}),
    targets: r.targets,
    holds: r.holds,
    residual_mm: mmNumber(r.h),
    ...(r.at ? { at: r.at } : {}),
    ...(r.measuredH !== undefined ? { measured_mm: mmNumber(r.measuredH) } : {}),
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
