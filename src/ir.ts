/**
 * Intermediate representation + `resolve(ast)`.
 *
 * `resolve` is the single place semantics live: it grid-snaps coordinates,
 * assigns ids, hosts openings, and runs semantic checks — producing a NEW
 * immutable IR (the input AST is never mutated). `render` consumes IR only.
 *
 * This file holds the entry points and the orchestration: `resolve`, `resolveAll`, the stage
 * memo, the multi-storey pass (`resolveLevelsImpl`) and `resolveBody`'s numbered steps. The
 * stages it calls live in `src/ir/` (`types`, `expand`, `side-tables`, `groups`, `checks`,
 * `sheet`), and this module re-exports their public names, so importers read them from here.
 *
 * Step meter (`MAX_EVAL_STEPS`, `src/expr.ts`): each resolution runs under `withStepMeter`,
 * starting where the storey below it stopped. `resolveBody` charges one step per root `keep`,
 * `DIAGNOSTIC_STEPS` per diagnostic it records, and the size of each id set or element list it
 * builds (an instance's ids, `ctx.group()`, a deriver's audit, the authored ids) before building
 * it; the plan's `stacked` keeps charge `DIAGNOSTIC_STEPS` per report. A crossing is
 * `E_STEP_LIMIT`, and the plan then resolves to no elements.
 */

import { an } from "./article.js";
import { doorwayJambs } from "./elements/curved-jambs.js";
import { indexRoofWalls } from "./roof-ring.js";
import type { ExprPoint, LevelNode, PlanNode, Point, RoomEdge } from "./ast.js";
import { placeRelational } from "./layout.js";
import { dimensionRooms, isRectRoom, noRoomSizes } from "./ir/room-sizes.js";
import { NAMED_EDGE, type WallsToCome } from "./room-clear.js";
import {
  beforeRoomsReader,
  functionBodyReader,
  buildDatumTable,
  type DatumTable,
  splitDatum,
  tableReader,
  type TableReaderOpts,
} from "./room-datums.js";
import { statementIds } from "./analyze/statement-reads.js";
import { ELEMENT_EXPRS, readRow } from "./cursor.js";
import { numberAxes } from "./axes.js";
import type { Frame } from "./frame.js";
import { nsId, tryTransformElement } from "./frame.js";
import { markOnFaces, noteAsked, segKey, setWrittenGap, stepsBeforeIn, writtenAnswers } from "./written-faces.js";
import { causeToDomain, type Diagnostic, rootsFirst, type Span } from "./diagnostics.js";
import type { Env, Expr, Value } from "./expr.js";
import type { Dim } from "./dimension.js";
import { noteDimension } from "./ir/silent-accepts.js";
import {
  farEdges,
  inDecimals,
  inDoubles,
  isDecimal,
  markDecimal,
  onDecimals,
  writtenDecimal,
} from "./decimal-reading.js";
import { fmt0, fmt3, MODEL_RANGE_MM, snapToGrid } from "./num-format.js";
import {
  asNum,
  asStr,
  BUDGET_SUBSTITUTE,
  chargeSteps,
  tryChargeAdvice,
  currentStepSite,
  DIAGNOSTIC_STEPS,
  elementFrames,
  elementSite,
  evalExpr,
  exprSpan,
  MAX_EVAL_STEPS,
  POISON,
  squaredName,
  type StepLimitSignal,
  stepSite,
  withDatumReader,
  withStepMeter,
} from "./expr.js";
import { markNativeEvaluator } from "./evaluator.js";
import type { ResolveCtx, Registry } from "./registry.js";
import { BUILTIN_REGISTRY } from "./registry.js";
import type { indexedRooms, StoreyRooms } from "./keep-naming.js";
import type { Move, PositionAdvice } from "./attach-pos-fix.js";
import type { KeepMeasures } from "./keep-measure.js";
import type { PluginChecks } from "./plugin-shape-check.js";
import type { World } from "./world.js";
import { NULL_WORLD } from "./world.js";
import { idToken } from "./identity.js";
import { wallEndFaces } from "./geometry/free-ends.js";
import type { WallSegment } from "./geometry.js";
import { hostInfoForWalls, WallGrid } from "./geometry.js";
import { hostAfterPlacement, OLD_HOST_CODES, standOn } from "./ir/late-host.js";
import type { LevelStamp } from "./chrome-layout.js";
import { titleRows } from "./chrome-layout.js";
import type { ResolvedSheet, SheetFitInput } from "./sheet.js";
import { resolveSheetDrawn, resolveSheetScale } from "./sheet.js";
import {
  type CeilingFacts,
  deriveCeilings,
  elevationOf,
  heightRangeDiagnostic,
  isDrawableHeight,
  plansAuthorCeiling,
  resolveCeiling,
  STOREY_HEIGHT,
} from "./datum.js";
import { plansAuthorHeights } from "./heights-authored.js";
import { StampAreaPlan, type StampAreas, stampAreasOf } from "./analyze/stamp-areas.js";
import { fixtureSchedule } from "./fixture-schedule.js";
import { chargeOutdoorSchedule, measureRoomUnions } from "./sheet-tables.js";
import { zoneFills } from "./zone-fill.js";
import { effectiveVertices, polygonSelfIntersects } from "./geometry/polygon.js";
import { BUILTIN_NAMES, registerBuiltins } from "./builtins.js";
import { scopeTrace } from "./scope-trace.js";
import { ownedSpan } from "./diagnostic-owner.js";
import { closeIdScope, idSpanOf, notingIds, openIdScope, openReach } from "./id-spans.js";
import {
  expandKeep,
  evaluateSiteKeeps,
  isSiteKeep,
  memoisedBySiteKeeps,
  terrainReader,
  type SiteKeepReader,
  type KeepResult,
  unreadKeeps,
  type KeepRecord,
  type KeepSink,
  noteKeepIds,
  type WallScan,
  type StackedStorey,
  violationOf,
} from "./keep.js";
import type { KeepNode, WindowNode } from "./ast.js";
import { keepFormText } from "./statement-print-placed.js";
import type {
  RColumn,
  RDoor,
  RInstance,
  ROpening,
  RRoofWindow,
  RWall,
  RWindow,
  RRoom,
  ROutdoor,
  ResolvedElement,
  RAxis,
  ResolvedPlan,
  ResolvedLevel,
  PlanResolution,
} from "./ir/types.js";
import type { Entry, ElementBudget } from "./ir/expand.js";
import { edgeRoomProbes } from "./vertical.js";
import { barriersOf, wallAtEdge } from "./wall-band.js";
import { MAX_ELEMENTS, rootZoneFrame, Scope, expandScope, keepValueOf, stampProvenance } from "./ir/expand.js";
import { instanceKeepPlan } from "./ir/instance-keeps.js";
import type { ExpectedWarning, InstanceBody, KeepState } from "./ir/side-tables.js";
import { expectationsOf } from "./expectation-prefixes.js";
import {
  ceilingOfIr,
  droppedForErrorValue,
  datumElevationOfIr,
  datumTablesOfIr,
  droppedForErrorValueOfIr,
  gridOfWalls,
  instanceOpenings,
  groundOfIr,
  stepsGroundOfIr,
  lowerLandingsOfIr,
  instanceBodiesOfIr,
  instancePlacesOfIr,
  lotLineOffIr,
  openingTagsOfIr,
  expectedWarnings,
  uncheckedRoofWindows,
  zoneFillHints,
  furnitureNames,
  prefixedElements,
  stepsSpent,
  storeysOfIr,
  keepStateOfIr,
  stackedResultsOfIr,
  stackedStepsOfIr,
  stampDerived,
  stepsOf,
  wallEndsOfPoints,
  yieldedWalls,
} from "./ir/side-tables.js";
import { drawnLotLine, lotLinePages } from "./lot-line.js";
import type { PaperOpeningTags } from "./opening-schedule.js";
import {
  axesDrawn,
  axesMeasured,
  sheetExtents,
  drawnView,
  fmtDenom,
  tableRowOf,
  resolveSheet,
  scaleInRange,
  scaleOverflowDiagnostic,
  drawingOverflowDiagnostic,
  withTableRows,
} from "./ir/sheet.js";
import {
  farthest,
  outOfRange,
  checkNumberDomain,
  domainOf,
  checkDrawnSizes,
  lineWeightOutOfRange,
  checkPlanDrawable,
  checkRoomOverlaps,
  MAX_OVERLAP_PAIRS_LISTED,
  checkFurnitureRooms,
} from "./ir/checks.js";
import { checkFloorOffsetOverlaps } from "./floor-offset.js";
import { settleOpeningFloors } from "./opening-floor.js";
import { openingOnLine, standingPoint } from "./geometry/band.js";
import type { CornerOpening } from "./geometry/corners.js";
import type { ResolveGroup, PlacedGroup } from "./ir/groups.js";
import type { Reveal } from "./elements/reveal.js";
import { settleReveals } from "./opening-reveal.js";
import { storeySharedStatements } from "./ir/shared-statements.js";
import {
  deepestFirst,
  descendantOpenings,
  idDeclsOf,
  descendantView,
  groupEntries,
  openingsOf,
  chargeDerivedElements,
  assignIds,
  markPlacement,
  afterDemolition,
  demolishedHostDiagnostic,
  doorRuns,
  needsDoorRun,
  hostWallOf,
  refusedRoom,
  registerOpenings,
  columnsSeen,
  settleOnLine,
} from "./ir/groups.js";
import { siteBlock } from "./site-block.js";
import { datumLowestStorey } from "./terrain-diagnostics.js";
import { landingsOnClimb } from "./elements/door-landing.js";
import { lowerLandings } from "./lower-landings.js";
import { pushAll, spliceAll } from "./many.js";

export type {
  RBase,
  RZone,
  RInstance,
  Opening,
  RWall,
  WallRelation,
  RelConstraint,
  RoomPlacement,
  OpeningPlacement,
  OpeningRelation,
  OpeningOn,
  FurniturePlacement,
  FurnitureAuthored,
  RRoom,
  RBoards,
  RDoor,
  WindowCorner,
  RWindow,
  ROpening,
  RClearAllow,
  RFurniture,
  RBackLine,
  RSeating,
  RSections,
  RDim,
  RColumn,
  RStairPiece,
  RStairFlight,
  RStair,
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
  ResolvedElement,
  DerivedWallRow,
  RWallsFromRooms,
  RSection,
  RRoute,
  RRoofWindow,
  RAxis,
  ResolvedPlan,
  ResolvedLevel,
  PlanResolution,
} from "./ir/types.js";
export { MAX_ELEMENTS, whileSpanKey } from "./ir/expand.js";
export type { InstanceBody } from "./ir/side-tables.js";
export { datumTablesOf, droppedForErrorValue, openingTagsOf } from "./ir/side-tables.js";
export { axesDrawn, sheetExtents, drawnView } from "./ir/sheet.js";
export { lineWeightOutOfRange, MAX_OVERLAP_PAIRS_LISTED, checkRoomOverlaps } from "./ir/checks.js";
export { DERIVED_ELEMENTS_PER_ROOM } from "./ir/groups.js";

// Stage memo: resolution is a pure function of (ast, registry, world). The AST
// is an immutable per-parse object, so its identity token uniquely keys the
// result (collision-free, unlike a content hash). Sharing the IR is safe —
// scene-building reads it read-only.
const resolveCache = new Map<string, { ir: ResolvedPlan; diagnostics: Diagnostic[] }>();
const RESOLVE_CACHE_MAX = 32;

/** Per-level synthetic PlanNodes, memoized so the resolve memo above can hit. */
const levelPlanCache = new Map<string, PlanNode>();
/** Whole multi-storey resolutions, memoized by the same (ast, registry, world) key. */
const levelsCache = new Map<string, PlanResolution>();

/** How many synthetic storey plans the memo holds: a test seam (`test/stage-cache.test.ts`), not public. */
export function levelPlanMemoSize(): number {
  return levelPlanCache.size;
}

/** Clear the resolve stage memo (called by `clearCache`). */
export function clearResolveCache(): void {
  resolveCache.clear();
  levelPlanCache.clear();
  levelsCache.clear();
}

/**
 * Extra, non-authored inputs to one resolution — the multi-storey seam. Both are derived
 * facts a *caller* knows and the AST cannot: which storey this pass is for, and the sheet
 * shared by every storey (a building is issued on ONE paper at ONE scale, so auto-fit
 * cannot be allowed to pick a finer scale for the smaller floor).
 */
interface ResolveExtras extends PositionAdvice {
  /** The reader of the site keeps and of each storey's terrain ({@link resolveAllWith}). */
  siteReader?: SiteKeepReader;
  /**
   * What measures every other keep (`KEEP_MEASURES`, `src/keep-measure.ts`; RM9.627), handed in as the
   * reader is. Absent only from a compile that shows no keep's verdict (`compileDrawing`,
   * `src/compile-drawing.ts`): each keep's row then says it was not measured.
   */
  keepMeasures?: KeepMeasures;
  /**
   * What holds a plugin's results to their shape (`PLUGIN_CHECKS`, `src/plugin-shape-check.ts`; RM9.287),
   * handed in as the reader is. Absent only from the playground's compile, which drops `plugins`
   * (`compileWithoutErrorCard`), so no plugin's result is ever read unchecked.
   */
  pluginChecks?: PluginChecks;
  /**
   * On the lowest storey of a multi-storey plan whose root writes a site keep: the identity of the
   * reader the plan was handed (0 for none). The plan's keep rows are recorded beside that storey's
   * IR (`stackedResultsOfIr`), so it must not be the object another reader's resolution holds.
   */
  lotReader?: number;
  level?: LevelStamp;
  /** How many `level` blocks the plan has: a message names the storey only when this is above 1. */
  storeyCount?: number;
  /** A pre-resolved sheet to adopt verbatim (skips deriving one + its overflow warning). */
  sheet?: ResolvedSheet;
  /** This storey's sized opening-tag frames, measured on the building-wide meter for the shared sheet. */
  openingTags?: PaperOpeningTags;
  /**
   * This storey's floor level above the building's lowest, in mm — the sum of the
   * heights of the storeys BELOW it, which only the multi-storey caller can know because
   * it is the only thing that has seen the other storeys. Absent = `0`, the single-storey
   * plan and the ground floor of every plan.
   */
  elevation?: number;
  /**
   * Did the WHOLE plan author a height anywhere? Same reason: a `level 2 height
   * 3200` is invisible from inside level 1's synthetic plan, and the two pages must agree
   * about whether the third dimension exists. Absent = derive it from the plan at hand,
   * which is exactly right for a single-storey plan.
   */
  heightsAuthored?: boolean;
  /**
   * The evaluation steps the storeys below this one already spent (`MAX_EVAL_STEPS`,
   * `src/expr.ts`): the budget is one counter across the whole building, so a storey starts
   * where the one below it stopped. Absent = 0, the single-storey plan and the lowest storey.
   */
  stepsBefore?: number;
  /** The part of {@link stepsBefore} spent on hints and fixes (`tryChargeAdvice`), one allowance for the plan. */
  adviceBefore?: number;
  /**
   * The `keep` seam (ADR 0033). `probe`: this is a `paper` plan's geometry probe, so its keeps
   * are expanded but never measured (R11). `keepsBefore`/`keepsLimited`: the keeps the storeys
   * below counted, and whether `E_KEEP_LIMIT` was raised, so the cap is the plan's. `rootKeeps`:
   * the plan's root `stacked` keeps, handed to the LAST storey's drawn pass to be expanded
   * against the plan-level bindings (R12). `keepAuthored`: record which ids were authored, for
   * the `stacked` pass. All absent on a plan with no keep.
   */
  probe?: boolean;
  keepsBefore?: number;
  keepsLimited?: boolean;
  rootKeeps?: readonly KeepNode[];
  keepAuthored?: boolean;
  /**
   * Check the site's `terrain` in this pass (BW15.2): set on a multi-storey plan's lowest storey's
   * drawn pass only, so the triangles are checked, and charged, once for the building. A
   * single-storey resolution (no `level`) always checks them.
   */
  terrain?: boolean;
  /**
   * The lowest storey's check found the site's `terrain` sound (BW15.3): set on the drawn pass of
   * every storey above it, so each reads its walls' ground off the triangles without checking them
   * again. The lowest storey (and a single-storey resolution) decides from its own check.
   */
  terrainSound?: boolean;
  /**
   * The walls of the storey right below, resolved: an end that stands on one of its exterior walls keeps
   * its cap (`geometry/free-ends.ts`). Absent on the lowest storey and a single-storey plan.
   */
  wallsBelow?: readonly RWall[];
}

/** {@link ResolveExtras.wallsBelow} of the storey under one, its demolished walls included, when it has a wall. */
function wallsBelowOf(under: ResolvedPlan | undefined): Pick<ResolveExtras, "wallsBelow"> {
  const walls = under && drawnView(under).walls;
  return walls && walls.length > 0 ? { wallsBelow: walls } : {};
}

/** A value-based key for {@link ResolveExtras}, so the memo hits across calls (an
 *  identity token would miss every time — the sheet object is rebuilt per call). Exported for
 *  the memo test alone; `src/index.ts` does not export it. */
export function extrasKey(extras: ResolveExtras | undefined): string {
  if (!extras) return "";
  const l = extras.level ? `L${extras.level.level}/${extras.level.name ?? ""}` : "";
  const s = extras.sheet
    ? `S${extras.sheet.size}/${extras.sheet.orientation}/${extras.sheet.denom}/${extras.sheet.auto ? 1 : 0}/${extras.sheet.fits ? 1 : 0}`
    : "";
  // The vertical datum rides in the key too — two storeys of the same shape at different
  // elevations are different resolutions, and a memo that could not tell them apart would
  // hand the upper floor the ground floor's facts.
  const h = `E${extras.elevation ?? 0}/${extras.heightsAuthored === undefined ? "-" : extras.heightsAuthored ? 1 : 0}`;
  // Where the step counter starts decides whether the storey crosses the budget, so it is
  // part of what the resolution is a function of.
  // The keep seam: absent on a plan with no keep, so its keys are what they were.
  const k = `${extras.probe ? "|P" : ""}${extras.keepsBefore ? `|K${extras.keepsBefore}${extras.keepsLimited ? "!" : ""}` : ""}${extras.rootKeeps ? `|R${extras.rootKeeps.length}` : ""}${extras.keepAuthored ? "|A" : ""}${extras.terrain ? "|G" : ""}${extras.terrainSound ? "|g" : ""}`;
  // The sized tag frames a storey adopts (`schedule openings sizes`): absent on every other plan,
  // so its keys are what they were.
  const o = extras.openingTags ? "|O" : "";
  // The storey below is memoised itself, so its wall list is the same array on the next call.
  const b = extras.wallsBelow ? `|B${idToken(extras.wallsBelow)}` : "";
  // The site keeps' reader is no part of this: `memoisedBySiteKeeps` adds it for a result that read
  // one. The lowest storey under a root site keep is told apart here (`lotReader`).
  const r = extras.lotReader === undefined ? "" : `|y${extras.lotReader}`;
  return `${l}|${s}|${h}|T${extras.stepsBefore ?? 0}${extras.adviceBefore ? `|H${extras.adviceBefore}` : ""}${extras.storeyCount ? `|N${extras.storeyCount}` : ""}${k}${o}${b}${r}`;
}

export function resolveWith(
  site: SiteKeepReader | undefined,
  ast: PlanNode,
  registry: Registry = BUILTIN_REGISTRY,
  world: World = NULL_WORLD,
  attachPosFix?: PositionAdvice["attachPosFix"],
  keeps?: KeepMeasures,
  checks?: PluginChecks,
): { ir: ResolvedPlan; diagnostics: Diagnostic[] } {
  // The single-storey path returns the memoized result OBJECT itself (not a copy) — the
  // stage-memo contract is identity, not just equality (`test/stage-cache.test.ts`).
  if (levelBlocks(ast).length === 0)
    return resolveCached(ast, registry, world, siteExtras(site, attachPosFix, keeps, checks));
  const { ir, diagnostics } = resolveAllWith(site, ast, registry, world, attachPosFix, keeps, checks);
  return { ir, diagnostics };
}

