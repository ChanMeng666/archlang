/**
 * `astToJson` — a faithful, span-bearing projection of a parsed AST for `arch ast --json`, with no
 * expansion (moved verbatim from `src/plan-json.ts`, which re-exports every name it exported).
 *
 * Invariant: it does not round-trip through `planFromJson`. It charges nothing to the step meter.
 */

import type { PlanNode } from "../ast.js";

/**
 * Project a parsed {@link PlanNode} to a plain, JSON-serializable tree, preserving
 * source spans and leaving scripting nodes (`let`/`for`/`if`/`while`/instances/
 * `set`/`strip`/components/imports) as their node kind — nothing is expanded. This
 * is for `arch ast --json` (inspection); it does **not** round-trip through
 * {@link planFromJson}, which only accepts fully-elaborated geometry.
 */
export function astToJson(ast: PlanNode): object {
  return {
    kind: "plan",
    name: ast.name,
    units: ast.units,
    grid: ast.grid,
    ...(ast.paper ? { paper: ast.paper } : {}),
    ...(ast.scale !== undefined ? { scale: ast.scale } : {}),
    north: ast.north,
    ...(ast.site ? { site: ast.site } : {}),
    ...(ast.siteWithoutStreet ? { siteWithoutStreet: ast.siteWithoutStreet } : {}),
    ...(ast.autoDims !== undefined ? { autoDims: ast.autoDims } : {}),
    ...(ast.accTitle !== undefined ? { accTitle: ast.accTitle } : {}),
    ...(ast.accDescr !== undefined ? { accDescr: ast.accDescr } : {}),
    ...(ast.title ? { title: ast.title } : {}),
    // Only written settings and their spans. The parser also supplies a headerSpan
    // for the plan name itself, even when the author wrote no settings.
    ...(ast.paperSpan !== undefined ? { paperSpan: ast.paperSpan } : {}),
    ...(ast.scaleSpan !== undefined ? { scaleSpan: ast.scaleSpan } : {}),
    ...(ast.height !== undefined ? { height: ast.height } : {}),
    ...(ast.heightSpan !== undefined ? { heightSpan: ast.heightSpan } : {}),
    ...(ast.clear !== undefined ? { clear: ast.clear } : {}),
    ...(ast.clearSpan !== undefined ? { clearSpan: ast.clearSpan } : {}),
    ...(ast.northSpan !== undefined ? { northSpan: ast.northSpan } : {}),
    ...(ast.hide !== undefined ? { hide: ast.hide } : {}),
    ...(ast.datum !== undefined ? { datum: ast.datum } : {}),
    ...(ast.axes !== undefined ? { axes: ast.axes } : {}),
    ...(ast.schedule !== undefined ? { schedule: ast.schedule } : {}),
    ...(ast.scheduleNet !== undefined ? { scheduleNet: ast.scheduleNet } : {}),
    ...(ast.openingSchedule !== undefined ? { openingSchedule: ast.openingSchedule } : {}),
    ...(ast.openingScheduleSizes !== undefined ? { openingScheduleSizes: ast.openingScheduleSizes } : {}),
    ...(ast.outdoorSchedule !== undefined ? { outdoorSchedule: ast.outdoorSchedule } : {}),
    ...(ast.fixtureSchedule !== undefined ? { fixtureSchedule: ast.fixtureSchedule } : {}),
    ...(ast.legend !== undefined ? { legend: ast.legend } : {}),
    ...(ast.legendAll !== undefined ? { legendAll: ast.legendAll } : {}),
    ...(ast.showRoutes !== undefined ? { showRoutes: ast.showRoutes } : {}),
    ...(ast.notes !== undefined ? { notes: ast.notes } : {}),
    ...(ast.sheetText !== undefined ? { sheetText: ast.sheetText } : {}),
    ...(ast.theme !== undefined ? { theme: ast.theme } : {}),
    ...(ast.lineWeightSpan !== undefined ? { lineWeightSpan: ast.lineWeightSpan } : {}),
    ...(ast.themeBase !== undefined ? { themeBase: ast.themeBase } : {}),
    ...(ast.themeBaseSpan !== undefined ? { themeBaseSpan: ast.themeBaseSpan } : {}),
    ...(ast.themeFrom !== undefined ? { themeFrom: ast.themeFrom } : {}),
    ...(ast.styles !== undefined ? { styles: ast.styles } : {}),
    components: [...ast.components.values()].map((c) => ({
      kind: "component",
      name: c.name,
      params: c.params,
      body: c.body,
      ...(c.span ? { span: c.span } : {}),
    })),
    imports: ast.imports,
    body: ast.body,
    ...(ast.bodyStart !== undefined ? { bodyStart: ast.bodyStart } : {}),
  };
}
