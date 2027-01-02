/**
 * `lint(source)` — architectural soundness rules, as diagnostics.
 *
 * The compiler tells you a plan is *valid* (it parses and resolves). Lint tells you
 * it is *sound* — that an agent-drawn plan is actually habitable: every room can be
 * entered, bedrooms have a window, rooms aren't implausibly tiny, doors are wide
 * enough to pass, and the building has an entrance. These are exactly the mistakes a
 * model makes when it invents coordinates, and they ship as the same errors-as-data
 * the rest of ArchLang uses (a `W_*` code + UTF-16 span + a catalog `fix`), so an agent
 * self-corrects from them with no extra plumbing.
 *
 * Pure and deterministic. Each rule is its own module in `lint/rules/` checking a
 * shared, precomputed {@link import("./lint/context.js").LintContext}; this entry
 * point builds the context and folds the ordered rule list (`LINT_RULES`) — the
 * emission order is part of the output contract. Thresholds/profiles live in
 * `lint/ruleset.ts` (re-exported here, so the public surface is unchanged).
 */

import { repeatedOfStools } from "./seating-stools.js";
import { type NavStats, readStoreysFirst } from "./analyze/nav-grid.js";
import { noteAnalysisSteps } from "./analysis-steps.js";
import { carryHint } from "./lint/carried.js";
import { checkExpectations, expectUnfulfilled, type RoomNames } from "./lint/rules/expectations.js";
import { checkedOptions, pluginFaultOf } from "./plugin-input.js";
import { resolutionAsWritten, resolvePlan } from "./resolve-full.js";
import { protectFixes } from "./publish-fixes.js";
import { roomUses } from "./analyze/room-uses.js";
import { createRegistry, type Runtime } from "./registry.js";
import { memoRoomNetAreaMm2, storeyNetAreaBands, withNetAreaBudget } from "./analyze/net-area-memo.js";
import type { PlanNode } from "./ast.js";
import type { ResolvedLevel, ResolvedPlan, RRoom } from "./ir.js";
import { expectedWarnings } from "./ir/side-tables.js";
import { ownerOfSpan } from "./diagnostic-owner.js";
import type { Diagnostic, Span } from "./diagnostics.js";
import {
  type BuildingContext,
  buildLintContext,
  type LintCategory,
  type LintContext,
  type LintLayer,
  type LintRule,
  type LintStage,
} from "./lint/context.js";
import { foldCoverage, type LintCoverage, type LintUnclassifiedRoom, type SkipNote } from "./lint/coverage.js";
import { ONCE_PER_PLACEMENT_CODES } from "./lint/rules/dims.js";
import { provenForAll, unfitForAll } from "./lint/fix-for-all.js";
import { additionalSwingFindings } from "./lint/rules/doors.js";
import { readStoreyPassages } from "./lint/rules/circulation-facts.js";
import { LINT_RULES } from "./lint/rules/index.js";
import { carryOverprint } from "./lint/overprint-ref.js";
import { carryRule, stampRuleProfile } from "./lint/rule-ref.js";
import { carryValues } from "./lint/values-ref.js";
import { LINT_PROFILES, type LintOptions, type LintRuleset, resolveRuleset } from "./lint/ruleset.js";
import { validateProfile, validateRuleset, validateSkip } from "./lint/ruleset-values.js";
import { roofsAbove } from "./lint/roofs-above.js";
import { shareDoorStatements } from "./lint/door-statements.js";
import { buildingContexts as contextsOf, lintStoreys } from "./lint/storeys.js";
import { type LintWork, newLintWork } from "./lint/work.js";
import { OPEN_RUN_CODES } from "./lint/open-run-codes.js";
import { pure } from "./pure.js";
import { pushAll } from "./many.js";
import { nameOrId } from "./element-name.js";

export {
  ADVISORY_CODE_PROFILES,
  DEFAULT_RULESET,
  LINT_PROFILES,
  LINT_PROFILE_NAMES,
  type LintOptions,
  type LintRuleset,
} from "./lint/ruleset.js";
export type {
  BuildingContext,
  DiagnosticSite,
  LintCategory,
  LintContext,
  LintLayer,
  LintRule,
  LintStage,
} from "./lint/context.js";
export { LINT_CATEGORIES, LINT_CATEGORY_MEANINGS } from "./lint/context.js";

/** The per-storey contexts `lint()`'s rules read, with the reader of the roofs of the storeys below. */
export const buildingContexts = (levels: readonly ResolvedLevel[], tolMm: number): Map<number, BuildingContext> =>
  contextsOf(levels, tolMm, roofsAbove);

/**
 * Each lint code's {@link LintLayer}, read off the rule that declares it in its `codes` (ADR
 * 0032). Built once from `LINT_RULES`, in rule order; frozen. A code no rule declares is absent.
 */
