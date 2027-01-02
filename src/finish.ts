/**
 * `finish()` — make a plan a complete DRAWING: the furniture its empty rooms imply (the
 * `furnish` stage, `src/furnish.ts`, `docs/adr/0025-furnish-as-explicit-transform.md`), then
 * the sheet statements its author left out (the `sheet` stage, below,
 * `docs/adr/0024-finish-as-explicit-transform.md`). Furniture goes first because a
 * `legend all` lists it, and the sheet is fitted to the plan as it will be drawn.
 *
 * An explicit source-to-source transform, like `repair` and `arch fix`, and for the same
 * reason (ADR 0005/0006): `compile()` renders what is written. Nothing here runs inside
 * it, and no grammar, `describe()` or `lint()` path is touched.
 *
 * **Fill only what is missing; delete nothing.** For each of `paper`, `scale`,
 * `dims auto`, `title`, `schedule rooms` and `legend` the statement is added only when the
 * plan has none. An authored `dim`, `axes`, `north` or title block is never rewritten.
 * `reissue: true` is the one exception, and it reaches `paper`/`scale` only: when the
 * drawing does not fit the sheet the author declared, those two statements are replaced.
 *
 * The edits are span-based inserts through the {@link Data} piece table, never a
 * re-emission through the formatter — every authored byte and comment survives, and a
 * plan that needs nothing comes back byte-identical with `changed: false`.
 *
 * Four laws, each pinned by the `test/finish*.test.ts` files / `test/fuzz.test.ts`:
 *
 *   1. **Fixpoint** — `finish(finish(s).source).source === finish(s).source`.
 *   2. **Never worse** — no compile error, no new hard furniture conflict and no increase
 *      in a diagnostic code per storey or overall. ADR 0024 §6 excludes drafting codes and
 *      checks the default and universal advisory profiles only. A statement that would
 *      break this is left out and reported in
 *      `unresolved`; the sheet stage writes the rest (see {@link sheetStage}). Two codes are named
 *      instead of refused: `W_HOB_NO_LANDING` (`NAMED_NOT_GATED`, `src/furnish.ts`), in a kitchen
 *      where no layout the furnish stage tries stands a worktop each side of the hob; the kitchen
 *      keeps its layout and its note in `unresolved` names the code (RM9.6, CV11).
 *      A bedroom keeps a bed against a window and names `W_BED_HEAD_AT_WINDOW` (RM9.347).
 *   3. **A sheet finish chose fits** — whenever `paper` or `scale` was written the result
 *      raises neither `W_SCALE_OVERFLOW` nor `W_DRAWING_OVERFLOW`.
 *   4. **A source that does not compile is returned untouched.**
 *
 * The fit is decided with the compiler's own rule ({@link fitsOnSheet}, {@link tableRowOverrun} and
 * {@link drawingOverrun}, on {@link sheetExtents}, {@link planTableRows}, {@link planTableWidth} and
 * {@link titleRows}) — the numbers
 * `resolve()` decides `sheet.fits` with — never by reading a diagnostic's message.
 *
 * It runs the stages in `FINISH_STAGE_ORDER` until a round changes nothing; the sheet stage inserts
 * spans through `fix-apply.ts`'s `Data`, the fit decided by `sheet.ts` `fitsOnSheet` on
 * `ir/sheet.ts` `sheetExtents`.
 */

import { checkedOptions } from "./plugin-input.js";
import { resolvePlan } from "./resolve-full.js";
import type { PlanNode, TitleNode } from "./ast.js";
import type { AnalyzeOptions } from "./analyze.js";
import { titleRows } from "./chrome-layout.js";
import { clusterEnd } from "./text-metrics.js";
import { titleRowFits, titleValueFits } from "./title-fit.js";
import { lineStartsOf, offsetToLineCol, sourceLineAt, type Span } from "./diagnostics.js";
import { escapeStr } from "./expr-source.js";
import { withStepMeter } from "./expr.js";
import { Data } from "./fix-apply.js";
import { type FurnishCodes, furnishStage, gainedCodes, JUDGED_BY_PIECES, siteKey } from "./furnish.js";
import {
  axesDrawn,
  drawnView,
  type ResolvedPlan,
  type RFurniture,
  type ROutdoor,
  type RRoom,
  sheetExtents,
} from "./ir.js";
import { lex, type Token } from "./lexer.js";
import { ADVISORY_CODE_PROFILES, LINT_PROFILES, lintAfterCompile } from "./lint.js";
import { fmt3 } from "./num-format.js";
import { parse } from "./parser.js";
import { compileUncached } from "./compile-uncached.js";
import { BUILTIN_REGISTRY, createRegistry, type Registry } from "./registry.js";
import { sourceConflicts } from "./repair.js";
import {
  AUTO_SCALE_DENOMINATORS,
  type DrawnAt,
  type DrawnExtent,
  drawingOverrun,
  fitsOnSheet,
  tableRowOverrun,
  PAPER_ORIENTATIONS,
  PAPER_SIZES,
  type PaperSpec,
  paperMm,
  scaleDenominator,
  SHEET_MM,
} from "./sheet.js";
import { storeyStampAreas } from "./analyze/stamp-areas.js";
import { planLegend, planTableRows, planTableWidth } from "./sheet-tables.js";
import { exteriorDoorCells } from "./opening-schedule.js";
import { PLAIN_SHEET_TEXT, sheetText } from "./sheet-text.js";
import { maxOf } from "./many.js";

/** The stages `finish` is made of, as `--only` names them. */
export const FINISH_STAGES = ["sheet", "furnish"] as const;
export type FinishStage = (typeof FINISH_STAGES)[number];
/** The stages this version can run. */
export const FINISH_STAGES_AVAILABLE: readonly FinishStage[] = ["sheet", "furnish"];
/** The order a full run takes them in: a `legend all`'s rows depend on the furniture. */
export const FINISH_STAGE_ORDER: readonly FinishStage[] = ["furnish", "sheet"];

/** The statements `finish` may write: the six sheet statements, and `furniture`. */
export type FinishStatement = "paper" | "scale" | "dims" | "title" | "schedule" | "legend" | "furniture";

export interface FinishOptions extends AnalyzeOptions {
  /** Run only this stage. Default: every stage, `furnish` then `sheet`. */
  only?: FinishStage;
  /**
   * Allow `paper` and `scale` — and nothing else — to be REPLACED when the drawing does
   * not fit the sheet the author declared. Default `false`: an authored sheet is kept and
   * the misfit is reported in `unresolved`.
   */
  reissue?: boolean;
}

export interface FinishChange {
  stage: FinishStage;
  /** `added`: a statement the plan did not have. `replaced`: `paper`/`scale` under `reissue`. */
  kind: "added" | "replaced";
  statement: FinishStatement;
  /** The statement as written into the source. */
  text: string;
  /** The statement it replaced (a `replaced` change only). */
  from?: string;
  /** Where in the ORIGINAL source: an empty span at the insertion point, or the replaced range. */
  span: Span;
  reason: string;
  /** The room a `furniture` statement was written for (the `furnish` stage only). */
  room?: string;
  /** The storey of {@link room} on a plan of several: the same id on two levels is two rooms. */
  level?: number;
}

export interface FinishNote {
  stage: FinishStage;
  /** The statement the note is about, when it is about one. */
  statement?: FinishStatement;
  /**
   * The room the note is about, when the `furnish` stage left one empty (every such room has a
   * note, one the furnish table has no row for included), or found one that holds furniture but
   * lacks a piece its use requires, or one `W_ROOM_MISSING_DEFINING` warns of (each named in
   * `reason`; never topped up).
   */
  room?: string;
  /** The storey of {@link room} on a plan of several: the same id on two levels is two rooms. */
  level?: number;
  /**
   * The diagnostic codes furnishing that room, or writing that sheet statement, would have raised;
   * or `W_ROOM_MISSING_DEFINING` on a room that holds furniture, where `lint` still warns of it;
   * or, on a `paper` note, `E_STEP_LIMIT` when the step budget stopped the stage choosing the sheet.
   */
  codes?: string[];
  /**
   * Set on a note that declines nothing the plan needs: `outside-table` is a room the `furnish`
   * stage has no pieces for, with nothing on its floor. Absent on a note the author must act on.
   * Read this, never `reason`, to tell the two apart.
   */
  scope?: "outside-table";
  reason: string;
  /** The authored statement the note points at, when there is one in this source. Absent on a room
   *  whose statement is in an imported file. */
  span?: Span;
}

