/**
 * `taste(source, { profile?, world? })` — the taste layer (ADR 0032, plan-soundness PS5.1).
 *
 * A separate, sourced score in [0, 1] of how well a plan meets profile- and culture-dependent
 * quality criteria (privacy gradient, daylight, a common room at the heart). It is ADVICE: it
 * never gates, never sets an exit code, and neither `lint()` nor `describe()` ever reads it (an
 * import-graph law, `test/taste-invisible.test.ts`). Only plain defects are lint rules (D2).
 *
 * - **Coverage first.** A criterion that cannot judge says so (`assessable: false`, a reason)
 *   and is excluded, never counted as a pass; `coverage.weight` says how much was judged.
 * - **The validity cap.** The total is capped at 0.5 while default-ruleset `lint()` reports a
 *   warning from a VALIDITY-layer rule (`LintRule.layer`, read through
 *   `lintWithCoverage().layers`). Drafting-layer warnings (the annotation family) are listed in
 *   `validity.drafting` and never cap; compile-channel warnings never cap.
 * - **Exact.** Scores are integer permyriads decided in `BigInt` (`./arith.ts`) and printed by
 *   `fmtPermyriad`; the JSON numbers are the parse of those strings.
 * - **Bounded by counts.** One {@link TASTE_BUDGET} per call, charged before each criterion's
 *   work at its declared cost; a criterion that would exceed it is `taste-budget`, never a hang.
 *
 * Pure, sync, deterministic: it reads `describe()`, `lintWithCoverage()` and the resolved IR
 * through the shared parse/resolve memos and mutates none of them.
 *
 * The score reads `describe()`, `lintWithCoverage()` and the IR, and is never read by them; scores
 * are integer permyriads, and the validity cap reads each rule's `layer`.
 */

import { closedGroundNote } from "../../site-shared/closed-ground-note.js";
import { resolvePlan } from "../resolve-full.js";
import { DEFAULT_TOL } from "../analyze.js";
import { buildingGround } from "../analyze/storey-walk.js";
import { meteredBuildingLight } from "../analyze/storey-light.js";
import type { SceneSummary } from "../describe.js";
import { describe } from "../describe-full.js";
import type { ResolvedLevel, ResolvedPlan } from "../ir.js";
import type { Diagnostic } from "../diagnostics.js";
import { LINT_PROFILES, lintWithProfiles, type LintCoverage } from "../lint.js";
import { type SkippedCheck, skippedChecks } from "../lint/coverage.js";
import { fmtPermyriad } from "../num-format-exact.js";
import type { World } from "../world.js";
import { adviceOf } from "./advice.js";
import { meanPermyriad, ONE } from "./arith.js";
import { type CriterionResult, TASTE_CRITERIA, notJudged, type TasteStorey } from "./criteria.js";
import { TASTE_PROFILE_NAMES, TASTE_PROFILE_SOURCES, TASTE_PROFILES } from "./profiles.js";
import {
  TASTE_SUBSCORES,
  type TasteAdvisory,
  type TasteCriterion,
  type TasteReport,
  type TasteSkip,
  type TasteSubscore,
} from "./report.js";
import { pushAll } from "../many.js";

export type {
  TasteAdvisory,
  TasteCriterion,
  TasteEvidence,
  TasteReport,
  TasteSkip,
  TasteSkipReason,
  TasteSubscore,
  TasteVerified,
} from "./report.js";
export { TASTE_SUBSCORES } from "./report.js";
export { TASTE_ADVICE, type TasteAdviceRow } from "./advice.js";

export { TASTE_PROFILES, TASTE_PROFILE_NAMES } from "./profiles.js";