export const LINT_CODE_LAYERS: Readonly<Record<string, LintLayer>> = Object.freeze(
  Object.fromEntries(LINT_RULES.flatMap((r) => r.codes.map((c) => [c, r.layer] as const))),
);

/**
 * Each lint code's {@link LintStage} (plan-soundness PS7.1, `src/stages.ts`), read off the rule
 * that declares it: its one stage, or its entry for that code. Built once from `LINT_RULES`, in
 * rule order; frozen. `lint()` never reads it; `validate --stage` does.
 */
export const LINT_CODE_STAGES: Readonly<Record<string, LintStage>> = /* @__PURE__ */ pure(() =>
  Object.freeze(
    Object.fromEntries(
      LINT_RULES.flatMap((r) =>
        r.codes.flatMap((c) => {
          const s = typeof r.stage === "string" ? r.stage : r.stage[c];
          return s === undefined ? [] : [[c, s] as const];
        }),
      ),
    ),
  ),
);
/**
 * Each lint code's {@link LintCategory} (ruling RM-D60, card AF11), read off the rule that declares
 * it: its one category, or its entry for that code. Built once from `LINT_RULES`, in rule order;
 * frozen. `lint()` never reads it and no diagnostic carries it; `explain` does.
 */
export const LINT_CODE_CATEGORIES: Readonly<Record<string, LintCategory>> = /* @__PURE__ */ pure(() =>
  Object.freeze(
    Object.fromEntries(
      LINT_RULES.flatMap((r) =>
        r.codes.flatMap((c) => {
          const k = typeof r.category === "string" ? r.category : r.category[c];
          return k === undefined ? [] : [[c, k] as const];
        }),
      ),
    ),
  ),
);
export type {
  LintCoverage,
  LintCoverageFamily,
  LintCoverageSkip,
  SkippedCheck,
  LintFamily,
  LintSkipReason,
  LintUnclassifiedRoom,
  EnclosureBudgetCap,
} from "./lint/coverage.js";
export { LINT_RULES } from "./lint/rules/index.js";

/**
 * Lint ArchLang `source` and return architectural-soundness warnings. Returns `[]`
 * when the plan has fatal errors (resolution failed — there is nothing sound to
 * check; compile/validate surfaces those). A `profile` that is no built-in one, a `skip` that names
 * no lint code, or a `ruleset` number no rule can use, is refused as its own error with no rule run
 * (`E_UNKNOWN_PROFILE`, `E_UNKNOWN_LINT_CODE`, `E_RULESET_VALUE`). So is a `plugins` entry that is no element
 * definition, once the plan needs it (`E_PLUGIN_SHAPE`, at source offset 0). Never throws.
 *
 * With `skip`, every other finding stays, though a hint or a fix may differ ({@link LintOptions.skip}).
 * Silence is not a pass for the codes left out, and nothing here says which they were:
 * {@link lintWithCoverage}'s `coverage` does.
 *
 * **Multi-storey** (`level <n> { … }`): every storey is a building in its own right —
 * each needs its own reachable rooms and its own windows — so the rules run per level and
 * the results are concatenated in level order, each warning tagged with
 * {@link Diagnostic.level}. What a storey does NOT need is its own front door: a
 * `stair`/`elevator`/`escalator` with the same id on two storeys is a shaft, and a
 * storey joined by one to a storey that reaches the outside is itself reached — you arrive
 * in the room the shaft lands in. That building-level fact is computed once here (see
 * {@link buildingContexts}) and handed to each storey's rules; a single-storey plan takes
 * the one-plan path with an inert context, so it lints exactly as before.
 */
export function lint(source: string, opts: LintOptions = {}): Diagnostic[] {
  return lintWithCoverage(source, opts).diagnostics;
}

/**
 * `lint()`'s diagnostics, plus the coverage report (plan-soundness PS2.13): which rule
 * families ran, which skipped and why, and the rooms with no classified use. One run of the
 * rules produces both. `diagnostics` is exactly what `lint()` returns, element for element;
 * the report sits beside it and never inside it, so nothing that reads diagnostics can see a
 * difference. `coverage` is `null` when nothing ran: the plan does not resolve, or the
 * `profile`, `skip` or `ruleset` is refused ({@link lint}). `layers` is
 * {@link LINT_CODE_LAYERS}, each code's soundness layer (ADR 0032), beside the diagnostics and
 * never inside them: `taste()` reads it to cap on validity warnings only. Pure.
 */
export function lintWithCoverage(
  source: string,
  opts: LintOptions = {},
): { diagnostics: Diagnostic[]; coverage: LintCoverage | null; layers: Readonly<Record<string, LintLayer>> } {
  return lintRun(source, opts, newLintWork(), undefined, true);
}

/** Reports paired with compile already have its off-wall warnings, including the original fixes. */
export function lintAfterCompile(source: string, opts: LintOptions = {}): Diagnostic[] {
  return lintAfterCompileWithCoverage(source, opts).diagnostics;
}

