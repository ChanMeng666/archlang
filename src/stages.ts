/**
 * The authoring stages (plan-soundness PS7.1): the order in which a plan's decisions are taken,
 * lowest frequency first, and which findings mean anything at each.
 *
 * > brief → rooms → walls → openings → fixtures → drafting
 *
 * - `brief`: the "does it parse" stage: the frame the brief fixes (the plan, its units, `site`,
 *   `level`s, `let`s, `keep`s on the brief's numbers). Only the language's own errors and warnings
 *   count here; no lint code does.
 * - `rooms`: the room graph and its zoning on a grid, which ArchLang takes in one act: a `room`
 *   is declared with its place and size (rooms-first, ADR 0028), together with stairs, voids and
 *   outdoor surfaces, which hold their place above every partition (the hold-fixed ladder).
 * - `walls`: the walls, derived (`walls from rooms`) or written.
 * - `openings`: doors, windows and cased openings, and so everything that reads the door graph.
 * - `fixtures`: fixtures and furniture.
 * - `drafting`: the sheet; at this stage everything counts, and taste is reported.
 *
 * A finding's stage is the EARLIEST stage at which its check can be judged: the stage whose
 * elements it needs, present or absent, as the check is defined. `W_NO_ENTRANCE` reports a missing
 * door, so it is `openings`; `W_ROOM_TOO_NARROW` is defined on the clear width between wall faces,
 * so it is `walls`; `W_FLOOR_UNASSIGNED` reads a walled face, which a doorless wall ring cannot
 * leave, so it is `openings`; `W_ROOM_NO_CLEAR_PATH` is a room packed by furniture, so it is
 * `fixtures`. A later stage can still ADD or RE-RAISE an earlier stage's finding: walls take the
 * clear width a room's area was drawn to, a bed makes a bedroom a double, furniture pinches a walk
 * that was wide enough. So "clean at stage s" is not permanent: the later stage's view includes
 * every earlier stage's codes, and they are fixed there too.
 *
 * A lint code's stage is declared by its rule (`LintRule.stage`, read into
 * {@link LINT_CODE_STAGES}); a compile-channel code's comes from its family, below; an intent
 * assertion's from its predicate ({@link predicateStage}; {@link INTENT_CODE_STAGES} is a bare
 * code's earliest); a `keep`'s from what it measures.
 *
 * Errors are never held back: a plan that does not resolve has no stage that is clean.
 *
 * Pure data and pure functions; nothing here reads or moves `compile()`, `describe()` or
 * `lint()`.
 *
 * Each code's stage (`LintRule.stage`, `codeStage`) is what `validate --stage` reads.
 */

import type { KeepNode, KeepRef } from "./ast.js";
import type { Diagnostic } from "./diagnostics.js";
import { pure } from "./pure.js";
import type { IntentCheckResult, IntentViolation, Predicate } from "./intent.js";
import type { ResolvedElement } from "./ir.js";
import { type KeepResult, planIdOf } from "./keep.js";
import { LINT_CODE_STAGES } from "./lint.js";
import type { NextInput } from "./next.js";

/** The stages, in authoring order. */
export const AUTHORING_STAGES = ["brief", "rooms", "walls", "openings", "fixtures", "drafting"] as const;
export type AuthoringStage = (typeof AUTHORING_STAGES)[number];

const RANK: Readonly<Record<AuthoringStage, number>> = /* @__PURE__ */ pure(() =>
  Object.freeze(Object.fromEntries(AUTHORING_STAGES.map((s, i) => [s, i] as const)) as Record<AuthoringStage, number>),
);

/** Whether `s` is a stage name. */
export const isAuthoringStage = (s: string): s is AuthoringStage => Object.hasOwn(RANK, s);

/** Whether a finding of stage `s` is shown at stage `at` (it belongs to `at` or an earlier one). */
export const stageAtMost = (s: AuthoringStage, at: AuthoringStage): boolean => RANK[s] <= RANK[at];

/** The later of two stages. */
const later = (a: AuthoringStage, b: AuthoringStage): AuthoringStage => (RANK[a] >= RANK[b] ? a : b);

/**
 * The compile-channel warnings (`compile()`'s, not `lint()`'s), each by what it is about. Every
 * catalogued `W_*` code no lint rule declares is listed (`test/stages.test.ts`).
 */
