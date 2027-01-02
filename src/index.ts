/**
 * ArchLang — compile declarative floor-plan source to a professional SVG.
 *
 * @example
 * import { compile } from "@chanmeng666/archlang";
 * const { svg, errors } = compile(`plan "Demo" { room at (0,0) size 4000x3000 label "Room" }`);
 *
 * The full list of exports, with each one's declaring module and in-repo consumers, is the
 * generated `docs/agents/public-surface.md` (`npm run gen:surface`).
 *
 * State (everything below is invisible from the export list):
 *  - Process-wide memo caches, all cleared by {@link clearCache}: the compile result cache
 *    (`src/compile.ts`), and the lex, line-table, parse, resolve, net-area, Scene and `reroll` baseline memos
 *    (`src/lexer.ts`, `src/diagnostics.ts`, `src/parser.ts`, `src/ir.ts`,
 *    `src/analyze/net-area-memo.ts`, `src/scene-memo.ts`, `src/reroll.ts`). Results are keyed by
 *    content (the Scene memo by the `ResolvedPlan`'s identity and its drawing flags, weight-bounded),
 *    so a hit is byte-identical to a miss. So are the wall joins a compile keeps for `toDxf`, compared
 *    number for number and weight-bounded (`src/geometry/joinery-keep.ts`). Not cleared by it: the font caches in `src/backends/font.ts` (the
 *    resolved font path, the CJK face, per-file glyph coverage), which only the PDF/PNG backends use.
 *  - Per-resolution side tables: `WeakMap`s keyed on the `ResolvedPlan` in `src/ir/side-tables.ts`
 *    (datum tables, instance bodies, steps spent, keep state); `src/ir.ts` writes them while it
 *    resolves, everything else reads through accessors, and no serialisation can see them.
 *  - Internal IR facts: `_`-prefixed fields on the resolved IR types (`src/ir/types.ts`). They are
 *    not public API.
 *  - Global registry: `setGeometryBackend` (`src/geometry/backend.ts`) mutates process-wide state.
 *    `registerElement`, `registerTheme`, `registerHatch` and `registerBackend` (`src/registry.ts`)
 *    only validate and return a value for the per-call `plugins`, `hatches`, `themes` and `backend`
 *    options of {@link compile}; they install nothing.
 *  - A new internal fact: a side table keyed on the `ResolvedPlan` (ADR 0033's keep precedent),
 *    never a new `_` field and never a new global.
 */

// The one compile pipeline (parse → link → resolve → render) lives in
// `pipeline.ts` — `compile()` (`compile.ts`) wraps it with the memoization cache;
// `reroll.ts`'s twin-compile proof calls the SAME function, so the two can
// never drift apart. See that module's header.
import { clearCompileCache } from "./compile-memo.js";
import { clearNetAreaMemo } from "./analyze/net-area-memo.js";
import { clearLexCache } from "./lexer.js";
import { clearLineTableCache } from "./diagnostics.js";
import { clearParseCache, parseUnmemoised, type ParseResult } from "./parser.js";
import type { Registry } from "./registry.js";
import { clearResolveCache, type ResolvedElement, type RWindow } from "./ir.js";
import { floorBoxes, windowSide } from "./opening-schedule.js";
import { clearSceneMemo } from "./scene-memo.js";
import { clearKeptJoins } from "./geometry/joinery-keep.js";
import { resetRerollCache } from "./reroll.js";