export interface FinishResult {
  /** The finished `.arch` source. Byte-identical to the input when nothing was added. */
  source: string;
  changes: FinishChange[];
  /** What `finish` declined to do, and why. */
  unresolved: FinishNote[];
  /** True when at least one change was applied. */
  changed: boolean;
}

/** Below this many millimetres ON PAPER the short facade has no room for three chains. */
const SHORT_FACADE_MM = 60;
/** Sheets tried before A0, smallest first; A0 is the last resort at every scale. */
const USUAL_SIZES = PAPER_SIZES.filter((s) => s !== "A0");

const untouched = (source: string, unresolved: FinishNote[]): StageRun => ({
  source,
  changes: [],
  unresolved,
  changed: false,
  ops: [],
});

/** One edit of a stage, in the coordinates of the source that stage was given. */
type Op = readonly [start: number, end: number, bytes: string];
type StageRun = FinishResult & { ops: readonly Op[] };

/** Where an offset of a stage's OUTPUT stood in its input. */
function mapBack(pos: number, ops: readonly Op[]): number {
  let delta = 0;
  for (const [start, end, bytes] of [...ops].sort((p, q) => p[0] - q[0] || p[1] - q[1])) {
    const at = start + delta;
    if (pos < at) break;
    if (pos < at + bytes.length) return start;
    if (pos === at + bytes.length && bytes.length > 0) return end;
    delta += bytes.length - (end - start);
  }
  return pos - delta;
}

/**
 * Finish a plan. See the module header for the contract; `opts.world`/`opts.plugins` are
 * the ones `compile()` takes, so a plan with `import`s is measured on the same modules.
 *
 * The fixpoint law is held by construction as well as by test: the stages run once, in
 * order, and each is then run on the result. A result any stage would edit again is not
 * returned; the source comes back untouched.
 */
export function finish(source: string, opts: FinishOptions = {}): FinishResult {
  if (opts.only !== undefined && !FINISH_STAGES_AVAILABLE.includes(opts.only)) {
    return result(
      untouched(source, [
        {
          stage: opts.only,
          reason: `the \`${opts.only}\` stage is not available — this version runs: ${FINISH_STAGES_AVAILABLE.join(", ")}`,
        },
      ]),
    );
  }
  const env: AnalyzeOptions = checkedOptions({
    ...(opts.world ? { world: opts.world } : {}),
    ...(opts.plugins !== undefined ? { plugins: opts.plugins } : {}),
  });
  const memo: CodesMemo = new Map();
  const stages = opts.only !== undefined ? [opts.only] : FINISH_STAGE_ORDER;
  const last = stages[stages.length - 1]!;
  if (codesOf(source, env, memo).errors)
    return result(
      untouched(source, [
        { stage: last, reason: "the plan does not compile — fix its errors first; nothing was changed" },
      ]),
    );
  const run = (stage: FinishStage, src: string): StageRun => {
    if (stage === "sheet") return sheetStage(src, env, opts.reissue === true, (s) => codesOf(s, env, memo));
    const r = furnishStage(src, env, (s) => codesOf(s, env, memo));
    return {
      source: r.source,
      changes: r.changes,
      unresolved: r.unresolved,
      changed: r.changed,
      ops: r.inserts.map(({ at, text }) => [at, at, text] as const),
    };
  };

  // Spans are reported in the caller's source: each one is carried back through the edits
  // of every stage that ran before the one that produced it.
  const history: Array<readonly Op[]> = [];
  const original = (span: Span): Span => {
    let { start, end } = span;
    for (let i = history.length - 1; i >= 0; i--) {
      start = mapBack(start, history[i]!);
      end = mapBack(end, history[i]!);
    }
    return { start, end: Math.max(start, end) };
  };
  let current = source;
  const changes: FinishChange[] = [];
  const unresolved: FinishNote[] = [];
  for (const stage of stages) {
    const r = run(stage, current);
    for (const n of r.unresolved) unresolved.push(n.span ? { ...n, span: original(n.span) } : n);
    if (!r.changed) continue;
    for (const c of r.changes) changes.push({ ...c, span: original(c.span) });
    history.push(r.ops);
    current = r.source;
  }
  if (changes.length === 0) return result(untouched(source, unresolved));
  // The self-check: a result a stage would itself edit again is not finished, so it is not
  // returned as one.
  const unsettled = stages.find((stage) => run(stage, current).changed);
  if (unsettled !== undefined)
    return result(
      untouched(source, [
        ...unresolved,
        {
          stage: unsettled,
          reason: `the \`${unsettled}\` stage did not settle on its own result — nothing was changed`,
        },
      ]),
    );
  return { source: current, changes, unresolved, changed: true };
}

/** A stage's run without its edit list — the public shape. */
const result = ({ source, changes, unresolved, changed }: StageRun): FinishResult => ({
  source,
  changes,
  unresolved,
  changed,
});

// ---------------------------------------------------------------------------
// what the plan has, and what its sheet has to hold
// ---------------------------------------------------------------------------

type Codes = FurnishCodes;
/** One `finish` call measures each source once: the result it checks is the input it settles on. */
type CodesMemo = Map<string, Codes>;

/**
 * The names of the profiles that change at least one THRESHOLD: the never-worse law holds under
 * each. `assumeDwelling` is not a threshold, so a profile whose only key it is
 * (`residential-basic`) is left out: furniture can create none of the codes it gates (they read
 * doors, windows and the entrance, and `W_WET_ROOM_DOOR`'s kitchen-fixture arm runs under every
 * reading), so a third lint per candidate would measure nothing the default does not.
 */
export function stricterProfileNames(profiles: Readonly<Record<string, object>>): string[] {
  return Object.keys(profiles).filter((p) => Object.keys(profiles[p]!).some((k) => k !== "assumeDwelling"));
}

/** {@link stricterProfileNames} over the built-in {@link LINT_PROFILES}, less the advisory-code
 *  ones. The rule: the never-worse law holds under the default ruleset and the universal advisory
 *  profiles, never under a jurisdiction's ({@link ADVISORY_CODE_PROFILES}; ADR 0024 decision 6,
 *  amended 2026-10-25). */
export const STRICTER_PROFILES: readonly string[] = stricterProfileNames(LINT_PROFILES).filter(
  (p) => !ADVISORY_CODE_PROFILES.includes(p),
);

/**
 * The diagnostic codes of a source as multisets: compile's with lint's under the default
 * ruleset, and lint's under every profile that differs from it.
 */
export function codesOf(source: string, env: AnalyzeOptions, memo: CodesMemo): Codes {
  const hit = memo.get(source);
  if (hit) return hit;
  const compiled = compileUncached(source, env);
  const storeys = new Map<string, Map<string, number>>();
  /** The codes of `diags` as a multiset, and each storey's, under `ruleset`. */
  const count = (diags: ReadonlyArray<{ code?: string; level?: number }>, ruleset = ""): Map<string, number> => {
    const m = new Map<string, number>();
    for (const d of diags) {
      m.set(d.code ?? "", (m.get(d.code ?? "") ?? 0) + 1);
      if (d.level === undefined) continue;
      const key = `${ruleset}|${d.level}`;
      const s = storeys.get(key) ?? new Map<string, number>();
      storeys.set(key, s);
      s.set(d.code ?? "", (s.get(d.code ?? "") ?? 0) + 1);
    }
    return m;
  };
  const linted = lintAfterCompile(source, env);
  const codes = count([...compiled.diagnostics, ...linted]);
  const lacking = new Set(linted.filter((d) => d.code === JUDGED_BY_PIECES && !d.expectation).map(siteKey));
  const errors = compiled.diagnostics.some((d) => d.severity === "error");
  const profiles = new Map<string, Map<string, number>>();
  if (!errors)
    for (const profile of STRICTER_PROFILES)
      profiles.set(profile, count(lintAfterCompile(source, { ...env, profile }), profile));
  const out: Codes = { errors, codes, profiles, lacking, ...(storeys.size > 0 ? { storeys } : {}) };
  memo.set(source, out);
  return out;
}

/** What the fit rule needs from the geometry: the largest building extent over the storeys,
 *  and each storey's drawn extent at a denominator, which `resolve()` tests one by one
 *  (`drawingOverrun`). */
interface Measured {
  building: { w: number; h: number };
  /** Each storey's drawn extent at a denominator, or null once {@link limited} is true. */
  drawnAt: (denom: number) => readonly DrawnExtent[] | null;
  /** Placing the sized opening tags at the scales tried has crossed the step budget. */
  limited: () => boolean;
  storeys: ResolvedPlan[];
  /** Each storey's exterior doors' ROOM(S) cells, derived once under its share of the building's
   *  allowance (`exteriorDoorCells`); undefined where it could not pay or nothing asks for them. */
  exteriorCells: (string[] | undefined)[];
  multiStorey: boolean;
}