/** @internal Impact reads coverage. Suggest reuses the resolution from the same compile. */
export function lintAfterCompileWithCoverage(
  source: string,
  opts: LintOptions,
  resolved?: ReturnType<typeof resolvePlan>,
) {
  return lintRun(source, opts, newLintWork(), undefined, false, resolved);
}

/** Index the resolver's capped reports by storey and plan id. A loop or component may
 * share one span between hosted and unhosted elements. */
function offWallReports(diagnostics: Diagnostic[]) {
  const reports = new Map<number | undefined, Map<string, Diagnostic>>();
  for (const d of diagnostics) {
    if (!/^W_(DOOR|WINDOW|OPENING)_OFF_WALL$/.test(d.code ?? "")) continue;
    const id = ownerOfSpan(d.span)?.id;
    if (!id) continue;
    const storey = reports.get(d.level) ?? new Map<string, Diagnostic>();
    storey.set(id, d);
    reports.set(d.level, storey);
  }
  return reports;
}

/**
 * The work counters of one {@link lint} run over `source` ({@link LintWork}, summed over every
 * storey): counts of the geometric tests the costliest rules make, never a time. Read by the
 * pinned work-count table (`test/tables/work-counts.json`) only; `lint()` itself never reads
 * them. Pure: a fresh set of counters per call.
 *
 * @internal Not part of the package surface (`src/index.ts` does not export it).
 */
export function lintWork(source: string, opts: LintOptions = {}): LintWork {
  const work = newLintWork();
  lintRun(source, opts, work);
  return work;
}

// Unwind just the rule requesting an unaffordable grid. No partial circulation
// result can enter a cache or stand in for an empty walk.
const gridRefused = Symbol("grid refused");

/**
 * The ruleset `opts` asks for, and the errors that refuse it. Ruleset cascade: defaults → named
 * profile → explicit per-call overrides. {@link lint} judges by it and `suggest` searches by it
 * (`./suggest.ts`), so the two cannot read one set of options differently.
 */
export function lintRulesOf(opts: LintOptions): { rules: LintRuleset; refused: Diagnostic[] } {
  // A misspelt profile is refused, never run as the defaults (`E_UNKNOWN_PROFILE`).
  const unknown = validateProfile(opts.profile);
  const profileRules = opts.profile && unknown.length === 0 ? LINT_PROFILES[opts.profile] : {};
  const rules: LintRuleset = resolveRuleset(profileRules, opts.ruleset);
  // A non-finite or out-of-range number would reach the rules and their grids: refuse the
  // ruleset before the plan is resolved, so no rule ever reads one (`E_RULESET_VALUE`).
  const refused = [
    ...unknown,
    ...validateSkip(opts.skip, Object.keys(LINT_CODE_LAYERS)),
    ...validateRuleset(rules, opts.ruleset),
  ];
  return { rules, refused };
}

/** {@link lintWithCoverage}, counting the rules' work into `work`. */
function lintRun(
  source: string,
  opts: LintOptions,
  work: LintWork,
  additional?: Map<string, Diagnostic[]>,
  standalone = false,
  resolved?: ReturnType<typeof resolvePlan>,
  /** Filled with the coverage of each report in `additional` that ran. */
  coverages?: Map<string, LintCoverage>,
): { diagnostics: Diagnostic[]; coverage: LintCoverage | null; layers: Readonly<Record<string, LintLayer>> } {
  try {
    return lintChecked(source, opts, work, additional, standalone, resolved, coverages);
  } catch (e) {
    // A drafting rule draws, and called a part a plugin's definition lacks (RM9.1004).
    const fault = pluginFaultOf(e);
    if (!fault) throw e;
    return { diagnostics: [fault], coverage: null, layers: LINT_CODE_LAYERS };
  }
}