export type {
  CompileError,
  CompileOptions,
  CompilePage,
  CompileResult,
  CompileWarning,
  Diagnostic,
  RelatedSpan,
  Span,
  Severity,
} from "./types.js";
export { offsetToLineCol } from "./diagnostics.js";
export { displayExpectationReason, formatDiagnostic, strictDiagnostics } from "./diagnostics-format.js";
// The remedy a diagnostic shows: its code's fix in the caller's table, or the root-first one when it
// names a `cause` (RM9.4) — what the JSON, the CLI, the error cards and the playground panel show.
export { diagnosticFix } from "./catalog-fix.js";
// Agent-facing JSON projection of a diagnostic (line/col + catalogued `fix`) —
// the canonical shape the CLI's `--json` output emits, exposed for programmatic
// consumers (playground, LSP embedders, SDK users).
export { diagnosticToJson } from "./diagnostic-json.js";
export type {
  DiagnosticJson,
  DiagnosticJsonOptions,
  DiagnosticObjectJson,
  DiagnosticOverprintJson,
  DiagnosticReadingJson,
  DiagnosticRuleJson,
  DiagnosticValuesJson,
  FixSuggestionJson,
  LabelPart,
  OverprintItemJson,
  OverprintKind,
  RelatedSpanJson,
  RuleSourceJson,
} from "./diagnostic-json.js";
// AL6: what a `W_ANNOTATION_OVERLAP` warning says is printed over what, for
// `diagnosticToJson(source, d, { overprint: diagnosticOverprint })`. Read where `lint()` ran.
export { diagnosticOverprint } from "./lint/overprint-ref.js";
// AF125: the figures a lint warning's sentence states, for
// `diagnosticToJson(source, d, { values: diagnosticValues })`. Read where `lint()` ran.
export { diagnosticValues } from "./lint/values-ref.js";
// RM1.6b: the ruleset number a lint warning was raised against, with its provenance, for
// `diagnosticToJson(source, d, { rule: diagnosticRule })`. Read where `lint()` ran. The table's
// values are `pure`, so a bundle that never calls it (the playground) drops them.
export { diagnosticRule } from "./lint/provenance.js";
// A host's refusals (`E_INPUT_TOO_LARGE`, `E_RATE_LIMITED`), checked BEFORE compiling; compile() never calls them.
export { inputTooLarge, rateLimited, utf8ByteLength } from "./input-limit.js";
// Machine-applicable fixes: the `Diagnostic.fixes` model + a deterministic,
// pure piece-table applier (ported from rustfix). `applyFixes` filters by
// `Applicability`, applies each `FixSuggestion` atomically, and reports what it
// skipped. Fix PRODUCERS attach these; `applyFixes` consumes them.
export type { Applicability, FixEdit, FixSuggestion } from "./diagnostics.js";
export { applyFixes, rankFixes } from "./fix-apply.js";
export { fixPassRejection } from "./fix-pass.js";
export type { ApplyReport, ApplyFixesOptions } from "./fix-apply.js";
// Why a `fix` run that applied nothing left each warning (the CLI's and MCP's `unfixedWarnings`).
export { explainUnfixed, type UnfixedWarning } from "./fix-explain.js";
// The `while` → `for` rewrites `fix` proves by compiling each one (the CLI's and MCP's `fix`). `compile()` never calls it.
export { proveWhileFixes } from "./while-fix.js";
export type * from "./ast.js";
// Every value export of ast.ts is public API: the declaration bundler advertises each in the d.ts
// (`export type *` above carries types only in the JS), so each is listed here by name and the
// JS export matches the declaration. test/index-values.test.ts pins d.ts values == runtime keys;
// test/ast-values-frozen.test.ts pins that the tables are frozen.
export {
  ARC_DIRS,
  AUTO_DIMS_MODES,
  AXIS_ALIGNS,
  CLEAR_ZONES,
  COMPASS_DIRECTIONS,
  DIM_REFS,
  FENCE_STYLES,
  FURNITURE_ANCHORS,
  HEMISPHERES,
  LEVEL_MIX_STAYS_OUTSIDE,
  LEVEL_SHARED_KINDS,
  NORTH_DIRS,
  OUTDOOR_KINDS,
  PLAN_SETTING_KEYWORDS,
  RAIL_EDGES,
  RAIL_SIDES,
  REL_ALIGNS,
  REL_ALIGN_CENTERS,
  REL_DIRS,
  REL_DIR_AXIS,
  ROOM_EDGES,
  ROOM_FACE_CLASSES,
  ROUTE_KINDS,
  SCHEDULE_SUBJECTS,
  SEATING_SIDES,
  SECTION_KINDS,
  SITE_FIELDS,
  STRIP_DIRS,
  TITLE_FIELD_KEY,
  USE_KINDS,
  VERTICAL_DIRS,
  relAlignCounterpart,
} from "./ast.js";
export { REPEATED_SETTING_SLOTS } from "./setting-slots.js";
// Source formatter: pure text→text, comment-preserving, idempotent. `formatChecked` also says
// whether it refused a source that does not parse, with the parse diagnostics.
export { format, formatChecked } from "./format.js";
export type { FormatResult } from "./format.js";
// `reroll`: detect ≥3 consecutive statements in arithmetic progression and offer
// a proven-equivalent `for` loop (twin-compiled and byte-checked before it is
// offered; ADR 0005 — never rewritten silently). Bounded by a work budget;
// `rerollChecked` also says whether it ran out.
export { reroll, rerollChecked } from "./reroll.js";
export type { RerollOptions, RerollResult, RerollSuggestion } from "./reroll.js";
export type { ParseResult } from "./parser.js";

/**
 * Parse ArchLang source into its syntax tree, without linking imports or resolving anything.
 * Returns `{ plan, diagnostics }`: `plan` is the parsed `PlanNode` (with an error, what the parser
 * recovered around it) and `diagnostics` every lex and parse diagnostic, errors included; errors
 * in the source come back as diagnostics, never thrown. `registry` adds plugin element keywords, as
 * `createRegistry(plugins)` builds it (default: the built-in elements).
 *
 * Each call parses afresh and returns a tree and diagnostics no one else holds, so a caller may
 * keep or change them: the tree `compile()` parses is memoised and shared between stages, and
 * this never returns it nor enters its memo.
 */