/**
 * The `paper` note of a sheet stage whose fit search {@link Measured.limited} stopped: a fresh object
 * per call. It names only what the author left unwritten (what is written stays as it is), and points
 * at the author's `paper`, else their `scale`, when there is one.
 */
const tagLimitNote = (plan: PlanNode): FinishNote => {
  const missing = [...(plan.paper ? [] : ["`paper`"]), ...(plan.scale !== undefined ? [] : ["`scale`"])];
  const span = plan.paperSpan ?? plan.scaleSpan;
  const added =
    missing.length === 0
      ? "the authored `paper` and `scale` were kept"
      : `${missing.join(" and ")} ${missing.length === 1 ? "was" : "were"} not added`;
  // With a written `scale` the fit tries that one scale; without, every scale it may choose.
  const where = plan.scale !== undefined ? "at the authored scale" : "at each scale the sheet fit tried";
  return {
    stage: "sheet",
    statement: "paper",
    codes: ["E_STEP_LIMIT"],
    reason: `placing the sized opening tags ${where} crossed the evaluation step budget, so no sheet was chosen — ${added}`,
    ...(span ? { span } : {}),
  };
};

/**
 * The drawn extents at a denominator, for a plan with `schedule openings sizes`. Each storey's sized
 * tags are placed again at every denominator the fit rule tries, which `resolve()` never metered
 * here. They are placed at most once per storey and denominator, on one evaluation-step meter for the
 * whole stage that each placement charges before it inserts or probes (`tagsAt`, `src/ir/sheet.ts`).
 * Past the budget it answers null from then on and places nothing more: no sheet is chosen.
 */
function meteredDrawnAt(extents: readonly ReturnType<typeof sheetExtents>[]): {
  drawnAt: Measured["drawnAt"];
  limited: Measured["limited"];
} {
  const placed = new Map<number, DrawnExtent[]>();
  let used = 0;
  let limited = false;
  const drawnAt = (denom: number): readonly DrawnExtent[] | null => {
    const hit = placed.get(denom);
    if (hit || limited) return hit ?? null;
    const row: DrawnExtent[] = [];
    for (const e of extents) {
      const run = withStepMeter(used, () => e.tagsAt(denom));
      used = run.used;
      if ("signal" in run) {
        limited = true;
        return null;
      }
      // The frames are cached at this denominator, so `drawn` places nothing again.
      row.push(e.drawn(denom));
    }
    placed.set(denom, row);
    return row;
  };
  return { drawnAt, limited: () => limited };
}

function measure(plans: ResolvedPlan[], multiStorey: boolean, registry: Registry): Measured {
  // The sheet is fitted to the storeys as drawn (B3a: a `status demolish` wall is drawn).
  const storeys = plans.map(drawnView);
  const building = { w: 0, h: 0 };
  const extents: ReturnType<typeof sheetExtents>[] = [];
  const drawn: ((denom: number) => DrawnExtent)[] = [];
  for (const [i, ir] of storeys.entries()) {
    // A `dims auto` this stage may add draws the curves' call-outs too: measured as if it did.
    const e = sheetExtents(
      ir.elements,
      ir.walls,
      ir.siteBoundary,
      registry,
      ir.sheetText,
      ir.autoDims ?? "all",
      ir.axes,
      ir.openingScheduleSizes,
      ir.schedule ? undefined : storeyStampAreas(plans[i]!),
    );
    building.w = Math.max(building.w, e.building.w);
    building.h = Math.max(building.h, e.building.h);
    extents.push(e);
    drawn.push(e.drawn);
  }
  const plain: DrawnAt = (denom) => drawn.map((d) => d(denom));
  const at = storeys.some((ir) => ir.openingScheduleSizes)
    ? meteredDrawnAt(extents)
    : { drawnAt: plain, limited: () => false };
  const exteriorCells = storeys.map((ir) =>
    exteriorDoorCells({ ...ir, text: sheetText(ir.sheetText?.entries) }, storeys.length),
  );
  return { building, ...at, storeys, exteriorCells, multiStorey };
}

/** The deepest margin-table band any storey would draw with these two tables on or off, and each
 *  storey's row width (sheet mm, in storey order), as `resolve()` reserves and measures them. */
function tableRows(m: Measured, schedule: boolean, legend: boolean): { tableRows: number; widths: number[] } {
  let rows = 0;
  const widths: number[] = [];
  for (const [i, ir] of m.storeys.entries()) {
    const tables = {
      schedule: schedule ? ("rooms" as const) : undefined,
      legend,
      // A `legend all` the plan writes; the `legend` this stage adds is the plain one.
      legendAll: ir.legendAll,
      rooms: ir.elements.filter((e): e is RRoom => e.kind === "room"),
      zones: ir.zones,
      walls: ir.walls,
      furniture: ir.elements.filter((e): e is RFurniture => e.kind === "furniture"),
      outdoor: ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor"),
      // Authored tables the drawing will carry in the same band, counted as `resolve()` counts them.
      openingSchedule: ir.openingSchedule,
      outdoorSchedule: ir.outdoorSchedule,
      fixtureTable: ir.fixtureTable,
      elements: ir.elements,
      notes: ir.notes,
      _zoneFills: ir._zoneFills,
    };
    rows = Math.max(rows, planTableRows(tables));
    widths.push(
      planTableWidth(
        { ...tables, text: sheetText(ir.sheetText?.entries), exteriorCells: m.exteriorCells[i] },
        SHEET_MM.ref,
      ),
    );
  }
  return { tableRows: rows, widths };
}

/**
 * Would the plain `legend` this stage adds draw a table on any storey? Read off the legend's own
 * rows ({@link planLegend}), never the band's depth, which a `notes` or `schedule openings` table
 * fills whether or not the legend lists anything (SR7.34 review M2).
 */
function legendDraws(m: Measured): boolean {
  return m.storeys.some(
    (ir) =>
      planLegend({
        rooms: ir.elements.filter((e): e is RRoom => e.kind === "room"),
        walls: ir.walls,
        furniture: ir.elements.filter((e): e is RFurniture => e.kind === "furniture"),
        outdoor: ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor"),
        elements: ir.elements,
        _zoneFills: ir._zoneFills,
      }) !== null,
  );
}

/** Which of the four non-sheet statements a candidate carries (authored or to be added). */
interface Extras {
  dims: boolean;
  title: boolean;
  schedule: boolean;
  legend: boolean;
}

/**
 * `s` as an ArchLang string literal, written by the language's own escaper
 * (`escapeStr`) — or null when the lexer would not read that literal back as exactly `s`.
 * `JSON.stringify` is not that escaper: the lexer knows the newline escape and takes any
 * other escaped character literally, so JSON's tab and unicode escapes do not round-trip.
 */
function stringLiteral(s: string): string | null {
  // In a CR-only file a literal CR needs a backslash to stay inside the string.
  const text = `"${escapeStr(s).replaceAll("\r", "\\\r")}"`;
  const { tokens, errors } = lex(text);
  const [tok, end] = tokens;
  return errors.length === 0 && tok?.type === "string" && tok.value === s && end?.type === "eof" ? text : null;
}

/** The mark a project value shortened to fit its row ends with. */
const CUT_MARK = "…";
/** What a shortened value never ends on before {@link CUT_MARK}: a space, or a joining mark. */
const TRAILING = new Set([" ", "\t", ",", ";", ":", "(", "-", "–", "—", "/", "&"]);

