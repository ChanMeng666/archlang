/**
 * An `impact` report less RM9.381's additive coverage, as it was before: the key `coverage`, and the
 * summary's `Storeys compared:` head with its indented lines. Every other key and line is kept, in
 * order, so a digest taken before the card still measures the rest of the report.
 */
import { COVERAGE_HEAD, type ImpactCoverage, type ImpactCoveragePart } from "../../src/impact-coverage.js";

export function withoutCoverage<T extends { summary?: string[] }>(report: T): T {
  if (!("coverage" in report)) return report;
  const { coverage: _coverage, ...rest } = report;
  const summary = [...(report.summary ?? [])];
  const at = summary.indexOf(COVERAGE_HEAD);
  if (at >= 0) {
    let end = at + 1;
    while (summary[end]?.startsWith("  ")) end++;
    summary.splice(at, end - at);
  }
  return { ...rest, summary } as unknown as T;
}

const whole: ImpactCoveragePart = { status: "compared", before: [null], after: [null] };
/** What `elements` never reads of a wall, and `roofs` of a roof or roof window above a common lowest storey. */
export const ELEMENTS_NOT_READ = [
  "wall.category",
  "wall.demolished",
  "wall.height",
  "wall.load_bearing",
  "wall.material",
  "wall.retaining",
  "wall.status",
  "wall.within_tolerance",
  "level.height",
  "level.clear",
  "level.slab",
];
export const ROOFS_NOT_READ = [
  "roof.ceiling",
  "roof.demolished",
  "roof.edges",
  "roof.overhang",
  "roof.status",
  "roof.within_tolerance",
];
/** The coverage of two plans without `level` blocks, both resolved: all of it compared. */
export const WHOLE_PLAN: ImpactCoverage = {
  storeys: { before: [null], after: [null] },
  elements: { ...whole, not_read: ELEMENTS_NOT_READ },
  roofs: { ...whole, not_read: ["roof.demolished_one_side"] },
  totals: whole,
  diagnostics: whole,
  keeps: whole,
  id_deltas: whole,
};
