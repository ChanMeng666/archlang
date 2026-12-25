/**
 * A keep's result as the rows of `validate --json` (`src/keep-validate.ts`), `impact` and (through `src/keep-summary.ts`)
 * `describe()`: the numbers a row prints and what a site keep adds to it (ADR 0038).
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import type { KeepResult, KeepSummary } from "./keep.js";
import { mmNumber } from "./keep-mm.js";
import { fmtMillionths } from "./num-format-ratio.js";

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