/**
 * The counted budget of one `taste()` call, in work units: each criterion declares a cost that
 * bounds the loop steps its judge counts (R3 about rooms + P·B pairs, R6 about rooms, elements,
 * furniture and room rings for pieces without a named room, R7 about elements +
 * windows + rooms + the glazed doors and roof windows that light one, R11 about rooms and
 * the access edges checked for each kitchen, R12 about room and glazing
 * entries plus nearby ring reads for window contacts, normals and both face paths, R14 about
 * V·(V + 2E) on the access graph, R9/R18 about Σ V log V over the room rings, R15 about V + E + B²,
 * R16 about D·V, R17 about L log L, R20 about V + E per storey
 * and the wet-room pairs of neighbouring storeys, R38 about V + E per storey (+ X and the balcony
 * probes where its candidate path is asked), R39 about V + E + B on the storey of bedrooms and the
 * targets of its keeps; `src/taste/criteria.ts`),
 * and the cost is charged before the judge runs. Set by measurement: the largest charge over the
 * examples, the defect corpus and the taste corpus was 6,163 units with the eleven criteria of
 * PS5.1 (`examples/terrace-row.arch`; it was 1,559 with PS5.1a's three), and the budget,
 * 6,500,000, 1,054 times that (at least 1,000 times, as the step budget was). With R20 it is 6,204
 * (`examples/hillside-villa.arch`; re-measured by `test/taste-budget.test.ts`, which also holds
 * every judge's counted work at or under its cost), 1,047 times under the same budget; with R38 it
 * is 6,319 (`hillside-villa` again), 1,028 times under the same budget; with the CV11 examples edit
 * (counters beside the hobs) it is 6,345 (`examples/terrace-row.arch`), 1,024 times under it; with R39
 * it is 6,486 (`terrace-row` again), 1,002 times under it. A
 * storey at the 5,000-element cap (`MAX_ELEMENTS`) exceeds it on the all-pairs criteria (R14,
 * R15): they then report `taste-budget` instead of running.
 */
export const TASTE_BUDGET = 6_500_000;

export interface TasteOptions {
  /** A name from {@link TASTE_PROFILE_NAMES}; default `"generic"`. */
  profile?: string;
  /** How `import` resolves (the same seam as `compile()`). */
  world?: World;
}

/** A permyriad as the JSON number its exact decimal parses to. */
const num = (p: number): number => Number(fmtPermyriad(p));

/**
 * Score `source` under a taste profile. Never throws on user source: a plan that does not
 * resolve returns `ok: false` with nothing scored.
 *
 * **An unknown `profile` throws a `RangeError`** naming the available profiles
 * ({@link TASTE_PROFILE_NAMES}). `lint()` refuses one too, as the diagnostic
 * `E_UNKNOWN_PROFILE`; a taste report has no place for an error that is not the plan's. The
 * report names its profile and its thresholds come from it, so a silent fallback would report a score under a profile the caller did not ask for. The profile
 * is the caller's argument, never user source, and `arch score --taste` validates it first
 * (exit 3 with a did-you-mean). ADR 0032, Consequences.
 */
export function taste(source: string, opts: TasteOptions = {}): TasteReport {
  return tasteWithBudget(source, opts, TASTE_BUDGET);
}

function advisoryName(name?: string): string | undefined {
  return name !== undefined && Object.hasOwn(LINT_PROFILES, name) ? name : undefined;
}

/** Validate with default and optional named lint and taste profiles in one run.
 * Ranking, scoring and the strict verdict each retain their own inputs (ADR 0041). */
export function lintForValidation(
  source: string,
  opts: { world?: World; profile?: string; taste?: string } = {},
): {
  lint: Diagnostic[];
  profileLint?: Diagnostic[];
  taste?: TasteReport;
  coverage?: Pick<LintCoverage, "families">;
  /** Every rule family that did not fully run, under `profile` when one is given, as `profileLint` is;
   *  absent when no rule ran. */
  skippedChecks?: SkippedCheck[];
} {
  const { world, profile, taste } = opts;
  const reports = lintWithProfiles(source, { world }, [profile, advisoryName(taste)]);
  // Validation only needs the expectation skip. Do not repeat unrelated
  // coverage, room names or the findings of a silent profile.
  const annotations = reports.coverage?.families.find((f) => f.family === "annotation");
  const skip = annotations?.skipped?.find(
    (s) => s.reason === "plan-budget" && s.codes?.includes("W_EXPECT_UNFULFILLED"),
  );
  // The warnings reported are the profile's, so what was not checked is the profile's too.
  const checked = profile !== undefined ? reports.coverages.get(profile) : reports.coverage;
  return {
    lint: reports.diagnostics,
    ...(annotations && skip ? { coverage: { families: [{ ...annotations, skipped: [skip] }] } } : {}),
    ...(checked ? { skippedChecks: skippedChecks(checked) } : {}),
    ...(profile !== undefined ? { profileLint: reports.profiles.get(profile)! } : {}),
    ...(taste !== undefined
      ? { taste: scoreFromReports(source, { world, profile: taste }, TASTE_BUDGET, reports) }
      : {}),
  };
}