export function parse(source: string, registry?: Registry): ParseResult {
  return parseUnmemoised(source, registry);
}
// Vertical circulation: the shared semantics of `stair`/`elevator`/`escalator` —
// which end a run is entered from, what it does to the nav grid, and (the part that only
// exists across storeys) which shafts join which `level` blocks, and the lines a winder landing
// is drawn with (`winderTreads`, which the 3D preview cuts its tapered treads on). Pure, zero-dep.
export { flightAxis, isVertical, verticalsOf, VERTICAL_KINDS, winderTreads } from "./vertical.js";
export { entryEdges } from "./vertical-entry.js";
export { verticalConnections, verticalReach } from "./vertical-links.js";
export type { RectEdge } from "./fixture-orientation.js";
export type { RVertical, StairTurn } from "./vertical.js";
export type {
  StoreyRoomReach,
  StoreySeeds,
  VerticalLevelInput,
  VerticalObstacle,
  VerticalReach,
} from "./vertical-links.js";
// Semantic summary: pure source→facts. `describe(source)` returns rooms
// (areas, bboxes, adjacency), doors (what they connect), windows, and totals —
// the channel a text-only agent uses to verify a plan without rendering it.
export { describe } from "./describe-full.js";
// `describeLevel(summary, n)` narrows a multi-storey summary to ONE storey — that
// level's facts become the top-level ones. A DISPLAY filter: `ok`/`diagnostics` stay
// whole-plan. Exported because `arch describe --level` and the playground's storey
// switcher must not each own a copy (a second copy is a second place to forget a
// per-storey key, and that failure is silent — it reports the wrong floor's facts).
export { describeLevel, PER_STOREY_OPTIONAL_KEYS } from "./describe.js";
// `describeRooms(summary, ids)` narrows a summary to the named rooms and what touches them, the
// filter behind `archlang describe --room` and the MCP `describe` tool's `room`.
export { describeRooms } from "./describe/select-rooms.js";
// `describeKeys(summary, keys)` keeps the named top-level fields, the envelope and `sources` when it was asked for, the
// filter behind `--select` and the tool's `select`; `unknownDescribeKey(keys)` finds a name no summary has.
export { describeKeys, unknownDescribeKey } from "./describe/select-keys.js";
// The opt-in derived facts `describe(src, { facts })` can add (`symmetry`, `syntax`).
export { DESCRIBE_FACTS, MAX_WASTE_PCT } from "./describe.js";
// The CLI and Playground use the same takeoff summary and CSV, including demolition rows.
export { takeoffCsv, takeoffSummary } from "./analyze/takeoff.js";
// An instance's rigid map as one canonical D4 value: `mirror y` and `rotate 180 mirror x`
// describe differently (the summary echoes the spelling) and compare equal here.
export { instanceTransform } from "./describe/instance-transform.js";
export type { D4, QuarterTurn } from "./algebra/d4.js";
// The vertical datum layer: the six drafting defaults, the elevation rule and the
// range predicates. Exported because a consumer reading `describe().heights` — or writing
// Plan JSON — needs the same numbers the compiler uses, and a retyped copy of a language
// fact is exactly the drift `check:drift` cannot see. Nothing here draws.
export {
  DOOR_HEAD,
  elevationOf,
  isDrawableHeight,
  isPlacedHeight,
  MAX_HEIGHT,
  STOREY_HEIGHT,
  WINDOW_HEAD,
  WINDOW_SILL,
} from "./datum.js";
export { plansAuthorHeights } from "./heights-authored.js";
export { CASED_OPENING_HEAD } from "./datum-heads.js";
export type {
  SceneSummary,
  KeepSummary,
  KeepAt,
  KeepSkipped,
  LevelSummary,
  SheetSummary,
  StairFlightSummary,
  StairLandingSummary,
  VerticalSummary,
  VerticalReport,
  VerticalConnection,
  VerticalKind,
  VerticalStop,
  VoidSummary,
  OutdoorStepsSummary,
  OutdoorSummary,
  FenceSummary,
  SectionSummary,
  RouteSummary,
  RoofWindowSummary,
  RoomSummary,
  FloorArcSummary,
  DoorSummary,
  DoorKind,
  DoorLift,
  WindowKind,
  WindowSummary,
  OpeningSummary,
  HeightFacts,
  WallHeightRow,
  GroundOmitted,
  WallStatusFacts,
  WallStatus,
  RetainingWall,
  RetainingSide,
  FurnitureSummary,
  ClearFact,
  SeatingFact,
  SectionFact,
  FrontFact,
  CornerFact,
  InstanceSummary,
  AccessGraph,
  AccessRoomNode,
  AccessEdge,
  MainEntranceFact,
  MainEntranceBasis,
  AxesSummary,
  AxisSummary,
  ScheduleRow,
  OutdoorScheduleRow,
  FixtureScheduleRow,
  ZoneSummary,
  FreedomReport,
  FreedomElement,
  RoomPlacement,
  OpeningPlacement,
  FurniturePlacement,
  BBox,
  DescribeOptions,
  BlockedRoom,
  UnmeasuredRoom,
  UnmeasuredReason,
  CirculationModel,
  RoomCirculation,
  CirculationRoute,
  DescribeFact,
  SymmetryFacts,
  SymmetryGroup,
  SymmetryElement,
  LayerSymmetry,
  MirrorAxis,
  Repeat,
  TranslationRepeat,
  MirrorRepeat,
  SyntaxFacts,
  SyntaxRoom,
  DependsFacts,
  KeepFact,
  KeepRedundancy,
  DependsEntry,
  DependsUnknown,
  ContactFact,
  RoomEdge,
  DerivedWallDepends,
  DerivedWallProvenance,
  InstanceProvenance,
  ProvenanceEntry,
  ProvenanceFacts,
  ProvenanceHint,
  ProvenanceHow,
  DerivedWallRow,
  ApproachFact,
  ClearanceFacts,
  ClearanceObstacle,
  DoorwayFact,
  FurnitureFact,
  HobFact,
  HobWindowFact,
  LandingFact,
  LowUnitFact,
  StairFact,
  TallUnitFact,
  WcFact,
  WcSideFact,
  WindowCoverFact,
  DoorQuantity,
  QuantityFacts,
  RoomQuantity,
  WallQuantity,
  WindowQuantity,
  StairStepFact,
  WallFact,
  StairStepFlight,
  StairStepLanding,
  StairUnderRoofFact,
  HeadroomFacts,
  HeadroomLine,
  HeadroomOmitted,
  HeadroomRoom,
  HeadroomUncovered,
  WoflvFacts,
  WoflvRoom,
  WoflvWithheld,
  EgressExit,
  EgressFacts,
  EgressLinkKind,
  EgressNode,
  EgressNotWalked,
  EgressPlaceKind,
  EgressRoom,
  EgressStep,
  ElementSource,
  ElementSources,
  SourceRange,
} from "./describe.js";
// The fixture catalogue's default sizes, size limits and front clearances, as data (card RM9.1034).
export { fixtureSizes } from "./fixture-sizes.js";
export type { FixtureSize, FixtureSizes } from "./fixture-sizes.js";
export type { FixtureSits } from "./fixture-sits.js";
// A roof carried up to the storeys above its own, as the surface over them.
export { carriedRoofs } from "./analyze/carried-roof.js";
// How far each `dir up` stair climbs, storey by storey (card RM9.576): the figure `lint()` and
// `describe --facts stairs` read, for the 3D preview to build the same climb.
export {} from "./lint/shaft-neighbours.js";
export { stairClimbs } from "./lint/shaft-climbs.js";
export type { StairClimb } from "./lint/shaft-climbs.js";
export type { CarriedRoof, DormerBay, FloorLine, PlanBox } from "./analyze/carried-roof.js";
// The valleys between a wing's roof and the main roof of one storey, and both roofs as they leave them; and a roof as
// its wall dormers leave it.
export { dormeredSurfaces, roofValleys } from "./analyze/roof-valleys.js";
export type { RoofMeeting, RoofSeam, RoofValleys } from "./analyze/roof-valleys.js";
// Structured JSON I/O: the machine-native RPLAN/DStruct2Design plan shape.
// `planFromJson` builds a PlanNode from JSON (catalogued E_JSON_* on bad shape),
// `planToJson` projects a resolved plan OUT with enrichments (area/floor_polygon/
// input_graph/edges), `astToJson` is a span-bearing AST projection, and `checkGraph`
// compares an intended adjacency dict to which rooms a plan joins. Pure,
// deterministic, zero-dep. PLAN_JSON_SCHEMA is the JSON Schema (2020-12) source.
export {
  planFromJson,
  planToJson,
  planJsonToArch,
  resolvedToJson,
  astToJson,
  checkGraph,
  buildInputGraph,
  PLAN_JSON_SCHEMA,
  ROOM_TYPES,
  USE_TO_ROOM_TYPE,
  ROOM_TYPE_TO_USE,
  roomTypeForUses,
  usesForRoomType,
} from "./plan-json.js";
export type {
  PlanJson,
  PlanJsonPage,
  PlanJsonDropped,
  PlanJsonDroppedClause,
  RoomJson,
  WallJson,
  WallArcJson,
  WallPointJson,
  WallsFromRoomsJson,
  OpeningJson,
  OpeningOnJson,
  FurnitureJson,
  DimJson,
  ColumnJson,
  OutdoorJson,
  OutdoorStepsJson,
  FenceJson,
  KeepJson,
  TitleJson,
  PaperJson,
  PointJson,
  VerticalJson,
  VoidJson,
  EdgeJson,
  RoomType,
  AmbiguousRoom,
  GraphCheck,
} from "./plan-json.js";
// Foreign plans in: `openPlan3dToArch` reads an OpenPlan3D web project (cm) or prepared
// RoomPlan interchange (m) JSON and returns `.arch` source plus a report of what was not
// carried over (`arch import --from openplan3d`). Pure, deterministic, bounded, never throws.
export { openPlan3dToArch } from "./import/openplan3d.js";
export type {
  OpenPlan3dFormat,
  OpenPlan3dImportOptions,
  OpenPlan3dImportResult,
  OpenPlan3dImportReport,
  OpenPlan3dIdChange,
  OpenPlan3dDropped,
  OpenPlan3dDroppedField,
  OpenPlan3dCount,
} from "./import/openplan3d.js";
// Intent channel: author-time checking of a brief's INTENT against a plan.
// `validateIntent(source, intent)` compiles the intent to predicates, checks them over
// `describe()`'s facts, and returns catalogued E_INTENT_* violations with Nickel-style
// blame; `feedbackForResult` turns them into advisory correction prompts (ADR 0005).
// `intentFromJson` validates an untrusted Intent shape (pathed errors). The concept
// vocabulary (`roomsMatchingConcept`/`isKnownConcept`) is production name resolution.
// The eval consumes `compileIntent`/`checkPredicates`/`projectSubscores` (one judge, no
// eval↔prod skew). INTENT_JSON_SCHEMA is the JSON Schema (2020-12) source. Pure, zero-dep.
export {
  validateIntent,
  intentFromJson,
  feedbackForResult,
  intentScope,
  compileIntent,
  checkPredicates,
  projectSubscores,
  INTENT_JSON_SCHEMA,
} from "./intent.js";
export type {
  Intent,
  Predicate,
  AssertionResult,
  Subscores,
  IntentViolation,
  IntentCode,
  IntentCheckResult,
  IntentFacing,
  RoomDimensionIntent,
  IntentMeasure,
  IntentMeasureReading,
  IntentUnmeasuredReason,
  AdjacencyContact,
  IntentScope,
  IntentBasis,
  NetVerdict,
} from "./intent.js";
export type { GrossAreaReason } from "./analyze/gross-area.js";
export type { ClearHeightOmitted } from "./datum.js";
export {
  roomsMatchingConcept,
  isKnownConcept,
  isCirculationRoom,
  CONCEPTS,
  SYNONYMS_VERSION,
} from "./intent-concepts.js";
export type { Concept } from "./intent-concepts.js";
// Semantic diff: pure two-source→delta on top of `describe()`. `diffPlans`
// returns which rooms/openings/furniture were added/removed/resized/relabeled, per-room
// bbox edge deltas, circulation deltas, and frozen human-readable summary sentences —
// the channel ArchCanvas uses to narrate an iteration without re-rendering.
export { diffPlans } from "./diff.js";
export type { PlanDiff, RoomChange, OpeningChange, FurnitureChange, CirculationChange, WallChange } from "./diff.js";
export type { RoofChange, RoofDormerFigures, RoofSideFigures, RoofWindowChange } from "./diff-roofs.js";
// Textual diff: a zero-dep line-based unified diff between two sources. The *syntactic*
// counterpart to `diffPlans`'s semantic delta — what `arch fix` prints so an agent can
// preview (`--dry-run`) exactly which bytes a fix pass would rewrite, and what the
// dataset generator records as each repair trajectory's patch.
export { unifiedDiff } from "./unified-diff.js";
// Change impact (plan-soundness PS4.2): twin-compile two sources (or one with a `let`
// overridden) and report what changed and why (the `depends` chain), what held although a
// dependency changed, and the diagnostics that broke or healed. `arch impact` prints it.
export type { IdDeltas } from "./id-deltas.js";
export { impact, applyLetOverride, MAX_WHY_DEPTH } from "./impact.js";
export type {
  ImpactAreaDelta,
  ImpactChange,
  ImpactContact,
  ImpactDiagnostic,
  ImpactHeld,
  ImpactNetArea,
  ImpactKeeps,
  ImpactLet,
  ImpactOptions,
  ImpactReport,
  ImpactStep,
  ImpactTotals,
  ImpactUnknown,
  KeepImpact,
  LetOverride,
} from "./impact.js";
export type { ImpactCoverage, ImpactCoveragePart, ImpactStorey, ImpactStoreys } from "./impact-coverage.js";
// The lock check (preview-and-remodel B1): `impact(before, after, { lock })` reports every
// locked id that changed (`E_LOCKED_ELEMENT_CHANGED`) or names no written id (`E_LOCK_UNNAMED`).
export { checkLocks, parseLockList } from "./lock.js";
export type { ImpactLock, LockElement, LockRefusal, LockSide, LockSpan, LockViolation } from "./lock.js";
// One room's width, edited against the draft it was chosen from (AF13): `edit(current, expected,
// { room, set, old, via?, lock? })` returns the replaced text, `impact`'s report on the pair and what
// became of each lock, or a refusal without a draft. It writes nothing.
export { edit } from "./edit.js";
export type { EditRequest, EditResult } from "./edit.js";
export { parseRefactor, refactor, REFACTOR_FORMS } from "./refactor.js";
export type {
  RefactorDifference,
  RefactorDone,
  RefactorEdit,
  RefactorPlace,
  RefactorReason,
  RefactorRefusal,
  RefactorRequest,
  RefactorResult,
} from "./refactor.js";
// Architectural lint: habitability rules as `W_*` diagnostics — every room
// enterable, bedrooms have a window, doors wide enough, the building has an entrance.
// Pure; the ruleset is data. Surfaced as `arch lint`.
export { lint, lintAfterCompile, DEFAULT_RULESET, LINT_PROFILES, LINT_PROFILE_NAMES } from "./lint.js";
export type { LintOptions, LintRuleset } from "./lint.js";
// The lint coverage report (PS2.13): which rule families ran or skipped, and why. Beside
// `lint()`'s diagnostics, never inside them, so `lint()`'s output is unchanged.
export { lintCoverage, lintWithCoverage } from "./lint.js";
export type {
  LintCoverage,
  LintCoverageFamily,
  LintCoverageSkip,
  SkippedCheck,
  LintFamily,
  LintSkipReason,
  LintUnclassifiedRoom,
  EnclosureBudgetCap,
} from "./lint.js";
// The `arch lint --json` document as data (CR10): the hosted `POST /check` returns it, and a
// test holds it to the CLI's stdout. Never read by `compile()`.
export { lintReport } from "./lint/report.js";
export type { LintReport, LintReportOptions } from "./lint/report.js";
// Each lint code's soundness layer (ADR 0032): validity or drafting, read off its rule.
export { LINT_CODE_LAYERS } from "./lint.js";
export type { LintLayer } from "./lint.js";
// The authoring stages (PS7.1): brief → rooms → walls → openings → fixtures → drafting; each
// finding's stage, and `validate --stage`'s view (`atStage`). Pure; `lint()` never reads them.
export { LINT_CATEGORIES, LINT_CATEGORY_MEANINGS, LINT_CODE_CATEGORIES, LINT_CODE_STAGES } from "./lint.js";
export type { LintCategory, LintStage } from "./lint.js";
export {
  AUTHORING_STAGES,
  atStage,
  codeStage,
  COMPILE_WARNING_STAGES,
  diagnosticStage,
  ELEMENT_KIND_STAGES,
  GRAPH_STAGE,
  INTENT_CODE_STAGES,
  isAuthoringStage,
  keepStage,
  kindsOf,
  predicateStage,
  stageAtMost,
} from "./stages.js";
export type { AuthoringStage, KindOf, StageView } from "./stages.js";
// The taste layer (ADR 0032, PS5.1): a separate, sourced score that never gates. `lint()` and
// `describe()` never read it.
export {
  taste,
  lintForValidation,
  TASTE_ADVICE,
  TASTE_BUDGET,
  TASTE_PROFILE_NAMES,
  TASTE_PROFILES,
  TASTE_SUBSCORES,
} from "./taste/index.js";
export type {
  TasteAdviceRow,
  TasteAdvisory,
  TasteCriterion,
  TasteEvidence,
  TasteOptions,
  TasteReport,
  TasteSkip,
  TasteSkipReason,
  TasteSubscore,
  TasteVerified,
} from "./taste/index.js";
// The one item to fix first (PS5.3): fixed precedence over what `validate` measured — errors,
// compile warnings, validity, drafting, intent, profile, taste, info. Pure; reads results only.
export { nextDiagnostic, NEXT_TIERS } from "./next.js";
export type { NextInput, NextItem, NextTier } from "./next.js";
// A plan's keeps as measured, for `NextInput.keeps` (PS4.10).
export { measuredKeeps } from "./plan-keeps.js";
// The language reference by topic (AF43): one slice of `spec.llm.md` (a section, or an Elements line)
// per topic, cut from the spec text the caller passes; and the topics `next.see` names for a code.
export {
  lookupReference,
  MAX_REFERENCE_TOPICS,
  REFERENCE_TOPICS,
  topicsForCode,
  withSee,
} from "./spec-reference.js";
export type {
  ReferenceLookup,
  SignatureForm,
  SignatureParam,
  SpecTopic,
  TopicSignature,
  UnknownTopic,
} from "./spec-reference.js";
// Explicit opt-in source-to-source corrector (ADR 0006): never part of compile().
export { repair } from "./repair.js";
export type { RepairResult, RepairChange, RepairNote } from "./repair.js";
// Explicit opt-in sheet completion (ADR 0024): adds the sheet statements a plan lacks
// (`paper`, `scale`, `dims auto`, `title`, `schedule rooms`, `legend`); never part of compile().
export { finish, FINISH_STAGE_ORDER, FINISH_STAGES, FINISH_STAGES_AVAILABLE } from "./finish.js";
export { FURNISH_TABLE, type FurnishItem, type FurnishPlacement } from "./furnish.js";
export type {
  FinishOptions,
  FinishResult,
  FinishChange,
  FinishNote,
  FinishStage,
  FinishStatement,
} from "./finish.js";
export { spelling } from "./expr.js";

