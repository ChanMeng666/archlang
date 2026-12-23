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
/** The coverage of two plans without `level` blocks, both resolved: all of it compared. */
export const WHOLE_PLAN: ImpactCoverage = {
  storeys: { before: [null], after: [null] },
  elements: whole,
  roofs: whole,
  totals: whole,
  diagnostics: whole,
  keeps: whole,
  id_deltas: whole,
};