/** The extras of a single-storey plan's one resolution: the site keeps' reader, the other keeps' measures and the plugin checks, where handed in. */
export const siteExtras = (
  site: SiteKeepReader | undefined,
  attachPosFix?: PositionAdvice["attachPosFix"],
  keeps?: KeepMeasures,
  checks?: PluginChecks,
): ResolveExtras => ({ siteReader: site, attachPosFix, keepMeasures: keeps, pluginChecks: checks });

/** A preview can lack measures or position advice. Neither result can answer an editor. */
const servicesKey = (keeps: KeepMeasures | undefined, move: PositionAdvice["attachPosFix"]) =>
  (keeps ? "" : "|k0") + (move?.key ?? "|no-edits");

/** {@link memoisedBySiteKeeps}, less an error read before the name suggestions were in: it is read again with them. */
function memoised<V extends { diagnostics: Diagnostic[] }>(
  cache: Map<string, V>,
  key: string,
  site: SiteKeepReader | undefined,
  keeps: KeepMeasures | undefined,
  compute: () => V,
): V {
  const out = memoisedBySiteKeeps(cache, RESOLVE_CACHE_MAX, key, site, compute);
  if (keeps && !keeps.near?.() && out.diagnostics.some((d) => d.severity === "error"))
    for (const [k, v] of cache) if (v === out) cache.delete(k);
  return out;
}

/**
 * Resolve a plan, honouring `level` blocks: one {@link ResolvedPlan} per storey.
 *
 * This is the entry point every consumer that cares about pages uses (`compile`,
 * `describe`, `lint`); {@link resolve} is the narrow historical projection of it. For a
 * plan with no `level` block it is exactly the old single resolution, memoized as before.
 *
 * For a multi-storey plan each level's body is resolved as its OWN plan — sharing the plan
 * settings, components, imports and plan-global `let`/`set`, but with per-level element
 * namespaces (so `stair` may exist on every floor and mean vertical identity, and auto-ids
 * restart per storey). Levels come back sorted ASCENDING, so the lowest is page 1.
 *
 * Its diagnostics are the resolver's own: it cannot see the caller's parse or import errors, so
 * `W_TERRAIN_MISSES_PLAN` is withheld only for a resolve error. A caller holding parse errors
 * (`compile()`, `resolvePlan()`) drops it itself, by `withoutTerrainMissOnError` (`src/terrain-diagnostics.ts`).
 *
 * `site` reads the plan's site keeps and terrain (`siteKeepReader`, `src/keep-site.ts`; ADR 0038),
 * handed in so that a build entry which never names it does not carry it. Every entry of the
 * package passes it (`resolveAll`, `src/resolve-full.ts`); with `undefined` a site keep is read by
 * nothing and its row says so (`evaluateSiteKeeps`, `src/keep.ts`). It is part of the memo's key only
 * for a plan whose site keeps or terrain were read (`memoisedBySiteKeeps`). Without it the playground
 * draws a provisional preview and flags any unchecked terrain.
 *
 * `attachPosFix` searches for a legal position after a rejected attachment. The read-only
 * embed omits this advisory work, so the memo keys distinguish it at both levels.
 * `keeps` is `KEEP_MEASURES` (`src/keep-measure.ts`), what measures every other keep, handed in for the same
 * reason: with none, each keep's row says it was not measured, and the memo's key says so too.
 *
 * `checks` is `PLUGIN_CHECKS` (`src/plugin-shape-check.ts`), handed in for the same reason. It is no part of
 * the memo's key: every entry that takes plugins passes it, and the built-ins never meet it.
 * A reading of the written lengths counts on from the steps its `world` carries (`startingAt`, `src/written-faces.ts`).
 */
export function resolveAllWith(
  site: SiteKeepReader | undefined,
  ast: PlanNode,
  registry: Registry = BUILTIN_REGISTRY,
  world: World = NULL_WORLD,
  attachPosFix?: PositionAdvice["attachPosFix"],
  keeps?: KeepMeasures,
  checks?: PluginChecks,
): PlanResolution {
  const stepsBefore = stepsBeforeIn(world);
  const blocks = levelBlocks(ast);
  if (blocks.length === 0) {
    const extras = siteExtras(site, attachPosFix, keeps, checks);
    const from = stepsBefore ? { ...extras, stepsBefore } : extras;
    const { ir, diagnostics } = resolveCached(ast, registry, world, from);
    return { ir, diagnostics, levels: [] };
  }
  const key = `${idToken(ast)}:${idToken(registry)}:${idToken(world)}${servicesKey(keeps, attachPosFix)}`;
  return memoised(levelsCache, key, site, keeps, () =>
    twoReadings((before) =>
      before !== undefined
        ? resolveLevelsImpl(
            site,
            ast,
            blocks,
            registry,
            world,
            resolveImpl,
            makeLevelPlan,
            before,
            attachPosFix,
            keeps,
            checks,
          )
        : resolveLevelsImpl(
            site,
            ast,
            blocks,
            registry,
            world,
            resolveCached,
            levelPlanFor,
            stepsBefore,
            attachPosFix,
            keeps,
            checks,
          ),
    ),
  );
}

/**
 * The plan's `level` blocks in DRAWING order — ascending by level number, and with a
 * duplicate number kept only once (the first block wins; the parser already reported
 * `E_LEVEL_DUP`, and resolving a second storey with the same number would emit a second
 * page claiming to be the same floor). Empty for a single-storey plan. The sort is stable
 * on source order, so it is deterministic.
 */
export function levelBlocks(ast: PlanNode): LevelNode[] {
  const out: LevelNode[] = [];
  const seen = new Set<number>();
  for (const s of ast.body) {
    if (s.kind !== "level" || seen.has(s.level)) continue;
    seen.add(s.level);
    out.push(s);
  }
  return out.sort((a, b) => a.level - b.level);
}

/**
 * The synthetic {@link PlanNode} for one storey: the plan's settings and declarations, its
 * plan-global body statements (`let`/`set`/…, which apply to every level), then the
 * level's own body. Memoized per (ast, registry, level, dropPaper) so the resolve memo keys on a
 * stable object identity instead of a fresh clone each call. The registry is in the key because it
 * says which root statements are the lowest storey's alone (`ElementDef.planLevelOnly`).
 *
 * The parse-stage AST is never mutated (iron law): this is a shallow clone with a new
 * `body` array. `dropPaper` builds the geometry-only variant the shared-sheet pass uses —
 * the sheet affects annotation SIZES, never geometry, so measuring extents without it is
 * exact.
 */
function levelPlanFor(ast: PlanNode, block: LevelNode, dropPaper: boolean, registry: Registry): PlanNode {
  const key = `${idToken(ast)}:${idToken(registry)}:${block.level}:${dropPaper ? 1 : 0}`;
  const hit = levelPlanCache.get(key);
  if (hit) return hit;
  const plan = makeLevelPlan(ast, block, dropPaper, registry);
  if (levelPlanCache.size >= RESOLVE_CACHE_MAX * 4) levelPlanCache.clear();
  levelPlanCache.set(key, plan);
  return plan;
}

export function makeLevelPlan(ast: PlanNode, block: LevelNode, dropPaper: boolean, registry: Registry): PlanNode {
  // A root `keep` is the plan's, never copied into every storey (R12): `resolveLevelsImpl` reads it.
  // A plan-level-only statement (`ElementDef.planLevelOnly`, the `section` mark) is the lowest
  // storey's alone: that is the page it draws on.
  let lowest: boolean | undefined;
  const isLowest = (): boolean => {
    if (lowest === undefined) lowest = levelBlocks(ast)[0] === block;
    return lowest;
  };
  const shared = ast.body.filter(
    (s) =>
      s.kind !== "level" &&
      s.kind !== "keep" &&
      (registry.byKind.get(s.kind)?.planLevelOnly === undefined || isLowest()),
  );
  const plan: PlanNode = {
    ...ast,
    ...(dropPaper ? { paper: undefined } : {}),
    // `level <n> height <h>` folds into the synthetic plan's own `height`, so the
    // resolver reads ONE field and the fallback chain wall → level → plan → constant has
    // exactly one implementation. A storey that declares none keeps the plan's.
    ...(block.height !== undefined ? { height: block.height, heightSpan: block.heightSpan } : {}),
    // The clear-height clauses (MF-D1, RM-D17), only on a plan that writes a `slab` or a `clear`:
    // this storey's own (a plan-level `clear` is `E_CLEAR_SCOPE` here and folds into no storey).
    // The storey above is read after every storey resolves (`deriveCeilings`), never here.
    ...(plansAuthorCeiling(ast)
      ? {
          slab: block.slab,
          slabSpan: block.slabSpan,
          clear: block.clear,
          clearSpan: block.clearSpan,
          _storey: { ownHeight: block.height !== undefined },
        }
      : {}),
    body: [...shared, ...block.body],
  };
  buildingOf.set(plan, ast);
  return plan;
}

/** The whole plan a storey's synthetic one ({@link makeLevelPlan}) was made from. */
const buildingOf = new WeakMap<PlanNode, PlanNode>();

/** The extents of a resolved plan as drawn (what a sheet fit is measured on). */
function outerExtent(
  ir: ResolvedPlan,
  registry: Registry,
  diagnostics: readonly Diagnostic[],
  stampAreas?: StampAreas,
): ReturnType<typeof sheetExtents> {
  const d = drawnView(ir);
  return sheetExtents(
    d.elements,
    d.walls,
    d.siteBoundary,
    registry,
    d.sheetText,
    d.autoDims,
    axesMeasured(d.axes, diagnostics),
    d.openingScheduleSizes,
    stampAreas,
  );
}

/**
 * Resolve every storey of a multi-storey plan.
 *
 * With a `paper` declaration this runs a first, geometry-only pass to measure the
 * BUILDING (the largest extent over all storeys) and resolve **one** sheet from it, which
 * every page then adopts: a drawing set is issued on one paper at one scale, so auto-fit
 * must not draw the smaller top floor at 1:50 while the ground floor gets 1:100. The
 * `W_SCALE_OVERFLOW` that goes with it is raised ONCE, for the building, rather than once
 * per page — hence it carries no `level`.
 */
export function resolveLevelsImpl(
  site: SiteKeepReader | undefined,
  ast: PlanNode,
  blocks: LevelNode[],
  registry: Registry,
  world: World,
  resolveStorey = resolveCached,
  storeyPlan = levelPlanFor,
  /** The steps already spent on this plan ({@link twoReadings}). */
  stepsBefore = 0,
  attachPosFix?: PositionAdvice["attachPosFix"],
  keepMeasures?: KeepMeasures,
  pluginChecks?: PluginChecks,
): PlanResolution {
  const stampOf = (b: LevelNode): LevelStamp => ({
    level: b.level,
    ...(b.name !== undefined ? { name: b.name, span: b.span } : {}),
  });
  const shared: Diagnostic[] = [];
  const { stacked: rootStacked, spans: rootKeepSpans } = rootKeepsOf(ast, blocks.length, shared);

  const stampPlan = ast.schedule ? undefined : new StampAreaPlan();
  const stampReads: (StampAreas | undefined)[] = [];
  let sheet: ResolvedSheet | undefined;
  // Keep each storey's own drawn extent and measured tag frames. The shared fit
  // checks each page separately, including its share of the auto-dimension band.
  const extents: ReturnType<typeof sheetExtents>[] = [];
  // The step budget is one counter for the whole compile, so on a `paper` plan the geometry
  // probes below and the drawn pass that follows count into the same total: the probes
  // evaluate every storey once and the drawn pass a second time, and the drawn pass starts
  // where the probes stopped. A probe that crosses the budget ends the resolution there.
  let probeSteps = stepsBefore;
  let probeAdvice = 0;
  let probeKeeps: KeepState | undefined;
  if (ast.paper) {
    let w = 0;
    let h = 0;
    // The tables are per-STOREY (each page draws its own rooms), but the sheet is shared —
    // so the band reserved is the DEEPEST any page will draw, exactly as the extent is the
    // largest any page occupies. Reserving the ground floor's would let a taller schedule
    // upstairs run off the paper the fit rule just approved.
    let tableRows = 0;
    // …but each page draws its own row across the paper, so each is measured on its own page.
    const tableWidths: number[] = [];
    // A probe that crosses the step budget is where the plan stops: it is refused with what
    // the geometry pass found (every storey up to and including the crossing; the sheet,
    // which needs every storey, is never derived), rather than evaluated again.
    const probes: { b: LevelNode; ir: ResolvedPlan; diagnostics: Diagnostic[] }[] = [];
    for (const b of blocks) {
      const probe = resolveStorey(storeyPlan(ast, b, true, registry), registry, world, {
        level: stampOf(b),
        storeyCount: blocks.length,
        stepsBefore: probeSteps,
        adviceBefore: probeAdvice,
        probe: true,
        attachPosFix,
        keepMeasures,
        pluginChecks,
        ...keepsBeforeOf(probeKeeps),
        ...wallsBelowOf(probes[probes.length - 1]?.ir),
      });
      probeKeeps = keepStateOfIr.get(probe.ir) ?? probeKeeps;
      probes.push({ b, ...probe });
      const spent = stepsOf(probe.ir);
      if (spent.exhausted) return stoppedLevels(ast, blocks, probes, stampOf, registry);
      probeSteps = spent.used;
      probeAdvice = spent.advice ?? 0;
      const read = stampPlan?.register(probe.ir.elements, probe.ir.walls);
      stampReads.push(read);
      const e = outerExtent(probe.ir, registry, probe.diagnostics, read);
      w = Math.max(w, e.building.w);
      h = Math.max(h, e.building.h);
      extents.push(e);
      const row = tableRowOf(drawnView(probe.ir), blocks.length);
      tableRows = Math.max(tableRows, row.rows);
      tableWidths.push(row.width);
    }
    const fit: SheetFitInput = {
      extent: { w, h },
      autoDims: ast.autoDims ?? false,
      // Every page carries the same rows (the LEVEL row included), so the band the fit
      // reserves is level-independent; a placeholder scale keeps it denominator-independent.
      titleRows: ast.hide?.title ? 0 : titleRows(ast.title, "1:1", stampOf(blocks[0]!)).length,
      ...(ast.hide?.scale ? { scaleBarHidden: true } : {}),
      // Every page draws the bubbles its own storey resolved; reserve them where any does.
      ...axesDrawn(probes.flatMap((p) => p.ir.axes ?? [])),
      tableRows,
    };
    const at = withTableRows(
      extents.map((e) => e.drawn),
      tableWidths,
    );
    const scale = resolveSheetScale(
      ast.paper,
      scaleInRange(ast, shared),
      fit,
      extents.flatMap((e) => e.leaving),
    );
    // The geometry probes have finished. Reserve each page's frames at the shared
    // denominator on the same building-wide meter, even when the building overflows.
    if (ast.openingScheduleSizes) {
      for (const [i, extent] of extents.entries()) {
        const run = withStepMeter(probeSteps, () => {
          stepSite(ast.paperSpan);
          return extent.tagsAt(scale.denom);
        });
        probeSteps = run.used;
        if ("signal" in run) {
          // Geometry diagnostics already exist for every storey, but none can
          // receive a finished sheet. Keep the cached probe results untouched.
          const stopped = probes.map(({ b, diagnostics }) => ({
            b,
            ir: unresolvedLevel(ast, b, stampOf(b), registry).ir,
            diagnostics,
          }));
          const crossing = stopped[i]!;
          stepsSpent.set(crossing.ir, { used: run.used, exhausted: true });
          crossing.diagnostics = [...crossing.diagnostics, stepLimitDiagnostic(run.signal)];
          const resolution = stoppedLevels(ast, blocks, stopped, stampOf, registry);
          return { ...resolution, diagnostics: [...shared, ...resolution.diagnostics] };
        }
      }
    }
    sheet = resolveSheetDrawn(scale, fit, at);
    if (!sheet.fits) shared.push(scaleOverflowDiagnostic(ast, sheet, fit, at));
    else if (!sheet.drawingFits) shared.push(drawingOverflowDiagnostic(ast, sheet, fit, at));
  }

  // The vertical datum, decided ONCE for the building rather than per storey.
  //
  // `blocks` is ascending, so walking it in order means every storey's elevation is the
  // sum of the heights of the storeys already resolved below it — which is the rule, and
  // is NOT `level × storeyHeight`: `level 1 height 3600` puts level 2 at 3600 however tall
  // the floors above are. Each storey is resolved exactly once; the accumulator is what
  // makes that enough.
  //
  // `heightsAuthored` is whole-plan for a reason a per-storey answer gets wrong: a `height`
  // written on the second floor alone would otherwise switch the summary's height block on
  // for page 2 and off for page 1, and the two pages would disagree about whether the third
  // dimension exists.
  const heightsAuthored = plansAuthorHeights(ast);
  const heightsBelow: number[] = [];
  // The evaluation-step budget is one counter across the building: each storey starts where
  // the one below it stopped, and once a storey crosses it the storeys above are not
  // evaluated at all (they resolve to no elements and raise nothing).
  let steps = probeSteps;
  let advice = 0;
  let stopped = false;
  let keeps: KeepState | undefined;
  let under: ResolvedPlan | undefined;
  // Whether the lowest storey found the site's terrain sound and read its walls' ground off it
  // (BW15.3): the storeys above then read theirs without a second check.
  let terrainSound = false;
  // A report about a root keep is the plan's, not the storey's that happened to expand it.
  const inRootKeep = (d: Diagnostic): boolean =>
    d.file === undefined &&
    d.span !== undefined &&
    rootKeepSpans.some((sp) => d.span!.start >= sp.start && d.span!.end <= sp.end);
  const levels: ResolvedLevel[] = blocks.map((b, i) => {
    if (stopped) return unresolvedLevel(ast, b, stampOf(b), registry);
    const extras: ResolveExtras = {
      level: stampOf(b),
      storeyCount: blocks.length,
      attachPosFix,
      keepMeasures,
      pluginChecks,
      siteReader: site,
      ...(sheet ? { sheet, openingTags: extents[i]!.tagsAt(sheet.denom) } : {}),
      elevation: elevationOf(heightsBelow),
      heightsAuthored,
      stepsBefore: steps,
      adviceBefore: advice,
      ...keepsBeforeOf(keeps),
      ...(rootStacked.length > 0 ? { keepAuthored: true } : {}),
      ...(rootStacked.length > 0 && i === blocks.length - 1 ? { rootKeeps: rootStacked } : {}),
      ...(i === 0 && siteBlock(ast)?.terrain ? { terrain: true } : {}),
      ...(i > 0 && terrainSound ? { terrainSound: true } : {}),
      ...wallsBelowOf(under),
      ...(i === 0 && rootStacked.some(isSiteKeep) ? { lotReader: idToken(site) } : {}),
    };
    const { ir, diagnostics } = resolveStorey(storeyPlan(ast, b, false, registry), registry, world, extras);
    if (i === 0) terrainSound = groundOfIr.has(ir);
    under = ir;
    const read = stampReads[i] ?? stampPlan?.register(ir.elements, ir.walls);
    if (read) stampAreasOf.set(ir, read);
    const spent = stepsOf(ir);
    steps = spent.used;
    advice = spent.advice ?? 0;
    stopped = spent.exhausted;
    keeps = keepStateOfIr.get(ir) ?? keeps;
    heightsBelow.push(ir.storeyHeight);
    return {
      level: b.level,
      ...(b.name !== undefined ? { name: b.name } : {}),
      ir,
      // Tag by copy — the cached diagnostics are shared and must never be mutated.
      diagnostics: diagnostics.map((d) => (inRootKeep(d) ? { ...d } : { ...d, level: b.level })),
    };
  });

  // A crossing after the last storey leaves the plan unresolved, as any crossing does (R13).
  const halt = (run: { signal: StepLimitSignal; used: number }, into: Diagnostic[]): void => {
    into.push(stepLimitDiagnostic(run.signal));
    stopped = true;
    for (let i = 0; i < levels.length; i++) {
      const ir = unresolvedPlan(storeyPlan(ast, blocks[i]!, false, registry), { level: stampOf(blocks[i]!) });
      stepsSpent.set(ir, { used: run.used, exhausted: true });
      levels[i] = { ...levels[i]!, ir };
    }
  };

  // A door on a landing of a stair that climbs past a storey (card RM9.576): how far a stair climbs reads
  // the storeys above it, so it is settled here, on the building's step counter.
  if (!stopped) {
    const run = withStepMeter(steps, () => landingsOnClimb(levels));
    steps = run.used;
    if ("signal" in run) halt(run, shared);
  }

  const building = levels.map((l) => l.ir);
  for (const ir of building) storeysOfIr.set(ir, building);

  // The lot line (card SR7.2): which storeys' pages draw it reads every storey (`lotLinePages`,
  // `src/lot-line.ts`), so it is decided here, once the building has resolved, and recorded beside each
  // storey's IR for every drawing of it to read (`drawnLotLine`). A plan the step budget stopped
  // draws nothing, and records nothing. Then each storey's hatch tiles are measured on the drawing
  // its page makes (step 7 of `resolveImpl` leaves them here for that reason).
  if (!stopped) {
    const on = lotLinePages(levels.map((l) => l.ir));
    levels.forEach((l, i) => {
      if (!on[i]) {
        lotLineOffIr.add(l.ir);
        return;
      }
      lotLineOffIr.delete(l.ir);
      // The page that draws the lot line is not empty (RM9.1047), as on a single-storey plan.
      if (!siteBlock(ast)?.boundary) return;
      const empty = l.diagnostics.findIndex((d) => d.code === "W_EMPTY_PLAN");
      if (empty >= 0) l.diagnostics.splice(empty, 1);
    });
  }
  for (const l of levels) checkStoreyDrawnSizes(ast, l, registry, inRootKeep);

  // The storeys' clear heights (MF-D1, RM-D17), completed now that every storey has resolved its
  // own clauses in its own scope: a storey's derived value reads the `slab` NUMBER the storey above
  // resolved, never its expression. Arithmetic only, so nothing is charged; a plan that writes no
  // `slab` or `clear` has no `_ceiling` and skips this.
  if (!stopped && levels.every((l) => l.ir._ceiling !== undefined)) {
    const { facts, diags } = deriveCeilings(
      levels.map((l, i) => ({
        own: l.ir._ceiling!,
        subject: `Level ${fmt0(l.level)}`,
        ...(blocks[i]!.clearSpan ? { clearSpan: blocks[i]!.clearSpan } : {}),
        heightSpan: blocks[i]!.height !== undefined ? blocks[i]!.heightSpan : ast.heightSpan,
      })),
    );
    levels.forEach((l, i) => {
      ceilingOfIr.set(l.ir, facts[i]!);
      for (const d of diags[i]!) l.diagnostics.push({ ...d, level: l.level });
    });
  }

  // The storeys' elevations from the plan's `datum level <n>` (BW11), now that every storey's height
  // has resolved: the sum of the heights between the datum storey and this one, negative below it,
  // added in the order `elevationOf` adds the lowest storeys' (so a datum on the lowest storey gives
  // each storey's own `elevation` exactly). Recorded beside each IR for `describe()` alone; the
  // storeys' own `elevation` (the 3D preview's) is not touched. Arithmetic only, so nothing is charged.
  const datum = ast.datum;
  if (!stopped && datum) {
    const d = levels.findIndex((l) => l.level === datum.level);
    if (d >= 0) {
      const heights = levels.map((l) => l.ir.storeyHeight);
      levels.forEach((l, k) => {
        datumElevationOfIr.set(l.ir, k >= d ? elevationOf(heights.slice(d, k)) : -elevationOf(heights.slice(k, d)));
      });
    }
  }

  // The plan's `stacked` keeps, after the last storey (R12), on the same step counter: a crossing
  // here is `E_STEP_LIMIT` and leaves the plan unresolved, as any crossing does (R13).
  const planKeeps: Diagnostic[] = [];
  const records = !stopped ? keepStateOfIr.get(levels[levels.length - 1]!.ir)?.stacked : undefined;
  if (records) {
    const storeys: StackedStorey[] = levels.map((l) => ({
      level: l.level,
      ir: l.ir,
      authored: keepStateOfIr.get(l.ir)?.authored ?? (() => false),
    }));
    const run = withStepMeter(steps, () => {
      const report = (d: Diagnostic): void => {
        chargeSteps(DIAGNOSTIC_STEPS);
        planKeeps.push(d);
      };
      const stacked = keepMeasures ? keepMeasures.evaluateStacked(records, storeys, report) : unreadKeeps(records);
      // The keeps that read the lot (ADR 0038), on the same counter; the results in source order.
      if (!records.some((r) => isSiteKeep(r.node))) return stacked;
      const lot = evaluateSiteKeeps(
        records,
        levels,
        {
          ...(ast.site ? { street: ast.site.street } : {}),
          north: ast.north,
          boundaryWritten: ast.site?.boundary !== undefined,
        },
        report,
        site,
      );
      return inSourceOrder([...stacked, ...lot]);
    });
    if ("value" in run) {
      for (const r of run.value) if (r.grade === "hard" && !r.holds) planKeeps.push(violationOf(r));
      stackedResultsOfIr.set(levels[0]!.ir, run.value);
      steps = run.used;
    } else halt(run, planKeeps);
  }

  stackedStepsOfIr.set(levels[0]!.ir, steps);

  // Once per PLAN, not per page: the theme's pen (the drawing budget is the pipeline's).
  // It does not run on a plan the step budget stopped (its storeys hold no elements).
  const planWide: Diagnostic[] = [];
  if (!stopped) {
    const lw = ast.theme?.lineWeight;
    if (lw !== undefined) {
      const pen = lineWeightOutOfRange(levels, lw, ast.lineWeightSpan, registry);
      if (pen) planWide.push(pen);
    }
    const grid = axesDiffer(levels, ast);
    if (grid) planWide.push(grid);
    // BW15.3: a terrain that no storey's wall stands on, reported once for the building, and not
    // when the building already has an error (its knock-on; see `resolveBody`). A parse or import
    // error, which the resolver cannot see, withholds it where the stages meet
    // (`withoutTerrainMissOnError`, `src/terrain-diagnostics.ts`).
    const terrain = siteBlock(ast)?.terrain;
    const erred = (ds: readonly Diagnostic[]): boolean => ds.some((d) => d.severity === "error");
    const clean = !erred(shared) && !levels.some((l) => erred(l.diagnostics)) && !erred(planKeeps) && !erred(planWide);
    // The setting applies to the whole plan. Only missing faces are local to a storey.
    if (clean && ast.autoDims === "rooms clear" && !levels.some((l) => l.ir.elements.some(isRectRoom)))
      planWide.push(noRoomSizes());
    const misses =
      terrain &&
      clean &&
      site?.terrainMissesPlan(
        terrain.span,
        levels.map((l) => groundOfIr.get(l.ir)),
      );
    if (misses) planWide.push(misses);
    // RM9.125: a terrain, an absolute datum or (with outside steps, RM9.432) a ground measured from a basement's floor, because no `datum
    // level` names another storey (`datumLowestStorey`, `src/terrain-diagnostics.ts`).
    const lowest = datumLowestStorey(
      siteBlock(ast),
      levels.map((l) => l.level),
      ast.datum,
      levels.some((l) => l.ir.elements.some((e) => e.kind === "outdoor" && (e as ROutdoor).steps)),
    );
    if (lowest) planWide.push(lowest);
  }

  return {
    ir: levels[0]!.ir,
    diagnostics: [
      ...shared,
      ...oncePerPlan(
        levels.map((l) => l.diagnostics),
        ast,
      ),
      ...planKeeps,
      ...planWide,
    ],
    levels,
  };
}