// CLI capability manifest: the whole `arch` API surface as structured data,
// for agent discovery (`arch manifest --json`). Pure; assembles existing exports.
export { buildManifest, MANIFEST_COMMAND_NAMES, EXPORT_FORMATS } from "./manifest.js";
export type { Manifest, ManifestCommand, ManifestExample, ManifestFlag, ExportFormat } from "./manifest.js";
// Markdown embedding: extract ```arch blocks and rewrite them to image
// links. Pure text helpers behind `arch md`.
export { extractArchBlocks, rewriteMarkdown } from "./markdown.js";
export type { ArchBlock } from "./markdown.js";
// Language services: pure LSP core (hover/completion/definition/rename/
// signature help) over the CST cursor + registry schemas. The VS Code server is
// a thin adapter; these are isomorphic and unit-testable.
export {
  hover,
  completion,
  definition,
  rename,
  renameOutcome,
  signatureHelp,
  codeActions,
  refactorActions,
  COMPLETION_KINDS,
} from "./lsp.js";
export type {
  HoverResult,
  CompletionItem,
  CompletionKind,
  TextEdit,
  SignatureResult,
  CodeAction,
  RefactorAction,
  RenameOutcome,
} from "./lsp.js";
// Topology suggestions: advisory, never-applied `.arch` statements that
// would resolve a room-unreachable / bedroom-no-window fault (`arch suggest`).
// Data only (ADR 0005) — pure, deterministic, zero-dep.
export { suggestTopology } from "./suggest.js";
export type { Suggestion, SuggestionCandidate, SuggestOptions } from "./suggest.js";
// Error catalog: every E_*/W_* code with cause/fix/example. Backs
// `arch explain <CODE>` and the generated docs/error-codes.md.
export { explain, ERROR_CATALOG, ERROR_CODES } from "./error-catalog.js";
export type { CatalogEntry, CatalogValueField } from "./error-catalog.js";