// SR4b.7 also rules out a title ending just before ANY mark, even one outside
// the drawing subset. Freeze the old General_Category M veto to Unicode 17.0
// (contiguous ranges of Mark in DerivedGeneralCategory.txt) across engines.
export const TITLE_EXTENDER = new RegExp(
  "^[\u200d\u{1f3fb}-\u{1f3ff}\u{e0020}-\u{e007f}" +
    "\u0300-\u036f\u0483-\u0489\u0591-\u05bd\u05bf\u05c1-\u05c2\u05c4-\u05c5\u05c7\u0610-\u061a\u064b-\u065f" +
    "\u0670\u06d6-\u06dc\u06df-\u06e4\u06e7-\u06e8\u06ea-\u06ed\u0711\u0730-\u074a\u07a6-\u07b0\u07eb-\u07f3" +
    "\u07fd\u0816-\u0819\u081b-\u0823\u0825-\u0827\u0829-\u082d\u0859-\u085b\u0897-\u089f\u08ca-\u08e1" +
    "\u08e3-\u0903\u093a-\u093c\u093e-\u094f\u0951-\u0957\u0962-\u0963\u0981-\u0983\u09bc\u09be-\u09c4" +
    "\u09c7-\u09c8\u09cb-\u09cd\u09d7\u09e2-\u09e3\u09fe\u0a01-\u0a03\u0a3c\u0a3e-\u0a42\u0a47-\u0a48" +
    "\u0a4b-\u0a4d\u0a51\u0a70-\u0a71\u0a75\u0a81-\u0a83\u0abc\u0abe-\u0ac5\u0ac7-\u0ac9\u0acb-\u0acd" +
    "\u0ae2-\u0ae3\u0afa-\u0aff\u0b01-\u0b03\u0b3c\u0b3e-\u0b44\u0b47-\u0b48\u0b4b-\u0b4d\u0b55-\u0b57" +
    "\u0b62-\u0b63\u0b82\u0bbe-\u0bc2\u0bc6-\u0bc8\u0bca-\u0bcd\u0bd7\u0c00-\u0c04\u0c3c\u0c3e-\u0c44" +
    "\u0c46-\u0c48\u0c4a-\u0c4d\u0c55-\u0c56\u0c62-\u0c63\u0c81-\u0c83\u0cbc\u0cbe-\u0cc4\u0cc6-\u0cc8" +
    "\u0cca-\u0ccd\u0cd5-\u0cd6\u0ce2-\u0ce3\u0cf3\u0d00-\u0d03\u0d3b-\u0d3c\u0d3e-\u0d44\u0d46-\u0d48" +
    "\u0d4a-\u0d4d\u0d57\u0d62-\u0d63\u0d81-\u0d83\u0dca\u0dcf-\u0dd4\u0dd6\u0dd8-\u0ddf\u0df2-\u0df3\u0e31" +
    "\u0e34-\u0e3a\u0e47-\u0e4e\u0eb1\u0eb4-\u0ebc\u0ec8-\u0ece\u0f18-\u0f19\u0f35\u0f37\u0f39\u0f3e-\u0f3f" +
    "\u0f71-\u0f84\u0f86-\u0f87\u0f8d-\u0f97\u0f99-\u0fbc\u0fc6\u102b-\u103e\u1056-\u1059\u105e-\u1060" +
    "\u1062-\u1064\u1067-\u106d\u1071-\u1074\u1082-\u108d\u108f\u109a-\u109d\u135d-\u135f\u1712-\u1715" +
    "\u1732-\u1734\u1752-\u1753\u1772-\u1773\u17b4-\u17d3\u17dd\u180b-\u180d\u180f\u1885-\u1886\u18a9" +
    "\u1920-\u192b\u1930-\u193b\u1a17-\u1a1b\u1a55-\u1a5e\u1a60-\u1a7c\u1a7f\u1ab0-\u1add\u1ae0-\u1aeb" +
    "\u1b00-\u1b04\u1b34-\u1b44\u1b6b-\u1b73\u1b80-\u1b82\u1ba1-\u1bad\u1be6-\u1bf3\u1c24-\u1c37\u1cd0-\u1cd2" +
    "\u1cd4-\u1ce8\u1ced\u1cf4\u1cf7-\u1cf9\u1dc0-\u1dff\u20d0-\u20f0\u2cef-\u2cf1\u2d7f\u2de0-\u2dff" +
    "\u302a-\u302f\u3099-\u309a\ua66f-\ua672\ua674-\ua67d\ua69e-\ua69f\ua6f0-\ua6f1\ua802\ua806\ua80b" +
    "\ua823-\ua827\ua82c\ua880-\ua881\ua8b4-\ua8c5\ua8e0-\ua8f1\ua8ff\ua926-\ua92d\ua947-\ua953\ua980-\ua983" +
    "\ua9b3-\ua9c0\ua9e5\uaa29-\uaa36\uaa43\uaa4c-\uaa4d\uaa7b-\uaa7d\uaab0\uaab2-\uaab4\uaab7-\uaab8" +
    "\uaabe-\uaabf\uaac1\uaaeb-\uaaef\uaaf5-\uaaf6\uabe3-\uabea\uabec-\uabed\ufb1e\ufe00-\ufe0f\ufe20-\ufe2f" +
    "\u{101fd}\u{102e0}\u{10376}-\u{1037a}\u{10a01}-\u{10a03}\u{10a05}-\u{10a06}\u{10a0c}-\u{10a0f}" +
    "\u{10a38}-\u{10a3a}\u{10a3f}\u{10ae5}-\u{10ae6}\u{10d24}-\u{10d27}\u{10d69}-\u{10d6d}\u{10eab}-\u{10eac}" +
    "\u{10efa}-\u{10eff}\u{10f46}-\u{10f50}\u{10f82}-\u{10f85}\u{11000}-\u{11002}\u{11038}-\u{11046}\u{11070}" +
    "\u{11073}-\u{11074}\u{1107f}-\u{11082}\u{110b0}-\u{110ba}\u{110c2}\u{11100}-\u{11102}\u{11127}-\u{11134}" +
    "\u{11145}-\u{11146}\u{11173}\u{11180}-\u{11182}\u{111b3}-\u{111c0}\u{111c9}-\u{111cc}\u{111ce}-\u{111cf}" +
    "\u{1122c}-\u{11237}\u{1123e}\u{11241}\u{112df}-\u{112ea}\u{11300}-\u{11303}\u{1133b}-\u{1133c}" +
    "\u{1133e}-\u{11344}\u{11347}-\u{11348}\u{1134b}-\u{1134d}\u{11357}\u{11362}-\u{11363}\u{11366}-\u{1136c}" +
    "\u{11370}-\u{11374}\u{113b8}-\u{113c0}\u{113c2}\u{113c5}\u{113c7}-\u{113ca}\u{113cc}-\u{113d0}\u{113d2}" +
    "\u{113e1}-\u{113e2}\u{11435}-\u{11446}\u{1145e}\u{114b0}-\u{114c3}\u{115af}-\u{115b5}\u{115b8}-\u{115c0}" +
    "\u{115dc}-\u{115dd}\u{11630}-\u{11640}\u{116ab}-\u{116b7}\u{1171d}-\u{1172b}\u{1182c}-\u{1183a}" +
    "\u{11930}-\u{11935}\u{11937}-\u{11938}\u{1193b}-\u{1193e}\u{11940}\u{11942}-\u{11943}\u{119d1}-\u{119d7}" +
    "\u{119da}-\u{119e0}\u{119e4}\u{11a01}-\u{11a0a}\u{11a33}-\u{11a39}\u{11a3b}-\u{11a3e}\u{11a47}" +
    "\u{11a51}-\u{11a5b}\u{11a8a}-\u{11a99}\u{11b60}-\u{11b67}\u{11c2f}-\u{11c36}\u{11c38}-\u{11c3f}" +
    "\u{11c92}-\u{11ca7}\u{11ca9}-\u{11cb6}\u{11d31}-\u{11d36}\u{11d3a}\u{11d3c}-\u{11d3d}\u{11d3f}-\u{11d45}" +
    "\u{11d47}\u{11d8a}-\u{11d8e}\u{11d90}-\u{11d91}\u{11d93}-\u{11d97}\u{11ef3}-\u{11ef6}\u{11f00}-\u{11f01}" +
    "\u{11f03}\u{11f34}-\u{11f3a}\u{11f3e}-\u{11f42}\u{11f5a}\u{13440}\u{13447}-\u{13455}\u{1611e}-\u{1612f}" +
    "\u{16af0}-\u{16af4}\u{16b30}-\u{16b36}\u{16f4f}\u{16f51}-\u{16f87}\u{16f8f}-\u{16f92}\u{16fe4}" +
    "\u{16ff0}-\u{16ff1}\u{1bc9d}-\u{1bc9e}\u{1cf00}-\u{1cf2d}\u{1cf30}-\u{1cf46}\u{1d165}-\u{1d169}" +
    "\u{1d16d}-\u{1d172}\u{1d17b}-\u{1d182}\u{1d185}-\u{1d18b}\u{1d1aa}-\u{1d1ad}\u{1d242}-\u{1d244}" +
    "\u{1da00}-\u{1da36}\u{1da3b}-\u{1da6c}\u{1da75}\u{1da84}\u{1da9b}-\u{1da9f}\u{1daa1}-\u{1daaf}" +
    "\u{1e000}-\u{1e006}\u{1e008}-\u{1e018}\u{1e01b}-\u{1e021}\u{1e023}-\u{1e024}\u{1e026}-\u{1e02a}\u{1e08f}" +
    "\u{1e130}-\u{1e136}\u{1e2ae}\u{1e2ec}-\u{1e2ef}\u{1e4ec}-\u{1e4ef}\u{1e5ee}-\u{1e5ef}\u{1e6e3}\u{1e6e6}" +
    "\u{1e6ee}-\u{1e6ef}\u{1e6f5}\u{1e8d0}-\u{1e8d6}\u{1e944}-\u{1e94a}\u{e0100}-\u{e01ef}" +
    "]",
  "u",
);