/**
 * A storey's hatch tiles held to the modelling range on the drawing its page makes (`checkDrawnSizes`,
 * `src/ir/checks.ts`): the storey's walls as drawn, the lot line only where its page draws it
 * (`drawnLotLine`), and its sheet. The step `resolveImpl` leaves to `resolveLevelsImpl` for a storey,
 * because the lot line reads the other storeys. A storey whose resolution crossed the step budget is
 * not measured here. Known gap (card opened by the SR7.2 review): a storey whose KEEPS (step 8)
 * crossed the budget had reached step 7 and used to report an out-of-range hatch tile; it now loses
 * that report and keeps only its `E_STEP_LIMIT`.
 *
 * Its reports are inserted before the storey's trailing run of `W_KEEP_VIOLATED` rows, tagged with the
 * level as every storey diagnostic is. That keeps step 7's old position only relative to those rows.
 * Known gap (same review): any other diagnostic step 8 raises (an `E_KEEP_*`, an `E_DATUM_COMPASS`)
 * used to come after the hatch report and now comes before it.
 */
function checkStoreyDrawnSizes(
  ast: PlanNode,
  l: ResolvedLevel,
  registry: Registry,
  inRootKeep: (d: Diagnostic) => boolean,
): void {
  if (stepsOf(l.ir).exhausted) return;
  const drawn = drawnView(l.ir);
  const found: Diagnostic[] = [];
  checkDrawnSizes(ast, drawn.elements, drawn.walls, drawnLotLine(l.ir), l.ir.sheet, registry, found, false);
  if (found.length === 0) return;
  let at = l.diagnostics.length;
  while (at > 0 && l.diagnostics[at - 1]!.code === "W_KEEP_VIOLATED") at--;
  spliceAll(
    l.diagnostics,
    at,
    0,
    found.map((d) => (inRootKeep(d) ? { ...d } : { ...d, level: l.level })),
  );
}

/**
 * `W_AXES_DIFFER`, when the one `axes` block came out as two grids. Each storey evaluates it, and
 * a `let` inside a `level` is in that storey's bindings, so `keep on axis` could hold on both
 * storeys with the walls apart. Uncharged: the comparison reads what evaluating the block paid for,
 * and a plan that writes no `axes` does none of it.
 */
function axesDiffer(levels: readonly ResolvedLevel[], ast: PlanNode): Diagnostic | undefined {
  const block = ast.axes?.span;
  if (!ast.axes) return undefined;
  // A storey whose block failed has reported that, and what it left is no grid to compare.
  const failed = (d: Diagnostic): boolean =>
    d.severity === "error" &&
    block !== undefined &&
    d.file === undefined &&
    d.span !== undefined &&
    d.span.start >= block.start &&
    d.span.end <= block.end;
  if (levels.some((l) => l.diagnostics.some(failed))) return undefined;
  const first = levels[0]!;
  const a = first.ir.axes ?? [];
  const other = levels.find((l) => {
    const b = l.ir.axes ?? [];
    return b.length !== a.length || b.some((x, i) => x.axis !== a[i]!.axis || x.pos !== a[i]!.pos);
  });
  if (!other) return undefined;
  return {
    severity: "warning",
    code: "W_AXES_DIFFER",
    message: `The plan's \`axes\` come out differently on level ${fmt3(other.level)} and on level ${fmt3(first.level)}, so the storeys do not share one grid`,
    ...(ast.axes.span ? { span: ast.axes.span } : {}),
    hints: ["a `let` inside a `level` reaches the block: move it to the plan, so every storey reads one value"],
  };
}

/** The keep cap's state the storeys below handed on (absent when nothing was counted). */
function keepsBeforeOf(k: KeepState | undefined): Pick<ResolveExtras, "keepsBefore" | "keepsLimited"> {
  if (!k || k.count === 0) return {};
  return { keepsBefore: k.count, ...(k.limited ? { keepsLimited: true } : {}) };
}

/** Why a compass word names nothing inside a placed component. */
const placedCompassWhy = (component: string): string =>
  `inside the placed component "${component}" a datum names the component's own frame, not the compass`;

/** Keep results in the order their records were made: by the record's own place (`seq`), since a
 *  `for` loop makes several records of one statement and the node cannot tell them apart. */
function inSourceOrder(results: KeepResult[]): KeepResult[] {
  return results.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
}

/**
 * The root keeps of a multi-storey plan (R12): a `stacked` keep and the keeps that read the lot
 * (`keep site …`, ADR 0038) are the plan's, measured after the last storey; any other form there is refused once, with no level (`E_KEEP_PLACEMENT`), and so is
 * a `stacked` keep on a plan of one storey. Returns the accepted `stacked` keeps and every root
 * keep's span.
 */
function rootKeepsOf(ast: PlanNode, storeys: number, out: Diagnostic[]): { stacked: KeepNode[]; spans: Span[] } {
  const stacked: KeepNode[] = [];
  const spans: Span[] = [];
  for (const s of ast.body) {
    if (s.kind !== "keep") continue;
    if (s.span) spans.push(s.span);
    const refuse = (message: string, hint: string): void => {
      out.push({
        severity: "error",
        code: "E_KEEP_PLACEMENT",
        message,
        ...(s.span ? { span: s.span } : {}),
        hints: [hint],
      });
    };
    if (isSiteKeep(s)) stacked.push(s);
    else if (s.form !== "stacked") {
      refuse(
        "A keep at the root of a multi-storey plan measures no storey: it sits inside the level it measures",
        `move \`keep ${keepFormText(s)}\` into the \`level\` block whose plan it reads`,
      );
    } else if (storeys < 2) {
      refuse(
        "A stacked keep compares storeys, and this plan has one",
        `\`keep ${keepFormText(s)}\` needs two or more \`level\` blocks`,
      );
    } else stacked.push(s);
  }
  return { stacked, spans };
}

/**
 * A storey left unevaluated because a storey below it crossed the step budget.
 *
 * Its synthetic plan is built uncached on purpose (RM9.94): `unresolvedPlan` only reads its settings
 * and is never resolved, so the plan keys no memo, and a cached copy would be one entry nobody reads
 * (in a repair trial, an entry it must not make). It runs once per storey above the crossing, only on
 * a resolution that crossed the budget (none over the examples' `repair`/`fix`).
 */
function unresolvedLevel(ast: PlanNode, b: LevelNode, stamp: LevelStamp, registry: Registry): ResolvedLevel {
  return {
    level: b.level,
    ...(b.name !== undefined ? { name: b.name } : {}),
    ir: unresolvedPlan(makeLevelPlan(ast, b, false, registry), { level: stamp }),
    diagnostics: [],
  };
}

/**
 * The resolution of a multi-storey plan whose geometry pass (the shared-sheet probes)
 * crossed the step budget: the probed storeys as they resolved, up to and including the one
 * that crossed it, and the storeys above it unevaluated.
 */
function stoppedLevels(
  ast: PlanNode,
  blocks: readonly LevelNode[],
  probes: readonly { b: LevelNode; ir: ResolvedPlan; diagnostics: Diagnostic[] }[],
  stampOf: (b: LevelNode) => LevelStamp,
  registry: Registry,
): PlanResolution {
  const levels: ResolvedLevel[] = blocks.map((b, i) => {
    const p = probes[i];
    if (!p) return unresolvedLevel(ast, b, stampOf(b), registry);
    return {
      level: b.level,
      ...(b.name !== undefined ? { name: b.name } : {}),
      ir: p.ir,
      diagnostics: p.diagnostics.map((d) => ({ ...d, level: b.level })),
    };
  });
  return {
    ir: levels[0]!.ir,
    diagnostics: oncePerPlan(
      levels.map((l) => l.diagnostics),
      ast,
    ),
    levels,
  };
}

/**
 * The spans of the plan-level SETTINGS a storey evaluates on its own behalf: the `axes`
 * block, the `site` block and the plan `height`. A report inside one of them is about the
 * plan, whichever storey raised it. (`north`, `grid` and a `paper` scale are reported by the
 * parser or the shared sheet, once already; a theme `lineWeight` once by
 * {@link lineWeightOutOfRange}.)
 */
function planSettingSpans(ast: PlanNode): Span[] {
  const spans: Span[] = [];
  if (ast.axes?.span) spans.push(ast.axes.span);
  const siteSpan = siteBlock(ast)?.span;
  if (siteSpan) spans.push(siteSpan);
  if (ast.heightSpan) spans.push(ast.heightSpan);
  return spans;
}

/**
 * The storeys' diagnostics in drawing order, with a report raised INSIDE a plan-level
 * setting (see {@link planSettingSpans}) kept once, untagged, where it first appears: every
 * storey evaluates the same setting against the same plan-level bindings, so it is one fact
 * about the plan, not one per page. Everything else keeps one report per storey with its
 * level, including a statement written once and expanded on several storeys (a component
 * placed on two floors is two placements, each reported on its own floor).
 */
function oncePerPlan(perStorey: readonly Diagnostic[][], ast: PlanNode): Diagnostic[] {
  const all = perStorey.flat();
  const settings = planSettingSpans(ast);
  if (perStorey.length < 2 || settings.length === 0) return all;
  const inSetting = (d: Diagnostic): boolean =>
    d.file === undefined &&
    d.span !== undefined &&
    settings.some((s) => d.span!.start >= s.start && d.span!.end <= s.end);
  const seen = new Set<string>();
  const out: Diagnostic[] = [];
  for (const d of all) {
    if (!inSetting(d)) {
      out.push(d);
      continue;
    }
    const { level: _level, ...plan } = d;
    const k = JSON.stringify(plan);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(plan);
  }
  return out;
}

/** The memoized single-plan resolution (the historical `resolve`). */
function resolveCached(
  ast: PlanNode,
  registry: Registry,
  world: World,
  extras: ResolveExtras,
): { ir: ResolvedPlan; diagnostics: Diagnostic[] } {
  // Extras that hold what is handed in alone are a plain plan's: its key is the one it has with none.
  const { siteReader, attachPosFix, keepMeasures, pluginChecks: _checks, ...rest } = extras;
  const key = `${idToken(ast)}:${idToken(registry)}:${idToken(world)}:${extrasKey(Object.keys(rest).length > 0 ? rest : undefined)}${servicesKey(keepMeasures, attachPosFix)}`;
  return memoised(resolveCache, key, siteReader, keepMeasures, () => {
    // A storey is read again with its building (`resolveAllWith`), never alone.
    if (extras.level) return resolveImpl(ast, registry, world, extras);
    return twoReadings((stepsBefore = extras.stepsBefore) =>
      resolveImpl(ast, registry, world, { ...extras, stepsBefore }),
    );
  });
}

/**
 * The resolution `read()` in doubles, or, where it has an error and an edge that is no whole millionth of a
 * millimetre, the plan read again as decimals (`src/decimal-reading.ts`). A completed second reading stands
 * whatever it reports: its errors are the exact ones, where the doubles may name a gap that is only noise. A plan
 * with no error is the first resolution itself.
 *
 * The second reading counts on from the steps the first spent, so the two share the one step budget. One that
 * crosses it, or meets a number with no decimal reading, is not completed, and the first stands.
 */
export function twoReadings<T extends { ir: ResolvedPlan; diagnostics: Diagnostic[]; levels?: ResolvedLevel[] }>(
  read: (stepsBefore?: number) => T,
): T {
  return inDoubles(() => {
    const got = read();
    if (!got.diagnostics.some((d) => d.severity === "error")) return got;
    const irsOf = (r: T): ResolvedPlan[] => (r.levels?.length ? r.levels.map((l) => l.ir) : [r.ir]);
    const stopped = (ir: ResolvedPlan): boolean => stepsOf(ir).exhausted;
    const irs = irsOf(got);
    if (irs.some(stopped) || !irs.some(hasNoisyEdge)) return got;
    // A building's count holds its landings' and root keeps' work, past its storeys' own.
    const second = inDecimals(() => read(stackedStepsOfIr.get(irs[0]!) ?? stepsOf(irs[0]!).used));
    if (second === undefined || irsOf(second).some(stopped)) return got;
    for (const ir of irsOf(second)) for (const e of ir.elements) if (e.kind === "room") markDecimal(e);
    return second;
  });
}