// IR + export backends (for consumers that want resolved geometry or other
// output formats). `resolve`/`toDxf` are pure & zero-dep; `toPdf` lazily loads
// optional deps. None of these are part of `compile()`.
// Multi-storey resolve: `resolveAll` is the level-aware entry — one
// `ResolvedPlan` per `level` block (`levels: []` for a single-storey plan, whose `ir` is
// exactly what `resolve()` returns). `levelBlocks(ast)` is the AST-side helper: the plan's
// storeys in drawing order (ascending, duplicates dropped).
export { levelBlocks } from "./ir.js";
export { resolve, resolveAll, resolvePlan } from "./resolve-full.js";
export type { PlanResolution, ResolvedLevel } from "./ir.js";
export type {
  ResolvedPlan,
  ResolvedElement,
  RWall,
  RRoom,
  RDoor,
  RWindow,
  RFurniture,
  RDim,
  RColumn,
  RAxis,
  RZone,
} from "./ir.js";
// The resolved-plan seam for downstream consumers (ADR 0031): the complete parse → link →
// resolve path (unlike `resolveAll(compile(src).ast)`, it keeps imported and placed
// content), the wall joinery with its per-wall ownership split, and the door-leaf geometry,
// so a consumer reuses the core's one implementation instead of writing a second.
// Append-only; the types are the frontier closure of these signatures
// (`test/public-surface.test.ts`) plus the element names `ResolvedElement` carries.
export type { AnalyzeOptions } from "./analyze.js";
export { joinWallSet } from "./wall-join.js";
export type { JoinableWall, JoinedCut, JoinedWallSet } from "./wall-lowering.js";
// The key `joinWallSet` groups fills by: `hatchKey(hatchOf(wall))` names a wall's group.
export { hatchKey, hatchOf } from "./hatches.js";
export type { HatchSpec } from "./hatches.js";
export { loopsToPolygons } from "./geometry/joinery.js";
export type { JoineryResult, JoinerySplit } from "./geometry/joinery.js";
export type { Edge, EdgeLoop } from "./geometry/band.js";
export type { Arc } from "./geometry/arc.js";
export { doorLeaves, doorSwing } from "./geometry.js";
export type { DoorLike, DoorSwing } from "./geometry.js";
export { openingFrame } from "./elements/reveal.js";
export type { DoorHinge, DoorSwingDir } from "./grammar/tokens.js";