export const COMPILE_WARNING_STAGES: Readonly<Record<string, AuthoringStage>> = /* @__PURE__ */ Object.freeze({
  // The language itself.
  W_EMPTY_PLAN: "brief",
  W_IMPORT_EMPTY_FILE: "brief",
  W_IMPORT_SECTION: "brief",
  // `arch import`'s report of what a foreign plan held that ArchLang has no form for.
  W_IMPORT_DROPPED: "brief",
  // An option of the `compile()` call, read before the plan is.
  W_COMPILE_OPTION: "brief",
  // A key of a Plan JSON document nothing reads, raised before there is a plan.
  W_JSON_UNKNOWN_KEY: "brief",
  W_JSON_IGNORED_FIELD: "brief",
  // What reading a Plan JSON document settled for it: a repeated id, a `swing` that is not read.
  W_JSON_RENAMED_ID: "brief",
  W_JSON_SWING_CONFLICT: "brief",
  W_BOOLEAN_NAME_DEPRECATED: "brief",
  W_WHILE_DEPRECATED: "brief",
  W_REASSIGN_DEPRECATED: "brief",
  // The plan's own `axes`, which belong to the brief.
  W_AXES_DIFFER: "brief",
  // What the plan writes and the language reads otherwise (RM1.4): a length in metres, a bare word
  // a `set` rule takes as text. The plan's units and its rules are the brief's.
  W_LENGTH_IN_METRES: "brief",
  // AF10 step 2 (first slice, RM-D81): a length written as a name times itself, read as
  // millimetres; how the plan writes its numbers is the brief's, as its units are.
  W_AREA_AS_LENGTH: "brief",
  // AF10 step 2: a value proven to be no length (a ratio, a mixed sum) read as one, a
  // length read as an angle or counted by a range; the brief's, as its units are.
  W_DIMENSION_MISMATCH: "brief",
  W_SET_VALUE_WORD: "brief",
  // A roof's clause word read as a call (RM9.136): a roof stands on the walls, as `roof`'s errors are staged.
  W_ROOF_WORD_PLACED: "walls",
  // A storey's written clear height against its height less the slab above (RM6.1): the storey
  // heights are the brief's, as the plan's `height` is.
  W_CLEAR_HEIGHT_MISMATCH: "brief",
  W_STOREY_TOO_LOW: "brief",
  // A terrain or datum measured from a basement's floor for want of `datum level` (RM9.125): the
  // storeys and the datum are the brief's.
  W_DATUM_LOWEST_STOREY: "brief",
  // A room's size, polygon vertices or circle radius can already snap at the rooms stage.
  // Wall thickness, furniture size and door or window widths and explicit positions come later.
  W_GRID_SNAPPED: "rooms",
  // The diagnostic cap (EH-D8) is about the whole report, not an element: a budget, staged as the
  // budget errors are (`E_STEP_LIMIT` falls to `brief`), so it is shown at every stage and a
  // `--stage` view can never hide that the list was cut short.
  W_DIAGNOSTIC_LIMIT: "brief",
  // A setting written twice (RM-D145): the frame the brief fixes, like `site` and `units`.
  W_SETTING_REPEATED: "brief",
  // Rooms laid on top of each other.
  W_ROOM_OVERLAP: "rooms",
  // A site terrain no wall point lies on (BW15.3): judged on the walls' points, so first at `walls`.
  W_TERRAIN_MISSES_PLAN: "walls",
  W_WALL_FACE_OVERRUN: "walls",
  // An opening that did not land on its wall, or a swing naming a room it does not border.
  W_DOOR_OFF_WALL: "openings",
  W_WINDOW_OFF_WALL: "openings",
  W_OPENING_OFF_WALL: "openings",
  W_OPENING_HOST_TIE: "openings",
  W_SWING_ROOM_NOT_ADJACENT: "openings",
  // A furniture word that is close to a catalogued kind (RM1.4, U.3).
  W_UNKNOWN_FURNITURE: "fixtures",
  // The sheet: style, fonts, labels, dimensions, scale, accessibility metadata.
  W_DXF_XDATA_TRUNCATED: "drafting",
  W_PDF_SCALE_REDUCED: "drafting",
  W_PDF_COLOR_UNSUPPORTED: "drafting",
  W_PDF_PATTERN_DENSE: "drafting",
  W_CJK_FONT_MISSING: "drafting",
  W_GLYPH_UNSUPPORTED: "drafting",
  W_DUP_ACC_METADATA: "drafting",
  W_HATCH_SCALE: "drafting",
  W_SANITIZED_CONFIG: "drafting",
  W_UNKNOWN_MATERIAL: "drafting",
  W_UNKNOWN_STYLE_KEY: "drafting",
  W_UNKNOWN_THEME_KEY: "drafting",
  W_UNKNOWN_THEME: "drafting",
  W_ZONE_FILL_LABEL: "drafting",
  W_ZONE_FILL_INSTANCE: "drafting",
  W_ROOM_LABEL_OUTSIDE: "drafting",
  W_DIM_NO_WALL: "drafting",
  W_DIM_ROOM_CLEAR: "drafting",
  // A route's zero-length segment (RM9.103): a line on the sheet, like a dimension's.
  W_ROUTE_ZERO_LENGTH: "drafting",
  // The opt-in headroom lines (RM9.74, RM-D242): a room drawn without them, about the drawing.
  W_HEADROOM_NOT_DRAWN: "drafting",
  // The room labels' relocation stopped at its cap (RM9.178): the labels, about the drawing. Unlike
  // `W_DIAGNOSTIC_LIMIT` (`brief`), it cuts short no report: every finding is still listed, and the
  // drawing is complete but for where some labels stand, so it waits for the stage that reads labels.
  W_LABEL_LIMIT: "drafting",
  W_SCALE_OVERFLOW: "drafting",
  W_DRAWING_OVERFLOW: "drafting",
  // A broken hard keep is the stage of what it measures ({@link keepStage}); this is the
  // fallback when the keep it reports cannot be found.
  W_KEEP_VIOLATED: "brief",
});