function lintChecked(
  source: string,
  opts: LintOptions,
  work: LintWork,
  additional: Map<string, Diagnostic[]> | undefined,
  standalone: boolean,
  resolved: ReturnType<typeof resolvePlan> | undefined,
  coverages: Map<string, LintCoverage> | undefined,
): { diagnostics: Diagnostic[]; coverage: LintCoverage | null; layers: Readonly<Record<string, LintLayer>> } {
  const { rules, refused: bad } = lintRulesOf(opts);
  if (bad.length > 0) return { diagnostics: bad, coverage: null, layers: LINT_CODE_LAYERS };
  opts = checkedOptions(opts);
  const { ir, levels, plan, diagnostics } = resolved
    ? resolutionAsWritten(source, resolved, opts)
    : resolvePlan(source, opts);
  // A wrong `plugins` is the option's fault, as a wrong `skip` is, and lint says so itself. Paired with a
  // compile, the compile has.
  const wrongPlugins = (d: Diagnostic) => standalone && d.code === "E_PLUGIN_SHAPE" && d.span?.end === 0;
  if (!ir) return { diagnostics: diagnostics.filter(wrongPlugins), coverage: null, layers: LINT_CODE_LAYERS };
  // A compile with plugins draws with their registry; so does a drafting rule (AF27).
  const runtime = opts.plugins?.length ? { registry: createRegistry(opts.plugins) } : undefined;
  const notes: SkipNote[] = [];
  const skip: ReadonlySet<string> = new Set(opts.skip);
  // Misses are known only after all profiles have run. Reuse the primary
  // pass's lazy room names, including its own storey and use information.
  const roomNames: RoomNames = new Map();
  const out = lintResolved(ir, levels, rules, work, plan, runtime, notes, {
    roomNames,
    skip,
    offWall: standalone && diagnostics.length ? offWallReports(diagnostics) : undefined,
  });
  const reported = notes.length;
  const builtin = (profile?: string) => resolveRuleset(profile ? LINT_PROFILES[profile] : {});
  // A caller override is not itself a built-in profile. It cannot stand in for the
  // unmodified profile if a declaration remains unresolved.
  const reports = new Map<string | undefined, Diagnostic[]>();
  /** What each additional report skipped, and its unclassified rooms: its own coverage, not the primary's. */
  const extra: { name: string; notes: SkipNote[]; unclassified: LintUnclassifiedRoom[] }[] = [];
  if (additional) {
    for (const [name, diagnostics] of additional) {
      if (diagnostics.length) continue; // validateProfile rejected it
      const from = notes.length;
      const run = lintResolved(ir, levels, builtin(name), work, plan, runtime, notes);
      pushAll(diagnostics, run.diagnostics);
      extra.push({ name, notes: notes.slice(from), unclassified: run.coverage?.unclassifiedRooms ?? [] });
      stampRuleProfile(diagnostics, name);
      reports.set(name, diagnostics);
    }
  }
  reports.set(opts.ruleset ? "<custom>" : opts.profile || undefined, out.diagnostics);
  // Only user-requested reports run the full suite. Silent passes share building
  // facts at the same tolerance, including the counters closed over by roofsAbove.
  let building: { tol: number; storeys: ReturnType<typeof lintStoreys> } | undefined;
  const unchecked = checkExpectations(
    ir,
    levels,
    reports,
    LINT_RULES,
    notes,
    roomNames,
    opts.includeExpectationReason === true,
    skip,
    (profile, checksFor, planSteps) => {
      const probe = builtin(profile);
      if (building?.tol !== probe.tolMm)
        building = {
          tol: probe.tolMm,
          storeys: lintStoreys(ir, levels, probe.tolMm, { plan, roofs: roofsAbove, planSteps }),
        };
      const stats: NavStats = work;
      stats.reserveNavCells = (cells) => {
        if (cells > planSteps.left) throw gridRefused;
        planSteps.left -= cells;
        noteAnalysisSteps(cells);
      };
      try {
        return building.storeys.flatMap((st) => {
          const checks = checksFor(st.level);
          if (!checks.length) return [];
          const ds = lintStorey(st.ir, probe, st.building, notes, work, st.level, runtime, { checks });
          if (st.level !== undefined) for (const d of ds) d.level = st.level;
          return ds;
        });
      } finally {
        delete stats.reserveNavCells;
      }
    },
  );
  const unjudged: SkipNote[] = unchecked
    ? [
        {
          rule: expectUnfulfilled.name,
          family: expectUnfulfilled.family,
          reason: "plan-budget",
          codes: [...expectUnfulfilled.codes, ...unchecked],
        },
      ]
    : [];
  for (const e of extra)
    coverages?.set(e.name, foldCoverage(LINT_RULES, [...e.notes, ...unjudged], e.unclassified, levels.length || 1));
  if (unchecked && out.coverage) {
    notes.length = reported;
    pushAll(notes, unjudged);
    out.coverage = foldCoverage(LINT_RULES, notes, out.coverage.unclassifiedRooms, levels.length || 1);
  }
  for (const ds of reports.values()) protectFixes(source, plan, ds, carry, ir.sheet?.drawingFits);
  // RM1.6b: the ruleset numbers the rules cited name the built-in profile they came from.
  stampRuleProfile(
    out.diagnostics,
    opts.profile !== undefined && Object.hasOwn(LINT_PROFILES, opts.profile) ? opts.profile : null,
  );
  return out;
}

/** A storey's context, and the rule running on it, under whose family a skip is filed. */
interface OpenStorey {
  ctx: LintContext;
  rule: LintRule;
}

interface StoreyPass {
  /** The storey, where it was opened before its turn. */
  open?: () => OpenStorey;
  offWall?: ReturnType<typeof offWallReports>;
  checks?: readonly LintRule[];
  /** The codes the caller left out ({@link LintOptions.skip}). The context keeps every rule: a hint of
   *  another rule is still tried against all of them. It may differ only where it took account of a
   *  change a skipped rule offers (`run.offers`, `rules/doors.ts`) or of a limit they share. */
  skip?: ReadonlySet<string>;
  roomNames?: RoomNames;
}