/**
 * Keep the longest prefix that fits with the ellipsis, preferring whole words when they
 * retain at least half its code points. Use the same row tests as W_TITLE_OVERFLOW.
 */
export function fittedProject(name: string, caption: string | null): string | null {
  const fits = (v: string): boolean => titleValueFits(v) && (caption === null || titleRowFits(caption, v));
  if (fits(name)) return name;
  let kept = "";
  let words = "";
  for (let start = 0; start < name.length; ) {
    if (name[start] === " " || name[start] === "\t") words = kept;
    const end = clusterEnd(name, start);
    // Preserve the title's additional exclusions for marks outside the drawing subset,
    // subdivision flag tags and joiners (SR4b.7).
    if (!TRAILING.has(name[end - 1]!) && name[end - 1] !== "\u200d" && !TITLE_EXTENDER.test(name.slice(end, end + 2))) {
      const prefix = name.slice(0, end);
      if (!fits(prefix + CUT_MARK)) break;
      kept = prefix;
    }
    start = end;
  }
  if (!kept) return null;
  return (2 * Array.from(words).length >= Array.from(kept).length ? words : kept) + CUT_MARK;
}

// ---------------------------------------------------------------------------
// the sheet stage
// ---------------------------------------------------------------------------

/**
 * The sheet stage. `codes` measures a source (`finish` passes {@link codesOf} over its memo);
 * it is called once for the input and at most {@link SHEET_MAX_CHECKS} times after that.
 *
 * When the whole set of statements breaks the never-worse law the stage degrades instead of
 * giving up: `dims auto all` falls back to `dims auto overall`, then to no `dims auto`; if
 * that is not enough, the statements are tried one at a time in a fixed order and each one
 * that passes is kept. What was left out is reported in `unresolved`, with the codes it
 * would have raised.
 *
 * On a plan with `schedule openings sizes` the tag placements the fit rule asks for are held to
 * one step budget ({@link meteredDrawnAt}). Past it no sheet is chosen, as when none holds the
 * drawing: the `paper` and `scale` the author left unwritten are not added, with one `E_STEP_LIMIT` note, and the
 * rest are written.
 */