/**
 * The intent blame codes (`validate --intent`), each at the earliest stage its predicate can be
 * judged. A violation carries its predicate, and {@link predicateStage} is what `--stage` reads;
 * this table only answers for a bare code. `E_INTENT_UNMEASURED` comes from a room dimension
 * (`rooms`; a clear span `walls`) or the gross internal area (`walls`), so the bare code answers `rooms`.
 */
export const INTENT_CODE_STAGES: Readonly<Record<string, AuthoringStage>> = /* @__PURE__ */ Object.freeze({
  E_INTENT_INFEASIBLE: "brief",
  E_INTENT_ROOM_COUNT: "rooms",
  E_INTENT_ROOM_MISSING: "rooms",
  E_INTENT_ROOM_AREA: "rooms",
  E_INTENT_TOTAL_AREA: "rooms",
  E_INTENT_ROOM_DIMENSION: "rooms",
  E_INTENT_UNMEASURED: "rooms",
  E_INTENT_GROSS_AREA: "walls",
  E_INTENT_NOT_ADJACENT: "openings",
  E_INTENT_NO_DOOR: "openings",
  E_INTENT_UNREACHABLE: "openings",
  E_INTENT_NO_WINDOW: "openings",
  E_INTENT_NO_SITE: "openings",
  E_INTENT_FIXTURE_COUNT: "fixtures",
});

/**
 * The `E_*` families by prefix, first match wins; a code no family names is a `brief` error (the
 * language: parse, types, names, imports, budgets, levels, site, keeps). Errors are never held
 * back, so this is the stage the error is about, for the reader.
 */
const ERROR_FAMILIES: ReadonlyArray<readonly [RegExp, AuthoringStage]> = [
  [/^E_(ROOMS?|DATUM|LAYOUT|STRIP|OUTDOOR|VERT|STAIR|RUN|VOID)_/, "rooms"],
  [/^E_(WALLS?|PARTITION|ARC|COLUMN|ROOF|FENCE|HEIGHT)_/, "walls"],
  [/^E_(DOOR|WINDOW|OPENING|ATTACH|SWING|SILL)_/, "openings"],
  [/^E_(FURN|FACING)_/, "fixtures"],
  [/^E_(DIM|ACC|PNG|DRAWING|SECTION)_/, "drafting"],
];

/**
 * The stage of a diagnostic code: a lint code's declared stage, a compile warning's from
 * {@link COMPILE_WARNING_STAGES}, an intent code's from {@link INTENT_CODE_STAGES}, an error's
 * from its family. A diagnostic with no code, or an uncatalogued code, is `brief`: it is shown at
 * every stage.
 */
export function codeStage(code: string | undefined): AuthoringStage {
  if (code === undefined) return "brief";
  const lint = LINT_CODE_STAGES[code];
  if (lint !== undefined) return lint;
  const named = COMPILE_WARNING_STAGES[code] ?? INTENT_CODE_STAGES[code];
  if (named !== undefined) return named;
  for (const [re, s] of ERROR_FAMILIES) if (re.test(code)) return s;
  return "brief";
}

/**
 * The stage of an intent assertion (`validate --intent`), by its predicate. The room program, the
 * areas and the centreline sizes exist once the rooms do; the gross internal area and a room's clear
 * span are read between wall faces; adjacency is read through interior doors, reachability from the
 * entrance, window counts off the windows.
 */