/**
 * {@link lintOne} under the storey's own net-area total (U.22, `net-area-memo.ts`), as
 * `describe()` summarises and `compile()` draws each storey. A ruleset that reads net floor asks
 * only some rooms' net areas, so they are first measured as `describe()` measures them, every
 * room in element order: a room's figure is then the one `describe().rooms[]` reports, even past
 * the total (the rule reads the drawn area where the figure is omitted, and says why).
 */
function lintStorey(
  ir: ResolvedPlan,
  rules: LintRuleset,
  building: BuildingContext | undefined,
  notes: SkipNote[],
  work: LintWork,
  level?: number,
  runtime?: Runtime,
  pass?: StoreyPass,
): Diagnostic[] {
  const checks = pass?.checks;
  return withNetAreaBudget(() => {
    if (
      rules.roomAreaMeasure === "net" &&
      (!checks || checks.some((rule) => rule.codes.includes("W_ROOM_TOO_SMALL")))
    ) {
      const bands = storeyNetAreaBands(ir.walls);
      for (const e of ir.elements) if (e.kind === "room") memoRoomNetAreaMm2(e as RRoom, bands);
    }
    return lintOne(ir, rules, building, notes, work, level, runtime, pass);
  });
}

/** {@link lintRun} over a resolved plan, each storey under its net-area total. */
function lintResolved(
  ir: ResolvedPlan,
  levels: ReturnType<typeof resolvePlan>["levels"],
  rules: LintRuleset,
  work: LintWork,
  plan?: PlanNode,
  runtime?: Runtime,
  notes: SkipNote[] = [],
  pass?: StoreyPass,
): { diagnostics: Diagnostic[]; coverage: LintCoverage | null; layers: Readonly<Record<string, LintLayer>> } {
  const unclassified: LintUnclassifiedRoom[] = [];
  const storeys = lintStoreys(ir, levels, rules.tolMm, { plan, roofs: roofsAbove });
  if (levels.length > 0) {
    // Keep the first, common proposal for a shared dimension. A tier free on just one storey
    // is not a reason to rewrite the statement on all the others.
    if (storeys.length > 1) {
      const seen = new Set<string>();
      const shared = new Set<string>();
      for (const { ir } of storeys) {
        for (const e of ir.elements) {
          if (e.kind !== "dim" || !e.span) continue;
          const key = statementKey(e._file, e.span);
          if (seen.has(key)) shared.add(key);
          seen.add(key);
        }
      }
      if (shared.size) for (const { building } of storeys) if (building) building.sharedDims = shared;
    }
    shareDoorStatements(storeys);
    // The passages of every storey are read before any of them is read again with its doors wider, so each is read as
    // far as `describe()` reads it. One context a storey: what was read for it is there when its rules run.
    const open = storeys.map((st) => {
      let it: OpenStorey | undefined;
      return () => (it ??= openStorey(st.ir, rules, LINT_RULES, st.building, notes, work, st.level, runtime));
    });
    const stats: NavStats = work;
    readStoreysFirst(stats, () => {
      for (const o of open) readStoreyPassages(o().ctx);
    });
    const out = storeys.flatMap((st, i) => {
      pushAll(unclassified, unclassifiedRooms(st.ir, st.level));
      return lintStorey(st.ir, rules, st.building, notes, work, st.level, runtime, { ...pass, open: open[i]! }).map(
        (d) => carry(d, { ...d, level: st.level }),
      );
    });
    return {
      diagnostics: reconcileSharedFixes(out, levels),
      coverage: foldCoverage(LINT_RULES, notes, unclassified, levels.length),
      layers: LINT_CODE_LAYERS,
    };
  }
  pushAll(unclassified, unclassifiedRooms(ir));
  return {
    diagnostics: reconcileSharedFixes(
      lintStorey(ir, rules, storeys[0]!.building, notes, work, undefined, runtime, pass),
      [{ ir }],
    ),
    coverage: foldCoverage(LINT_RULES, notes, unclassified, 1),
    layers: LINT_CODE_LAYERS,
  };
}

/** The ordinary default report with any additional reports explicitly requested by
 * validation or scoring. Only these reports escape. Silent probes are never shared
 * with a consumer. A selected profile can also be the taste advisory profile. */
export function lintWithProfiles(source: string, opts: Pick<LintOptions, "world">, names: (string | undefined)[]) {
  const profiles = new Map<string, Diagnostic[]>();
  for (const name of names) if (name !== undefined && !profiles.has(name)) profiles.set(name, validateProfile(name));
  const coverages = new Map<string, LintCoverage>();
  const base = lintRun(source, opts, newLintWork(), profiles, false, undefined, coverages);
  return { ...base, profiles, coverages };
}