export function sheetStage(
  source: string,
  env: AnalyzeOptions,
  reissue: boolean,
  codes: (source: string) => Codes,
): StageRun {
  const registry = env.plugins?.length ? createRegistry(env.plugins) : BUILTIN_REGISTRY;
  const before = codes(source);
  const { plan } = parse(source, registry);
  const resolved = resolvePlan(source, env);
  if (before.errors || !plan || !resolved.ir || plan.bodyStart === undefined) {
    return untouched(source, [
      { stage: "sheet", reason: "the plan does not compile — fix its errors first; nothing was changed" },
    ]);
  }
  const multiStorey = resolved.levels.length > 0;
  const m = measure(multiStorey ? resolved.levels.map((l) => l.ir) : [resolved.ir], multiStorey, registry);
  const unresolved: FinishNote[] = [];

  // --- what is missing ------------------------------------------------------
  const handDims = m.storeys.some((ir) => ir.elements.some((e) => e.kind === "dim"));
  const hasRooms = m.storeys.some((ir) => ir.elements.some((e) => e.kind === "room"));
  const name = plan.name.trim();
  // The caption a `sheet text` writes for the project row, when it is not the English one: the
  // row is then judged with it (`W_TITLE_OVERFLOW`).
  const written = plan.sheetText ? sheetText(plan.sheetText.entries).word("project") : null;
  const caption = written !== null && written !== PLAIN_SHEET_TEXT.word("project") ? written : null;
  // The name as the row holds it (shortened when it does not), or null when nothing of it fits.
  const shown = name === "" ? null : fittedProject(plan.name, caption);
  // That value as a string literal that lexes back to exactly it, or null.
  const project = shown === null ? null : stringLiteral(shown);
  const want: Extras = {
    dims: plan.autoDims === undefined && !handDims,
    title: plan.title === undefined && !plan.hide?.title && name !== "" && project !== null,
    schedule: plan.schedule === undefined && hasRooms,
    // Only a `legend` that draws a row: a plain one with nothing to list draws no table.
    legend: plan.legend !== true && legendDraws(m),
  };
  if (plan.autoDims === undefined && handDims)
    unresolved.push({
      stage: "sheet",
      statement: "dims",
      reason: "the plan has hand-written `dim` lines, so `dims auto` was not added — add it yourself if you want both",
    });
  if (plan.title === undefined && !plan.hide?.title && name === "")
    unresolved.push({
      stage: "sheet",
      statement: "title",
      reason: "the plan has no name to put in a title block — name the plan, or write the `title` yourself",
    });

  if (plan.title === undefined && !plan.hide?.title && name !== "" && shown === null)
    unresolved.push({
      stage: "sheet",
      statement: "title",
      reason:
        caption === null
          ? "the plan's name is wider than the title block's project row and has nothing to keep when shortened — write the `title` yourself"
          : `no part of the plan's name fits the title block's project row beside the caption \`sheet text\` writes for it ("${caption}"), so no title block was added — shorten that caption, or write the \`title\` yourself`,
    });
  else if (plan.title === undefined && !plan.hide?.title && name !== "" && project === null)
    unresolved.push({
      stage: "sheet",
      statement: "title",
      reason: "the plan's name cannot be written back as a string literal — write the `title` yourself",
    });

  // --- the fit rule, on a candidate set of statements -------------------------
  const has: Extras = {
    dims: plan.autoDims !== undefined,
    title: plan.title !== undefined,
    schedule: plan.schedule !== undefined,
    legend: plan.legend === true,
  };
  const newTitle: TitleNode = { project: shown ?? plan.name, line: 0 };
  const fits = (paper: PaperSpec, denom: number, add: Extras): boolean => {
    const { w, h } = paperMm(paper.size, paper.orientation);
    const title = plan.title ?? (add.title ? newTitle : undefined);
    const row = tableRows(m, has.schedule || add.schedule, has.legend || add.legend);
    const input = {
      autoDims: plan.autoDims ?? add.dims,
      // The same placeholder scale `resolve()` passes: a sheet always carries a SCALE row.
      titleRows: plan.hide?.title ? 0 : titleRows(title, "1:1", m.multiStorey ? { level: 0 } : undefined).length,
      ...(plan.hide?.scale ? { scaleBarHidden: true } : {}),
      ...axesDrawn(m.storeys.flatMap((ir) => ir.axes ?? [])),
      tableRows: row.tableRows,
    };
    // `drawn` contains `building`; both are asked so the two warnings are both ruled out, each
    // with the rule `resolve()` decides it with (the drawing storey by storey).
    const building = { ...input, extent: m.building };
    // Each page's margin-table row across the paper beside its whole left margin, as `resolveSheetDrawn`
    // asks it for `drawingFits` (`tableRowOverrun` with `ink`, which holds whenever its `fits` question does).
    // Past the step budget nothing is measured, so nothing fits (`meteredDrawnAt`).
    const extents = m.drawnAt(denom);
    if (!extents) return false;
    const drawn = extents.map((d, i) => (row.widths[i] ? { ...d, tableWidth: row.widths[i] } : d));
    return (
      fitsOnSheet(w, h, denom, building) &&
      !drawingOverrun(w, h, denom, building, drawn) &&
      !tableRowOverrun(w, h, denom, building, drawn, true)
    );
  };
  /** The smallest sheet that holds the drawing at `denom`: A4→A1 (or A0 alone), landscape first. */
  const smallestSheet = (denom: number, add: Extras, sizes: readonly PaperSpec["size"][]): PaperSpec | null => {
    for (const size of sizes)
      for (const orientation of PAPER_ORIENTATIONS)
        if (fits({ size, orientation }, denom, add)) return { size, orientation };
    return null;
  };
  /** The finest standard scale on the smallest usual sheet; A0 only when A4–A1 hold none. */
  const chooseSheet = (add: Extras): { paper: PaperSpec; denom: number } | null => {
    for (const sizes of [USUAL_SIZES, ["A0"] as const])
      for (const denom of AUTO_SCALE_DENOMINATORS) {
        const paper = smallestSheet(denom, add, sizes);
        if (paper) return { paper, denom };
      }
    return null;
  };
  const finestScale = (paper: PaperSpec, add: Extras): number | null =>
    AUTO_SCALE_DENOMINATORS.find((d) => fits(paper, d, add)) ?? null;

  // Statements are given up in this order when an AUTHORED sheet cannot hold them all.
  const none: Extras = { dims: false, title: false, schedule: false, legend: false };
  const tiers: Extras[] = [want, { ...want, schedule: false, legend: false }, { ...none, title: want.title }, none];

  // --- decide ---------------------------------------------------------------
  const decidedFrom = unresolved.length;
  const authoredDenom = scaleDenominator(plan.scale);
  let add: Extras = want;
  let paper: PaperSpec | undefined; // the paper to WRITE (added or replaced)
  let denom: number | undefined; // the scale to WRITE
  let operative: number | undefined = authoredDenom ?? undefined; // the scale `dims` is chosen at
  const noSheet = "no sheet up to A0 holds the drawing at 1:500";
  // The library's and the MCP tool's word for it. The CLI and the playground put their own in its place
  // (RM9.933): `src/cli/commands-author.ts`, `playground/src/press-panels.ts`.
  const rerun = "rerun with `reissue: true` to let finish choose the sheet";

  if (plan.scale !== undefined && authoredDenom === null) {
    unresolved.push({
      stage: "sheet",
      statement: "scale",
      reason: `\`scale ${plan.scale}\` is not a usable scale, so no sheet was chosen`,
      ...(plan.scaleSpan ? { span: plan.scaleSpan } : {}),
    });
  } else if (!plan.paper && authoredDenom === null) {
    // Neither authored: the whole choice is finish's.
    const pick = chooseSheet(want);
    if (pick) ({ paper, denom } = pick);
    else
      unresolved.push({
        stage: "sheet",
        statement: "paper",
        reason: `${noSheet} — \`paper\` and \`scale\` were not added`,
      });
  } else if (!plan.paper && authoredDenom !== null) {
    // The author set the scale: find the sheet that holds it.
    const at = smallestSheet(authoredDenom, want, USUAL_SIZES) ?? smallestSheet(authoredDenom, want, ["A0"]);
    if (at) paper = at;
    else {
      const pick = reissue ? chooseSheet(want) : null;
      if (pick) ({ paper, denom } = pick);
      else
        unresolved.push({
          stage: "sheet",
          statement: "paper",
          reason: `no sheet up to A0 holds the drawing at the authored \`scale ${plan.scale}\` — \`paper\` was not added${reissue ? "" : `; ${rerun}`}`,
          ...(plan.scaleSpan ? { span: plan.scaleSpan } : {}),
        });
    }
  } else if (plan.paper) {
    // The author chose the paper (and perhaps the scale): keep it while the drawing fits.
    const authored = plan.paper;
    const at = (t: Extras): number | null =>
      authoredDenom !== null ? (fits(authored, authoredDenom, t) ? authoredDenom : null) : finestScale(authored, t);
    const candidates = reissue ? tiers.slice(0, 1) : tiers;
    const tier = candidates.find((t) => at(t) !== null);
    if (tier) {
      add = tier;
      if (authoredDenom === null) denom = at(tier)!;
      for (const [statement, text] of [
        ["dims", "dims auto"],
        ["title", "title"],
        ["schedule", "schedule rooms"],
        ["legend", "legend"],
      ] as const)
        if (want[statement] && !tier[statement])
          unresolved.push({
            stage: "sheet",
            statement,
            reason: `\`${text}\` was not added — with it the drawing does not fit the authored \`paper ${authored.size} ${authored.orientation}\`; ${rerun}`,
            ...(plan.paperSpan ? { span: plan.paperSpan } : {}),
          });
    } else if (reissue) {
      const kept =
        authoredDenom !== null
          ? (smallestSheet(authoredDenom, want, USUAL_SIZES) ?? smallestSheet(authoredDenom, want, ["A0"]))
          : null;
      const pick = kept ? { paper: kept, denom: undefined } : chooseSheet(want);
      if (pick) ({ paper, denom } = pick);
      else {
        add = none;
        unresolved.push({ stage: "sheet", statement: "paper", reason: `${noSheet} — the sheet was left as authored` });
      }
    } else {
      add = none;
      unresolved.push({
        stage: "sheet",
        statement: "paper",
        reason: `the drawing does not fit the authored \`paper ${authored.size} ${authored.orientation}\`${plan.scale ? ` at \`scale ${plan.scale}\`` : ""}, so nothing was added; ${rerun}`,
        ...(plan.paperSpan ? { span: plan.paperSpan } : {}),
      });
    }
  }
  // The step budget stopped the fit search: no sheet was chosen, as when none holds the drawing.
  // What the search concluded about `paper` and `scale` is replaced by that one note.
  if (m.limited()) {
    unresolved.length = decidedFrom;
    add = want;
    paper = undefined;
    denom = undefined;
    operative = authoredDenom ?? undefined;
    unresolved.push(tagLimitNote(plan));
  }
  if (denom !== undefined) operative = denom;

  // --- write: one candidate set of statements, as edits -------------------------
  const paperText = paper ? `paper ${paper.size} ${paper.orientation}` : "";
  const scaleText = denom !== undefined ? `scale 1:${denom}` : "";
  const sheetWhy = (): string => {
    // The largest drawn extent over the storeys, at the scale chosen (a hand `dim` draws at it).
    // A chosen scale was measured (`fits`), so its extents are there.
    const all = m.drawnAt(operative!) ?? [];
    const [w, h] = (["w", "h"] as const).map((k) => Math.max(0, maxOf(all.map((d) => d[k]))));
    return `the finest standard scale that fits the smallest sheet: the drawing measures ${fmt3(w!)}×${fmt3(h!)} mm`;
  };
  const short = Math.min(m.building.w, m.building.h);
  /** The chains a candidate's `dims auto` draws: `all`, or `overall` on a short facade. */
  const dimsAt = (sheet: boolean): DimsPick => {
    const at = sheet ? operative : (authoredDenom ?? undefined);
    return at !== undefined && short / at < SHORT_FACADE_MM
      ? {
          mode: "overall",
          reason: `the plan has no dimensions; the short facade is under ${SHORT_FACADE_MM} mm on paper at 1:${at}, so only the overall chain is drawn`,
        }
      : { mode: "all", reason: "the plan has no dimensions" };
  };
  const write = (pick: Pick): Edits => {
    const edits = new Edits(source, plan);
    if (pick.sheet) {
      if (paper && plan.paper && plan.paperSpan) {
        if (paper.size !== plan.paper.size || paper.orientation !== plan.paper.orientation)
          edits.replace(
            "paper",
            plan.paperSpan,
            paperText,
            "the drawing does not fit the authored sheet (`reissue: true`)",
          );
      } else if (paper)
        edits.addPaper(
          paperText,
          denom !== undefined ? sheetWhy() : `the smallest sheet that holds the drawing at \`scale ${plan.scale}\``,
        );

      if (denom !== undefined && plan.scale !== undefined && plan.scaleSpan) {
        if (denom !== authoredDenom)
          edits.replace(
            "scale",
            plan.scaleSpan,
            scaleText,
            "the drawing does not fit any sheet at the authored scale (`reissue: true`)",
          );
      } else if (denom !== undefined)
        edits.addScale(
          scaleText,
          plan.paper && !paper
            ? `the finest standard scale at which the drawing fits the authored \`paper ${plan.paper.size} ${plan.paper.orientation}\``
            : sheetWhy(),
        );
    }
    if (pick.dims) edits.addSetting("dims", `dims auto ${pick.dims.mode}`, pick.dims.reason);
    if (pick.schedule) edits.addSetting("schedule", "schedule rooms", "the sheet has no room schedule");
    if (pick.legend)
      edits.addSetting(
        "legend",
        "legend",
        "the sheet has no legend for the hatches, wall status or window kinds it draws",
      );
    if (pick.title)
      edits.addTitle(
        `title { project ${project} }`,
        shown === plan.name
          ? "the sheet has no title block; the project is the plan's own name"
          : "the sheet has no title block; the project is the plan's own name, shortened to what its row holds (the title block neither wraps nor shrinks a value)",
      );
    return edits;
  };

  // --- the never-worse law, asked of one candidate ------------------------------
  let was: ReadonlyMap<string, unknown> | undefined;
  /** Each distinct candidate is measured once: at most {@link SHEET_MAX_CHECKS} of them. */
  const tried = new Map<string, Verdict>();
  const check = (edits: Edits): Verdict => {
    if (edits.refusal) return { ok: false, why: edits.refusal, codes: [] };
    let out: string;
    try {
      out = edits.render();
    } catch {
      return { ok: false, why: "the edits could not be placed in the source", codes: [] };
    }
    const hit = tried.get(out);
    if (hit) return hit;
    const verdict = ((): Verdict => {
      const after = codes(out);
      if (after.errors) return { ok: false, why: "the finished plan would not compile", codes: [] };
      const gained = gainedCodes(before, after);
      if (gained.length > 0)
        return {
          ok: false,
          why: `the finished plan would raise ${gained.join(", ")}, which the plan does not have now`,
          codes: gained,
        };
      const wroteSheet = edits.changes.some((c) => c.statement === "paper" || c.statement === "scale");
      if (wroteSheet && (after.codes.has("W_SCALE_OVERFLOW") || after.codes.has("W_DRAWING_OVERFLOW")))
        return { ok: false, why: "the chosen sheet would still overflow", codes: [] };
      const now = sourceConflicts(out, env);
      if (!now)
        return { ok: false, why: "comparing its furniture outlines reached the work limit", codes: ["E_STEP_LIMIT"] };
      was ??= sourceConflicts(source, env)?.conflicts ?? new Map();
      for (const k of now.conflicts.keys())
        if (!was.has(k))
          return {
            ok: false,
            why: "the finished plan would have a furniture conflict the plan does not have now",
            codes: [],
          };
      return { ok: true, out };
    })();
    tried.set(out, verdict);
    return verdict;
  };
  const done = (edits: Edits, out: string, left: FinishNote[]): StageRun => ({
    source: out,
    changes: edits.changes,
    unresolved: [...unresolved, ...left],
    changed: true,
    ops: edits.ops,
  });
  /** A statement the stage left out, and the refusal(s) that left it out. */
  const leftOut = (
    statement: FinishStatement,
    tries: ReadonlyArray<readonly [string, Refusal]>,
    instead = "",
  ): FinishNote => {
    const found = [...new Set(tries.flatMap(([, r]) => r.codes))].sort();
    return {
      stage: "sheet",
      statement,
      ...(found.length > 0 ? { codes: found } : {}),
      reason: `${tries.map(([text, r]) => `\`${text}\` was not added — with it ${r.why}`).join("; ")}${instead}`,
    };
  };
  const OVERALL_INSTEAD = "; `dims auto overall` was added instead";
  /** `dims auto overall` as the fallback for a refused `dims auto all`. */
  const overallAfter = (refused: Refusal): DimsPick => ({
    mode: "overall",
    reason: `the plan has no dimensions; \`dims auto all\` was refused (${refused.codes.join(", ") || refused.why}), so only the overall chain is drawn`,
  });

  // --- the whole set first ------------------------------------------------------
  const full: Pick = {
    sheet: paper !== undefined || denom !== undefined,
    dims: add.dims ? dimsAt(true) : null,
    schedule: add.schedule,
    legend: add.legend,
    title: add.title,
  };
  const whole = write(full);
  if (!whole.refusal && whole.changes.length === 0) return untouched(source, unresolved);
  const first = check(whole);
  if (first.ok) return done(whole, first.out, []);

  // --- degrade, step 1: `dims auto` is the usual cause --------------------------
  // `all`, then `overall`, then none — with every other statement still in.
  if (full.dims) {
    const tries: Array<readonly [string, Refusal]> = [[`dims auto ${full.dims.mode}`, first]];
    if (full.dims.mode === "all") {
      const edits = write({ ...full, dims: overallAfter(first) });
      const v = check(edits);
      if (v.ok) return done(edits, v.out, [leftOut("dims", tries, OVERALL_INSTEAD)]);
      tries.push(["dims auto overall", v]);
    }
    const edits = write({ ...full, dims: null });
    // `dims auto` was the only statement missing: nothing is left to write.
    if (!edits.refusal && edits.changes.length === 0) return untouched(source, [...unresolved, leftOut("dims", tries)]);
    const v = check(edits);
    if (v.ok) return done(edits, v.out, [leftOut("dims", tries)]);
  }

  // --- degrade, step 2: build the set up one statement at a time ----------------
  // In a fixed order — the sheet, the title, the two tables, `dims auto` — a statement is
  // kept when the plan with it (and everything kept so far) passes the check.
  let kept: Pick = { sheet: false, dims: null, schedule: false, legend: false, title: false };
  let best: { edits: Edits; out: string } | null = null;
  const left: FinishNote[] = [];
  const attempt = (pick: Pick): Verdict | null => {
    const edits = write(pick);
    if (!edits.refusal && edits.changes.length === (best?.edits.changes.length ?? 0)) return null; // it writes nothing
    const v = check(edits);
    if (v.ok) {
      kept = pick;
      best = { edits, out: v.out };
    }
    return v;
  };
  if (full.sheet) {
    const v = attempt({ ...kept, sheet: true });
    if (v && !v.ok)
      left.push(
        leftOut(paper ? "paper" : "scale", [[[paperText, scaleText].filter((t) => t !== "").join("` / `"), v]]),
      );
  }
  for (const [statement, text] of [
    ["title", "title"],
    ["schedule", "schedule rooms"],
    ["legend", "legend"],
  ] as const) {
    if (!full[statement]) continue;
    const v = attempt({ ...kept, [statement]: true });
    if (v && !v.ok) left.push(leftOut(statement, [[text, v]]));
  }
  if (full.dims) {
    const natural = dimsAt(kept.sheet);
    const tries: Array<readonly [string, Refusal]> = [];
    const v = attempt({ ...kept, dims: natural });
    if (v && !v.ok) {
      tries.push([`dims auto ${natural.mode}`, v]);
      if (natural.mode === "all") {
        const w = attempt({ ...kept, dims: overallAfter(v) });
        if (w && !w.ok) tries.push(["dims auto overall", w]);
      }
    }
    if (tries.length > 0) left.push(leftOut("dims", tries, kept.dims ? OVERALL_INSTEAD : ""));
  }
  const settled = best as { edits: Edits; out: string } | null;
  if (settled) return done(settled.edits, settled.out, left);
  // No statement passes even on its own: the stage changes nothing.
  return untouched(source, [
    ...unresolved,
    { stage: "sheet", reason: `${first.why} — the sheet stage was rolled back and nothing was changed` },
  ]);
}