export function predicateStage(p: Predicate): AuthoringStage {
  switch (p.kind) {
    case "room-count":
    case "room-exists":
    case "room-area":
    case "total-area":
    case "room-size":
      return "rooms";
    case "room-dimension":
      return p.axis === "clear-span" ? "walls" : "rooms";
    case "gross-area":
      return "walls";
    case "adjacent":
    case "reachable":
    case "room-windows":
      return "openings";
    case "room-fixtures":
      return "fixtures";
  }
}

/**
 * The stage of an intent violation: {@link predicateStage} of its predicate, except
 * `E_INTENT_INFEASIBLE`, which is decided from the brief alone (before any room exists), so it is a
 * `brief` finding and `--stage brief` shows it.
 */
export function violationStage(v: Pick<IntentViolation, "code" | "predicate">): AuthoringStage {
  return v.code === "E_INTENT_INFEASIBLE" ? "brief" : predicateStage(v.predicate);
}

/** A `--graph` check reads interior-door adjacency, so it is an `openings` finding. */
export const GRAPH_STAGE: AuthoringStage = "openings";

/** The stage of a resolved element's kind: the stage at which it is placed. */
export const ELEMENT_KIND_STAGES: Readonly<Record<ResolvedElement["kind"], AuthoringStage>> =
  /* @__PURE__ */ Object.freeze({
    room: "rooms",
    stair: "rooms",
    elevator: "rooms",
    escalator: "rooms",
    void: "rooms",
    outdoor: "rooms",
    wall: "walls",
    walls: "walls",
    column: "walls",
    roof: "walls",
    fence: "walls",
    door: "openings",
    window: "openings",
    opening: "openings",
    furniture: "fixtures",
    dim: "drafting",
    section: "drafting",
    route: "drafting",
    roof_window: "walls",
  });

/** What {@link keepStage} needs: the kind of the element an id names, if any. */
export type KindOf = (id: string) => ResolvedElement["kind"] | undefined;

/**
 * The stage of a `keep` (ADR 0033): the stage of its measure. `min clear` measures between wall
 * faces and `on axis` names a wall, so both are `walls` at least; every other form is the latest
 * stage among its targets: a room's edge or an axis is `rooms`, a wall segment `walls`, a bare id
 * the stage of the element it names ({@link ELEMENT_KIND_STAGES}; `rooms` when nothing is found).
 */
export function keepStage(node: KeepNode, kindOf: KindOf): AuthoringStage {
  const refStage = (r: KeepRef): AuthoringStage => {
    if (r.t === "room" || r.t === "axis") return "rooms";
    if (r.segment !== undefined) return "walls";
    const k = kindOf(r.id);
    return k === undefined ? "rooms" : ELEMENT_KIND_STAGES[k];
  };
  // A keep that reads the lot measures the exterior walls' outer faces (ADR 0038).
  if (node.form === "site-setback" || node.form === "site-coverage" || node.form === "site-far") return "walls";
  const refs: KeepRef[] =
    node.form === "align" || node.form === "equal"
      ? node.refs
      : node.form === "offset"
        ? [node.x, node.from]
        : node.form === "min-clear"
          ? [node.room]
          : node.form === "on-axis"
            ? [node.axis, node.wall]
            : node.form === "stacked"
              ? [node.target]
              : [node.datum];
  const floor: AuthoringStage = node.form === "min-clear" || node.form === "on-axis" ? "walls" : "rooms";
  return refs.reduce<AuthoringStage>((s, r) => later(s, refStage(r)), floor);
}

/** A {@link KindOf} over a resolved plan's storeys. */
export function kindsOf(plans: ReadonlyArray<{ elements: readonly ResolvedElement[] }>): KindOf {
  const m = new Map<string, ResolvedElement["kind"]>();
  for (const p of plans) for (const e of p.elements) if (!m.has(e.id)) m.set(e.id, e.kind);
  return (id) => m.get(id);
}

/**
 * The stage of a diagnostic: {@link codeStage}, except a `W_KEEP_VIOLATED`, which is the stage of
 * the keep it reports, matched by (file, span, storey, instance).
 */