/**
 * Read the inside of each window on one resolved storey as the drawing does.
 * Positive is the host's normal in traversal order, negative its opposite.
 * A void counts as inside. An unhosted window has no known inside.
 */
export function windowFloorSide(elements: readonly ResolvedElement[]): (w: RWindow) => 1 | -1 | "both" | null {
  const boxes = floorBoxes(elements);
  return (w) => (w.host ? windowSide(w.host, w.at, boxes) : null);
}

// How many tread divisions the plan draws on a flight of a given run: a stepped solid read from
// it keeps its treads on the drawing's tread lines (ADR 0031, amendment 2026-11-06).
export { treadCount } from "./elements/vertical-glyphs.js";
export type {
  Opening,
  ROpening,
  RStair,
  // A block stair's flight or landing, the first parameter of `winderTreads` (ADR 0031,
  // amendment 2026-11-14).
  RStairPiece,
  RElevator,
  REscalator,
  RRoof,
  RRoofCheek,
  RRoofDormer,
  RRoofSurface,
  RVoid,
  ROutdoor,
  ROutdoorSteps,
  RFence,
  RSection,
  RRoute,
  RRoofWindow,
} from "./ir.js";
// Scene IR (the backend-neutral drawing target) + its builder. Backends consume
// a Scene: `toDxf(scene)` / `toPdf(scene)`; build one with `toScene(ir)` or read
// `compile().scene`.
export { toScene } from "./to-scene.js";
// A dimension tick's half-length as a fraction of `scene.sizes.refDim`: an editor drawing over the
// plan gives its own dimensions the drawing's ticks (ADR 0031, amendment 2026-12-04).
export { DIM_TICK } from "./scene.js";
// The north arrow's historical spot (card AL1): where every backend draws the arrow when
// `scene.chrome.north` is absent, read from `scene.bounds`, `scene.sizes.margin`, `scene.sizes.refDim`.
// `NorthArrowBox` is that field's type when present; `NorthSpot` the rule that placed it.
export { historicalNorth } from "./chrome-layout.js";
export type { NorthArrowBox, NorthSpot } from "./chrome-layout.js";
// The opt-in axonometric view: a SIBLING of `toScene` producing the same Scene
// type, so every backend draws it unchanged. Illustrative only — see `src/view/`.
export { toIso } from "./view/iso.js";
export { VIEW_NAMES, isViewName, cameraFor, projectedArea2 } from "./view/camera.js";
export type { ViewName, Camera, Point3, Projected } from "./view/camera.js";
export { VIEW_LAYERS, VIEW_LAYER_NAMES } from "./view/paint.js";
// Positioning axes (定位轴线): the GB/T numbering rules, exposed so a tool can label an
// axis grid the same way the drawing does (`ir.axes` already carries the labels).
export { numberAxes, axisLetter, AXIS_LETTERS } from "./axes.js";
// Site & orientation: the `site` block's derived direction NAMES and the ONE page→compass
// conversion `describe()` and the lint rules share. Closed form — no sun model, no
// latitude, no date; `equator_side`/`sunrise_side`/`sunset_side` are a drafting heuristic
// for an aspect, never a measured daylight outcome (see the module note in src/site.ts).
export {
  compassLetter,
  deriveSite,
  equatorSide,
  FACINGS,
  oppositeLetter,
  planCenterOfRooms,
  toCompass,
  windowFacingPage,
} from "./site.js";
export { SYMBOLIC_FACINGS, resolveSymbolicFacing } from "./symbolic-facing.js";
export type { CompassLetter, SiteFacts, SiteLotFacts, SymbolicFacing } from "./site.js";
export type {
  CadPart,
  CadTurn,
  Scene,
  SceneNode,
  ScenePart,
  ScenePrim,
  // `path` is the curved generalisation of `region`; a consumer that switches on
  // `prim.t` needs both of its member types to name the branch it is handling.
  PathLoop,
  PathEdge,
  Paint,
  RenderPass,
  RenderSizes,
  SceneSheet,
  // `Scene.walls` — export metadata (the DXF wall-layer split), never drawn.
  SceneWall,
  LineWeight,
  LineType,
} from "./scene.js";
// Sheet layer: `paper A1 landscape` makes `scale` OPERATIVE — every annotation
// size becomes a fixed number of millimetres on the sheet × the scale denominator,
// instead of a fraction of the drawing's own size. Pure arithmetic; a plan with no
// `paper` never touches it and renders byte-identically. `sizesFromPaper` is the second
// `RenderSizes` constructor; `chooseScaleDenominator` is the 4-candidate auto-fit.
export {
  AUTO_SCALE_DENOMINATORS,
  chooseScaleDenominator,
  fitsOnSheet,
  PAPER_MM,
  PAPER_ORIENTATIONS,
  PAPER_SIZES,
  paperMm,
  scaleDenominator,
  SHEET_MM,
  sizesFromPaper,
  usablePlanMm,
} from "./sheet.js";
export { resolveSheetSpec } from "./sheet-spec.js";
export type { PaperOrientation, PaperSize, PaperSpec, ResolvedSheet, SheetFitInput } from "./sheet.js";
// Sheet tables: the `schedule rooms` room schedule and the `legend` derived from
// the plan's hatches + fixture symbols. Exposed so a tool can render or audit the same
// rows the drawing prints (`describe().schedule` is the schedule half as data).
export { roomSchedule } from "./analyze/room-schedule.js";
export { legendEntries } from "./sheet-tables.js";
export type { RoomSchedule, ScheduleGroup, LegendEntry } from "./sheet-tables.js";
export { toDxf } from "./export/dxf.js";
export { toPdf } from "./export/pdf.js";
export type { PdfHost, PdfOptions } from "./export/pdf.js";
// PNG raster backend. Rasterizes the Scene's SVG with the OPTIONAL,
// lazy-loaded `@resvg/resvg-js`; deterministic via a bundled font. Node-only.
export { renderPng, renderPngFromSvg, PNG_PREVIEW_WIDTH, isOptionalDepError } from "./backends/png.js";
export type { PngOptions } from "./backends/png.js";
// Error-card backend (opt-in). `compile(src, { onError: "svg" })` and the CLI's
// `--error-svg` flag route a broken plan's diagnostics through this instead of
// leaving `svg === ""`, so agent loops/embeds always get visual feedback. Pure,
// deterministic, zero-dep; never touches the default (error-free) output.
export { renderErrorSvg } from "./backends/error-svg-public.js";
export type { ErrorSvgOptions } from "./backends/error-svg.js";
// ASCII text backend. `renderAscii(scene)` serializes a Scene to a
// fixed-width text floor plan — the channel a sandboxed, text-only agent uses to
// *see* its plan. Pure, deterministic, zero-dep; behind `arch compile -f txt` and
// `arch preview --ascii`. Furniture markers use opt-in `annotate` metadata.
export { renderAscii } from "./backends/ascii.js";
export type { AsciiOptions } from "./backends/ascii.js";
// DEPRECATED: not consulted by the renderer; retained for API
// compatibility. Every wall — orthogonal, angled and curved — is now joined in one
// closed-form zero-dependency pass (`geometry/joinery.ts`), so registering a backend
// changes no byte of any output. Kept because `src/index.ts` is append-only and a
// plugin may hold these; removing them is a MAJOR (ADR 0018).
export { setGeometryBackend, getGeometryBackend } from "./geometry/backend.js";
export type { GeometryBackend, JoinKind } from "./geometry/backend.js";
export { loadClipperBackend } from "./geometry/clipper.js";
// Extensibility surface. `compile(src, { plugins, backend, hatches, themes })`
// adds third-party elements/backends/hatches/themes per call — cache-safe, with no
// global mutation. The `register*` helpers validate + tag an extension for an opts field.
export { createRegistry, BUILTIN_REGISTRY } from "./element-docs.js";
export { registerElement, registerTheme, registerHatch, registerBackend } from "./registry-register.js";
export type {
  Registry,
  Runtime,
  ElementDef,
  ParseCtx,
  ResolveCtx,
  RenderCtx,
  TransformCtx,
  ThemePlugin,
  HatchPlugin,
  HatchMetaInput,
  ElementReads,
} from "./registry.js";
export type { SheetText, SheetTextEntry } from "./sheet-text.js";
// World seam: the compiler's window onto its environment (import reads,
// `now`). Pass `compile(src, { world })`; default is a pure no-op World.
export { NULL_WORLD, makeVirtualWorld } from "./world.js";
export type { World, WorldRefusal } from "./world.js";
// Theming: named bases (`theme <name>`), per-element `style`, and opt-in
// one-colour poché derivation. THEMES are the built-in named bases.
export { THEMES, DEFAULT_THEME, mergeTheme, derivePoche, hexToHsl, hslToHex } from "./theme.js";
export type { Theme, StyleMap } from "./theme.js";
// What each fixture family is made of (visual-assets V-D2): the table the `rendered` theme's
// `materialTints` fill by, exported so `@chanmeng666/archlang-3d` can read it rather than retype
// it. Additive: new names only; the byte-identity law in `test/rendered-theme.test.ts` shows no
// existing output moved.
export { FIXTURE_FAMILY_MATERIALS } from "./elements/fixtures-glyphs.js";
export { FIXTURE_MATERIALS, familyMaterials } from "./elements/fixture-families.js";
export type { FamilyMaterials, FixtureMaterial } from "./elements/fixtures-glyphs.js";
// Where a symbol that draws its own seats puts its top and its seats, by the functions its drawer
// reads, so `@chanmeng666/archlang-3d` builds the piece the plan draws (card RM9.934).
export { symbolSeating } from "./elements/symbol-seating.js";
export type { SeatingBox, SymbolSeat, SymbolSeating } from "./elements/symbol-seating.js";
export type { SeatBack } from "./elements/glyph-lib.js";
// Config sanitization: denylist for untrusted .arch config; trusted
// CompileOptions skip it. `fnv1a` keys the per-stage memo caches.
export { isDisallowedConfigValue } from "./sanitize.js";
export { sanitizeConfig } from "./sanitize-config.js";
export { fnv1a } from "./hash.js";

// `compile()` and its result memo live in `compile.ts` (card RM0.7f: `compile-path.ts` reaches it
// without this barrel); `clearCache()` below empties that memo with the per-stage ones.
export { compile } from "./compile.js";

/** Clear the internal compile cache + all per-stage memos (lex/parse/resolve, Scene, net area) and the `reroll` baseline memo. */
export function clearCache(): void {
  clearCompileCache();
  clearLexCache();
  clearLineTableCache();
  clearParseCache();
  clearResolveCache();
  clearSceneMemo();
  clearKeptJoins();
  clearNetAreaMemo();
  resetRerollCache();
}