/** `dims auto all` or `dims auto overall`, and the reason reported with it. */
interface DimsPick {
  mode: "all" | "overall";
  reason: string;
}
/** One candidate: which of the stage's statements it writes. `sheet` is `paper` with `scale`. */
interface Pick {
  sheet: boolean;
  dims: DimsPick | null;
  schedule: boolean;
  legend: boolean;
  title: boolean;
}
interface Refusal {
  ok: false;
  why: string;
  /** The diagnostic codes the candidate would have gained (empty for any other refusal). */
  codes: string[];
}
type Verdict = { ok: true; out: string } | Refusal;

/**
 * The most candidates one run of the sheet stage measures (a compile, a lint per ruleset and
 * a furniture-conflict pass each), beyond the one measurement of its input: the whole set,
 * `dims auto overall`, no `dims auto`; then the sheet, the title, the two tables, `dims auto`
 * and `dims auto overall`, each on its own.
 */
export const SHEET_MAX_CHECKS = 9;

// ---------------------------------------------------------------------------
// where a statement goes
// ---------------------------------------------------------------------------

/** The plan-level settings a leading run of the body is made of. */
const SETTING_WORDS = new Set([
  "units",
  "grid",
  "paper",
  "scale",
  "height",
  "north",
  "site",
  "dims",
  "schedule",
  "legend",
]);