export function diagnosticStage(d: Diagnostic, keeps?: readonly KeepResult[], kindOf?: KindOf): AuthoringStage {
  if (d.code === "W_KEEP_VIOLATED" && keeps && kindOf) {
    const k = keeps.find(
      (r) =>
        r.node.span !== undefined &&
        d.span !== undefined &&
        r.node.span.start === d.span.start &&
        r.node.span.end === d.span.end &&
        r.file === d.file &&
        r.instance === d.instance &&
        (d.level === undefined || r.level === undefined || r.level === d.level),
    );
    if (k) return keepStage(k.node, (id) => kindOf(planIdOf(k, id)));
  }
  return codeStage(d.code);
}

/** What {@link atStage} hands back: the input as seen at the stage, and how much it held back. */
export interface StageView {
  stage: AuthoringStage;
  /** `NextInput` with every later-stage finding taken out (taste kept only at `drafting`). */
  input: NextInput;
  /** The diagnostics shown: errors always, warnings of this stage or an earlier one. */
  diagnostics: Diagnostic[];
  /** Later-stage findings held back: warnings, intent violations, a `--graph` mismatch and broken
   *  soft keeps (a broken hard keep is counted once, as its warning). */
  held: number;
  /** With an intent: the assertions of this stage or an earlier one, satisfied and in all. The
   *  intent block's own `satisfied`/`total`/`subscores` stay the whole brief's meter. */
  intent?: { satisfied: number; total: number };
}

/**
 * The view of everything `validate` measured from one stage (`validate --stage`): what `next`, the
 * tiers and the report read when the author has reached `stage`. Errors are always kept. Pure: it
 * filters what it is handed and measures nothing.
 *
 * `diagnostics` is the report's set (compile diagnostics plus the lint run the report shows, the
 * profile's when one is named); `input` is `nextDiagnostic`'s input.
 */
export function atStage(
  stage: AuthoringStage,
  diagnostics: readonly Diagnostic[],
  input: NextInput,
  kindOf: KindOf,
): StageView {
  const keeps = input.keeps;
  const shown = (d: Diagnostic): boolean =>
    d.severity === "error" || stageAtMost(diagnosticStage(d, keeps, kindOf), stage);
  const report = diagnostics.filter(shown);
  let held = diagnostics.length - report.length;

  let intent: IntentCheckResult | undefined;
  let intentCounts: StageView["intent"];
  if (input.intent) {
    const shownP = (p: Predicate): boolean => stageAtMost(predicateStage(p), stage);
    const violations = input.intent.violations.filter((v) => stageAtMost(violationStage(v), stage));
    held += input.intent.violations.length - violations.length;
    // `ok` as the shown set reads it: the plan compiled and no shown gating assertion failed.
    const compiled = !input.diagnostics.some((d) => d.severity === "error");
    // The brief-bound measure rows: one per measuring assertion, in assertion order.
    const measuring = input.intent.assertions.filter((a) => a.measure !== undefined);
    const measures = input.intent.measures?.filter((_, i) => {
      const a = measuring[i];
      return a === undefined || shownP(a.predicate);
    });
    const shownAssertions = input.intent.assertions.filter((a) => shownP(a.predicate));
    intentCounts = { satisfied: shownAssertions.filter((a) => a.pass).length, total: shownAssertions.length };
    intent = {
      ...input.intent,
      violations,
      ok: compiled && !violations.some((v) => v.gate),
      ...(measures ? { measures } : {}),
    };
  }
  const graphShown = stageAtMost(GRAPH_STAGE, stage);
  if (input.graph && !graphShown && !input.graph.ok) held += 1;
  const keepsShown = keeps?.filter((k) =>
    stageAtMost(
      keepStage(k.node, (id) => kindOf(planIdOf(k, id))),
      stage,
    ),
  );
  // A broken soft keep is a finding of its own (`next`'s intent tier); a broken hard keep is
  // already counted as its warning, and an advisory keep is never a finding.
  const softBroken = (ks: readonly KeepResult[] | undefined): number =>
    ks ? ks.filter((k) => k.grade === "soft" && !k.holds).length : 0;
  held += softBroken(keeps) - softBroken(keepsShown);

  const out: NextInput = {
    diagnostics: input.diagnostics.filter(shown),
    ...(input.lint ? { lint: input.lint.filter(shown) } : {}),
    ...(input.layers ? { layers: input.layers } : {}),
    ...(intent ? { intent } : {}),
    ...(input.graph && graphShown ? { graph: input.graph } : {}),
    ...(input.profileLint ? { profileLint: input.profileLint.filter(shown) } : {}),
    ...(input.taste && stage === "drafting" ? { taste: input.taste } : {}),
    ...(keepsShown ? { keeps: keepsShown } : {}),
  };
  return { stage, input: out, diagnostics: report, held, ...(intentCounts ? { intent: intentCounts } : {}) };
}