/** Has the storey an edge of a room, an `outdoor` or a `void`, or a wall point, that is no whole millionth of a
 *  millimetre? One pass. */
function hasNoisyEdge(ir: ResolvedPlan): boolean {
  const off = (p: Point): boolean => !isDecimal(p.x) || !isDecimal(p.y);
  return (
    ir.elements.some(
      (e) =>
        (e.kind === "room" || e.kind === "outdoor" || e.kind === "void") &&
        (e.poly ? e.poly.some(off) : off(e.at) || off(farEdges(e))),
    ) || ir.walls.some((w) => w.points.some(off))
  );
}

/**
 * One resolution under the evaluation-step budget. Past the budget the resolution stops
 * where it is: the diagnostics raised so far are kept, `E_STEP_LIMIT` is added at the
 * statement that crossed it, and the plan resolves to no elements (an error draws nothing,
 * and `describe()`/`lint()` stop at it), so nothing downstream works on a half-evaluated body.
 */
export function resolveImpl(
  ast: PlanNode,
  registry: Registry = BUILTIN_REGISTRY,
  world: World = NULL_WORLD,
  extras: ResolveExtras = {},
): { ir: ResolvedPlan; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];
  // Until a group's datum table is frozen, a room-edge datum is read before any room is
  // placed: the expansion and the plan settings refuse it (ADR 0028 §2, `resolveGroup`).
  const run = withStepMeter(
    extras.stepsBefore ?? 0,
    () =>
      withDatumReader(
        beforeRoomsReader("expand"),
        () => resolveBody(ast, registry, world, extras, diagnostics),
        functionBodyReader,
      ),
    extras.adviceBefore,
  );
  if ("value" in run) {
    stepsSpent.set(run.value.ir, { used: run.used, exhausted: false, advice: run.advice });
    // A root is listed before what follows from it (RM9.4); a plan with no `cause` keeps its list.
    const sorted = rootsFirst(run.value.diagnostics);
    return sorted === run.value.diagnostics ? run.value : { ...run.value, diagnostics: sorted };
  }
  diagnostics.push(stepLimitDiagnostic(run.signal));
  const ir = unresolvedPlan(ast, extras);
  stepsSpent.set(ir, { used: run.used, exhausted: true });
  return { ir, diagnostics: rootsFirst(diagnostics) };
}

/** The one `E_STEP_LIMIT`, at the statement that crossed the budget. */
function stepLimitDiagnostic(signal: StepLimitSignal): Diagnostic {
  const at = signal.at;
  return stampProvenance(
    {
      severity: "error",
      message:
        `Evaluation stopped after ${MAX_EVAL_STEPS} steps — the plan does more work than any plan needs ` +
        "(a loop nested in a loop, recursion that branches, a string that doubles, a polygon of thousands of vertices, " +
        "many polygon or round rooms whose boxes overlap, or many `retaining` walls whose soil bands are cut at arc corners?)",
      code: "E_STEP_LIMIT",
      ...(at.span ? { span: at.span } : {}),
    },
    at.frame as Frame | undefined,
    at.file,
  );
}

/**
 * The plan a resolution that was stopped returns: its settings and no elements. It is never
 * drawn (it comes with an error) and `describe()`/`lint()` stop at the error, so it only has
 * to be a well-formed {@link ResolvedPlan}.
 */
function unresolvedPlan(ast: PlanNode, extras: ResolveExtras): ResolvedPlan {
  return {
    name: ast.name,
    units: ast.units,
    grid: ast.grid,
    scale: ast.scale,
    north: ast.north,
    autoDims: ast.autoDims,
    ...(extras.level ? { level: extras.level.level } : {}),
    ...(extras.level?.name !== undefined ? { levelName: extras.level.name, _levelSpan: extras.level.span } : {}),
    title: ast.title,
    accTitle: ast.accTitle,
    accDescr: ast.accDescr,
    theme: ast.theme,
    themeBase: ast.themeBase,
    themeFrom: ast.themeFrom,
    styles: ast.styles,
    storeyHeight: STOREY_HEIGHT,
    elevation: extras.elevation ?? 0,
    _heightsAuthored: extras.heightsAuthored ?? plansAuthorHeights(ast),
    elements: [],
    walls: [],
  };
}