/** @internal {@link taste} under an explicit budget, so the `taste-budget` skip is testable. */
export function tasteWithBudget(source: string, opts: TasteOptions, budget: number): TasteReport {
  return scoreFromReports(source, opts, budget);
}

function scoreFromReports(
  source: string,
  opts: TasteOptions,
  budget: number,
  reports?: ReturnType<typeof lintWithProfiles>,
): TasteReport {
  const profileName = opts.profile ?? "generic";
  // By own key, as `lint()` reads its profiles: `constructor` is a property every object inherits, not a profile.
  const profile = Object.hasOwn(TASTE_PROFILES, profileName) ? TASTE_PROFILES[profileName] : undefined;
  if (!profile)
    throw new RangeError(`unknown taste profile "${profileName}" (available: ${TASTE_PROFILE_NAMES.join(", ")})`);
  const world = opts.world ? { world: opts.world } : {};

  const { ir, levels } = resolvePlan(source, world);
  if (!ir) return emptyReport(profileName);

  const summary = describe(source, world);
  const linted = reports ?? lintWithProfiles(source, world, [advisoryName(profileName)]);
  const storeys = storeysOf(summary, ir, levels);

  // The validity cap: codes, never message text; the layer comes from the rule that declares it.
  const validityCodes: string[] = [];
  const draftingCodes: string[] = [];
  let validityWarnings = 0;
  let draftingWarnings = 0;
  const selected = linted.profiles.get(profileName);
  const defaults: WarningCounts = new Map();
  for (const d of linted.diagnostics) {
    if (d.severity !== "warning" || d.code === undefined) continue;
    // One count per default warning in the existing validity pass. Index by
    // file separately so a long module path is never copied into every key.
    if (selected?.length && d.code !== "W_EXPECT_UNFULFILLED") {
      let counts = defaults.get(d.file);
      if (!counts) {
        counts = new Map();
        defaults.set(d.file, counts);
      }
      const key = warningKey(d);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    if (linted.layers[d.code] === "drafting") {
      draftingWarnings++;
      if (!draftingCodes.includes(d.code)) draftingCodes.push(d.code);
    } else {
      validityWarnings++;
      if (!validityCodes.includes(d.code)) validityCodes.push(d.code);
    }
  }
  const pass = validityWarnings === 0;

  // R3 and R14 read entrance depths on the lowest storey. R38 looks for a front door
  // across the building. Interior-only connections (R11, R15, R39) use neither assumption.
  const lowest = summary.levels?.[0];
  const depthNote = closedGroundNote(lowest ?? summary);
  const entranceNote = lowest ? closedGroundNote(summary) : depthNote;
  let left = budget;
  const skipped: TasteSkip[] = [];
  const criteria: TasteCriterion[] = [];
  const perSubscore = new Map<TasteSubscore, Array<{ p: number; w: number }>>();
  let assessableWeight = 0;
  let totalWeight = 0;
  for (const def of TASTE_CRITERIA) {
    const row = adviceOf(def.id);
    totalWeight += def.weight;
    // Charged BEFORE the work: a criterion that would overspend the budget does not run.
    const cost = Math.max(1, def.cost(storeys));
    let result: CriterionResult;
    if (cost > left) {
      result = {
        reason: "taste-budget",
        measured: null,
        p: null,
        message: notJudged(def.id, "taste-budget", profile),
        evidence: [],
        evidenceMore: 0,
        skips: [],
      };
    } else {
      left -= cost;
      result = def.judge(storeys, profile, { n: 0 });
      const note = def.entrances === "building" ? entranceNote : def.entrances === "lowest" ? depthNote : "";
      if (note && result.reason !== "open-runs-unread" && result.reason !== "non-dwelling")
        result.message += ` ${note}`;
    }
    pushAll(skipped, result.skips);
    if (result.reason) skipped.push({ criterion: def.id, reason: result.reason });
    const assessable = result.p !== null;
    if (assessable) {
      assessableWeight += def.weight;
      const list = perSubscore.get(row.subscore) ?? [];
      list.push({ p: result.p!, w: def.weight });
      perSubscore.set(row.subscore, list);
    }
    criteria.push({
      id: def.id,
      name: row.name,
      subscore: row.subscore,
      kind: "taste",
      weight: def.weight,
      assessable,
      ...(result.reason ? { reason: result.reason } : {}),
      measured: result.measured,
      score: result.p === null ? null : num(result.p),
      source: TASTE_PROFILE_SOURCES[profileName]?.[def.id]?.source ?? row.source,
      verified: TASTE_PROFILE_SOURCES[profileName]?.[def.id]?.verified ?? row.verified,
      advice: result.p !== null && result.p < ONE ? row.code : null,
      message: result.message,
      evidence: result.evidence,
      ...(result.evidenceMore > 0 ? { evidence_more: result.evidenceMore } : {}),
    });
  }

  // Criterion → subscore: weighted mean of permyriads. Subscore → total: each subscore that
  // judged anything weighs 1.
  const subP = new Map<TasteSubscore, number>();
  for (const k of TASTE_SUBSCORES) {
    const m = meanPermyriad(perSubscore.get(k) ?? []);
    if (m !== null) subP.set(k, m);
  }
  const uncappedP = meanPermyriad([...subP.values()].map((p) => ({ p, w: 1 })));
  const scoreP = uncappedP === null ? null : pass ? uncappedP : Math.min(uncappedP, ONE / 2);

  const roomCount = storeys.reduce((n, s) => n + s.summary.rooms.length, 0);
  const unclassified = linted.coverage?.unclassifiedRooms ?? [];
  return {
    profile: profileName,
    ok: true,
    score: scoreP === null ? null : num(scoreP),
    uncapped: uncappedP === null ? null : num(uncappedP),
    capped: scoreP !== null && !pass,
    validity: {
      pass,
      warnings: validityWarnings,
      codes: validityCodes,
      drafting: { warnings: draftingWarnings, codes: draftingCodes },
    },
    advisory: advisoryOf(selected ?? [], defaults),
    coverage: {
      rooms: roomCount,
      classified: roomCount - unclassified.length,
      unclassified,
      weight: { assessable: assessableWeight, total: totalWeight },
      skipped,
    },
    subscores: Object.fromEntries(TASTE_SUBSCORES.map((k) => [k, subP.has(k) ? num(subP.get(k)!) : null])) as Record<
      TasteSubscore,
      number | null
    >,
    criteria,
  };
}

type WarningCounts = Map<string | undefined, Map<string, number>>;
const warningKey = (d: Diagnostic): string => `${d.code}:${d.level}:${d.span?.start}:${d.span?.end}`;

/**
 * The report's `advisory` (PS5.2): the warnings `lint()` raises under the lint profile of the
 * same name and default `lint()` does not raise at the same place (same code, module, storey and
 * span: a profile that only changes the number a default warning quotes adds nothing here),
 * counted per code in first-raised order. Empty for a taste profile that names no lint profile
 * (`generic`). They are advice from an advisory code and never cap the score (design §6 Q2:
 * otherwise a profile would turn advisory code into gating by the back door).
 */
function advisoryOf(selected: readonly Diagnostic[], defaults: WarningCounts): TasteAdvisory[] {
  const out: TasteAdvisory[] = [];
  for (const d of selected) {
    // Misses are appended to every selected run together. They already count as
    // default drafting warnings and cannot be profile-only, even in a large loop.
    if (d.code === "W_EXPECT_UNFULFILLED") continue;
    if (d.severity !== "warning" || d.code === undefined) continue;
    // Iterations and placed copies share a span. Each default cancels one occurrence.
    const counts = defaults.get(d.file);
    const key = warningKey(d);
    const remaining = counts?.get(key);
    if (counts && remaining) {
      counts.set(key, remaining - 1);
      continue;
    }
    const row = out.find((a) => a.code === d.code);
    if (row) row.warnings++;
    else out.push({ code: d.code, warnings: 1 });
  }
  return out;
}

/**
 * One {@link TasteStorey} per storey: the lowest is judged by the depth readers, the rest are `upper`.
 * On two storeys or more each carries the doors `buildingGround().notWayIn` rules out (a door onto the
 * roof of a storey below, where its storey has another arrival): the reading `describe()` makes once
 * for the same plan, made once here, outside every criterion's charge, as `describe()` and `lint()`
 * are. So is what lights each room (`meteredBuildingLight`), the daylight rules' answer.
 */
function storeysOf(summary: SceneSummary, ir: ResolvedPlan, levels: readonly ResolvedLevel[]): TasteStorey[] {
  if (!(levels.length > 0 && summary.levels))
    return [{ summary, ir, upper: false, light: meteredBuildingLight([ir], DEFAULT_TOL)[0]! }];
  const ground =
    levels.length > 1
      ? buildingGround(
          levels.map((l) => ({ level: l.level, ir: l.ir })),
          DEFAULT_TOL,
        )
      : undefined;
  const light = meteredBuildingLight(
    levels.map((l) => l.ir),
    DEFAULT_TOL,
  );
  return summary.levels.map((l, i) => ({
    level: l.level,
    summary: l,
    ir: levels[i]!.ir,
    upper: i > 0,
    light: light[i]!,
    ...(ground ? { notWayIn: new Set(ground.notWayIn(levels[i]!.level).keys()) } : {}),
  }));
}

/**
 * @internal What one `taste()` call charges against {@link TASTE_BUDGET}, per criterion in
 * R-number order (each criterion's declared cost, at least 1); `[]` when the plan does not
 * resolve. The measurement {@link TASTE_BUDGET} was set from (`test/taste-budget.test.ts`).
 */
export function tasteCharges(source: string, opts: Pick<TasteOptions, "world"> = {}): number[] {
  return tasteWork(source, opts).map((w) => w.cost);
}

/**
 * @internal Each criterion's declared cost beside the work its judge actually counted, run
 * unbudgeted, in R-number order; `[]` when the plan does not resolve. The probe behind the
 * law that a cost is an upper bound on the work (`test/taste-budget.test.ts`).
 */
export function tasteWork(
  source: string,
  opts: Pick<TasteOptions, "world"> = {},
): Array<{ id: string; cost: number; work: number }> {
  const world = opts.world ? { world: opts.world } : {};
  const { ir, levels } = resolvePlan(source, world);
  if (!ir) return [];
  const storeys = storeysOf(describe(source, world), ir, levels);
  return TASTE_CRITERIA.map((def) => {
    const work = { n: 0 };
    def.judge(storeys, TASTE_PROFILES.generic!, work);
    return { id: def.id, cost: Math.max(1, def.cost(storeys)), work: work.n };
  });
}

/** The report of a plan that does not resolve: nothing measured, nothing scored. */
function emptyReport(profile: string): TasteReport {
  return {
    profile,
    ok: false,
    score: null,
    uncapped: null,
    capped: false,
    validity: { pass: false, warnings: 0, codes: [], drafting: { warnings: 0, codes: [] } },
    advisory: [],
    coverage: {
      rooms: 0,
      classified: 0,
      unclassified: [],
      weight: { assessable: 0, total: TASTE_CRITERIA.reduce((n, c) => n + c.weight, 0) },
      skipped: [],
    },
    subscores: Object.fromEntries(TASTE_SUBSCORES.map((k) => [k, null])) as Record<TasteSubscore, number | null>,
    criteria: [],
  };
}