/** {@link lintWithCoverage}'s report alone; `null` when no rule ran: the plan does not resolve, or
 *  the `profile`, `ruleset` or `skip` is refused, which {@link lintWithCoverage}'s diagnostics say. */
export function lintCoverage(source: string, opts: LintOptions = {}): LintCoverage | null {
  return lintWithCoverage(source, opts).coverage;
}

/** The rooms of one storey whose {@link roomUses} is empty, in source order. */
function unclassifiedRooms(ir: ResolvedPlan, level?: number): LintUnclassifiedRoom[] {
  return ir.elements
    .filter((e): e is RRoom => e.kind === "room" && roomUses(e).size === 0)
    .map((r) => ({ name: nameOrId(r), id: r.id, ...(level !== undefined ? { level } : {}) }));
}

/** One resolved storey a {@link reconcileSharedFixes} census reads (`level` absent for a
 *  single-storey plan). */
export interface LintedStorey {
  ir: ResolvedPlan;
  level?: number;
}

/** The identity of a SOURCE statement: file plus UTF-16 span (two modules' offsets are not
 *  comparable, so the file is part of it — the key `dimInside`/`dimOverlap` dedupe on). */
const statementKey = (file: string | undefined, span: Span): string => `${file ?? ""}:${span.start}:${span.end}`;

/**
 * Reconcile the fixes on diagnostics whose statement draws SEVERAL elements: a loop's body, a
 * component `place`d or called twice, one two storeys use. One source span is then behind all of
 * them, and a fix edits that one span for all of them.
 *
 * Each rule mints its fix per element, pulled back into the element's own frame
 * ({@link import("./lint/context.js").LintContext.frameOf}). A fix on such a statement
 * survives only when EVERY raiser the statement has raised the same code and every one of
 * them carries the same edits. A raiser is an element for a rule that reports per element,
 * and a placement (a `place`d instance on a given storey) for one that reports once per
 * statement per placement ({@link ONCE_PER_PLACEMENT_CODES}); such a rule answers itself for the
 * several elements of one placement. Otherwise the fixes are stripped from the whole
 * group — the diagnostics stay, each with a hint naming how many elements share the
 * statement — because no single rewrite of the shared source is right for all of them,
 * and a wrong one would silently change an element nobody asked to change (ADR 0005: decline,
 * never guess; `repair.ts` refuses a multi-resolved statement for the same reason).
 *
 * When they agree, ONE copy is kept, on the first diagnostic: `applyFixes` writes a second copy of
 * an insertion again (`rotate 180 rotate 180`), and the plan it leaves does not compile.
 *
 * The agreement is about the edit, not about the elements after it: a rule whose proof reads the
 * OTHER elements where they stand files {@link unfitForAll} when the edit does not suit them all,
 * and the fix is dropped with that reason.
 *
 * A rule that tried the edit on every element itself files {@link provenForAll}: one copy is kept, however few of
 * the elements raise the finding.
 *
 * A statement that draws one element comes out of here unchanged, and so does its order.
 */
