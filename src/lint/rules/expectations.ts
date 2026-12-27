/**
 * ADR 0041. Resolution prepaid one declaration and possible miss per expansion. Only
 * dimensions pool these declarations, on exactly the keys the emitting rules use.
 * All match state belongs to this invocation, including for a memoised resolution.
 * Before each extra ruleset, charge the step meter one step per storey and resolved
 * element. A probe also uses the same plan and rule budgets as an explicit run.
 */
import { noteAnalysisSteps } from "../../analysis-steps.js";
import { chargeSteps } from "../../expr.js";
import { meterStorey } from "../storey-steps.js";
import { ownerOfSpan } from "../../diagnostic-owner.js";
import type { Diagnostic } from "../../diagnostics.js";
import type { ResolvedLevel, ResolvedPlan, RDim } from "../../ir.js";
import { type ExpectedWarning, expectedWarnings } from "../../ir/side-tables.js";
import { ONCE_PER_PLACEMENT_CODES, reportKey } from "./dims.js";
import { LINT_PROFILE_NAMES } from "../ruleset.js";

import type { LintRule } from "../context.js";

// A plan-wide postcondition. No single storey can report a miss before the other
// storeys and profiles have spoken (checkExpectations below).
export const expectUnfulfilled: LintRule = {
  name: "expect-unfulfilled",
  family: "annotation",
  layer: "drafting",
  category: "correctness",
  stage: "drafting",
  codes: ["W_EXPECT_UNFULFILLED"],
  check: () => [],
};

interface Unit extends ExpectedWarning {
  level?: number;
  ordinal: number;
  matched: boolean;
  last?: Diagnostic[];
}

/** The rules' primary id, unique after expansion on its own storey. A stair passing
 * through a floor is owned by the flight on the storey it climbs from. */
export function checkExpectations(
  ir: ResolvedPlan,
  levels: readonly ResolvedLevel[],
  reports: ReadonlyMap<string | undefined, Diagnostic[]>,
  probe: (profile: string | undefined) => Diagnostic[],
): void {
  if (!levels.length ? !expectedWarnings.has(ir) : !levels.some((l) => expectedWarnings.has(l.ir))) return;

  const units: Unit[] = [];
  const owners = new Map<number | undefined, Map<string, Unit>>();
  let size = 0;
  for (const storey of levels.length ? levels : [{ ir, level: undefined }]) {
    const { level } = storey;
    size += storey.ir.elements.length + 1;
    const declarations = expectedWarnings.get(storey.ir);
    if (!declarations) continue;
    const byId = new Map<string, Unit>();
    const groups = new Map<string, Unit>();
    owners.set(level, byId);
    for (const declaration of declarations) {
      const { element, prefix } = declaration;
      const key =
        element.kind === "dim" && ONCE_PER_PLACEMENT_CODES.has(prefix.code) ? reportKey(element as RDim) : undefined;
      let unit = key === undefined ? undefined : groups.get(key);
      if (!unit) {
        unit = { ...declaration, level, ordinal: units.length + 1, matched: false };
        units.push(unit);
        if (key !== undefined) groups.set(key, unit);
      }
      byId.set(element.id, unit);
    }
  }

  let remaining = units.length;
  const visit = (findings: Diagnostic[], mark: boolean): void => {
    noteAnalysisSteps(findings.length);
    for (const d of findings) {
      if (d.severity !== "warning") continue;
      const owner = ownerOfSpan(d.span);
      if (!owner?.id || owner.floor) continue;
      const u = owners.get(owner.level ?? d.level)?.get(owner.id);
      if (!u || u.element._file !== d.file || u.prefix.code !== d.code || u.last === findings) continue;
      if (!u.matched) remaining--;
      u.matched = true;
      if (mark) {
        u.last = findings;
        d.expectation = { span: { ...u.prefix.span } };
      }
    }
  };
  for (const report of reports.values()) visit(report, true);
  let spent = 0;
  for (const profile of [undefined, ...LINT_PROFILE_NAMES]) {
    if (!remaining) return;
    if (reports.has(profile)) continue;
    // Pay for dispatch across the resolved plan before opening this pass. Geometric
    // work runs under the same storey, plan and per-rule caps as the reported run.
    const reservation = meterStorey(undefined, spent, () => chargeSteps(size));
    if (reservation.stop) {
      for (const report of reports.values())
        report.push({
          severity: "error",
          code: "E_STEP_LIMIT",
          message: "Checking expected warnings across built-in rulesets exceeded the analysis step budget.",
        });
      return;
    }
    spent += reservation.spent;
    visit(probe(profile), false);
  }
  if (!remaining) return;
  for (const { element, prefix, matched, level, ordinal } of units) {
    if (matched) continue;
    // One prepaid diagnostic, even when both lint and taste asked for profiles.
    const diagnostic: Diagnostic = {
      severity: "warning",
      code: "W_EXPECT_UNFULFILLED",
      span: { ...prefix.span },
      ...(element._file !== undefined ? { file: element._file } : {}),
      ...(level !== undefined ? { level } : {}),
      ...(element._instance !== undefined ? { instance: element._instance } : {}),
      message: `Expected ${prefix.code} on ${element.kind} (expectation ${ordinal}), but no built-in ruleset reported it.`,
    };
    for (const report of reports.values()) report.push(diagnostic);
  }
}
