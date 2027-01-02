/**
 * ADR 0041. Resolution prepaid one declaration and possible miss per expansion. Only
 * dimensions pool these declarations, on exactly the keys the emitting rules use.
 * All match state belongs to this invocation, including for a memoised resolution.
 * Silent profiles share MAX_EVAL_STEPS. Before each pass the step meter charges
 * two reads per storey and element for setup, plus one per selected rule. The
 * rules draw their metered geometry and navigation cells from the same allowance.
 */
import { expectationTargetHint } from "../../expectation-hint.js";
import { MAX_EXPECTATIONS } from "../../expectation-prefixes.js";
import { echoLabel, echoName } from "../../element-name.js";
import type { SkipNote } from "../coverage.js";
import type { PlanSteps } from "../plan-steps.js";
import { noteAnalysisSteps } from "../../analysis-steps.js";
import { chargeSteps, MAX_EVAL_STEPS } from "../../expr.js";
import { meterStorey } from "../storey-steps.js";
import { ownerOfSpan } from "../../diagnostic-owner.js";
import type { Diagnostic } from "../../diagnostics.js";
import type { ResolvedLevel, ResolvedPlan, RDim } from "../../ir.js";
import { type ExpectedWarning, expectedWarnings } from "../../ir/side-tables.js";
import { ONCE_PER_PLACEMENT_CODES } from "./dims.js";
import { reportKey } from "../../analyze/dim-reports.js";
import { LINT_PROFILE_NAMES } from "../ruleset.js";

import type { LintContext, LintRule } from "../context.js";

export type RoomNames = Map<number | undefined, LintContext["nameOf"]>;

/** Use the same reader-facing names as the rules. The prefix span locates
 * the declaration, so naming a miss needs no further geometry searches. */
function targetName(element: ExpectedWarning["element"], nameOf: LintContext["nameOf"]): string {
  switch (element.kind) {
    case "room":
      return nameOf(element, "room");
    case "furniture": {
      const label = echoLabel(element);
      return label ? `furniture "${label}"` : `the ${echoName(element.category)}`;
    }
    case "outdoor": {
      const label = echoLabel(element);
      return label ? `${element.surface} "${label}"` : `the ${element.surface}`;
    }
    case "dim":
      return "the dimension";
    case "wall":
      return `the ${echoName(element.category)} wall`;
    default:
      return `the ${element.kind}`;
  }
}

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

// These checks (including their helpers) do not read ctx.rules. Built-in
// profiles also share the tolerance used to prepare the storey. Keep new
// codes on the probing path until their dependencies have been audited.
const PROFILE_INDEPENDENT = new Set([
  "W_FIXTURE_WRONG_ROOM",
  "W_ALIAS_MATCH",
  "W_DIM_INSIDE",
  "W_STAIR_UNMATCHED",
  "W_DIM_OVERLAP",
  "W_OUTDOOR_OVERLAPS_ROOM",
  "W_BALCONY_NO_DOOR",
  "W_FOOTPRINT_TRANSPOSED",
  "W_SHAFT_FOOTPRINT_MISMATCH",
  "W_FURNITURE_ON_VOID",
  "W_DIM_THICKNESS_UNPLACED",
  "W_EXTERIOR_DOOR_ONTO_ROOF",
  "W_SEAT_FACING_WALL",
  "W_WALL_OUTSIDE_SHELL",
  "W_OPENING_LONGER_THAN_WALL",
  "W_STAIR_DIR_MISMATCH",
]);

interface Unit extends ExpectedWarning {
  level?: number;
  matched: boolean;
  last?: Diagnostic[];
  primary?: string;
}

function pairHint(primary: string, code: string, there: readonly Unit[] = []): string {
  const owner = `Only "${echoName(primary)}" receives this pair's warning.`;
  const codes = there.map((u) => u.prefix.code);
  if (codes.includes(code))
    return `${owner} It already ${codes.length > 1 ? `expects ${code}` : "has an expect prefix"}.`;
  if (codes.length >= MAX_EXPECTATIONS)
    return `${owner} It already expects ${codes.join(", ")}, the most one element takes. Choose which warnings to expect there.`;
  if (codes.length) return `${owner} It already expects ${codes.join(", ")}. Put this prefix there too.`;
  return `Put the prefix on "${echoName(primary)}", the element that receives this pair's warning.`;
}

/** The rules' primary id, unique after expansion on its own storey. A flight passing
 * through a floor is owned by the flight on the storey it climbs from. */