export function reconcileSharedFixes(diags: Diagnostic[], storeys: readonly LintedStorey[]): Diagnostic[] {
  interface Drawn {
    ids: { id: string; level?: number | undefined }[];
    levels: Set<number | undefined>;
    placements: Set<string>;
    placed: boolean;
  }
  const drawn = new Map<string, Drawn>();
  for (const { ir, level } of storeys) {
    for (const e of ir.elements) {
      if (!e.span) continue;
      const k = statementKey(e._file, e.span);
      const s = drawn.get(k) ?? { ids: [], levels: new Set(), placements: new Set<string>(), placed: false };
      drawn.set(k, s);
      s.ids.push({ id: e.id, level });
      s.levels.add(level);
      s.placements.add(`${level ?? ""}:${e._instance ?? ""}`);
      if (e._instance !== undefined) s.placed = true;
    }
  }

  // Diagnostics of one code on one shared statement, in output order.
  const groups = new Map<string, number[]>();
  diags.forEach((d, i) => {
    // The column report already represents this door, including the proof against both causes.
    // Its additional pair warning stays in the output without a second vote on the shared edit.
    if (!d.span || d.code === undefined || additionalSwingFindings.has(d)) return;
    const s = drawn.get(statementKey(d.file, d.span));
    if (!s || s.ids.length < 2) return;
    const k = `${d.code}|${statementKey(d.file, d.span)}`;
    const g = groups.get(k);
    if (g) g.push(i);
    else groups.set(k, [i]);
  });

  const out = diags.slice();
  for (const idx of groups.values()) {
    const first = diags[idx[0]!]!;
    if (!idx.some((i) => diags[i]!.fixes?.length)) continue; // no fix to reconcile
    const s = drawn.get(statementKey(first.file, first.span!))!;
    const editsOf = (d: Diagnostic): string =>
      JSON.stringify((d.fixes ?? []).map((f) => [f.applicability, f.fixId ?? null, f.file ?? null, f.edits]));
    const placed = s.placed && s.placements.size > 1;
    // One primary report per raiser, so equal counts mean every raiser raised the code.
    const perPlacement = ONCE_PER_PLACEMENT_CODES.has(first.code!);
    const raisers = perPlacement ? s.placements.size : s.ids.length;
    const allRaise = idx.length === raisers;
    const withFix = idx.filter((i) => diags[i]!.fixes?.length).length;
    const edits = editsOf(first);
    const agree = withFix === idx.length && idx.every((i) => editsOf(diags[i]!) === edits);
    const unfit = idx.map((i) => unfitForAll.get(diags[i]!)).find((w) => w !== undefined);
    const tried = idx.find((i) => provenForAll.has(diags[i]!) && diags[i]!.fixes?.length);
    if (
      tried !== undefined &&
      idx.every((i) => !diags[i]!.fixes?.length || editsOf(diags[i]!) === editsOf(diags[tried]!))
    ) {
      for (const i of idx) if (i !== tried) out[i] = carry(diags[i]!, withoutFixes(diags[i]!));
      continue;
    }
    if (allRaise && agree && unfit === undefined) {
      for (const i of idx.slice(1)) out[i] = carry(diags[i]!, withoutFixes(diags[i]!));
      continue;
    }
    const unit = perPlacement ? (placed ? "placed instances" : "storeys it is drawn on") : "elements it draws";
    const why = !allRaise
      ? `only ${idx.length} of the ${raisers} ${unit} ${idx.length === 1 ? "raises" : "raise"} ${first.code}`
      : withFix < idx.length
        ? `a fix could be derived for only ${withFix} of them`
        : agree
          ? unfit!
          : "they are not offered the same fix";
    const names = someOf(s.ids.map(({ id, level }) => (s.levels.size > 1 ? `${id} on level ${level}` : id)));
    const hint = placed
      ? `This statement is shared by ${s.placements.size} placed instances (${names}), and ${why}, so no fix is offered: one edit to the shared source cannot be right for all of them. Edit it by hand, or give the instances their own statements.`
      : `This statement draws ${s.ids.length} elements (${names}), and ${why}, so no fix is offered: one edit to it cannot be right for all of them. Edit it by hand, or give the elements their own statements.`;
    for (const i of idx) {
      const d = withoutFixes(diags[i]!);
      out[i] = carry(diags[i]!, { ...d, hints: [...(d.hints ?? []), hint] });
    }
  }
  return out;
}

/** The distinct `ids`, the first four by name: a loop can draw thousands. */
function someOf(ids: readonly string[]): string {
  const all = [...new Set(ids)];
  return all.length > 5 ? `${all.slice(0, 4).join(", ")} and ${all.length - 4} more` : all.join(", ");
}

/** A copy of `d` without its `fixes` key (the key is left out, never set `undefined`). */
function withoutFixes(d: Diagnostic): Diagnostic {
  const { fixes: _dropped, ...rest } = d;
  return rest;
}

/** The context of one resolved plan, for {@link lintOne}. */
function openStorey(
  ir: ResolvedPlan,
  rules: LintRuleset,
  checks: readonly LintRule[],
  building: BuildingContext | undefined,
  notes: SkipNote[],
  work: LintWork,
  level?: number,
  runtime?: Runtime,
): OpenStorey {
  const open = { rule: LINT_RULES[0]! } as OpenStorey;
  // The coverage seam: a rule's `ctx.skip(...)` is filed under the family of the rule
  // running, which the fold — not the rule — supplies.
  open.ctx = buildLintContext(
    ir,
    rules,
    checks,
    building,
    (reason, room, cap, host, inRun, codes) =>
      notes.push({
        rule: open.rule.name,
        family: open.rule.family,
        reason,
        ...(room ? { room } : {}),
        ...(level !== undefined ? { level } : {}),
        ...(cap ? { cap } : {}),
        ...(host && !host.arc ? { straightHost: true } : {}),
        ...(inRun ? { inRun } : {}),
        ...(codes ? { codes } : {}),
      }),
    work,
    runtime,
  );
  return open;
}

