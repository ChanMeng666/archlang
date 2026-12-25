/**
 * A keep's result as the rows of `validate --json`, `impact` and (through `src/keep-summary.ts`)
 * `describe()`: the numbers a row prints and what a site keep adds to it (ADR 0038).
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import type { KeepGrade } from "./ast.js";
import type { Span } from "./diagnostics.js";
import { type KeepAt, type KeepResult, type KeepSummary, mmNumber } from "./keep.js";
import { fmtMillionths } from "./num-format.js";

/** A result's residual as a JSON number: mm, or for a ratio (`site coverage`, `site far`) the
 *  ratio's own `limit − measured`. */
export const keepResidualNumber = (r: KeepResult): number => (r.ratio ? ratioNumber(r.h) : mmNumber(r.h));

/** A count of 0.000001 as the JSON number of its exact decimal. */
export const ratioNumber = (q: number): number => Number(fmtMillionths(q));

/**
 * What a row of a keep that reads the lot adds (ADR 0038): `unknown` (why it could not be checked in
 * full), `omitted` (the storeys left out), a setback's `sides`, and for a ratio `measured`, `limit`
 * and `residual` (`limit − measured`; coverage as a fraction of 1) with `unit: "ratio"`, its `residual_mm` being 0.
 */
export function siteRowOf(
  r: KeepResult,
): Pick<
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
  return {
    ...(r.ratio ? { unit: "ratio" as const } : {}),
    ...(r.unknown ? { unknown: r.unknown } : {}),
    ...(r.omitted ? { omitted: r.omitted } : {}),
    ...(r.open ? { open_walls: r.open } : {}),
    ...(r.courts ? { courts_left_out: r.courts } : {}),
    ...(r.unread ? { unread_rings: r.unread } : {}),
    ...(r.outsideLot ? { outside_lot: true as const } : {}),
    ...(r.sides
      ? {
          sides: r.sides.map((s) => ({
            side: s.side,
            required_mm: mmNumber(s.requiredH),
            ...(s.measuredH !== undefined ? { measured_mm: mmNumber(s.measuredH) } : {}),
            ...(s.h !== undefined ? { residual_mm: mmNumber(s.h) } : {}),
            edges: s.edges,
          })),
        }
      : {}),
    ...(r.ratio
      ? {
          ...(r.ratio.measured !== undefined ? { measured: ratioNumber(r.ratio.measured) } : {}),
          limit: ratioNumber(r.ratio.limit),
          ...(r.ratio.residual !== undefined ? { residual: ratioNumber(r.ratio.residual) } : {}),
        }
      : {}),
  };
}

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
  holds: boolean;
  residual_mm: number;
  at?: KeepAt;
  measured_mm?: number;
  span?: [number, number];
}

/** A result as `validate --json` lists it. */
export function keepValidateRow(r: KeepResult): KeepValidateRow {
  const span: Span | undefined = r.node.span;
  return {
    keep: r.keep,
    grade: r.grade,
    ...(r.level !== undefined ? { level: r.level } : {}),
    holds: r.holds,
    residual_mm: r.ratio ? 0 : mmNumber(r.h),
    ...(r.at ? { at: r.at } : {}),
    ...(r.measuredH !== undefined ? { measured_mm: mmNumber(r.measuredH) } : {}),
    ...siteRowOf(r),
    ...(span ? { span: [span.start, span.end] as [number, number] } : {}),
  };
}
