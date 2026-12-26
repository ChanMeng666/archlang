/**
 * How `validate` words a `keep`'s result.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import type { KeepGrade } from "./ast.js";
import type { Span } from "./diagnostics.js";
import type { KeepAt, KeepResult, KeepSummary } from "./keep.js";
import { mmNumber } from "./keep-mm.js";
import { siteRowOf } from "./keep-rows.js";

/** One `validate --json` `keeps` row (PS4.3 design §3.3). */
export interface KeepValidateRow
  extends Pick<
    KeepSummary,
    | "unit"
    | "unknown"
    | "omitted"
    | "open_walls"
    | "courts_left_out"
    | "unread_rings"
    | "outside_lot"
    | "sides"
    | "measured"
    | "limit"
    | "residual"
  > {
  keep: string;
  grade: KeepGrade;
  level?: number;
  /** The `place`d instance it was checked in, when a component's body wrote it. */
  instance?: string;
  holds: boolean;
  residual_mm: number;
  at?: KeepAt;
  measured_mm?: number;
  span?: [number, number];
  /** The file `span` is measured in, when that is not the source being checked (an `import`). */
  file?: string;
}

/** A result as `validate --json` lists it. */
export function keepValidateRow(r: KeepResult): KeepValidateRow {
  const span: Span | undefined = r.node.span;
  return {
    keep: r.keep,
    grade: r.grade,
    ...(r.level !== undefined ? { level: r.level } : {}),
    ...(r.instance !== undefined ? { instance: r.instance } : {}),
    holds: r.holds,
    residual_mm: r.ratio ? 0 : mmNumber(r.h),
    ...(r.at ? { at: r.at } : {}),
    ...(r.measuredH !== undefined ? { measured_mm: mmNumber(r.measuredH) } : {}),
    ...siteRowOf(r),
    ...(span ? { span: [span.start, span.end] as [number, number] } : {}),
    ...(r.file !== undefined ? { file: r.file } : {}),
  };
}
