/**
 * Storey datum advice and the diagnostic filter shared by compile and analysis.
 * These apply even without a survey. The triangle checks and ground readings load with
 * the site reader in the playground (RM9.662). The step meter pays for the
 * datum warning before it is built.
 */
import type { SiteDatum, SiteTerrain } from "./ast.js";
import type { Diagnostic } from "./diagnostics.js";
import { chargeSteps, DIAGNOSTIC_STEPS } from "./expr.js";
import { fmt0 } from "./num-format.js";

/**
 * The parse, import and resolve diagnostics of a compile or an analysis, less `W_TERRAIN_MISSES_PLAN`
 * when they hold any error (RM9.112): the resolver already withholds it on a resolve error, but cannot
 * see a parse or import error, which may have dropped the very wall that stands on the terrain. An
 * error only `compile()` adds afterwards, from its options and budgets (a pen, the drawing budget), is
 * not read, so `compile()` and `resolvePlan()` agree. The list itself when there is nothing to drop; otherwise a copy in the same order. Linear in the list, which the
 * stages that built it already bounded.
 */
export function withoutTerrainMissOnError(ds: Diagnostic[]): Diagnostic[] {
  if (!ds.some((d) => d.code === "W_TERRAIN_MISSES_PLAN") || !ds.some((d) => d.severity === "error")) return ds;
  return ds.filter((d) => d.code !== "W_TERRAIN_MISSES_PLAN");
}

/**
 * The least storey at or above level 0, where the plan has a storey below it: the floor most heights are taken from,
 * and the one `datum level` has to name to be measured from. Undefined where there is no such pair.
 */
export function storeyOverBasement(levels: readonly number[]): number | undefined {
  let basement = false;
  let ground: number | undefined;
  for (const l of levels) {
    if (l < 0) basement = true;
    else if (ground === undefined || l < ground) ground = l;
  }
  return basement ? ground : undefined;
}

/**
 * `W_DATUM_LOWEST_STOREY` (RM9.125): a plan whose `site` writes a `terrain` or a
 * `datum <mm>`, or whose surfaces have `steps` and whose `site` writes a `ground <mm>`, which are measured from ±0, has a storey below level 0 but writes no `datum level`,
 * so ±0 is that lowest storey's floor, not the ground floor's: heights an author took from the ground
 * floor are then silently a storey or more off. Spanned on the `terrain` keyword, else the `datum`'s, else the `ground`'s;
 * the hint names the least storey at or above level 0. Nothing on a plan that writes `datum level`,
 * has no storey below 0, has no storey at or above it (every storey is below ground, so writing
 * `datum level` could only name one of them and the hint would change nothing), or has none of the three.
 * A `ground` with no `steps` measured against it is only echoed by `describe()`, and is not reported.
 * Constant work over the storeys' numbers, charged as a report is, before it is built.
 */
export function datumLowestStorey(
  site: { terrain?: SiteTerrain; datum?: SiteDatum; groundSpan?: Diagnostic["span"] } | undefined,
  levels: readonly number[],
  datumLevel: unknown,
  steps: boolean,
): Diagnostic | undefined {
  if (datumLevel !== undefined || !site || levels.length === 0) return undefined;
  const keyword = site.terrain
    ? { at: site.terrain.span.start, word: "terrain" }
    : site.datum
      ? { at: site.datum.span.start, word: "datum" }
      : steps && site.groundSpan
        ? { at: site.groundSpan.start, word: "ground" }
        : undefined;
  const ground = storeyOverBasement(levels);
  if (!keyword || ground === undefined) return undefined;
  const lowest = levels.reduce((a, b) => Math.min(a, b));
  chargeSteps(DIAGNOSTIC_STEPS);
  const what = site.terrain ? "this `terrain`'s heights are" : `this \`${keyword.word}\` is`;
  const from = ground === 0 ? "the ground floor" : `level ${fmt0(ground)}'s floor`;
  return {
    severity: "warning",
    code: "W_DATUM_LOWEST_STOREY",
    message: `With no \`datum level\`, ±0 is the floor of the lowest storey, level ${fmt0(lowest)}: ${what} measured from it`,
    span: { start: keyword.at, end: keyword.at + keyword.word.length },
    hints: [`Write \`datum level ${fmt0(ground)}\` to measure from ${from} instead`],
  };
}