function resolveBody(
  ast: PlanNode,
  registry: Registry,
  world: World,
  extras: ResolveExtras,
  diagnostics: Diagnostic[],
): { ir: ResolvedPlan; diagnostics: Diagnostic[] } {
  const g = ast.grid;
  // On the plan's grid, a half step going away from zero (M.9). With no grid nothing snaps:
  // a stored coordinate or length is the double the source evaluates to, as it always was.
  writtenDecimal(g);
  const snap = (v: number) => onDecimals(snapToGrid(v, g));
  const snapPt = (p: Point): Point => ({ x: snap(p.x), y: snap(p.y) });

  // 0. Expand body (lets, assignments, instances, control flow) into a flat
  //    element stream. Built-ins live in a scope ABOVE the plan's globals, so a
  //    user `let` of the same name shadows them without an E_REDEF.
  registerBuiltins(); // the one place `builtin` Values are made: the evaluator can dispatch them
  const builtinScope = new Scope();
  for (const name of BUILTIN_NAMES) builtinScope.vars.set(name, { t: "builtin", name });
  const globalScope = new Scope(builtinScope);
  // The zone frame is created here and filled during expansion: `zoneFrame.declared` ends
  // up holding every `zone` the plan declares — and every `place`d instance, which is
  // implicitly one — in first-declaration order.
  const zoneFrame = rootZoneFrame();
  const placements = new Map<string, Frame>();
  const executedWhiles = new Set<string>();
  const budget: ElementBudget = { count: 0, capped: false };
  const errorValue = { skipped: false };
  const keepSink: KeepSink = { list: [], count: extras.keepsBefore ?? 0, limited: extras.keepsLimited === true };
  openReach();
  scopeTrace()?.start();
  const entries = expandScope(
    ast.body,
    globalScope,
    globalScope,
    ast.components,
    diagnostics,
    0,
    {
      snap,
      placements,
      grouped: new WeakSet(),
      executedWhiles,
      roofCalls: new Set(),
      budget,
      modules: { builtins: builtinScope, registry, envs: new Map() },
      keeps: keepSink,
      keepPlace: extras.level !== undefined ? "storey" : "plan",
      errorValue,
    },
    zoneFrame,
  );
  // The plan's root `stacked` keeps, on the last storey only: expanded against the plan-level
  // bindings, measured after the last storey (`resolveLevelsImpl`, R12).
  const stackedSink: KeepSink = { list: [], count: keepSink.count, limited: keepSink.limited };
  for (const k of extras.rootKeeps ?? []) {
    stepSite(k.span);
    chargeSteps(1);
    const diagRoot = (d: Diagnostic): void => {
      chargeSteps(DIAGNOSTIC_STEPS);
      diagnostics.push(d);
    };
    expandKeep(k, "root", (e) => keepValueOf(e, () => globalScope.flatten(), diagRoot), diagRoot, stackedSink);
  }

  // 1. Partition the flat stream into RESOLUTION GROUPS: one per `place`d instance, plus
  //    the root plan. A plan with no `place` has exactly one group (the root) holding
  //    every entry — including every legacy bare component call — so everything below is
  //    the historical single pass, byte for byte.
  const groups = groupEntries(entries);
  /**
   * AF7: where a conflict notes an element of instance `path` (dotted, from this plan's root): the
   * `place` statement that made the instance, or, when that one is in a module, the nearest
   * enclosing `place` that is in the compiled source (AF1's same-file rule), never `stop`'s or
   * above it (the group a pass resolves, whose `place` its diagnostics already carry).
   */
  const placeOfInstance = (path: string, stop?: Frame): { span: Span; instance: string } | undefined => {
    for (let f = placements.get(path); f !== undefined && f !== stop; f = f.parent) {
      if (f.span && f.file === undefined) return { span: f.span, instance: f.prefix };
    }
    return undefined;
  };
  /** What each wall-deriving statement was charged at expansion (`ctx.elementBudget`). */
  const precharged = chargeDerivedElements(entries, groups, registry, budget, diagnostics);

  // 2. Assign ids PER GROUP, so an instance's auto-id counters restart at 1 and two
  //    instances of one component get order-independent ids (`west.wall_1` / `east.wall_1`
  //    rather than `wall_1` / `wall_4`). Ids inside a group stay unprefixed until the
  //    group is transformed, which is what lets an intra-instance reference (`door on
  //    perimeter`) resolve against the instance's own namespace.
  let seeded = false;
  let rootNames: ReturnType<typeof assignIds>["names"];
  for (const grp of groups) {
    const { names, seeds } = assignIds(grp, registry, diagnostics);
    if (seeds) seeded = true;
    if (!grp.frame) rootNames = names;
  }

  // 3. Resolve each group — rooms and their relational placement first, then the frozen
  //    datum table, then walls, then the openings that host against them and the rest in
  //    registry order (ADR 0028 §1, `resolveGroup`) — then transform the instance groups
  //    into plan coordinates.
  //
  //    A `place`d instance is a CLOSED WORLD going out: it resolves entirely in its own
  //    local frame, and one rigid transform then carries the result into the plan. That is
  //    what makes every derived-geometry rule (`anchor top-left`, `against wall … side`,
  //    `swing into`, `right-of`) mean inside a rotated instance exactly what it means when
  //    the component is authored on its own — see `frame.ts`.
  //
  //    Every level reaches INTO its descendants the same way: the root plan resolves LAST
  //    and sees every instance's walls and rooms under their namespaced ids (`door on
  //    west.perimeter`, `furniture … in west.main`), and an instance resolves after all of
  //    its descendants and sees theirs, carried into its own local frame and named relative
  //    to it — exactly what its body would see compiled as the plan. So placing a plan is
  //    associative. None reaches OUT: an instance never sees its parent's or its siblings'
  //    elements, so a component cannot reference anything outside itself (ADR 0016 §3).
  const walls: RWall[] = [];
  const rooms2: RRoom[] = [];
  /** Entries a `place` could not carry into plan coordinates — excluded from `elements`. */
  const dropped = new Set<Entry>();
  let activeEnv: Env = new Map();
  /** The entry being resolved — the provenance every diagnostic below inherits. */
  let activeEntry: Entry | undefined;
  /** Where resolution diagnostics go: the plan's list, or an instance group's buffer. */
  let diagSink: Diagnostic[] = diagnostics;
  /** The entry each resolve-time diagnostic is ABOUT, so the number-domain check can drop
   *  every other diagnostic of an element it drops (one report per element). Keyed by the
   *  object pushed, which is the object that reaches `diagnostics`. */
  const ownerOf = new Map<Diagnostic, Entry>();
  /** The entry a resolved element (local, or carried into plan coordinates) came from. */
  const entryOf = new Map<ResolvedElement, Entry>();
  let survey: ReturnType<SiteKeepReader["wallSurvey"]> | undefined;
  const enclosures = seeded ? terrainReader(extras.siteReader)?.wallRooms(entries, entryOf, diagnostics) : undefined;
  const pushDiag = (d: Diagnostic, bodyFile?: string | null): Diagnostic => {
    chargeSteps(DIAGNOSTIC_STEPS);
    const e = activeEntry;
    const file = bodyFile === null ? undefined : (bodyFile ?? e?.file);
    const out = e
      ? stampProvenance(d.span ? { ...d, span: ownedSpan(d.span, { id: planId(e) }) } : d, e.frame, file)
      : d;
    diagSink.push(out);
    if (activeEntry) ownerOf.set(out, activeEntry);
    // The did-you-mean of a name that names nothing.
    // Not through `ctx.walls`: that read counts as the statement's own, and would drop its report.
    extras.keepMeasures?.near?.()?.report(d, out, e?.node, () => [ctx, wallsNow, groups]);
    return out;
  };
  /** The root cause (AF3 or a malformed plugin result) stays when its element and
   *  any follow-on diagnostics are dropped. */
  const rootCauses = new Set<Diagnostic>();
  /** The proven dimension of the value each expression last evaluated to (`ctx.dimOf`, AF10 step
   *  2): at most one entry per expression node of the source, and none in a plan that proves none. */
  const dimsRead = new Map<Expr, Dim>();
  const evalDiag = (d: Diagnostic, bodyFile?: string | null): void => {
    rootCauses.add(pushDiag(d, bodyFile));
  };
  /** Bumped by every evaluation that yields the error value (`POISON`), a refused type, a
   *  non-finite number or the stack budget's stand-in: the statement that read it is poisoned. */
  let poisonHits = 0;
  /** Those of {@link poisonHits} that came only from what a refused plugin result left out (a short
   *  wall list, a refused room's datum: `E_PLUGIN_SHAPE`, RM9.311), not from the error value. */
  let refusalHits = 0;
  const isBad = (v: Value): boolean => v === POISON || v === BUDGET_SUBSTITUTE;
  /** Record a relational-placement diagnostic, owned by the room it is about. */
  const ownRoomDiag = (d: Diagnostic, room: RRoom | undefined): void => {
    const e = room ? entryOf.get(room) : undefined;
    if (e) ownerOf.set(d, e);
  };
  /** Count one read of the error value, by an evaluation `refusalHits` stood at `before` when it
   *  began: a refusal's when a refused room's datum was read in it and nothing else was reported. */
  const countPoison = (before: number, reported: boolean): void => {
    poisonHits++; // error value: passed on (the evaluation's own report, or the refused room's)
    if (refusalHits > before && !reported) refusalHits++;
  };
  // Marked as the compiler's own evaluator, so a plugin that wraps a built-in and replaces one of
  // `ResolveCtx`'s two evaluator members is honoured (`evaluatorOf`, `src/evaluator.ts`).
  const evalNum = markNativeEvaluator((e: Expr): number => {
    const before = refusalHits;
    const causes = rootCauses.size;
    const v = evalExpr(e, activeEnv, evalDiag, 0, "num");
    // error value: E_TYPE, E_NON_FINITE, passed on
    if (isBad(v) || v.t !== "num" || !Number.isFinite(v.v)) countPoison(before, rootCauses.size > causes);
    // The proven dimension of what `e` just made, for the slot that reads it (`ctx.dimOf`). An
    // entry per expression that has one, so a plan that proves none (every bare-number plan)
    // keeps the map empty and pays one size test.
    if (v.t === "num" && v.d !== undefined) dimsRead.set(e, v.d);
    else if (dimsRead.size > 0) dimsRead.delete(e);
    return asNum(v, evalDiag, e);
  });
  /** A coordinate is a length: the square and dimension checks, for every point but a wall's
   *  (which reports its own, against the snapped point). */
  const notePoint = (e: Expr, v: number): void => {
    const node = activeEntry?.node;
    if (node === undefined || node.kind === "wall") return;
    const kind = node.kind;
    const subject = ctx.id ? `${kind.charAt(0).toUpperCase()}${kind.slice(1)} "${ctx.id}"` : `\`${kind}\``;
    // Proof only, never the name-times-itself signal a size reads: a coordinate is as often a
    // plain function of a counter (`at (t*600, t*t)`, a parabola) as a length.
    noteDimension(ctx, subject, `a coordinate of ${an(`\`${kind}\``)}`, e, v, node.span);
  };
  const evalStr = (e: Expr): string => {
    const before = refusalHits;
    const causes = rootCauses.size;
    const v = evalExpr(e, activeEnv, evalDiag);
    if (isBad(v)) countPoison(before, rootCauses.size > causes); // error value: passed on
    return asStr(v);
  };
  const evalPt = (p: ExprPoint): Point => {
    const x = evalNum(p.x);
    const y = evalNum(p.y);
    notePoint(p.x, x);
    notePoint(p.y, y);
    return { x, y };
  };
  // Openings call isOnWall(at, ref) then hostSegment(at, ref) with identical
  // args back-to-back; a one-entry memo fuses those into a single wall scan.
  // ctx.walls is fully populated before any opening resolves (registry order:
  // walls first), so the spatial index is built lazily on first use and reused.
  // Both are reset when the pass moves to the next group's wall set.
  let wallGrid: WallGrid | null = null;
  let hiKey = "";
  let hiVal: { host: WallSegment | null; onWall: boolean } | null = null;
  const clearWallGrid = (): void => {
    wallGrid = null;
    hiKey = "";
    hiVal = null;
  };

  // ---- the vertical datum ------------------------------------------------
  // This storey's floor-to-floor height, resolved BEFORE any element so every wall can
  // inherit it. The expression is evaluated against the plan's GLOBAL bindings — it is a
  // plan setting, not a body statement, so it sees every plan-level `let` wherever that
  // sits in the file — exactly as the `axes` block and the lot line are.
  //
  // `levelPlanFor` has already folded a `level <n> height <h>` into `ast.height` for the
  // storey being resolved, so there is one place to read and one chain to get wrong.
  //
  // It is NOT grid-snapped. `grid` snaps plan coordinates so rooms line up with each
  // other; a height shares no axis with them, and snapping `height 2850` onto a 100 mm
  // grid would silently redraw a section nobody asked for.
  let storeyHeight = STOREY_HEIGHT;
  let heightWritten = false;
  if (ast.height !== undefined) {
    stepSite(ast.heightSpan);
    activeEnv = globalScope.flatten();
    const hits = poisonHits;
    const h = evalNum(ast.height);
    if (isDrawableHeight(h)) {
      storeyHeight = h;
      heightWritten = true;
    } else if (poisonHits === hits) diagnostics.push(heightRangeDiagnostic("The plan", "height", h, ast.heightSpan));
  }
  // The storey's `slab` and clear height (MF-D1, RM-D17), evaluated as `height` is, only on a plan
  // that writes a `slab` or a `clear`: on any other plan nothing here runs or is charged.
  let ceiling: CeilingFacts | undefined;
  if (plansAuthorCeiling(ast)) {
    const envBefore = activeEnv;
    activeEnv = globalScope.flatten();
    /** The last `slab`/`clear` read the error value (AF3): its range report would be a follow-on. */
    let lastBad = false;
    ceiling = resolveCeiling(
      ast,
      extras.level ? `Level ${fmt0(extras.level.level)}` : "The plan",
      { height: storeyHeight, written: heightWritten },
      {
        evaluate: (e, span) => {
          stepSite(span);
          const hits = poisonHits;
          const v = evalNum(e);
          lastBad = poisonHits !== hits;
          return v;
        },
        diag: (d) => {
          if (!lastBad) diagnostics.push(d);
        },
      },
    );
    activeEnv = envBefore;
  }

  /** The refusals `walls from rooms` reported in the group resolving now (RM9.4,
   *  `ResolveCtx.derivationRefused`): emptied as each group starts. */
  let refusals: {
    cause: NonNullable<Diagnostic["cause"]>;
    rooms: ReadonlySet<string>;
    overlaps?: ReadonlySet<string> | undefined;
  }[] = [];
  // As `stampProvenance` does: a fix names the module its spans are measured in.
  const publishFixes = (d: Diagnostic, got: Pick<Diagnostic, "fixes"> | undefined) => {
    if (got?.fixes) d.fixes = got.fixes.map((x) => ({ ...x, ...(d.file === undefined ? {} : { file: d.file }) }));
  };
  /** At most one final check per charged diagnostic, once parent openings are known. */
  const afterHosting: (() => void)[] = [];
  /** The reports of the group resolving now whose fix or hint waits for its openings (RM9.564,
   *  `ResolveCtx.diagWithOpenings`): answered, and emptied, after the group's passes. */
  type OpeningAnswer = Parameters<NonNullable<ResolveCtx["diagWithOpenings"]>>[1];
  let openingFixes: [
    Diagnostic,
    (...args: [...Parameters<OpeningAnswer>, ...Move]) => ReturnType<OpeningAnswer>,
    Move[0],
  ][] = [];
  /** How many of this storey's elements each statement draws: built when a fix first asks. */
  let drawnBy: Map<Entry["node"], number> | undefined;
  /** Does this storey write a column, or may a plugin draw one under another name? One pass over its statements,
   *  when a refusal first asks. */
  let anyColumn: boolean | undefined;
  const hasColumns = (): boolean => (anyColumn ??= !!plugins || entries.some((e) => e.node.kind === "column"));
  const ctx: ResolveCtx & PositionAdvice = {
    hasColumns,
    attachPosFix: extras.attachPosFix,
    measureOpening: extras.keepMeasures?.measureOpening,
    grid: g,
    snap,
    snapPt,
    evaluate: evalNum,
    // The deprecated alias (`ResolveCtx`): the same function, for third-party plugins.
    eval: evalNum,
    evalStr,
    evalPt,
    id: "",
    storeyHeight,
    walls,
    rooms: rooms2,
    hostSegment: (at, ref) => hostInfo(at, ref).host,
    // A deriving statement's real walls, beyond its expansion pre-charge (B1, ADR 0028 §3).
    elementBudget: (n) => {
      const e = activeEntry;
      const pre = e ? (precharged.get(e) ?? 0) : 0;
      if (n <= pre) return true;
      if (e) precharged.set(e, n);
      budget.count += n - pre;
      return budget.count <= MAX_ELEMENTS;
    },
    isOnWall: (at, ref) => hostInfo(at, ref).onWall,
    sameFile: (file) => file === activeEntry?.file,
    get file() {
      return activeEntry?.file;
    },
    sharedStatement: () => {
      const node = activeEntry?.node;
      if (!node) return false;
      if (!drawnBy) {
        drawnBy = new Map();
        for (const e of entries) drawnBy.set(e.node, (drawnBy.get(e.node) ?? 0) + 1);
      }
      if ((drawnBy.get(node) ?? 0) > 1) return true;
      const building = buildingOf.get(ast);
      if (building === undefined) return false;
      const shared = storeySharedStatements(building);
      return shared === "all" || shared.has(node);
    },
    ...(world.now ? { now: () => world.now!() } : {}),
    diag: pushDiag,
    rootDiag: evalDiag,
    diagWithOpenings: (d, answer) => {
      // A plugin's own context has the declared members alone, and may leave out the one asked here: the search is
      // handed to the answer and never read off the context.
      openingFixes.push([pushDiag(d), answer, extras.attachPosFix && !ctx.sharedStatement!() && extras.attachPosFix]);
    },
    diagAfterHosting: (d, answer) => {
      const out = pushDiag(d);
      afterHosting.push(() => publishFixes(out, answer()));
    },
    derivationRefused: (d, rooms, overlaps) => {
      if (d.code === undefined || d.span === undefined) return;
      const file = activeEntry?.file;
      refusals.push({
        cause: { code: d.code, span: d.span, ...(file !== undefined ? { file } : {}) },
        rooms,
        overlaps,
      });
    },
    refusedDerivation: (rooms, overlap) =>
      refusals.find((r) =>
        overlap
          ? r.overlaps?.has(rooms.join(" ")) || r.overlaps?.has(`${rooms[1]} ${rooms[0]}`)
          : rooms.some((x) => r.rooms.has(x)),
      )?.cause,
    north: ast.north,
    ...(ast.showRoutes ? { shownRoutes: ast.showRoutes } : {}),
    squaredName: (e) => squaredName(e, activeEnv),
    dimOf: (e) => dimsRead.get(e),
    ...(ast.imperial ? { imperial: ast.imperial } : {}),
    ...(ast.unitMeant ? { unitMeant: ast.unitMeant } : {}),
  };
  /** A wall went for the error value (AF3: an authored wall that read it, or a `walls from
   *  rooms` that read it or derived nothing for a room that did), or for a refused plugin result
   *  (`E_PLUGIN_SHAPE`): from then on the wall list is short of it, so a statement that reads the
   *  walls (a host by position, a back, a face, a ring) read what that made, and goes with it.
   *  Never set on a plan without one. `error` wins over `refusal`. */
  let wallsShort: "error" | "refusal" | undefined;
  const readShortWalls = (): void => {
    poisonHits++; // error value: passed on (the wall's own report)
    if (wallsShort === "refusal") refusalHits++;
  };
  /** The ids of the refused results' statements, as the plan names them, with the kind each was, and
   *  those of them refused without a report, for the error value they read (AF3). */
  const refusedIds = new Map<string, string>();
  const quietIds: string[] = [];
  /** The rooms {@link refusedRoom} stands in for whose follower may still have a report of its own. */
  const roomsOfRefusal = new WeakSet<RRoom>();
  const planId = (e: Entry): string => (e.frame ? `${e.frame.prefix}.${e.id}` : e.id);
  // Only the library accepts plugin defs. Keep all hook checks on the same side
  // of the compile boundary as their shape tables.
  const plugins =
    registry === BUILTIN_REGISTRY
      ? undefined
      : extras.pluginChecks?.forPlan({
          registry,
          ctx,
          dropped,
          refusedIds,
          quietIds,
          planId,
          report: (d) => {
            const out = pushDiag(d);
            rootCauses.add(out);
            return out;
          },
          activate: (e) => {
            activeEntry = e;
          },
        });
  let wallsNow = ctx.walls;
  Object.defineProperty(ctx, "walls", {
    get: (): RWall[] => {
      if (wallsShort) readShortWalls();
      return wallsNow;
    },
    set: (v: RWall[]) => {
      wallsNow = v;
    },
    enumerable: true,
  });
  function hostInfo(at: Point, ref?: string): { host: WallSegment | null; onWall: boolean } {
    if (wallsShort) readShortWalls();
    const key = `${at.x},${at.y},${ref ?? ""}`;
    if (key === hiKey && hiVal) return hiVal;
    if (!wallGrid) wallGrid = new WallGrid(ctx.walls);
    hiKey = key;
    hiVal = wallGrid.hostInfo(at, ref);
    return hiVal;
  }

  /**
   * Resolve one group's entries against `grpWalls`/`grpRooms`, which the group's own walls
   * and rooms are appended to as they resolve (ADR 0028 §1):
   *
   *   1. every ROOM, then relational placement over `relational.rooms()` (ADR 0004), so
   *      every room the group can see has its final position;
   *   2. the group's DATUM TABLE, built from those rooms (and the plan's `axes`, root only)
   *      and frozen, before any wall resolves;
   *   3. every other kind in registry order: walls, then the openings against the final
   *      wall set, then the rest.
   *
   * Ids were assigned before this (step 2), so the registry order of ids is unchanged.
   * Diagnostics are BUFFERED per kind and flushed in registry order, then the relational
   * placement ones: the order one pass in registry order (walls first, placement after the
   * pass) produced, so `compile().diagnostics` does not move. A resolution stopped by
   * `E_STEP_LIMIT` still flushes what was raised before the crossing.
   */
  /**
   * How a group's datums read beyond its table (ADR 0028 §2): compass words alias the frame
   * words only in the root group of a plan whose `north` is `up`, and a dotted path that is
   * also an element id inside an instance the group sees is refused. That id set is built
   * the first time a datum is read in the group, charged one step per element first.
   */
  const datumOpts = (grp: ResolveGroup, carried: boolean): TableReaderOpts => {
    const north = ast.north;
    const compassWhy = grp.frame
      ? placedCompassWhy(grp.frame.component)
      : typeof north === "object"
        ? `the plan's \`north\` is a bearing of ${fmt3(north.deg)} degrees`
        : `the plan's \`north\` is \`${north}\``;
    let ids: Set<string> | undefined;
    return {
      instance: grp.frame !== undefined,
      compassAliases: grp.frame === undefined && north === "up",
      compassWhy,
      instanceIds: () => {
        if (ids) return ids;
        const base = grp.frame?.prefix;
        // The extra placement table pays for the prefix checks and each qualified name.
        if (carried) chargeSteps((4 + (base?.length ?? 0)) * groups.length);
        const seen = groups.filter(
          (d) => d.frame !== undefined && d !== grp && (base === undefined || d.frame.prefix.startsWith(`${base}.`)),
        );
        let n = 0;
        for (const d of seen) n += d.entries.length;
        chargeSteps(n);
        ids = new Set<string>();
        for (const d of seen) {
          const rel = base === undefined ? d.frame!.prefix : d.frame!.prefix.slice(base.length + 1);
          for (const e of d.entries) {
            if (carried) chargeSteps(rel.length + 1 + e.id.length);
            ids.add(`${rel}.${e.id}`);
          }
        }
        return ids;
      },
    };
  };

  const carry =
    plugins?.carry ??
    ((f: Frame, local: ResolvedElement, e: Entry) =>
      dropped.has(e) ? ("none" as const) : tryTransformElement(f, local, registry.byKind.get(local.kind)));

  /** Where the written lengths of an imperial plan meet and its drawn ones do not, once known. */
  const onFaces = ast.imperial ? writtenAnswers(world, extras.level?.level) : undefined;
  let askedWritten = false;
  let varied: boolean | undefined;
  /** Does a room statement of this storey write `floor_offset`? Asked only about a head above its wall. */
  const floorsVary = (): boolean => {
    if (varied === undefined) {
      chargeSteps(entries.length);
      varied = entries.some((e) => e.node.kind === "room" && e.node.floorOffset !== undefined);
    }
    return varied;
  };
  const resolveGroup = (
    grp: ResolveGroup,
    grpWalls: RWall[],
    grpRooms: RRoom[],
    relational: {
      rooms: () => RRoom[];
      stamp: (d: Diagnostic, room?: RRoom) => Diagnostic;
      /** Where a layout error notes a room of instance `instance` (as the group names it), AF7. */
      placeOf: (instance: string) => { span: Span; instance: string } | undefined;
    },
    axes: readonly RAxis[] | undefined,
    /** The ids of the walls this group sees that a pairwise form refused (no points), as the
     *  group names them; its own refused walls join as they resolve. */
    refusedWalls: Set<string>,
    /** Collects the stand-ins of this group's rooms whose plugin result was refused. */
    refusedRooms: RRoom[],
  ): DatumTable => {
    // The language service's reference index (RM9.53): a no-op in every compile.
    openIdScope(
      () => idDeclsOf(grp, groups, registry),
      () => activeEntry?.file,
    );
    // An instance's keeps are read in its own names, so they are noted in its scope (the plan's own, as
    // they are measured). One written in a module has spans no edit of this source could use.
    if (grp.frame && notingIds())
      for (const rec of keepSink.list) if (rec.frame === grp.frame && rec.file === undefined) noteKeepIds(rec.node);
    ctx.walls = grpWalls;
    ctx.jambs = grp.jambs;
    let roofWalls: Map<string, RWall> | undefined;
    ctx.roofWallIndex = () => (roofWalls ??= indexRoofWalls(grpWalls));
    ctx.unplacedWall = (ref) => refusedWalls.has(ref);
    ctx.rooms = grpRooms;
    ctx.floorsVary = floorsVary;
    if (ast.imperial)
      setWrittenGap(grpRooms, (room, seg) => {
        askedWritten = true;
        const id = (x: string): string => (grp.frame ? nsId(grp.frame, x) : x);
        return onFaces?.get(id(room.id))?.gaps.get(segKey(id(seg.wallId), seg.index));
      });
    delete ctx.datums;
    if (refusals.length > 0) refusals = [];
    openingFixes = [];
    ctx.entries = grp.entries;
    let columns: RColumn[] | undefined;
    ctx.columns = (pay) => {
      if (!hasColumns()) return [];
      if (!columns && pay(entries.length)) columns = columnsSeen(grp, groups, placed);
      return columns;
    };
    // The group's OWN elements resolved so far, in source order (never a descendant's).
    ctx.group = () => {
      chargeSteps(grp.entries.length + 1);
      const own: ResolvedElement[] = [];
      for (const e of grp.entries) if (e.resolved !== undefined) own.push(e.resolved);
      return own;
    };
    // The thicknesses the group's wall-deriving statement will use, read at most once a group and
    // only for a room written by its clear size (ADR 0039): one step per entry, before the scan.
    let toCome: WallsToCome | null | undefined;
    if (budget.capped) ctx.pastElementLimit = true;
    ctx.wallsToCome = () => {
      if (toCome !== undefined) return toCome ?? undefined;
      chargeSteps(grp.entries.length + 1);
      toCome = null;
      for (const e of grp.entries) {
        const def = registry.byKind.get(e.node.kind);
        if (!def?.yieldsWalls || !def.wallsToCome) continue;
        // In the statement's own environment, and silently: it reports its values when it resolves.
        const read = (x: Expr): number => {
          // NaN only where it reads a room datum; any other failure is the statement's to report.
          let datum = false;
          const v = evalExpr(x, e.env, (d) => {
            datum ||= d.code === "E_DATUM_BEFORE_ROOMS";
          });
          return isBad(v) || v.t !== "num" ? (datum ? Number.NaN : 0) : v.v;
        };
        toCome = def.wallsToCome(e.node, read, snap);
        break;
      }
      if (toCome === null) return undefined;
      // Which edges the group's relational rooms name, off their statements (no geometry).
      chargeSteps(grp.entries.length);
      const named = new Map<string, Map<RoomEdge, string[]>>();
      for (const e of grp.entries) {
        const rel = e.node.kind === "room" ? e.node.rel : undefined;
        if (rel === undefined) continue;
        const edges = named.get(rel.ref) ?? new Map<RoomEdge, string[]>();
        named.set(rel.ref, edges);
        const edge = NAMED_EDGE[rel.dir];
        const by = edges.get(edge) ?? [];
        by.push(e.id);
        edges.set(edge, by);
      }
      toCome = { ...toCome, named };
      return toCome;
    };
    clearWallGrid();
    const order = registry.order;
    const byKind: Diagnostic[][] = order.map(() => []);
    const placement: Diagnostic[] = [];
    /** The entry each kind's pass ended on, so the step site is left where one pass in
     *  registry order leaves it (the statement a later crossing is reported at). */
    const lastOf: (Entry | undefined)[] = order.map(() => undefined);
    const sink = diagSink;
    let hasFace = false;
    const pending = enclosures?.group(grp, grpRooms, placement);
    const shortenWalls = (by: "error" | "refusal"): void => {
      if (wallsShort !== "error") wallsShort = by;
      // Only this group's local selection depends on its missing wall.
      pending?.cancel();
    };
    const resolveKind = (i: number, late?: Entry[]): void => {
      const def = order[i]!;
      const validate = plugins?.forKind(
        def,
        () => early.includes(i),
        () => ctx.group!(),
      );
      diagSink = byKind[i]!;
      for (const e of late ?? grp.entries) {
        if (e.node.kind !== def.kind) continue;
        lastOf[i] = e;
        activeEnv = e.env;
        activeEntry = e;
        stepSite(e.node.span, e.file, e.frame);
        ctx.id = e.id;
        ctx.defaults = e.defaults;
        const face = e.node.kind === "wall" && e.node.face;
        if (face && plugins?.refuseFace(e, face.span)) {
          refusedWalls.add(e.id);
          shortenWalls("refusal");
          continue;
        }
        const hits = poisonHits;
        const refusals0 = refusalHits;
        /** What this statement read of the error value came only from a refused plugin result. */
        const byRefusal = (): boolean => poisonHits - hits === refusalHits - refusals0;
        let r: ResolvedElement | undefined;
        if (!late && e.node.kind === "room" && e.node.seed) {
          if (pending) {
            pending.read(e, ctx);
            if (poisonHits !== hits) e.poisoned = true;
            continue;
          }
          pushDiag({
            code: "E_ROOM_WALL_SHAPE",
            severity: "error",
            span: e.node.seed.span,
            message: "Room measurement unavailable. Reload the plan.",
          });
        } else r = late ? pending!.room(e, ctx) : def.resolve(e.node, ctx);
        if (!r) {
          dropped.add(e);
          refusedIds.set(planId(e), "room");
          const gone = refusedRoom(e.id, e.node, roomsOfRefusal);
          grpRooms.push(gone);
          refusedRooms.push(gone);
          continue;
        }
        if (validate) {
          const checked = validate(r, e, byRefusal);
          if ("refused" in checked) {
            const { refused: named, own } = checked;
            // A wall that is not there follows as a refused one does: an opening naming it is told
            // it could not be placed, and one hosted by position follows the wall's report.
            if (named === "wall" || named === "walls" || def.yieldsWalls) {
              if (named === "wall") refusedWalls.add(e.id);
              shortenWalls(own ? "refusal" : "error");
            }
            if (named === "room" || def.kind === "room") {
              const gone = refusedRoom(e.id, e.node, roomsOfRefusal);
              if (own) roomsOfRefusal.add(gone);
              grpRooms.push(gone);
              refusedRooms.push(gone);
            }
            continue;
          }
          r = checked.element;
        }
        if (poisonHits !== hits) e.poisoned = true;
        if (
          def.yieldsWalls &&
          !e.poisoned &&
          grpRooms.some((x) => x._errorValue) &&
          yieldedWalls(def, r).length === 0
        ) {
          // It derived nothing because a room it derives from went (a clause named it, or the
          // rest no longer tile): it follows that room.
          e.poisoned = true;
        }
        if (e.poisoned && (r.kind === "wall" || def.yieldsWalls))
          shortenWalls(
            byRefusal() && grpRooms.every((x) => !x._errorValue || roomsOfRefusal.has(x)) ? "refusal" : "error",
          );
        e.resolved = r;
        entryOf.set(r, e);
        // A write added from here on needs its case in `stampable` (`src/plugin-shape-check.ts`): a plugin's
        // element may be frozen.
        // An instance's element in its own frame names its instance too (RM9.122 (2)).
        if (e.frame) elementFrames.set(r, e.frame);
        markPlacement(r, e.node, e.fromStrip === true);
        // Declared zone membership — a `zone` block the element was written inside, or
        // the `place`d instance that expanded it (an instance IS a zone). Set only when
        // there is one, so an unzoned plan's IR carries no new key at all.
        if (e.zone !== undefined) r._zone = e.zone;
        // Which FILE this element's span is measured in. Resolve-time diagnostics get it
        // from `stampProvenance` above; carrying it onto the element is what lets the
        // POST-resolve consumers (lint) stamp it too, instead of minting fixes that
        // `applyFixes` then splices into the wrong source. Set only when there is one, so
        // an import-free plan's IR carries no new key at all.
        if (e.file !== undefined) r._file = e.file;
        // A room that read the error value (AF3) is dropped at the sweep: from here on nothing is
        // placed against it, derived from it or read off it (its datums are the error value).
        if (e.poisoned && r.kind === "room") {
          r._unplaced = true;
          r._errorValue = true;
          if (byRefusal()) roomsOfRefusal.add(r);
        }
        // For the `values` of a warning that names a column (AF125). A name of its own: the readers of
        // `_idAuthored` would word a column's warning and its Plan JSON differently. Outside the chain below,
        // whose last case a plugin's column that yields walls needs; one the plugin froze stays its own object
        // (`lint` takes no plugins).
        if (r.kind === "column" && e.idAuthored === true && Object.isExtensible(r)) r._idWritten = true;
        if (r.kind === "wall") {
          if (face && !e.poisoned) hasFace = true;
          r._idAuthored = e.idAuthored === true;
          // A pairwise wall the rooms refused (ADR 0028 §4) has no points: no body to draw or
          // host. Its id is recorded, so a reference to it names the refusal.
          if (r.points.length > 0) grpWalls.push(r);
          else refusedWalls.add(r.id);
        } else if (r.kind === "room") {
          r._idAuthored = e.idAuthored === true;
          grpRooms.push(r);
        } else if (r.kind === "furniture") {
          // Only when authored, so a plan's IR gains no key: lint's seat hint (ADR 0029 §6)
          // names a piece by id only when the author gave it one.
          if (e.idAuthored === true) r._idAuthored = true;
        } else if (r.kind === "door") {
          // The same, for `W_LEAF_ACROSS_DOORWAY`'s hints (plan-soundness PS2.11d).
          if (e.idAuthored === true) r._idAuthored = true;
        } else if (r.kind === "window") {
          // The same, for `W_HOB_UNDER_WINDOW`'s hint (plan-soundness PS2.46).
          if (e.idAuthored === true) r._idAuthored = true;
        } else if (r.kind === "opening") {
          // The same, for the hints of `W_OPENING_ABOVE_LINING` and `W_OPENING_ABOVE_ROOF` (RM9.281).
          if (e.idAuthored === true) r._idAuthored = true;
        } else if (r.kind === "outdoor") {
          // The same, for `schedule outdoor`, which lists a surface with a written id or a label.
          if (e.idAuthored === true) r._idAuthored = true;
        } else if (def.yieldsWalls) {
          // Derived walls join the group's wall list at once, before any opening resolves
          // (ADR 0028 §3); they carry the statement's zone and file, never an authored id.
          stampDerived(def, r, e);
          const kids = yieldedWalls(def, r);
          for (const w of kids) grpWalls.push(w);
          if (kids.length > 0) clearWallGrid();
        }
      }
      if (i === wallKind && hasFace) {
        // Measure rooms, derive walls and host openings on the converted axes.
        survey ??= terrainReader(extras.siteReader)?.wallSurvey(g, entryOf, diagnostics, ownerOf);
        if (survey) survey.convert(grp.entries, pending?.cancel);
        else
          pushDiag({
            severity: "error",
            code: "E_WALL_FACE",
            message: "Wall face geometry did not load. Reload the page.",
            span: activeEntry?.node.span,
          });
        clearWallGrid();
      }
    };
    const roomKind = order.findIndex((d) => d.kind === "room");
    // The registry order of every pass after the rooms. A group that holds a wall-deriving
    // statement (`ElementDef.yieldsWalls`, `walls from rooms`) resolves the kinds it reads
    // first (`dependsOn`), then the authored walls, then the statement, then the rest; a
    // group without one keeps the plain registry order.
    const derivers = order.flatMap((d, i) =>
      d.yieldsWalls && grp.entries.some((e) => e.node.kind === d.kind) ? [i] : [],
    );
    const early: number[] = [];
    for (const i of derivers) {
      for (const k of order[i]!.dependsOn ?? []) {
        const j = order.findIndex((d) => d.kind === k);
        if (j >= 0 && j !== roomKind && !early.includes(j) && !derivers.includes(j)) early.push(j);
      }
    }
    early.sort((a, b) => a - b);
    const wallKind = order.findIndex((d) => d.kind === "wall");
    const first =
      derivers.length === 0
        ? []
        : [...early, ...(wallKind >= 0 && !early.includes(wallKind) ? [wallKind] : []), ...derivers];
    const passes = [...first, ...order.map((_, i) => i).filter((i) => i !== roomKind && !first.includes(i))];
    /** After the authored walls, in a deriving group: an authored wall may not take an id the
     *  derived walls are given there (`ElementDef.reservedIds`, `E_WALL_ID_RESERVED`), so a wall
     *  id keeps naming one wall (the host a hint names, `hostWallId`). Reported with the walls. */
    const refuseReservedIds = (): void => {
      const reserved = new Set(derivers.flatMap((i) => order[i]!.reservedIds ?? []));
      if (reserved.size === 0) return;
      for (const e of grp.entries) {
        if (e.node.kind !== "wall" || e.idAuthored !== true || !reserved.has(e.id)) continue;
        activeEntry = e;
        pushDiag({
          severity: "error",
          message: `\`${e.id}\` is the name of the ring \`walls from rooms\` derives here, so an authored wall cannot take it; rename the wall`,
          code: "E_WALL_ID_RESERVED",
          span: idSpanOf(e.node) ?? e.node.span,
        });
      }
      activeEntry = undefined;
    };
    /** After every pass: let each deriver judge the group it derived in (`auditGroup`). */
    const auditDerivers = (): void => {
      for (const i of derivers) {
        const def = order[i]!;
        if (!def.auditGroup) continue;
        diagSink = byKind[i]!;
        const own: ResolvedElement[] = [];
        for (const e of grp.entries) if (e.resolved !== undefined) own.push(e.resolved);
        chargeSteps(own.length + 1);
        for (const e of grp.entries) {
          if (e.node.kind !== def.kind || !e.resolved) continue;
          activeEntry = e;
          def.auditGroup(e.resolved, own, pushDiag);
        }
        activeEntry = undefined;
      }
    };
    /** After every pass: let each kind that reads its group settle (`ElementDef.settle`, ADR
     *  0029 §3). It charges its own steps, and only for an element that needs it, so a group
     *  with nothing to settle meters exactly what it did before. */
    const settleKinds = (): void => {
      let own: ResolvedElement[] | undefined;
      for (let i = 0; i < order.length; i++) {
        const def = order[i]!;
        if (!def.settle) continue;
        for (const e of grp.entries) {
          if (e.node.kind !== def.kind || !e.resolved) continue;
          if (own === undefined) {
            if (def.yieldsWalls && e.resolved.kind !== def.kind) chargeSteps(grp.entries.length + 1);
            own = [];
            for (const x of grp.entries) if (x.resolved !== undefined) own.push(x.resolved);
            if (placed.size) {
              let children: ReturnType<typeof descendantOpenings> | undefined;
              instanceOpenings.set(
                own,
                (proposed) =>
                  (children ??= tryChargeAdvice(entries.length)
                    ? descendantOpenings(grp, groups, placed, registry, proposed)
                    : undefined),
              );
            }
          }
          diagSink = byKind[i]!;
          activeEntry = e;
          def.settle(e.resolved, own, pushDiag);
          if (!def.yieldsWalls && e.resolved.kind !== def.kind) plugins?.settled(e.resolved, e);
        }
        activeEntry = undefined;
      }
    };
    /** After every pass: work out the fixes and hints that waited for the group's openings, in report order,
     *  each after the ones before it, so two that run off one wall are not given one place. The
     *  list is charged once, and only for a group that waits; each answer charges its own reads. */
    const answerOpeningFixes = (): void => {
      if (openingFixes.length === 0 || !tryChargeAdvice(entries.length)) return;
      const standing = descendantOpenings(grp, groups, placed, registry);
      for (const { resolved: r } of grp.entries) if (r) pushAll(standing, openingsOf(r, registry));
      for (const [d, answer, search] of openingFixes) {
        const got = answer(standing, grp.frame !== undefined, search, ctx.columns);
        if (!got) continue;
        if (got.hints) d.hints = got.hints;
        publishFixes(d, got);
        if (got.stands) standing.push(got.stands);
      }
    };
    /** After the derivers: let each early kind refresh what it read off the walls. */
    const rewall = (): void => {
      gridOfWalls.set(grpWalls, g);
      for (const j of early) {
        const def = order[j]!;
        if (!def.rewall) continue;
        for (const e of grp.entries) if (e.node.kind === def.kind && e.resolved) def.rewall(e.resolved, grpWalls);
      }
    };
    let table!: DatumTable;
    try {
      // Only a completed descendant's measured room can supply a room datum during placement.
      const axisScope = { axes: axes ?? [], instance: grp.frame !== undefined };
      const before = beforeRoomsReader("rooms", axisScope);
      withDatumReader(pending?.reader(before, freeze) ?? before, () => {
        if (roomKind >= 0) resolveKind(roomKind);
        activeEntry = undefined;
        placeRelational(
          pending ? pending.early(relational.rooms()) : relational.rooms(),
          snapPt,
          (d, room, note) => {
            const stamped = relational.stamp(d, room);
            // AF7: the statement the error waits on, first, after the stamp (so a stamped key keeps its place).
            const out = note ? { ...stamped, relatedSpans: [note, ...(stamped.relatedSpans ?? [])] } : stamped;
            placement.push(out);
            ownRoomDiag(out, room);
          },
          relational.placeOf,
        );
      });
      // A room left unplaced because what it is placed against read the error value (AF3) is
      // gone with it, to the end of the chain: one step per room per round, before the round.
      if (grpRooms.some((r) => r._errorValue)) {
        const goneRooms = new Map<string, RRoom>();
        for (const r of grpRooms) if (r._errorValue) goneRooms.set(r.id, r);
        for (let grew = true; grew; ) {
          grew = false;
          chargeSteps(grpRooms.length);
          for (const r of grpRooms) {
            if (r._errorValue || !r._unplaced || r._rel === undefined) continue;
            const ref = goneRooms.get(r._rel.ref);
            if (ref === undefined) continue;
            r._errorValue = true;
            if (roomsOfRefusal.has(ref)) roomsOfRefusal.add(r);
            goneRooms.set(r.id, r);
            grew = true;
          }
        }
      }
      function freeze(rooms: RRoom[], publish = true) {
        const frozen = buildDatumTable(rooms, publish ? axes : undefined);
        const opts = datumOpts(grp, !publish);
        const tabled = tableReader(frozen, opts);
        // A datum of a room that read the error value (AF3) is the error value, read silently:
        // that room's own report is the one report. Only a group that holds such a room wraps.
        const gone = new Map<string, RRoom>();
        for (const r of rooms) if (r._errorValue) gone.set(r.id, r);
        const reader: typeof tabled =
          gone.size === 0
            ? tabled
            : (name, span, onError) => {
                const d = splitDatum(name);
                const room = d === undefined ? undefined : gone.get(d.room);
                if (room !== undefined) {
                  if (roomsOfRefusal.has(room)) refusalHits++;
                  // error value: passed on (the room's own report)
                  poisonHits++;
                  return POISON;
                }
                return tabled(name, span, onError);
              };
        // The placement reader propagates the same room errors without publishing a partial table.
        if (!publish) return reader;
        table = frozen;
        // A relational opening reads the same table through the same reader (ADR 0028 §5).
        ctx.datums = {
          table: frozen,
          compass: { aliases: opts.compassAliases, why: opts.compassWhy },
          read: (name, span, reword) => {
            let refused = false;
            const v = reader(name, span, (d) => {
              refused = true;
              pushDiag(reword ? reword(d) : d);
            });
            // The error value (a dropped room's datum, AF3) is a refusal too, already reported.
            return v === undefined ? undefined : refused || v === POISON ? null : v.t === "num" ? v.v : null;
          },
        };
        return reader;
      }
      // Never expose deferred rooms to the walls. Resolve the room tail
      // under the original room reader, before publishing the second table.
      if (pending) {
        ctx.rooms = pending.early(grpRooms);
        withDatumReader(pending.reader(freeze(ctx.rooms)), () => {
          if (wallKind >= 0) resolveKind(wallKind);
        });
        pending.measure(grpWalls, order[wallKind]);
        ctx.rooms = grpRooms;
        withDatumReader(before, () => resolveKind(roomKind, pending.own));
        pending.restoreOrder();
      }
      withDatumReader(freeze(grpRooms), () => {
        for (const i of passes) {
          if (!pending || i !== wallKind) resolveKind(i);
          if (i === wallKind && derivers.length > 0) refuseReservedIds();
          if (i === derivers[derivers.length - 1]) rewall();
        }
        auditDerivers();
        settleKinds();
        answerOpeningFixes();
      });
    } finally {
      diagSink = sink;
      for (const list of byKind) for (const d of list) sink.push(d);
      for (const d of placement) sink.push(d);
      activeEntry = undefined;
    }
    for (let i = order.length - 1; i >= 0; i--) {
      const e = lastOf[i];
      if (e === undefined) continue;
      stepSite(e.node.span, e.file, e.frame);
      break;
    }
    return table;
  };

  // 3(i). The instance groups, DEEPEST FIRST, so every descendant of a group has resolved
  //      before the group does. Each group's effects are held in `placed` and committed
  //      below in the original group order, so the plan-wide wall/room arrays, instance bodies
  //      and the diagnostic order are exactly what one pass in that order produces.
  const placed = new Map<ResolveGroup, PlacedGroup>();
  /** The ids of the instances' refused pairwise walls, as the root names them (`west.p`). */
  const rootRefusedWalls = new Set<string>();
  /** Each group's frozen datum table, by instance prefix (`""` is the root plan). */
  const datumTables = new Map<string, DatumTable>();
  for (const grp of deepestFirst(groups)) {
    const f = grp.frame!;
    const buffer: Diagnostic[] = [];
    diagSink = buffer;
    // What this instance can reach: its descendants' walls and rooms, carried into its
    // local frame, BEFORE its own — the order the plan-wide arrays hold instances and root
    // in. Every search by position or category (a door hosted by position or by `wall
    // exterior`, `against wall <category>`, a `dim` projection, a wall's height, a rail)
    // reads this array in this order, so it breaks a tie here exactly as it breaks it at
    // the root: the nearest-wall host is first-wins, so a coincident descendant wall wins.
    const view = descendantView(grp, groups, placed, registry, carry, roomsOfRefusal);
    const refusedRooms: RRoom[] = [];
    // The instance's own relational placement runs inside `resolveGroup`, after its rooms
    // and before its walls, in the LOCAL frame, because `right-of` means the COMPONENT's
    // right — resolving it after the transform would read the page's right instead (ADR
    // 0004 arithmetic, one frame at a time). A descendant's room is a reference only: it
    // carries no `_rel` once transformed. An instance has no `axes` of its own.
    const table = resolveGroup(
      grp,
      view.walls,
      view.rooms,
      // A placement diagnostic names the module its room was written in (`_file`), so its fix is
      // never applied to the importing file (AF2).
      {
        rooms: () => view.rooms,
        stamp: (d, room) => stampProvenance(d, grp.frame, room?._file),
        // A descendant's room names its instance from this group (`inner`); the map is the root's.
        placeOf: (instance) => placeOfInstance(`${f.prefix}.${instance}`, f),
      },
      undefined,
      new Set(view.refusedWalls),
      refusedRooms,
    );
    datumTables.set(f.prefix, table);
    // `undefined` where the statement was refused at resolve (`E_PLUGIN_SHAPE`).
    const locals = grp.entries.map((e) => e.resolved);
    const carried: ResolvedElement[] = [];
    // Kinds already refused in THIS instance: a component with ten plugin elements of one
    // kind is one fact, reported once per (instance, kind).
    const refusedKinds = new Set<string>();
    for (const [i, e] of grp.entries.entries()) {
      // Refused at resolve (`E_PLUGIN_SHAPE`): there is nothing to carry.
      if (dropped.has(e)) continue;
      const local = e.resolved!;
      const t = carry(f, local, e);
      if (typeof t === "string") {
        // Descendants are carried again in each ancestor's frame. A refused
        // room travels only by name, exactly like one refused at resolve.
        locals[i] = undefined;
        if (local.kind === "room") {
          refusedIds.set(planId(e), "room");
          const gone = refusedRoom(e.id, e.node, roomsOfRefusal);
          roomsOfRefusal.add(gone);
          refusedRooms.push(gone);
        }
        if (dropped.has(e)) continue; // the hook's shape report already names this statement
        // A plugin kind whose `ElementDef` has no `transform()` (or a plugin replacing a
        // built-in kind whose inherited built-in `transform()` threw on the plugin's own
        // resolved shape): the frame cannot carry it, and drawing it at its LOCAL
        // coordinates would put it somewhere the author never wrote. So it is dropped from
        // the drawing and reported at the `place`.
        dropped.add(e);
        if (!refusedKinds.has(local.kind)) {
          refusedKinds.add(local.kind);
          // Every built-in has a transform (test/transform-seam.test.ts).
          diagSink.push(plugins!.transformRefusal(f, local.kind, t));
        }
        continue;
      }
      const carriedEl = plugins ? plugins.carried(t, local, e) : t;
      e.resolved = carriedEl;
      if (roomsOfRefusal.has(local as RRoom)) roomsOfRefusal.add(carriedEl as RRoom);
      entryOf.set(carriedEl, e);
      // A budget crossed later while testing it (a room pair, a soil band) names this instance.
      elementFrames.set(carriedEl, e.frame);
      carried.push(carriedEl);
    }
    placed.set(grp, { diagnostics: buffer, local: locals, carried, refusedRooms });
  }
  diagSink = diagnostics;

  // 3(ii). Commit the instance groups in the original order, then resolve the root plan
  //        against the plan-wide arrays, which by then carry every instance.
  // A wrapper can draw only through a child, or draw its own first element later.
  // Expansion charges for the additional rows. The frames already carry
  // the source locations used by provenance.
  const instances: RInstance[] = [];
  for (const [name, frame] of placements) {
    instances.push({
      name,
      component: frame.component,
      at: { x: frame.tx, y: frame.ty },
      rotate: frame.rotate,
      ...(frame.mirror ? { mirror: frame.mirror } : {}),
    });
  }
  const instanceBodies = new Map<string, InstanceBody>();
  for (const grp of groups) {
    const done = placed.get(grp);
    if (!done) continue;
    for (const d of done.diagnostics) diagnostics.push(d);
    instanceBodies.set(grp.frame!.prefix, {
      local: grp.entries.flatMap((e, i) => (dropped.has(e) ? [] : [done.local[i]!])),
      imported: grp.entries.some((e) => e.file !== undefined),
    });
    const derived: RWall[] = [];
    for (const t of done.carried) {
      // A successful plan transform can precede a refused relative one.
      if (dropped.has(entryOf.get(t)!)) {
        if (t.kind === "wall") rootRefusedWalls.add(t.id);
        else if (t.kind === "room") {
          const gone = refusedRoom(t.id, t, roomsOfRefusal, t._instance);
          roomsOfRefusal.add(gone);
          rooms2.push(gone);
        }
        continue;
      }
      if (t.kind === "wall") {
        if (t.points.length > 0) walls.push(t);
        else rootRefusedWalls.add(t.id);
      } else if (t.kind === "room") rooms2.push(t);
      else pushAll(derived, yieldedWalls(registry.byKind.get(t.kind), t));
    }
    const prefix = grp.frame!.prefix;
    for (const r of done.refusedRooms) {
      rooms2.push(refusedRoom(`${prefix}.${r.id}`, r, roomsOfRefusal, prefix));
    }
    // A group's derived walls follow its authored ones (ADR 0028 §3), as they do in its
    // own resolution, so a first-wins search over the walls prefers the authored wall.
    for (const w of derived) walls.push(w);
  }
  // The plan's positioning axes (定位轴线): plan-level datums, not elements, so they enter
  // the ROOT group's datum table and are evaluated now, before it resolves (ADR 0028 §1).
  // Their positions are expressions, evaluated against the plan's GLOBAL bindings — the
  // block is a plan setting, not a body statement, so it sees every plan-level `let`
  // regardless of where it sits in the file. Snapped like every other coordinate (an
  // off-grid datum would not line up with the rooms it dimensions), then sorted, deduped
  // and labelled by the GB/T rules. An empty block resolves to no axes at all, so
  // `ir.axes` stays absent and the drawing is byte-identical. What the block raises is
  // held in `axesDiags` and reported at step 5, where it always was.
  let axes: RAxis[] | undefined;
  const axesDiags: Diagnostic[] = [];
  if (ast.axes) {
    stepSite(ast.axes.span);
    diagSink = axesDiags;
    try {
      activeEnv = globalScope.flatten();
      // A datum beyond the modelling range is reported (at its expression, else the block)
      // and left out.
      const inRange = (list: Expr[], axis: "x" | "y"): number[] =>
        list.flatMap((e) => {
          const hits = poisonHits;
          const v = snap(evalNum(e));
          // A position that read the error value (AF3) is no datum: left out, its report standing.
          if (poisonHits !== hits) return [];
          if (Math.abs(v) <= MODEL_RANGE_MM) return [v];
          axesDiags.push(outOfRange(`The \`axes\` ${axis} position`, v, exprSpan(e) ?? ast.axes?.span));
          return [];
        });
      const xs = inRange(ast.axes.x, "x");
      const ys = inRange(ast.axes.y, "y");
      const labelled = numberAxes(xs, ys);
      if (labelled.length > 0) axes = labelled;
    } catch (e) {
      // A stopped resolution keeps what was raised before the crossing.
      for (const d of axesDiags) diagnostics.push(d);
      throw e;
    } finally {
      diagSink = diagnostics;
    }
  }
  for (const grp of groups) {
    if (grp.frame) continue;
    // The root's relational placement reads every room in SOURCE order (instances' carried
    // rooms included, as references), exactly the list it always read.
    const refusedRooms: RRoom[] = [];
    const table = resolveGroup(
      grp,
      walls,
      rooms2,
      {
        // With the stand-ins of the refused rooms (RM9.311), which no entry holds.
        rooms: () => [
          ...entries.filter((e) => !dropped.has(e) && e.resolved?.kind === "room").map((e) => e.resolved as RRoom),
          ...(refusedIds.size > 0 ? rooms2.filter((r) => refusedIds.has(r.id)) : []),
        ],
        stamp: (d, room) => (room?._file !== undefined ? stampProvenance(d, undefined, room._file) : d),
        placeOf: (instance) => placeOfInstance(instance),
      },
      axes,
      rootRefusedWalls,
      refusedRooms,
    );
    datumTables.set("", table);
  }

  // 3. IR element list in source order (for rendering), less any element a `place` could
  //    not carry (`E_INSTANCE_NO_TRANSFORM` above). Relational placement has already run,
  //    inside each group's resolution (3a, ADR 0004), so every room here is final. The
  //    elements a statement derives (`ElementDef.yieldsElements`) follow it.
  const poisoned = new Set<ResolvedElement>();
  let expected: ExpectedWarning[] | undefined;
  let oldWindow: RRoofWindow | undefined, standingWindow: RRoofWindow | undefined;
  let oldRoofs = 0,
    standingRoofs = 0;
  // An opening born in an instance that lies on none of its component's walls is asked of the
  // plan's, now that every wall is carried and the root has resolved (RM9.996, ADR 0016 §3).
  let locals: Map<Entry, ResolvedElement> | undefined;
  hostAfterPlacement(
    entries,
    walls,
    // One that read the error value is dropped below with its reports: it is asked nothing.
    (e) => dropped.has(e) || e.poisoned === true,
    (e) => {
      if (!locals) {
        locals = new Map();
        for (const [grp, done] of placed) for (const [i, g] of grp.entries.entries()) locals.set(g, done.local[i]!);
      }
      return locals.get(e);
    },
    (e, el, seg) => {
      chargeSteps(diagnostics.length);
      for (let i = diagnostics.length - 1; i >= 0; i--) {
        const d = diagnostics[i]!;
        if (d.code !== undefined && OLD_HOST_CODES.has(d.code) && ownerOf.get(d) === e) diagnostics.splice(i, 1);
      }
      const before = { walls: ctx.walls, rooms: ctx.rooms, id: ctx.id, defaults: ctx.defaults };
      activeEnv = e.env;
      activeEntry = e;
      stepSite(e.node.span, e.file, e.frame);
      ctx.id = e.id;
      ctx.defaults = e.defaults;
      ctx.walls = walls;
      ctx.rooms = rooms2;
      try {
        standOn(ctx, el, e.node as Parameters<typeof standOn>[2], seg);
      } finally {
        activeEntry = undefined;
        Object.assign(ctx, before);
      }
    },
    (d, e) => {
      activeEntry = e;
      pushDiag(d);
      activeEntry = undefined;
    },
  );
  const bind = doorRuns(walls);
  const resolvedElements = entries
    .filter((e) => !dropped.has(e))
    .flatMap((e) => {
      const el = e.resolved!;
      if (el.kind === "door" && needsDoorRun(el)) el.host = bind(el.host);
      const def = registry.byKind.get(el.kind);
      if (e.node.expectation) {
        const prefixes = expectationsOf(e.node);
        expected ??= [];
        for (const prefix of prefixes) expected.push({ element: el, prefix });
        prefixedElements.set(el, prefixes);
      }
      if (el.kind === "roof_window" && el.roof) {
        if (el.status === "demolish") oldWindow ??= el;
        else standingWindow ??= el;
      }
      if (el.kind === "roof" && el.surfaces) {
        if (el.status !== "new") oldRoofs++;
        if (el.status !== "demolish") standingRoofs++;
      }
      const kids = def?.yieldsElements?.(el) ?? [];
      if (plugins && !plugins.children(def, el, e, kids, poisoned)) return [];
      return kids.length === 0 ? [el] : [el, ...kids];
    });

  plugins?.finish();

  // 3b. The number domain, once every coordinate is final (frames carried, relational rooms
  //     placed): an element whose geometry is non-finite or beyond the modelling range is
  //     reported and DROPPED here, before it can host an opening or reach any consumer.
  //     An opening hosted on a dropped wall goes with it, silently: its host's report is the
  //     one report, and an opening cannot be drawn in a wall that is not there. Every OTHER
  //     diagnostic about a dropped element (its resolve-time errors and warnings) is removed,
  //     so an element out of range is reported exactly once.
  const outside = checkNumberDomain(resolvedElements, registry, diagnostics);
  /** The elements out of range THEMSELVES, before what goes with them is added to `outside`. */
  const rangeDropped = new Set(outside);
  //     An element that read the error value (AF3, `POISON`: an unknown name, a refused type, …)
  //     is dropped the same way, with the same companions, and every diagnostic it raised goes
  //     but the evaluator's own: that report is the root cause, and the rest (a size that is
  //     not positive, a door off its wall) only describe the garbage 0 it was drawn from.
  for (const e of entries) {
    if (!e.resolved || dropped.has(e)) continue;
    // Once a plugin result was refused, a room placed against one that went is known by its mark:
    // the plugin resolves the rooms, whose statements the sweep below cannot read (AF27). One that
    // is out of range as well stays that error's, and takes nothing with it.
    const r = e.resolved;
    if (e.poisoned || (refusedIds.size > 0 && r.kind === "room" && r._errorValue && !outside.has(r))) poisoned.add(r);
  }
  if (outside.size > 0 || poisoned.size > 0 || refusedIds.size > 0) {
    // A dropped wall-deriving statement takes its derived walls with it (its bounds and
    // measures are theirs), and so the openings hosted on them below.
    const widen = (gone: Set<ResolvedElement>): void => {
      if (gone.size === 0) return;
      for (const el of [...gone]) {
        for (const w of yieldedWalls(registry.byKind.get(el.kind), el)) gone.add(w);
      }
      for (const el of resolvedElements) {
        if ((el.kind === "door" || el.kind === "window" || el.kind === "opening") && el.host) {
          const host = hostWallOf(el.host, walls);
          if (host && gone.has(host)) gone.add(el);
        }
      }
    };
    widen(outside);
    widen(poisoned);
    // And every statement that reads what went (AF3): a room placed against it, an opening
    // between it and another, a piece in it, a dimension to it, and what reads those, to the
    // fixpoint. Its reports go too, so nothing left in the plan or its diagnostics names an
    // element the error value took. One step per statement per round, before the round.
    // What names a refused plugin result (`E_PLUGIN_SHAPE`, RM9.311) goes the same way.
    if (poisoned.size > 0 || refusedIds.size > 0) {
      const goneIds = new Set<string>(refusedIds.keys());
      const readsOf = new Map<Entry, readonly string[]>();
      const declaredReads = plugins?.declaredReads(resolvedElements, walls);
      // The wall-deriving statements (`walls from rooms`) of each group, by instance: an opening
      // placed by rooms (`between`, `on <room>.<edge>`) stands in the walls one of them derives.
      const derivers = new Map<string, string[]>();
      for (const e of entries) {
        if (e.resolved === undefined || !registry.byKind.get(e.node.kind)?.yieldsWalls) continue;
        const key = e.resolved._instance ?? "";
        const list = derivers.get(key);
        if (list) list.push(e.resolved.id);
        else derivers.set(key, [e.resolved.id]);
      }
      const readIds = (e: Entry, el: ResolvedElement): readonly string[] => {
        let ids = readsOf.get(e);
        if (ids === undefined) {
          const inst = el._instance;
          const declared = declaredReads?.(e, inst);
          if (declared !== undefined) {
            readsOf.set(e, declared);
            return declared;
          }
          const own = [...(statementIds(e.node, readRow(ELEMENT_EXPRS, e.node)) ?? [])];
          const n = e.node as {
            attach?: { wall?: string };
            wall?: string;
            against?: { wall?: string };
          };
          const listed = e.node.kind === "roof" ? e.node.walls : undefined;
          const listedStart = own.length;
          if (listed) {
            chargeSteps(listed.length * (2 + (inst?.length ?? 0)));
            for (const w of listed) own.push(w.id);
          }
          // `in <room>` on a piece at fixed coordinates only says whose it is: still its room's.
          if (e.node.kind === "furniture" && e.node.room !== undefined) own.push(e.node.room);
          // A wall named by id (an opening's host, `wall <id>`, a piece's back, a roof's ring).
          for (const w of [n.attach?.wall, n.wall, n.against?.wall]) if (typeof w === "string") own.push(w);
          let out = own.map((id) => (inst ? `${inst}.${id}` : id));
          if (refusedIds.size > 0 && plugins) out = plugins.filterReads(e, out, own, listedStart, listed?.length ?? 0);
          const k = e.node.kind;
          const byRooms =
            ((k === "door" || k === "window" || k === "opening") &&
              (("between" in e.node && e.node.between !== undefined) ||
                (n.attach?.wall !== undefined && splitDatum(n.attach.wall) !== undefined))) ||
            (k === "furniture" && e.node.againstEdge !== undefined);
          if (byRooms) pushAll(out, derivers.get(inst ?? "") ?? []);
          const r = el as { _againstWall?: string; _follows?: string };
          if (r._againstWall !== undefined) out.push(r._againstWall);
          if (r._follows !== undefined) out.push(r._follows);
          if (el.kind === "roof" && el._wallRing) {
            chargeSteps(el._wallRing.ids.length);
            pushAll(out, el._wallRing.ids);
          }
          readsOf.set(e, out);
          ids = out;
        }
        return ids;
      };
      /** The groups (by instance) a room went from. */
      const roomGone = new Set<string>();
      if (refusedIds.size > 0)
        for (const r of rooms2) if (r._errorValue && refusedIds.has(r.id)) roomGone.add(r._instance ?? "");
      /** A wall-deriving statement that derived no wall where a room went: it stood on that room
       *  (a clause named it, or the rest no longer tile), so it is the room's follower too. */
      const derivedNothing = (el: ResolvedElement): boolean =>
        roomGone.has(el._instance ?? "") &&
        registry.byKind.get(el.kind)?.yieldsWalls !== undefined &&
        yieldedWalls(registry.byKind.get(el.kind), el).length === 0;
      for (let grew = true; grew; ) {
        grew = false;
        for (const el of poisoned) {
          goneIds.add(el.id);
          if (el.kind === "room") roomGone.add(el._instance ?? "");
        }
        chargeSteps(entries.length);
        for (const e of entries) {
          const el = e.resolved;
          if (el === undefined || dropped.has(e) || poisoned.has(el) || outside.has(el)) continue;
          if (derivedNothing(el) || readIds(e, el).some((id) => goneIds.has(id))) {
            poisoned.add(el);
            grew = true;
          }
        }
        if (grew) widen(poisoned);
      }
    }
    const droppedEntries = new Set<Entry>();
    const poisonedEntries = new Set<Entry>();
    for (const e of entries) {
      if (!e.resolved) continue;
      if (outside.has(e.resolved)) droppedEntries.add(e);
      else if (poisoned.has(e.resolved)) poisonedEntries.add(e);
    }
    let kept = 0;
    const gone: Diagnostic[] = [];
    for (const d of diagnostics) {
      const owner = ownerOf.get(d);
      // A dimension warning explains its statement's range error (a square of a name past the
      // modelling range), so it stays when the statement is dropped for that (SR.27).
      // Only its own statement's: an opening that goes with an out-of-range wall goes silently.
      const explains =
        (d.code === "W_AREA_AS_LENGTH" || d.code === "W_DIMENSION_MISMATCH") &&
        owner?.resolved !== undefined &&
        rangeDropped.has(owner.resolved);
      if (
        owner === undefined ||
        explains ||
        (!droppedEntries.has(owner) && (!poisonedEntries.has(owner) || rootCauses.has(d)))
      ) {
        diagnostics[kept++] = d;
      } else gone.push(d);
    }
    diagnostics.length = kept;
    // A root that went with its statement (RM9.4): what lacks that statement's walls follows from its range error.
    if (gone.length > 0)
      causeToDomain(diagnostics, gone, (r) => {
        const el = ownerOf.get(r)?.resolved;
        return el && domainOf.get(el);
      });
    for (const el of poisoned) outside.add(el);
    const keptWalls = walls.filter((w) => !outside.has(w));
    walls.length = 0;
    for (const w of keptWalls) walls.push(w);
  }
  const elements = outside.size > 0 ? resolvedElements.filter((e) => !outside.has(e)) : resolvedElements;
  if (onFaces) {
    for (const e of elements) {
      const met = e.kind === "room" && onFaces.get(e.id);
      if (met) markOnFaces(e as RRoom, met);
    }
  }

  // 3b'. Where two straight wall ends meet, the face each stops on (`geometry/corners.ts`), and the end
  //     point a free end stops on (`geometry/free-ends.ts`, which reads the exterior walls below too):
  //     as soon as the walls are final, and before anything below measures one (the sheet reads the net areas a
  //     pinned stamp prints), so every reader of a wall's band has the same corner. The range check
  //     above reads square caps, since it decides which walls there are; nothing keeps what it read,
  //     and neither makes a face that would leave the range. The standing walls and the demolished ones are
  //     two sets: neither is part of the other's solid. The standing ones come first, since a demolished end
  //     may meet one as it is drawn. A crossing of the step budget names a wall.
  const siteBeforeCorners = currentStepSite();
  // Only now do we know which roofs meet, including across placed groups. The paper probe
  // measures extents only. Mark even an unavailable geometry reader in both memo keys.
  let uncheckedWindows = false;
  const windowInRoof = (oldRoofs > 1 && oldWindow) || (standingRoofs > 1 && standingWindow);
  if (windowInRoof && !extras.probe) {
    elementSite(windowInRoof);
    const reader = terrainReader(extras.siteReader);
    if (!reader) uncheckedWindows = true;
    else
      reader.checkRoofWindows(elements, walls, (w, message) => {
        activeEntry = entryOf.get(w);
        pushDiag({ severity: "error", code: "E_ROOF_WINDOW_FACE", message, span: w.span });
        activeEntry = undefined;
      });
  }
  // Where an opening hosted by a demolished wall goes on standing (3d): the standing wall that hosts it at its
  // point, or nothing when it goes with its wall or its statement names that wall.
  const standingWalls = walls.filter((w) => w.status !== "demolish");
  const standsOn = (el: RDoor | RWindow | ROpening, host: RWall): WallSegment | undefined => {
    if (el.kind === "opening" && el._derived) return undefined;
    const node = entryOf.get(el)?.node as { attach?: { wall?: string }; wall?: string } | undefined;
    const ref = node?.attach?.wall ?? node?.wall;
    if (ref !== undefined && (ref === host.id || host.id.endsWith(`.${ref}`))) return undefined;
    const { host: seg, onWall } = hostInfoForWalls(standingWalls, el._written ?? el.at, ref);
    return seg && onWall ? seg : undefined;
  };
  // The walls hold their openings only from 3c on, and a junction of three asks whether one reaches it: each
  // where it will stand by then, in the walls that stay and in those that go.
  const cutStanding: CornerOpening[] = [];
  const cutDemolished: CornerOpening[] = [];
  for (const e of elements) {
    if ((e.kind !== "door" && e.kind !== "window" && e.kind !== "opening") || !e.host) continue;
    const own = { at: standingPoint(e), width: e.width };
    const gone = standingWalls.length < walls.length ? hostWallOf(e.host, walls) : undefined;
    if (gone?.status !== "demolish") {
      cutStanding.push(own);
      continue;
    }
    cutDemolished.push(own);
    const seg = standsOn(e, gone);
    if (seg) cutStanding.push({ at: openingOnLine(e.at, seg) ?? e.at, width: e.width });
  }
  for (const demolished of [false, true]) {
    const set = walls.filter((w) => (w.status === "demolish") === demolished);
    if (set.length > 0) elementSite(set[0]!);
    // A wall taken down stood on what is there now, or on what goes with it.
    const below = (extras.wallsBelow ?? []).filter(
      (w) => w.category === "exterior" && !w._derived?.open && (demolished || w.status !== "demolish"),
    );
    const beside = demolished ? walls.filter((w) => w.status !== "demolish") : [];
    const faces = wallEndFaces(set, { below, beside, openings: demolished ? cutDemolished : cutStanding });
    for (const [i, w] of set.entries()) wallEndsOfPoints.set(w.points, faces?.[i] ?? null);
    survey?.check(set);
  }
  enclosures?.verify(walls, elements, diagnostics);
  stepSite(siteBeforeCorners?.span, siteBeforeCorners?.file, siteBeforeCorners?.frame);

  // 3c. Register openings: each hosted door/window stands on its wall's line and voids its solid.
  settleOnLine(elements, (from, to) => {
    const e = entryOf.get(from);
    if (e) entryOf.set(to, e);
  });
  // Where in its wall each frame stands that a `reveal` or a `frame` places, once every floor beside it stands.
  const frames = settleReveals(elements, {
    spans: (el) => entryOf.get(el)?.node as WindowNode | undefined,
    copied: (from, to) => {
      const e = entryOf.get(from);
      if (e) entryOf.set(to, e);
    },
    report: (el, d) => {
      const e = entryOf.get(el);
      diagnostics.push(e ? stampProvenance(d, e.frame, e.file) : d);
    },
    later: (host) => hostWallOf(host, walls)?.status === "demolish",
    roomsGone: refusedIds.size > 0 || outside.size > 0,
  });
  // Before the walls copy their openings' heights: the floor each one measures its own from.
  settleOpeningFloors(
    elements,
    walls,
    storeyHeight,
    (from, to) => {
      const e = entryOf.get(from);
      if (e) entryOf.set(to, e);
    },
    (el, d) => {
      const e = entryOf.get(el);
      diagnostics.push(e ? stampProvenance(d, e.frame, e.file) : d);
    },
    varied,
  );
  registerOpenings(elements, walls);
  for (const publish of afterHosting) publish();
  // 3d. A demolished wall hosts nothing (B3a). An authored door, window or opening the hosting
  //     rule gave a demolished wall is re-hosted, for the analysis only, on a STANDING wall that
  //     hosts it at its point (the same rule over the standing walls: a coincident `status new`
  //     wall takes it); with none there, or when the statement names the demolished wall by id
  //     (`on <id>`, `wall <id>`), it is refused. The drawing keeps the hosting it always had.
  //     Only a plan that marks a wall `demolish` reaches the loop.
  const rehosted = new Map<ResolvedElement, WallSegment>();
  const refitted = new Map<ResolvedElement, Reveal | undefined>();
  if (walls.some((w) => w.status === "demolish")) {
    for (const el of elements) {
      if ((el.kind !== "door" && el.kind !== "window" && el.kind !== "opening") || !el.host) continue;
      if (el.kind === "opening" && el._derived) continue;
      const host = hostWallOf(el.host, walls);
      if (host?.status !== "demolish") continue;
      const entry = entryOf.get(el);
      const seg = standsOn(el, host);
      if (seg) {
        if (entry && seg.arc && el.kind !== "window") {
          doorwayJambs(
            seg,
            el.width,
            {
              ...ctx,
              id: el.id,
              walls: standingWalls,
              sharedStatement: () => true,
              diag: (d) => diagnostics.push(stampProvenance(d, entry.frame, entry.file)),
            },
            entry.node as import("./ast.js").DoorNode | import("./ast.js").OpeningNode,
            el.kind === "door" ? el : undefined,
          );
        }
        rehosted.set(el, seg);
        if (el.kind !== "opening" && frames?.writes(el)) refitted.set(el, frames.refit(el, seg));
        continue;
      }
      const d = demolishedHostDiagnostic(el, host);
      diagnostics.push(entry ? stampProvenance(d, entry.frame, entry.file) : d);
    }
  }

  // 4. Cross-element checks. Drawability and room references read the plan as authored
  //    (a dropped room is still the room a piece of furniture names, so it raises no
  //    second error); the overlap check reads only what was kept.
  // A plan left empty because a loop or condition read the error value (AF3) is that error's.
  // So is one left empty because a plugin result was refused (RM9.311).
  // A written lot line is a drawing (RM9.1047), or its own error where it is refused (step 5b). Which
  // storey's page draws it is not known yet, so `resolveLevelsImpl` settles that for a storey.
  if (!errorValue.skipped && refusedIds.size === 0) {
    const lot = extras.level === undefined && siteBlock(ast)?.boundary !== undefined;
    checkPlanDrawable(resolvedElements, lot || axes !== undefined, diagnostics);
  }
  const siteBeforeOverlaps = currentStepSite();
  const components = checkRoomOverlaps(
    elements,
    diagnostics,
    (extras?.storeyCount ?? 1) > 1 ? extras?.level?.level : undefined,
    ast.grid,
  );
  stepSite(siteBeforeOverlaps?.span, siteBeforeOverlaps?.file, siteBeforeOverlaps?.frame);
  checkFloorOffsetOverlaps(
    elements.filter((e): e is RRoom => e.kind === "room"),
    diagnostics,
    MAX_OVERLAP_PAIRS_LISTED,
  );
  checkFurnitureRooms(resolvedElements, diagnostics, refusedIds);
  extras.keepMeasures?.near?.()?.rooms(diagnostics, resolvedElements, entries);

  // 5. Positioning axes (定位轴线): evaluated before the root group resolved (step 3(ii)),
  //    because they are part of its datum table; what they raised is reported HERE, after
  //    every element's diagnostic, where it always was, and the step site is put back on
  //    the block as this step always left it.
  if (ast.axes) {
    stepSite(ast.axes.span);
    for (const d of axesDiags) diagnostics.push(d);
  }

  // 5b. The lot line. Same shape as the axes above and for the same reasons: a
  //     plan-level datum whose coordinates are expressions, evaluated against the plan's
  //     GLOBAL bindings and snapped like every other authored coordinate. It REFUSES
  //     rather than approximating — a degenerate or self-crossing ring encloses no single
  //     area, so there is no lot to report an area for and no outline to draw — which is
  //     the `room polygon` precedent applied one layer up.
  let siteBoundary: Point[] | undefined;
  // A `site` with no `street` (RM-D144) draws its lot line the same way.
  const siteNode = siteBlock(ast);
  if (siteNode?.boundary) {
    stepSite(siteNode.boundarySpan ?? siteNode.span);
    activeEnv = globalScope.flatten();
    const hits = poisonHits;
    const ring = siteNode.boundary.map((p) => snapPt({ x: evalNum(p.x), y: evalNum(p.y) }));
    const effective = effectiveVertices(ring);
    const span = siteNode.boundarySpan ?? siteNode.span;
    const far = farthest(ring.flatMap((p) => [p.x, p.y]));
    if (poisonHits !== hits) {
      // A vertex read the error value (AF3): no lot line, and no report beyond its own.
    } else if (far !== undefined) {
      diagnostics.push(outOfRange("The site `boundary`", far, span));
    } else if (effective.length < 3) {
      diagnostics.push({
        severity: "error",
        message:
          `The site \`boundary\` is degenerate — ${effective.length} effective vertices after removing ` +
          `duplicate and collinear points (3 are needed to enclose a lot)`,
        code: "E_SITE_BOUNDARY_DEGENERATE",
        ...(span ? { span } : {}),
      });
    } else if (polygonSelfIntersects(effective)) {
      diagnostics.push({
        severity: "error",
        message: "The site `boundary` self-intersects — its edges cross, so it encloses no single lot",
        code: "E_SITE_BOUNDARY_SELF_INTERSECT",
        ...(span ? { span } : {}),
      });
    } else {
      siteBoundary = ring;
    }
  }

  // 5c–d. A survey draws nothing. The playground loads its checks with the site reader.
  const terrain = siteNode?.terrain;
  const reader = terrain && terrainReader(extras.siteReader);
  const { grounds, stepsGrounds } =
    terrain && reader ? reader.readTerrain(terrain, extras, walls, elements, diagnostics) : {};

  // 5e. The surfaces another flight of steps ends on, on the drawn pass, for the height facts (RM9.432).
  const landings = extras.probe ? undefined : lowerLandings(elements, ast.grid);

  // `schedule outdoor`: the sheet fit, the drawing budget, `toScene` and `describe()` each derive the
  // OUTDOOR SCHEDULE from this storey's elements and zones; that work is charged here, before any runs.
  if (ast.outdoorSchedule)
    chargeOutdoorSchedule(elements, zoneFrame.declared.size > 0 ? [...zoneFrame.declared.values()] : undefined);

  // The ground colours of the zones that write a `fill`, before the sheet fit counts their legend rows.
  const fills = zoneFrame.fills.size > 0 ? zoneFills([...zoneFrame.declared.values()], elements) : undefined;

  if (ast.autoDims === "rooms clear") dimensionRooms(elements, walls, diagnostics, extras.level === undefined);
  const fixtureTable = ast.fixtureSchedule ? fixtureSchedule(elements) : undefined;

  // 6. The sheet: resolve `paper` (+ the authored `scale`) into an operative scale
  //    denominator, and report an overflow. Purely arithmetic over the extent already
  //    computed above — no rendering, so `describe()` and `toScene()` both just read it.
  //    A multi-storey plan hands one shared sheet in instead (`extras.sheet`), measured
  //    on the whole BUILDING, so every page is issued at the same scale and the overflow
  //    warning is raised once by the caller rather than once per storey.
  const paper = extras.sheet
    ? extras
    : resolveSheet(
        ast,
        elements,
        walls,
        diagnostics,
        zoneFrame.declared.size > 0 ? [...zoneFrame.declared.values()] : undefined,
        siteBoundary,
        registry,
        axes,
        fixtureTable,
        fills,
      );
  const sheet = paper?.sheet;

  // 7. The drawn sizes the plan's own settings scale: a wall's hatch tile and the heaviest
  //    pen, measured on THIS drawing (it needs the sheet, so it runs last).
  //    A storey of a multi-storey plan leaves the pen to `resolveLevelsImpl`, which reports a
  //    plan-level `lineWeight` once for the building rather than once per page, and its hatch
  //    tiles too: whether its page draws the lot line depends on the other storeys
  //    (`lotLinePages`, `src/lot-line.ts`), so they are measured there, once that is known
  //    (`checkStoreyDrawnSizes`). A geometry probe keeps measuring here, with the lot.
  if (extras.level === undefined || extras.probe)
    checkDrawnSizes(ast, elements, walls, siteBoundary, sheet, registry, diagnostics, extras.level === undefined);

  // A single storey's terrain that no wall stands on (BW15.3), once the storey has resolved: not on a
  // storey that already has an error, which may have dropped or misplaced the walls it would judge,
  // so the warning would be that error's knock-on (as `axesMeasured` does for the sheet). A parse or
  // import error withholds it where the stages meet (`withoutTerrainMissOnError`, `src/terrain-diagnostics.ts`).
  if (grounds && terrain && extras.level === undefined && !diagnostics.some((d) => d.severity === "error")) {
    const misses = reader?.terrainMissesPlan(terrain.span, [grounds]);
    if (misses) diagnostics.push(misses);
  }

  const ir: ResolvedPlan = {
    name: ast.name,
    units: ast.units,
    grid: ast.grid,
    // With a sheet the EFFECTIVE scale is stamped in (auto-fit's choice when the author
    // wrote none), so the title block, the scale bar and describe() all quote the scale
    // the drawing was actually made at.
    scale: sheet ? `1:${fmtDenom(sheet.denom)}` : ast.scale,
    ...(!ast.paper && ast.scaleSpan ? { scaleSpan: ast.scaleSpan } : {}),
    ...(sheet ? { sheet } : {}),
    north: ast.north,
    ...(ast.northSpan ? { northSpan: ast.northSpan } : {}),
    ...(ast.hide ? { hide: ast.hide } : {}),
    // Absent unless declared, so the IR of a plan with no `site` is byte-identical.
    ...(ast.site ? { site: ast.site } : {}),
    ...(ast.siteWithoutStreet ? { siteWithoutStreet: ast.siteWithoutStreet } : {}),
    ...(siteBoundary ? { siteBoundary } : {}),
    autoDims: ast.autoDims,
    ...(axes ? { axes } : {}),
    // Sheet-table opt-ins: presentation flags carried through untouched. Spread so an
    // opted-out plan has no key at all and the IR stays byte-identical to before.
    ...(ast.schedule ? { schedule: ast.schedule } : {}),
    ...(ast.scheduleNet ? { scheduleNet: true } : {}),
    ...(ast.openingSchedule ? { openingSchedule: true } : {}),
    ...(ast.openingScheduleSizes ? { openingScheduleSizes: true } : {}),
    ...(ast.outdoorSchedule ? { outdoorSchedule: true } : {}),
    ...(fixtureTable ? { fixtureTable } : {}),
    ...(ast.legend ? { legend: true } : {}),
    ...(ast.legend && ast.legendAll ? { legendAll: true } : {}),
    ...(ast.notes && ast.notes.length > 0 ? { notes: ast.notes } : {}),
    ...(ast.sheetText ? { sheetText: ast.sheetText } : {}),
    // Declared wing/department grouping — metadata only, absent when the plan
    // declares no `zone`, so an existing IR is byte-identical.
    ...(zoneFrame.declared.size > 0 ? { zones: [...zoneFrame.declared.values()] } : {}),
    ...(fills ? { _zoneFills: fills } : {}),
    // Page identity for a multi-storey plan (absent otherwise → byte-identical IR).
    ...(extras.level ? { level: extras.level.level } : {}),
    ...(extras.level?.name !== undefined ? { levelName: extras.level.name, _levelSpan: extras.level.span } : {}),
    title: ast.title,
    accTitle: ast.accTitle,
    accDescr: ast.accDescr,
    theme: ast.theme,
    themeBase: ast.themeBase,
    themeFrom: ast.themeFrom,
    styles: ast.styles,
    // The vertical datum. All three are ALWAYS present — unlike every optional
    // key above, they are not "absent when undeclared", because a storey always has a
    // height whether or not anyone wrote one down. The byte-identity law is kept a layer
    // out instead: `describe()` reads `_heightsAuthored` and emits nothing when it is
    // false, so an IR field costs no consumer a byte.
    storeyHeight,
    elevation: extras.elevation ?? 0,
    _heightsAuthored: extras.heightsAuthored ?? plansAuthorHeights(ast),
    ...(heightWritten ? { _heightWritten: true as const } : {}),
    // Only on a plan that writes a `slab` or a `clear`, so every other IR is the one it was.
    ...(ceiling ? { _ceiling: ceiling } : {}),
    ...((extras.storeyCount ?? 1) > 1 ? { _storeyCount: extras.storeyCount } : {}),
    _executedWhileSpans: executedWhiles,
    // A `status demolish` wall (B3a) is drawn but stands in no analysis: `elements`/`walls` are
    // the plan after the demolition and `drawn` the plan as drawn. No such wall, no `drawn` key
    // and the very arrays, so the IR is the one it always was.
    ...afterDemolition(elements, walls, rehosted, refitted),
    ...(instances.length > 0 ? { instances } : {}),
  };
  if (askedWritten) noteAsked(ir);
  // A door on a stair landing: is the foot of its stair hard against a wall nobody walks through?
  // The room that door joins is read at that edge (`footRoom`), and the readers that ask have no
  // walls. Asked of the plan AFTER the demolition: a demolished wall stands across nothing, and a
  // doorway re-hosted on a standing wall is cut in that one. Through the storey's one set of
  // barriers (`barriersOf`), which counts what it reads and is shared with every later reader.
  for (const el of ir.elements) {
    if (el.kind !== "door" || !el._foot) continue;
    const wall = wallAtEdge(edgeRoomProbes(el._foot, el._foot.edge), barriersOf(ir));
    if (wall !== null) el._foot.walled = wall;
  }
  if (components && !extras.probe) {
    const union = measureRoomUnions(ir.elements, ir.zones, ir.walls, extras.storeyCount ?? 1, () => components);
    if (union) ir._roomUnions = union;
  }
  if (paper && "stampAreas" in paper && paper.stampAreas) stampAreasOf.set(ir, paper.stampAreas);
  if (paper?.openingTags) openingTagsOfIr.set(ir, paper.openingTags);
  datumTablesOfIr.set(ir, datumTables);
  if (uncheckedWindows) uncheckedRoofWindows.add(ir);
  if (zoneFrame.hints.size) zoneFillHints.set(ir, zoneFrame.hints);
  if (expected) expectedWarnings.set(ir, expected);
  if (rootNames) furnitureNames.set(ir, rootNames);
  scopeTrace()?.finish(ir, [...ir.elements, ...ir.walls], (e) => entryOf.get(e));
  if (grounds) groundOfIr.set(ir, grounds);
  if (stepsGrounds) stepsGroundOfIr.set(ir, stepsGrounds);
  if (landings && landings.size > 0) lowerLandingsOfIr.set(ir, landings);
  if (instanceBodies.size > 0) instanceBodiesOfIr.set(ir, instanceBodies);
  if (placements.size > 0) instancePlacesOfIr.set(ir, placements);
  // Only on a storey the AF3 sweep dropped something from, so every other IR is the one it was.
  if (poisoned.size > 0 || quietIds.length > 0) {
    droppedForErrorValueOfIr.set(ir, [...[...poisoned].map((e) => e.id), ...quietIds]);
  }

  // 8. The storey's keeps (ADR 0033), last: measured against the plan as it resolved, in plan
  //    coordinates, in source order — on a `paper` plan's drawn pass only (R11). A keep reads, it
  //    never writes; a broken hard keep is one `W_KEEP_VIOLATED`, after every other diagnostic of
  //    the storey. A plan with no keep does none of this and spends no step on it.
  const authoredOf = (): ((id: string) => boolean) => {
    let ids: Set<string> | undefined;
    return (id) => {
      if (!ids) {
        chargeSteps(entries.length + 1);
        ids = new Set();
        // Every id the author wrote, an element later dropped (out of range, not carried) included,
        // so a keep naming one is told it was dropped, not that it was never written.
        // One a `place` could not carry, or a plugin's result was refused for (`E_PLUGIN_SHAPE`),
        // has no element in plan coordinates: its id is the statement's, under its instance.
        for (const e of entries) {
          const id = dropped.has(e) ? planId(e) : e.resolved?.id;
          if (e.idAuthored === true && id !== undefined) ids.add(id);
        }
      }
      return ids.has(id);
    };
  };
  const keepState: KeepState = { count: stackedSink.count, limited: stackedSink.limited };
  if (extras.keepAuthored) keepState.authored = authoredOf();
  if (stackedSink.list.length > 0) keepState.stacked = stackedSink.list;
  if (keepSink.list.length > 0 && !extras.probe) {
    const north = ast.north;
    let walls: WallScan | undefined;
    const common = {
      grid: g,
      snap,
      scan: (read: (plan: ResolvedPlan) => WallScan) => (walls ??= read(ir)),
      ...(extras.level ? { level: extras.level.level } : {}),
      ...((extras.storeyCount ?? 1) > 1 && extras.level ? { namingLevel: extras.level.level } : {}),
      diag: (d: Diagnostic, rec: KeepRecord) => {
        chargeSteps(DIAGNOSTIC_STEPS);
        diagnostics.push(stampProvenance(d, rec.frame, rec.file));
      },
    };
    const gone = droppedForErrorValue(ir);
    // The keeps by the frame they are measured in: the plan's own, then each instance's (PS4.8).
    const byFrame = new Map<Frame | undefined, KeepRecord[]>([[undefined, []]]);
    for (const [seq, rec] of keepSink.list.entries()) {
      rec.seq = seq;
      const list = byFrame.get(rec.frame);
      if (list) list.push(rec);
      else byFrame.set(rec.frame, [rec]);
    }
    const measure = extras.keepMeasures?.evaluateKeeps ?? unreadKeeps;
    const results = measure(byFrame.get(undefined)!, {
      ...common,
      ir,
      demolished: (ir.drawn?.walls ?? []).filter((w) => w.status === "demolish"),
      gone,
      authored: keepState.authored ?? authoredOf(),
      placeOf: (instance) => placeOfInstance(instance),
      compass: {
        aliases: north === "up",
        why:
          typeof north === "object"
            ? `the plan's \`north\` is a bearing of ${fmt3(north.deg)} degrees`
            : `the plan's \`north\` is \`${north}\``,
      },
    });
    byFrame.delete(undefined);
    if (byFrame.size > 0) {
      const groupOf = new Map(groups.map((g) => [g.frame, g] as const));
      // Every instance with another inside it, one that drew nothing itself among them.
      const nesting = new Set<Frame>();
      for (const g of groups)
        for (let f = g.frame?.parent; f !== undefined && !nesting.has(f); f = f.parent) nesting.add(f);
      let openings: Map<string, ResolvedElement> | undefined;
      const inPlan = (id: string): ResolvedElement | undefined => {
        if (!openings) {
          chargeSteps(ir.elements.length + 1);
          openings = new Map();
          for (const e of ir.elements)
            if ((e.kind === "door" || e.kind === "window" || e.kind === "opening") && !openings.has(e.id))
              openings.set(e.id, e);
        }
        return openings.get(id);
      };
      let rooms: StoreyRooms | undefined;
      const storey = (read: typeof indexedRooms): StoreyRooms => {
        if (!rooms) {
          chargeSteps(ir.elements.length + 1);
          rooms = read(ir.elements, common.namingLevel);
        }
        return rooms;
      };
      for (const [frame, records] of byFrame) {
        // An instance that drew nothing has no group: its keeps then name nothing that is there.
        const grp = groupOf.get(frame) ?? { frame, entries: [] };
        const { prefix, component } = frame!;
        const own = instanceKeepPlan(grp, groups, placed, dropped, carry, records, nesting.has(frame!), inPlan);
        chargeSteps(gone.length);
        for (const r of measure(records, {
          ...common,
          ir: own,
          demolished: own.demolished,
          gone: gone.flatMap((id) => (id.startsWith(`${prefix}.`) ? [id.slice(prefix.length + 1)] : [])),
          instance: { frame: frame!, storey },
          authored: (id) => own.authored.has(id),
          compass: { aliases: false, why: placedCompassWhy(component) },
        }))
          results.push(r);
      }
      inSourceOrder(results);
    }
    // A single-storey plan's keeps that read the lot (ADR 0038): the plan's, measured here, after
    // its one storey. In a `level` block they were refused at expansion, so none reaches this.
    const all = keepSink.list.some((r) => isSiteKeep(r.node))
      ? inSourceOrder([
          ...results,
          ...evaluateSiteKeeps(
            keepSink.list,
            [{ ir }],
            {
              ...(ast.site ? { street: ast.site.street } : {}),
              north,
              boundaryWritten: ast.site?.boundary !== undefined,
            },
            (d) => {
              chargeSteps(DIAGNOSTIC_STEPS);
              diagnostics.push(d);
            },
            extras.siteReader,
          ),
        ])
      : results;
    for (const r of all) {
      if (r.grade === "hard" && !r.holds) {
        chargeSteps(DIAGNOSTIC_STEPS);
        diagnostics.push(stampProvenance(violationOf(r), r.frame, r.file));
      }
    }
    keepState.results = all;
  }
  if (keepSink.count > 0 || keepState.authored || keepState.stacked) keepStateOfIr.set(ir, keepState);
  closeIdScope();
  return { ir, diagnostics };
}