export function checkExpectations(
  ir: ResolvedPlan,
  levels: readonly ResolvedLevel[],
  reports: ReadonlyMap<string | undefined, Diagnostic[]>,
  rules: readonly LintRule[],
  notes: readonly SkipNote[],
  roomNames: RoomNames,
  includeReason: boolean,
  skipped: ReadonlySet<string>,
  probe: (
    profile: string | undefined,
    checksFor: (level?: number) => readonly LintRule[],
    budget: PlanSteps,
  ) => Diagnostic[],
): string[] | undefined {
  if (!levels.length ? !expectedWarnings.has(ir) : !levels.some((l) => expectedWarnings.has(l.ir))) return;

  const units: Unit[] = [];
  const pending = new Map<string, Map<number | undefined, number>>();
  // An element's units, one for each of its prefixes.
  const owners = new Map<number | undefined, Map<string, Unit[]>>();
  let size = 0;
  for (const storey of levels.length ? levels : [{ ir, level: undefined }]) {
    const { level } = storey;
    size += storey.ir.elements.length + 1;
    const declarations = expectedWarnings.get(storey.ir);
    if (!declarations) continue;
    const byId = new Map<string, Unit[]>();
    const groups = new Map<string, Unit>();
    owners.set(level, byId);
    for (const declaration of declarations) {
      const { element, prefix } = declaration;
      const key =
        element.kind === "dim" && ONCE_PER_PLACEMENT_CODES.has(prefix.code)
          ? `${prefix.code} ${reportKey(element as RDim)}`
          : undefined;
      let unit = key === undefined ? undefined : groups.get(key);
      if (!unit) {
        // The caller left a skipped code out, so nothing here says whether its author was right: it is
        // settled from the start, since a probe for another code of the same rule can still find it.
        const settled = skipped.has(prefix.code);
        unit = { ...declaration, level, matched: settled };
        if (!settled) {
          units.push(unit);
          const floors = pending.get(prefix.code) ?? new Map<number | undefined, number>();
          floors.set(level, (floors.get(level) ?? 0) + 1);
          pending.set(prefix.code, floors);
        }
        if (key !== undefined) groups.set(key, unit);
      }
      const own = byId.get(element.id);
      if (own) own.push(unit);
      else byId.set(element.id, [unit]);
    }
  }

  const visit = (findings: Diagnostic[], mark: boolean): void => {
    noteAnalysisSteps(findings.length);
    for (const d of findings) {
      if (d.severity !== "warning") continue;
      const owner = ownerOfSpan(d.span);
      if (!owner?.id || owner.floor) continue;
      const byId = owners.get(owner.level ?? d.level);
      if (owner.pairedWith !== undefined) {
        const partner = byId?.get(owner.pairedWith)?.find((u) => u.prefix.code === d.code);
        if (partner) partner.primary ??= owner.id;
      }
      const u = byId?.get(owner.id)?.find((u) => u.prefix.code === d.code);
      if (!u || u.element._file !== d.file || u.last === findings) continue;
      if (!u.matched) {
        u.matched = true;
        const floors = pending.get(u.prefix.code)!;
        const left = floors.get(u.level)! - 1;
        if (left) floors.set(u.level, left);
        else floors.delete(u.level);
        if (!floors.size) pending.delete(u.prefix.code);
      }
      if (mark) {
        u.last = findings;
        d.expectation = { span: { ...u.prefix.span } };
        if (includeReason) d.expectation.reason = echoName(u.prefix.reason);
      }
    }
  };
  for (const report of reports.values()) visit(report, true);
  if (skipped.has("W_EXPECT_UNFULFILLED")) return;
  // A caller override may have changed even the storey tolerance. Require
  // one complete built-in check before reusing a profile-independent result.
  let covered = reports.has(undefined) || LINT_PROFILE_NAMES.some((name) => reports.has(name));
  const needed = (code: string) => pending.has(code) && (!covered || !PROFILE_INDEPENDENT.has(code));
  const budget = { left: MAX_EVAL_STEPS };
  for (const profile of [undefined, ...LINT_PROFILE_NAMES]) {
    if (!pending.size) return;
    if (reports.has(profile)) continue;
    const checks = rules.filter((rule) => rule.codes.some(needed));
    if (!checks.length) break;
    // Prepay the building and context reads and a visit per element and selected
    // rule. The rules' own step meters draw from the very same remaining total.
    const reservation = meterStorey(budget, 0, () => chargeSteps(size * (2 + checks.length)));
    if (reservation.stop) {
      // Preserve conclusions already reached for independent checks.
      for (const [code, floors] of pending) if (needed(code)) floors.clear();
      break;
    }
    // Only a passing flight can be reported on a different floor from its owner.
    const checksFor = (level?: number) =>
      checks.filter((rule) =>
        rule.codes.some((code) => (code === "W_STAIR_NO_VOID" ? pending.has(code) : pending.get(code)?.has(level))),
      );
    visit(probe(profile, checksFor, budget), false);
    covered = true;
  }
  if (!pending.size) return;

  // An unfinished check is not a negative answer. Keep ordinary applicability
  // skips (e.g. a stair on a single storey) distinct from a spent work budget.
  const incomplete = new Set<string>();
  for (const n of notes) {
    if (!n.reason.endsWith("-budget") || n.reason === "hint-budget") continue;
    const codes = n.codes ?? rules.find((rule) => rule.name === n.rule)?.codes ?? [];
    for (const code of codes) {
      const floors = pending.get(code);
      if (!floors) continue;
      // Only the floors still in this index were fully checked for this code.
      if (code === "W_STAIR_NO_VOID") floors.clear();
      else floors.delete(n.level);
    }
  }
  for (const { element, prefix, matched, level, primary } of units) {
    if (matched) continue;
    if (!pending.get(prefix.code)?.has(level)) {
      incomplete.add(prefix.code);
      continue;
    }
    // One prepaid diagnostic, even when both lint and taste asked for profiles.
    const diagnostic: Diagnostic = {
      severity: "warning",
      code: "W_EXPECT_UNFULFILLED",
      span: { ...prefix.span },
      ...(element._file !== undefined ? { file: element._file } : {}),
      ...(level !== undefined ? { level } : {}),
      ...(element._instance !== undefined ? { instance: element._instance } : {}),
      message: `No built-in ruleset reported ${prefix.code} on ${targetName(element, roomNames.get(level)!)}.`,
      hints: [
        expectationTargetHint(prefix.code) +
          (primary !== undefined
            ? ` ${pairHint(primary, prefix.code, owners.get(level)?.get(primary))}`
            : " Remove stale prefixes."),
      ],
    };
    for (const report of reports.values()) report.push(diagnostic);
  }
  if (incomplete.size) return [...incomplete];
}