/** Fold the ordered rule list over one resolved plan (one storey, or the whole plan). */
function lintOne(
  ir: Parameters<typeof buildLintContext>[0],
  rules: LintRuleset,
  building: BuildingContext | undefined,
  notes: SkipNote[],
  work: LintWork,
  level?: number,
  runtime?: Runtime,
  pass?: StoreyPass,
): Diagnostic[] {
  const checks = pass?.checks ?? LINT_RULES;
  const open = pass?.open?.() ?? openStorey(ir, rules, checks, building, notes, work, level, runtime);
  const { ctx } = open;
  if (pass?.roomNames && expectedWarnings.has(ir)) pass.roomNames.set(level, ctx.nameOf);
  const out: Diagnostic[] = [];
  // Only standalone reports need this compile warning. A distant point can still have a
  // host. A sketch without walls has no resolver warning. Keep each storey's order.
  const reports = pass?.offWall?.get(level);
  if (reports) {
    for (const e of ir.elements) {
      if ((e.kind !== "door" && e.kind !== "window" && e.kind !== "opening") || e.host) continue;
      const d = reports.get(e.id);
      if (!d) continue;
      const name = e.kind === "opening" ? "cased opening" : e.kind;
      out.push({
        ...d,
        message: `A ${name} has no host wall.`,
        hints: d.hints ?? [`Name the wall the ${name} stands on with \`wall <id>\`.`],
      });
    }
  }
  const unread = ctx.openRunsStop;
  // With only direct arrivals a room may look unreachable, or a narrower or more private
  // way in may look unavoidable. Keep all checks independent of the walk's starting rooms.
  const uncertain = ctx.building.arrivalsIncomplete
    ? new Set([
        "W_ROOM_UNREACHABLE",
        "W_BATH_VIA_BEDROOM",
        "W_ROOM_VIA_PRIVATE",
        "W_PATH_TOO_NARROW",
        "W_CIRCUITOUS_PATH",
        "W_STAIR_NO_TRANSFER",
        ...(ctx.building.arrivalRooms.length ? [] : ["W_NO_ENTRANCE"]),
      ])
    : undefined;
  const carried = carryHint(ctx);
  const repeated = repeatedOfStools(ctx.furniture);
  for (const rule of checks) {
    open.rule = rule;
    const unwanted = pass?.skip?.size ? rule.codes.filter((c) => pass.skip!.has(c)) : [];
    if (unwanted.length > 0) {
      const none = unwanted.length === rule.codes.length;
      notes.push({
        rule: rule.name,
        family: rule.family,
        reason: "caller-skipped",
        ...(level !== undefined ? { level } : {}),
        ...(none ? {} : { codes: unwanted }),
      });
      if (none) continue;
    }
    if (uncertain && rule.codes.every((code) => uncertain.has(code))) {
      ctx.skip("arrival-budget");
      continue;
    }
    const held = unread ? rule.codes.filter((c) => OPEN_RUN_CODES.has(c) && !unwanted.includes(c)) : [];
    const all = held.length + unwanted.length === rule.codes.length;
    if (held.length > 0)
      notes.push({
        rule: rule.name,
        family: rule.family,
        reason: unread === "plan-budget" ? unread : "open-run-budget",
        ...(level !== undefined ? { level } : {}),
        ...(all && unwanted.length === 0 ? {} : { codes: held }),
      });
    if (all) continue;
    try {
      for (const d of rule.check(ctx)) {
        if (held.includes(d.code ?? "") || unwanted.includes(d.code ?? "")) continue;
        if (repeated?.(d)) continue;
        const hint = carried(d);
        out.push(withFixProvenance(hint ? carry(d, { ...d, hints: [...d.hints!, hint] }) : d));
      }
    } catch (err) {
      if (err !== gridRefused) throw err;
      ctx.skip("plan-budget");
    }
  }
  return out;
}

/**
 * Carry a lint diagnostic's `file` down onto every one of its fixes — the same weld
 * `stampProvenance` performs for the resolve stage, applied once at the rule-fold boundary
 * so no individual rule can forget it.
 *
 * This is what makes `applyFixes`'s imported-module guard reachable at all from lint: that
 * guard keys on the SUGGESTION's `file`, and until this existed every lint fix was minted
 * without one — so a fix whose edit spans are offsets into an `import`ed module was applied
 * straight into the importer, corrupting it (reproduced on an unmodified `W_DIM_INSIDE`).
 * A diagnostic on an element written in the compiled source has no `file`, so it and its
 * fixes come out of here untouched.
 */
function withFixProvenance(d: Diagnostic): Diagnostic {
  if (d.file === undefined || !d.fixes) return d;
  return carry(d, { ...d, fixes: d.fixes.map((f) => ({ ...f, file: d.file })) });
}

/** `to`, a copy of `from`, carrying what is kept beside `from`: its ruleset reference (RM1.6b),
 *  its overprint detail (AL6), its figures (AF125), whether it is a second swing report and what its rule filed of its fix (`fix-for-all.ts`). Returns `to`. */
function carry<D extends Diagnostic>(from: Diagnostic, to: D): D {
  if (additionalSwingFindings.has(from)) additionalSwingFindings.add(to);
  const unfit = unfitForAll.get(from);
  if (unfit !== undefined) unfitForAll.set(to, unfit);
  if (provenForAll.has(from)) provenForAll.add(to);
  return carryValues(from, carryOverprint(from, carryRule(from, to)));
}
