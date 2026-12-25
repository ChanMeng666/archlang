/**
 * How `validate` words a `keep`'s result.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import type { Span } from "./diagnostics.js";
import { type KeepResult, type KeepValidateRow, mmNumber } from "./keep.js";

/** A result as `validate --json` lists it. */
export function keepValidateRow(r: KeepResult): KeepValidateRow {
  const span: Span | undefined = r.node.span;
  return {
    keep: r.keep,
    grade: r.grade,
    ...(r.level !== undefined ? { level: r.level } : {}),
    holds: r.holds,
    residual_mm: mmNumber(r.h),
    ...(r.at ? { at: r.at } : {}),
    ...(r.measuredH !== undefined ? { measured_mm: mmNumber(r.measuredH) } : {}),
    ...(span ? { span: [span.start, span.end] as [number, number] } : {}),
  };
}