/** Nothing but indentation. */
const BLANK = /^[ \t]*$/;
/** Nothing but indentation and, perhaps, a line comment. */
const BLANK_OR_COMMENT = /^[ \t]*(#.*)?$/;

/** An inline statement or brace keeps all its blanks. Supply only missing indentation. */
function padBefore(indent: string, blanks: string): string {
  return indent.endsWith(blanks) ? indent.slice(0, indent.length - blanks.length) : "";
}

/**
 * The inserts and replacements of one stage, recorded against the ORIGINAL source.
 *
 * A statement is only ever inserted at a LINE boundary (or directly after the plan's
 * opening brace), on a line of its own, in the indentation and line ending the file
 * already uses. Where that is not a statement boundary — a statement wrapped across lines
 * in an unusual place — the result does not compile and the never-worse check rolls the
 * stage back, so a wrong guess costs a refusal, never a broken file.
 */
class Edits {
  refusal?: string;
  readonly changes: FinishChange[] = [];
  /** The edits `render` applied, against the original source. */
  ops: Array<[start: number, end: number, bytes: string]> = [];
  /** Replacements and the two inserts that sit beside an authored statement. */
  private readonly spliced: Array<[start: number, end: number, bytes: string]> = [];
  private readonly settings: string[] = [];
  private title: string | null = null;
  /** The indentation of the plan's own line, which its closing brace shares. */
  private readonly outer: string;
  private readonly indent: string;
  /**
   * Where the settings go: after a line (the leading settings, or the brace line when
   * nothing but a comment follows the brace), or beside the brace, pushing the rest of
   * that line down with its original blanks.
   */
  private readonly header: { at: number; eol: string; beside?: string };
  /** The closing brace and the original-source position shared by the title log and renderer. */
  private readonly closing: { at: number; titleAt: number; alone: boolean; empty: boolean; eol: string } | null;

  constructor(
    private readonly source: string,
    private readonly plan: PlanNode,
  ) {
    const toks = lex(source).tokens;
    const open = toks.findIndex((t) => t.type === "lcurly" && t.end === plan.bodyStart);
    const body = toks.slice(open + 1);
    const brace = plan.bodyStart!;
    const opening = sourceLineAt(source, brace);
    this.outer = /^[ \t]*/.exec(source.slice(opening.start, brace))![0];

    // The leading run of settings (it may begin on the brace's own line), the first
    // statement that starts a line (the body's indentation), and the closing brace.
    let depth = 0;
    let last: Token | null = null; // last token of the settings run
    let inRun = true;
    let prevLine = toks[open]?.line;
    let indent: string | null = null;
    let close: Token | null = null;
    for (const t of body) {
      if (t.type === "eof") break;
      if (t.type === "rcurly" && depth === 0) {
        close = t;
        break;
      }
      const startsLine = t.line !== prevLine;
      if (startsLine && depth === 0 && indent === null) indent = this.indentAt(t.start);
      // A comment may wrap a setting. Never insert new lines between its tokens.
      const continues = (s: Span | undefined) => s && s.start < t.start && t.end <= s.end;
      const startsStatement = (startsLine || t === body[0]) && !continues(plan.paperSpan) && !continues(plan.scaleSpan);
      if (inRun && depth === 0 && startsStatement && !(t.type === "ident" && SETTING_WORDS.has(t.value))) {
        inRun = false;
      }
      if (inRun) last = t;
      if (t.type === "lcurly") depth++;
      else if (t.type === "rcurly") depth--;
      prevLine = t.line;
    }
    this.indent = indent ?? `${this.outer}  `;
    // A run that ends on the closing brace's own line has no line end of its own.
    if (last && close && close.line === last.line) last = null;
    const rest = source.slice(brace, opening.end);
    if (last || BLANK_OR_COMMENT.test(rest)) {
      const line = last ? sourceLineAt(source, last.end) : opening;
      this.header = { at: line.end, eol: line.after };
    } else this.header = { at: brace, eol: opening.before, beside: /^[ \t]*/.exec(rest)![0] };
    if (!close) this.closing = null;
    else {
      const line = sourceLineAt(source, close.start);
      const before = source.slice(line.start, close.start);
      const empty = BLANK.test(source.slice(brace, close.start));
      this.closing = {
        at: close.start,
        // Empty inline bodies share the settings edit. Otherwise leave all blanks with the brace.
        titleAt: empty ? this.header.at : line.start + before.trimEnd().length,
        alone: BLANK.test(before),
        empty,
        eol: line.before,
      };
    }
  }

  /** Apply the recorded edits and return the new source. */
  render(): string {
    const { indent, outer, header, closing } = this;
    const { at, eol, beside } = header;
    const ops = [...this.spliced];
    const settings = this.settings.map((t) => `${eol}${indent}${t}`).join("");
    const title = this.title;
    if (closing?.empty) {
      // `{}` / `{ }`: one edit lays the body out — settings, title, then the brace.
      if (settings !== "" || title !== null) {
        const pad = padBefore(outer, this.source.slice(at, closing.at));
        ops.push([at, at, `${settings}${title !== null ? `${eol}${indent}${title}` : ""}${eol}${pad}`]);
      }
    } else {
      if (settings !== "")
        ops.push([at, at, beside === undefined ? settings : `${settings}${eol}${padBefore(indent, beside)}`]);
      if (title !== null && closing) {
        const { titleAt, eol, alone } = closing;
        const pad = alone ? "" : padBefore(outer, this.source.slice(titleAt, closing.at));
        ops.push([titleAt, titleAt, `${alone ? "" : eol}${indent}${title}${eol}${pad}`]);
      }
    }
    this.ops = ops;
    const data = new Data(this.source);
    // Inserts first, replacements last: an insert on the boundary of a span the table has
    // already replaced is an overlap, and the other order is not.
    for (const [start, end, bytes] of ops) if (start === end) data.replaceRange(start, end, bytes);
    for (const [start, end, bytes] of ops) if (start !== end) data.replaceRange(start, end, bytes);
    return data.render();
  }

  replace(statement: "paper" | "scale", span: Span, replacement: string, reason: string): void {
    // The change log describes the whole statement. Only its values may change:
    // the lexer leaves comments, line endings and indentation in the gaps.
    const from = this.source.slice(span.start, span.end);
    const old = lex(from).tokens;
    const next = lex(replacement).tokens;
    const implicit = statement === "paper" && old.length === 3; // keyword, size, EOF
    if (
      old.length + Number(implicit) !== next.length ||
      old[0]?.value !== statement ||
      old.some((t, i) => t.type !== "eof" && t.type !== next[i]?.type)
    ) {
      this.refusal = `the ${statement} values could not be replaced without losing authored text`;
      return;
    }
    const value = (i: number) => replacement.slice(next[i]!.start, next[i]!.end);
    const last = statement === "scale" ? 3 : 2;
    const first = old[1]!;
    const text =
      from.slice(0, first.start) + value(1) + (implicit ? " " : from.slice(first.end, old[last]!.start)) + value(last);
    this.spliced.push([span.start, span.end, text]);
    this.changes.push({
      stage: "sheet",
      kind: "replaced",
      statement,
      text,
      from,
      span,
      reason,
    });
  }

  /** `paper` reads as the line above the `scale` it makes operative. */
  addPaper(text: string, reason: string): void {
    const s = this.plan.scaleSpan;
    const line = s && sourceLineAt(this.source, s.start);
    if (s && line && BLANK.test(this.source.slice(line.start, s.start))) {
      // Keep consecutive full-line comments with scale. A blank or trailing comment ends the block.
      const starts = lineStartsOf(this.source);
      let at = line.start;
      for (let i = offsetToLineCol(this.source, at).line - 2; i >= 0; i--) {
        const previous = starts[i]!;
        if (!/^[ \t]*#/.test(this.source.slice(previous, at))) break;
        at = previous;
      }
      const indent = this.source.slice(line.start, s.start);
      this.spliced.push([at, at, `${indent}${text}${sourceLineAt(this.source, at).before}`]);
      this.added("paper", at, text, reason);
      return;
    }
    this.addSetting("paper", text, reason);
  }

  /** `scale` reads as the line below its `paper`. */
  addScale(text: string, reason: string): void {
    const p = this.plan.paperSpan;
    const line = p && sourceLineAt(this.source, p.end);
    if (p && line && BLANK_OR_COMMENT.test(this.source.slice(p.end, line.end))) {
      const lead = this.source.slice(sourceLineAt(this.source, p.start).start, p.start);
      const at = line.end;
      // `paper` is the last leading setting: the settings block starts at this same
      // offset, so `scale` goes in at its head rather than racing it for the position.
      if (this.header.beside === undefined && at === this.header.at) this.settings.unshift(text);
      else this.spliced.push([at, at, `${line.after}${BLANK.test(lead) ? lead : this.indent}${text}`]);
      this.added("scale", at, text, reason);
      return;
    }
    this.addSetting("scale", text, reason);
  }

  /** A one-line setting, after the plan's leading settings. */
  addSetting(statement: FinishStatement, text: string, reason: string): void {
    this.settings.push(text);
    this.added(statement, this.header.at, text, reason);
  }

  /** The title block, as the plan's last statement. */
  addTitle(text: string, reason: string): void {
    if (!this.closing) return;
    this.title = text;
    this.added("title", this.closing.titleAt, text, reason);
  }

  private added(statement: FinishStatement, at: number, text: string, reason: string): void {
    this.changes.push({ stage: "sheet", kind: "added", statement, text, span: { start: at, end: at }, reason });
  }

  /** The indentation of the line `at` is on, when `at` is its first non-blank. */
  private indentAt(at: number): string {
    const lead = this.source.slice(sourceLineAt(this.source, at).start, at);
    return BLANK.test(lead) ? lead : "  ";
  }
}
