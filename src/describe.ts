/**
 * `describe(source)` — a pure, semantic summary of a floor plan.
 *
 * Where {@link import("./index.js").compile} produces *pixels* (an SVG/Scene), this
 * produces *facts*: a small JSON object listing rooms (with computed areas, bounding
 * boxes, and which rooms each is adjacent to), doors (which two spaces they connect),
 * windows (which room they serve), and plan totals. It is the channel a **text-only AI
 * agent** uses to verify what it drew — "did I produce a 2-bedroom plan with a bath
 * reachable by a door?" — without ever rasterizing or "seeing" the image.
 *
 * Pure, synchronous, isomorphic, deterministic. The resolve pipeline and the
 * rectilinear geometry it leans on live in {@link import("./analyze.js")}; this module
 * just shapes the result. All numbers are rounded deterministically so the summary is
 * byte-stable across runs.
 *
 * This module keeps the options, `describeSource`/`describeLevel`/`summarize` and the helpers they
 * share; the public `describe` is `describe-full.ts`'s; the summary's types live in
 * `describe/types.ts`, room adjacency in `describe/adjacency.ts`, the vertical facts in
 * `describe/verticals.ts` and the diff fabric in `describe/fabric.ts`; the per-kind lists (rooms,
 * doors/windows/openings, furniture) are built in `describe/rooms.ts`, `openings.ts`,
 * `furniture.ts`; the caption, which `compile()` writes too, in `describe/caption.ts`. Every public
 * name that moved is re-exported from here. `compile()` does not reach this module (card RM9.285).
 * The symmetry, syntax and stair roof readers each draw on one step meter across storeys.
 *
 * It imports no reader of the clear-height facts (`headroom`, `woflv`), of the `symmetry`, `depends`,
 * `clearances` and `stairs` facts or of the net floor rings: the public `describe()` (`describe-full.ts`) hands them in (the
 * facts' as {@link FactReaders}), and the playground's `describe` chunk, which never asks for any, serves
 * {@link describeWithoutClearHeights} without them, refusing those six facts.
 */

import type {
  ResolvedPlan,
  RColumn,
  RRoom,
  RDoor,
  RWindow,
  ROpening,
  RFurniture,
  RVoid,
  ROutdoor,
  ROutdoorSteps,
  RFence,
  RWallsFromRooms,
  RSection,
  RRoute,
  RRoofWindow,
  RStair,
  DerivedWallRow,
  RWall as RWallFact,
  OpeningPlacement,
} from "./ir.js";
import type { PlanNode, Point } from "./ast.js";
import type { CeilingFacts } from "./datum.js";
import { polygonArea, polygonBounds } from "./geometry/polygon.js";
import {
  buildCaption,
  buildingFloorArea,
  type CaptionAreaBasis,
  captionBasis,
  storeyCaptions,
} from "./describe/caption.js";
import { voidPieces } from "./elements/void.js";
import { storeyNetAreaBands, withNetAreaBudget } from "./analyze/net-area-memo.js";
import { grossInternalArea } from "./analyze/gross-area.js";
import { openShells } from "./analyze/open-shell.js";
import { WALL_STATUSES, type WallStatus } from "./grammar/tokens.js";
import type { Diagnostic } from "./diagnostics.js";
import {
  resolvePlan,
  rectOf,
  pointInRoomBox,
  roomBox,
  accessGraphOf,
  buildDoorAccessGraph,
  storeyGroundOf,
  DEFAULT_TOL,
  type AnalyzeOptions,
  type RoomBox,
} from "./analyze.js";
import { buildingGround, storeyWalkEdges } from "./analyze/building-ground.js";
import { outerFaceBounds, segmentsOfWall, type WallSegment } from "./geometry.js";
import { computeCirculation, walkedFromShafts } from "./analyze/circulation.js";
import { type WalkSolids, walkSolids } from "./analyze/column-parts.js";
import { arrivalAccess, entranceInputs, withMainEntrance } from "./analyze/entrance.js";
import type { symmetryFacts } from "./analyze/symmetry.js";
import { syntaxFacts } from "./analyze/syntax.js";
import type {
  DependsSpent,
  dependsFacts,
  indexStatements,
  onDependsBudget,
  StatementIndex,
} from "./analyze/depends.js";
import type { keepFacts } from "./analyze/keep-facts.js";
import { buildInputGraph } from "./plan-json/input-graph.js";
import { inZone, netRoomTotal, outlineRoomTotal } from "./analyze/room-union.js";
import { measureRoomAreas, outdoorSchedule, roomScheduleFromAreas } from "./sheet-tables.js";
import { outdoorAreaMm2 } from "./elements/outdoor.js";
import { stepsBox } from "./elements/outdoor-steps.js";
import { stepsHeight } from "./steps-height.js";
// The page→compass conversion and the `site` derivation live in ONE module: the site
// layer's lint rule asks the same question of the same windows, and a second place to
// apply the north rotation is a second place to get it wrong.
import { deriveSite, planCenterOfRooms, type SiteFacts, type SiteLotFacts } from "./site.js";
import { isBlockStair, type RVertical, type VerticalKind, verticalsOf } from "./vertical.js";
import { type ArrivingRun, roomOfVertical } from "./vertical-reach.js";
import { keepSummary } from "./keep.js";
import { ceilingOf, datumElevationOf, drawnView, groundOf, keepResultsOf, stepsGroundOf } from "./ir.js";
import { embedmentOf, groundAbove } from "./terrain.js";
import { type D4, fromSpelling, northQuarterTurns } from "./algebra/d4.js";
import type { clearanceFacts } from "./lint/clearance-facts.js";
import { openRunsOf } from "./analyze.js";
import { quantityFacts } from "./analyze/quantities.js";
import type { shaftNeighbours } from "./lint/shaft-neighbours.js";
import type { wallFacts } from "./describe/walls.js";
import type { StairRoofReading, stairStepFacts } from "./lint/stair-step-facts.js";
import type { HeadroomFacts, HeadroomMeasure } from "./analyze/headroom.js";
import type { WoflvFacts } from "./analyze/woflv.js";
import type {
  RoomSummary,
  DoorSummary,
  WindowSummary,
  OpeningSummary,
  WallStatusFacts,
  RetainingWall,
  HeightFacts,
  FurnitureSummary,
  VerticalSummary,
  VoidSummary,
  OutdoorStepsSummary,
  OutdoorSummary,
  FenceSummary,
  RouteSummary,
  RoofWindowSummary,
  SectionSummary,
  InstanceSummary,
  FreedomElement,
  FreedomReport,
  ZoneSummary,
  LevelSummary,
  SceneSummary,
} from "./describe/types.js";
import { type Adjacency, MAX_ADJACENCY_PLAN_STEPS, meteredAdjacency } from "./describe/adjacency.js";
import { noteAnalysisSteps } from "./analysis-steps.js";
import { analysisMeter } from "./describe/analysis-meter.js";
import { roomSummaries } from "./describe/rooms.js";
import { doorSummaries, openingSummaries, windowSummaries } from "./describe/openings.js";
import { copyFurnitureRows, furnitureSummaries } from "./describe/furniture.js";
import { MAX_LINT_PLAN_STEPS, type PlanSteps, type StepStop, storeyAllowance } from "./lint/plan-steps.js";
import { r2, r3 } from "./describe/shared.js";
import { blockStairFacts, buildVerticalReport, shaftArrivalSeeds } from "./describe/verticals.js";
import type { DiffFabric } from "./describe/fabric.js";
import { diffFabricOf } from "./describe/fabric.js";
import { siteBlock } from "./site-block.js";

export type { OutdoorScheduleRow, ScheduleRow } from "./sheet-tables.js";

export type { VerticalKind } from "./vertical.js";
export type { VerticalConnection, VerticalStop } from "./vertical-reach.js";

export type {
  CirculationModel,
  RoomCirculation,
  CirculationRoute,
  BlockedRoom,
  UnmeasuredRoom,
  UnmeasuredReason,
} from "./analyze/circulation.js";

export type { BBox } from "./analyze.js";

export type {
  LayerSymmetry,
  MirrorAxis,
  MirrorRepeat,
  Repeat,
  SymmetryElement,
  SymmetryFacts,
  SymmetryGroup,
  TranslationRepeat,
} from "./analyze/symmetry.js";
export type { SyntaxFacts, SyntaxRoom } from "./analyze/syntax.js";
export type { DependsEntry, DependsFacts, DependsUnknown, DerivedWallDepends } from "./analyze/depends.js";
export type {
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
} from "./lint/clearance-facts.js";
export type {
  DoorQuantity,
  QuantityFacts,
  RoomQuantity,
  WallQuantity,
  WindowQuantity,
} from "./analyze/quantities.js";
export type { StairStepFact, StairStepFlight, StairStepLanding, StairUnderRoofFact } from "./lint/stair-step-facts.js";
export type {
  HeadroomFacts,
  HeadroomLine,
  HeadroomOmitted,
  HeadroomRoom,
  HeadroomUncovered,
} from "./analyze/headroom.js";
export type { WoflvFacts, WoflvRoom, WoflvWithheld } from "./analyze/woflv.js";
export type { ContactFact, RoomEdge } from "./analyze/contacts.js";
export type { KeepFact, KeepRedundancy } from "./analyze/keep-facts.js";

// The access graph and its two node/edge shapes are DECLARED in `analyze.js`, but
// `describe()` is the only public value that surfaces them ({@link SceneSummary.access}),
// so they leave through the same door they arrive by. Without this a consumer could read
// `summary.access.rooms[0].reachable` but never *name* the type of the thing it holds.
export type { AccessEdge, AccessGraph, AccessRoomNode, MainEntranceBasis, MainEntranceFact } from "./analyze.js";

// Likewise for the door kind: it is a grammar token type, but {@link DoorSummary.kind} is
// where a consumer of the facts channel meets it.
export type { DoorKind, WindowKind } from "./grammar/tokens.js";
// And for the wall status (B3a): {@link WallStatusFacts} is where a consumer meets it.
export type { WallStatus } from "./grammar/tokens.js";
// And for the `retaining` marker's side (BW15.4): {@link RetainingWall} is where a consumer meets it.
export type { RetainingSide } from "./grammar/tokens.js";
export type { GroundOmitted } from "./terrain.js";

export type {
  RoomSummary,
  FloorArcSummary,
  DoorSummary,
  WindowSummary,
  OpeningSummary,
  WallStatusFacts,
  RetainingWall,
  HeightFacts,
  WallHeightRow,
  FurnitureSummary,
  ClearFact,
  VerticalSummary,
  StairFlightSummary,
  StairLandingSummary,
  VoidSummary,
  WallFact,
  OutdoorStepsSummary,
  OutdoorSummary,
  FenceSummary,
  RouteSummary,
  RoofWindowSummary,
  SectionSummary,
  VerticalReport,
  InstanceSummary,
  FreedomElement,
  FreedomReport,
  AxisSummary,
  AxesSummary,
  SheetSummary,
  ZoneSummary,
  LevelSummary,
  SceneSummary,
} from "./describe/types.js";
export { roomAdjacency } from "./describe/adjacency.js";
export type { DiffWallFact, DiffHostFact, DiffFabric } from "./describe/fabric.js";

/** Options for `describe()`; the shared analysis options plus an adjacency tolerance. */
export interface DescribeOptions extends AnalyzeOptions {
  /** Report net room figures in captions and qualify outline figures and totals. Default false. */
  captionAreaBasis?: boolean;
  /**
   * How close (in mm) two room edges may be and still count as adjacent, and how
   * close an opening must be to a room edge to count as serving it. Defaults to
   * 200 mm — wide enough to treat rooms separated by a typical partition wall as
   * adjacent, narrow enough to avoid joining clearly separate rooms.
   */
  adjacencyTolMm?: number;
  /**
   * Opt-in derived facts, each computed only when named here: `"symmetry"` adds
   * {@link SceneSummary.symmetry}, `"syntax"` adds {@link SceneSummary.syntax}, `"depends"`
   * adds {@link SceneSummary.depends}, `"clearances"` adds {@link SceneSummary.clearances},
   * `"quantities"` adds {@link SceneSummary.quantities}, `"stairs"` adds {@link SceneSummary.stairs},
   * `"headroom"` adds {@link SceneSummary.headroom}, `"woflv"` adds {@link SceneSummary.woflv},
   * `"walls"` adds {@link SceneSummary.walls}.
   * Absent or empty (the default), the summary is
   * byte-identical to one written before any of them existed.
   */
  facts?: readonly DescribeFact[];
  /**
   * A waste percentage for {@link QuantityFacts.floor_area_with_waste_m2}, read only by the
   * `"quantities"` fact: a parameter the caller passes, never a default. Absent, the figure is
   * absent. A number from 0 to {@link MAX_WASTE_PCT}; anything else throws a `RangeError` (a
   * caller's argument, never plan source).
   */
  wastePct?: number;
  /** With the quantities fact, include the closed net floor rings of each room in mm. */
  netFloorRings?: boolean;
}

/** The largest waste percentage {@link DescribeOptions.wastePct} accepts. */
export const MAX_WASTE_PCT = 100;

/** Every opt-in fact {@link DescribeOptions.facts} can name — `arch describe --facts` reads this list. */
export const DESCRIBE_FACTS = [
  "symmetry",
  "syntax",
  "depends",
  "clearances",
  "quantities",
  "stairs",
  "headroom",
  "woflv",
  "walls",
] as const;

/** One opt-in fact of {@link DESCRIBE_FACTS}. */
export type DescribeFact = (typeof DESCRIBE_FACTS)[number];

/** The opt-in facts whose readers are handed in ({@link FactReaders}): the clear-height two, and those
 *  whose code no default summary runs (card RM9.285). */
const HANDED_IN_FACTS = [
  "symmetry",
  "depends",
  "clearances",
  "stairs",
  "headroom",
  "woflv",
  "walls",
] as const satisfies readonly DescribeFact[];

/** One of {@link HANDED_IN_FACTS}. */
type HandedInFact = (typeof HANDED_IN_FACTS)[number];

/**
 * The readers of the {@link HANDED_IN_FACTS}, handed to the assembly instead of imported by it,
 * so that a build which never asks for one does not carry them (`src/describe-full.ts` hands
 * them to `describe()`; the clear-height overlays import what they draw themselves).
 */
export interface FactReaders {
  /** The CLI will keep only this storey's opt-in analyses. */
  onlyLevel?: number;
  symmetry: typeof symmetryFacts;
  /** The `depends` fact: the plan's statements, each storey's rows, and the keeps on the same budget. */
  depends: {
    index: typeof indexStatements;
    storey: typeof dependsFacts;
    onBudget: typeof onDependsBudget;
    keeps: typeof keepFacts;
  };
  clearances: typeof clearanceFacts;
  /** Each stair's treads and risers (the `stairs` fact). */
  stairSteps: typeof stairStepFacts;
  /** Each storey's neighbouring stops, which {@link stairSteps} reads a climb by. */
  stops: typeof shaftNeighbours;
  /** The one measurement both facts are read from: each storey's rooms, lowest storey first. */
  measure(storeys: readonly ResolvedPlan[]): HeadroomMeasure[][];
  headroom(measured: readonly HeadroomMeasure[][]): HeadroomFacts[];
  woflv(storeys: readonly ResolvedPlan[], measured: readonly HeadroomMeasure[][]): WoflvFacts[];
  /** The clear height over each stair that arrives under the roof of a storey below, by storey, lowest
   *  first ({@link StairRoofReading}). */
  stairs(storeys: readonly ResolvedPlan[], used?: number, onlyIndex?: number): ReadonlyMap<RStair, StairRoofReading>[];
  /** Each wall as drawn (the `walls` fact). */
  walls: typeof wallFacts;
}

/** {@link DescribeOptions} without what {@link describeWithoutClearHeights} cannot read: the
 * {@link HANDED_IN_FACTS} and the net floor rings. */
export interface DescribeWithoutClearHeightsOptions extends Omit<DescribeOptions, "facts" | "netFloorRings"> {
  /** {@link DescribeOptions.facts}, but never one of the {@link HANDED_IN_FACTS}. */
  facts?: readonly Exclude<DescribeFact, HandedInFact>[];
  /** Never asked for here. */
  netFloorRings?: never;
}

/** {@link HeightFacts}' `slab` and clear-height keys, from one storey's resolved facts. */
function ceilingRows(
  c: CeilingFacts,
): Pick<HeightFacts, "slab" | "clear_height" | "clear_height_source" | "clear_height_omitted"> {
  return {
    ...(c.slab !== undefined ? { slab: c.slab } : {}),
    // As resolved: an authored value as written, a derived one already taken at 0.001 mm (`atMicron`).
    ...(c.clearHeight !== undefined ? { clear_height: c.clearHeight } : {}),
    ...(c.source !== undefined ? { clear_height_source: c.source } : {}),
    ...(c.omitted !== undefined ? { clear_height_omitted: c.omitted } : {}),
  };
}

/** {@link DescribeSummary.wall_status}: absent unless a wall on the storey writes `status`. */
function wallStatusFacts(ir: ResolvedPlan): WallStatusFacts | undefined {
  const walls = drawnView(ir).walls;
  if (!walls.some((w) => w.status !== undefined)) return undefined;
  const counts = Object.fromEntries(WALL_STATUSES.map((s) => [s, 0])) as Record<WallStatus, number>;
  const rows = walls.map((w) => {
    const status = w.status ?? "existing";
    counts[status]++;
    return { id: w.id, category: w.category, status };
  });
  return { counts, walls: rows };
}

/**
 * {@link HeightFacts.walls}: every wall as drawn, in source order, with the height it resolved to and,
 * on a plan whose site writes a sound `terrain`, its ground facts (BW15.3, design § 3.3) as the
 * resolver found them: `ground_at` and `ground_max` already rounded, and `embedment`, the highest
 * ground above this storey's floor, `max(0, ground_max − elevation)` from the exact maximum, rounded
 * once. A wall whose route leaves the terrain, that has a curved edge, or that stands inside the
 * building (a room on both faces, `interiorWalls` in `src/terrain.ts`), says why it reports less
 * (`ground_omitted`).
 */
function wallHeightRows(ir: ResolvedPlan, elevation: number): HeightFacts["walls"] {
  const grounds = groundOf(ir);
  return drawnView(ir).walls.map((w) => {
    const g = grounds?.get(w);
    return {
      id: w.id,
      height: w.height,
      ...(g?.at ? { ground_at: g.at } : {}),
      ...(g?.max !== undefined && g.maxExact
        ? { ground_max: g.max, embedment: embedmentOf(g.maxExact, elevation) }
        : {}),
      ...(g?.omitted ? { ground_omitted: g.omitted } : {}),
    };
  });
}

/**
 * {@link SceneSummary.retaining}: each wall of the storey that writes `retaining left|right`, in the
 * order the storey's walls are listed (`drawnView`, as `wall_status` lists them), with the side as
 * written (mirrored with a mirrored `place`). Its own key rather than
 * a key of `heights.walls[]`: that block opens only on a vertical clause, and a marker must not open
 * it, or the summary would gain more than the marker.
 */
function retainingFacts(ir: ResolvedPlan): RetainingWall[] {
  return drawnView(ir).walls.flatMap((w) => (w.retaining !== undefined ? [{ id: w.id, side: w.retaining }] : []));
}

/**
 * The rigid map an instance applies, as ONE canonical value: the D4 element its
 * `(rotate, mirror)` spelling denotes (`src/algebra/d4.ts`). Two spellings of one map —
 * `mirror y` and `rotate 180 mirror x` — describe differently (the summary echoes what was
 * written) and have equal transforms, so compare instances with this, never by spelling.
 */
export function instanceTransform(i: Pick<InstanceSummary, "rotate" | "mirror">): D4 {
  return fromSpelling(i.rotate, i.mirror);
}

export type { RoomPlacement, OpeningPlacement, FurniturePlacement, DerivedWallRow } from "./ir.js";
export type { KeepAt, KeepSkipped, KeepSummary } from "./keep.js";

/** One surface's `steps`, with the footprint they are drawn over and, where the plan states one, their height. */
function stepsSummary(ir: ResolvedPlan, o: ROutdoor, s: ROutdoorSteps): OutdoorStepsSummary {
  const { dir, side, risers, going } = s;
  const b = stepsBox(o)!;
  const bbox = { x: r2(b.x), y: r2(b.y), w: r2(b.w), h: r2(b.h) };
  const plan = { dir, side, risers, treads: risers - 1, going: r2(going), bbox };
  const h = stepsHeight(ir, o, s);
  if (typeof h === "string") return { ...plan, drop_omitted: h };
  const height = { ...plan, drop: r3(h.drop), drop_from: h.from, riser: r3(h.drop / risers) };
  if (h.foot === undefined) return height;
  return { ...height, foot_level: r3(h.foot), ...footOnGround(ir, o, h.foot) };
}

/** The foot of a surface's steps against the ground: the surveyed `terrain`, or the one `ground` level. */
function footOnGround(
  ir: ResolvedPlan,
  o: ROutdoor,
  foot: number,
): Pick<OutdoorStepsSummary, "foot_above_ground" | "ground_omitted"> {
  const site = siteBlock(ir);
  if (site?.terrain) {
    const g = stepsGroundOf(ir)?.get(o);
    if (!g) return {};
    if (!g.maxExact || !g.minExact) return { ground_omitted: "outside-terrain" };
    return { foot_above_ground: { min: 0 - groundAbove(g.maxExact, foot), max: 0 - groundAbove(g.minExact, foot) } };
  }
  if (site?.ground === undefined) return {};
  const above = r3(foot - site.ground);
  return { foot_above_ground: { min: above, max: above } };
}

/**
 * The lot's measured facts, or nothing when the plan declares no `boundary`.
 *
 * Area is the EXACT shoelace of the ring. The bbox is reported too, but it is a framing
 * convenience only — an L-shaped or splayed lot's box is not its lot, and no number here
 * is derived from it.
 */
function lotFacts(ring: readonly Point[] | undefined): Pick<SiteFacts, "lot_area_m2" | "lot_bbox"> {
  if (!ring || ring.length < 3) return {};
  const b = polygonBounds(ring);
  return {
    lot_area_m2: r2(polygonArea(ring) / 1_000_000),
    lot_bbox: { x: b.x, y: b.y, w: b.w, h: b.h },
  };
}

/** `describe().lot` for a `site` with no `street` (RM-D144): the same two facts, or nothing. */
function streetlessLot(ring: readonly Point[] | undefined): { lot?: SiteLotFacts } {
  const { lot_area_m2, lot_bbox } = lotFacts(ring);
  return lot_area_m2 !== undefined && lot_bbox !== undefined ? { lot: { lot_area_m2, lot_bbox } } : {};
}

/** Compass north as page quarter-turns — D4 arithmetic, so it lives in `src/algebra/d4.ts`;
 *  re-exported here, its historical home, where `lint` and the tests import it from. */
export { northQuarterTurns };

/** An all-zero {@link FreedomReport} (the failed-resolution path). */
function emptyFreedom(): FreedomReport {
  return {
    rooms: { total: 0, absolute: 0, relational: 0, strip: 0 },
    openings: { total: 0, attached: 0, absolute: 0 },
    furniture: { total: 0, anchored: 0, againstWall: 0, absolute: 0 },
    elements: [],
  };
}

/**
 * Build the {@link FreedomReport} from the resolved elements. Reads the internal
 * `_placement` marker set during resolve (defaulting to `absolute` for the
 * literal-`at` path). Pure tallying — one `elements` row per placed element in
 * describe's own order (rooms, doors, windows, openings, furniture).
 */
/** The walls family of `freedom` (ADR 0028 §6): derived walls against walls typed as points. */
function wallFreedom(walls: readonly RWallFact[]): {
  total: number;
  derived: number;
  absolute: number;
  relational?: number;
} {
  const derived = walls.filter((w) => w._derived !== undefined).length;
  // An authored wall written `between`/`around` rooms (ADR 0028 §4): `relational`, present
  // only when there is one, so a storey without one reports exactly what it did.
  const relational = walls.filter((w) => w._relation !== undefined).length;
  return {
    total: walls.length,
    derived,
    absolute: walls.length - derived - relational,
    ...(relational > 0 ? { relational } : {}),
  };
}

function buildFreedom(
  rooms: RRoom[],
  doors: RDoor[],
  windows: RWindow[],
  openings: ROpening[],
  furniture: RFurniture[],
): FreedomReport {
  const f = emptyFreedom();
  const elements: FreedomElement[] = f.elements;

  for (const r of rooms) {
    const placement = r._placement ?? "absolute";
    f.rooms.total++;
    f.rooms[placement]++;
    elements.push({ id: r.id, kind: "room", placement, ...inst(r._instance) });
  }

  const opening = (
    id: string,
    kind: "door" | "window" | "opening",
    placement: OpeningPlacement,
    instance: string | undefined,
  ): void => {
    f.openings.total++;
    if (placement === "relational") f.openings.relational = (f.openings.relational ?? 0) + 1;
    else f.openings[placement]++;
    elements.push({ id, kind, placement, ...inst(instance) });
  };
  for (const d of doors) opening(d.id, "door", d._placement ?? "absolute", d._instance);
  for (const w of windows) opening(w.id, "window", w._placement ?? "absolute", w._instance);
  for (const o of openings) opening(o.id, "opening", o._placement ?? "absolute", o._instance);

  for (const fu of furniture) {
    const placement = fu._placement ?? "absolute";
    f.furniture.total++;
    if (placement === "relational") f.furniture.relational = (f.furniture.relational ?? 0) + 1;
    else f.furniture[placement === "against-wall" ? "againstWall" : placement]++;
    elements.push({ id: fu.id, kind: "furniture", placement, ...inst(fu._instance) });
  }

  return f;
}

/** Spreadable instance stamp for a {@link FreedomElement}. */
function inst(instance: string | undefined): { instance?: string } {
  return instance === undefined ? {} : { instance };
}

/** Build the summary from a fully resolved plan. */
/**
 * {@link summarizeStorey} under the storey's own net-area total (U.22, `net-area-memo.ts`): fresh
 * per storey summarised, as each storey `compile()` draws is, so a storey's figures, its drawn
 * schedule and the top level repeating the lowest storey are all decided alike.
 */
function summarize(...args: Parameters<typeof summarizeStorey>): ReturnType<typeof summarizeStorey> {
  return withNetAreaBudget(() => summarizeStorey(...args));
}

/** No door left out of a storey's `access` count (RM9.10). */
const NO_DOORS: ReadonlyMap<string, number> = new Map();

function summarizeStorey(
  ir: ResolvedPlan,
  tol: number,
  /** The runs a shaft-reached storey is walked from — see `computeCirculation`. */
  arrivals: readonly ArrivingRun[] = [],
  /** A shaft arrives on this storey from below: it names no main entrance (PS0.10/PS0.3). */
  upperStorey = false,
  /** The rooms a shaft delivers a person into on a storey with no door from the ground, those of
   *  `VerticalReach.arrivalRooms` an arriving shaft stops in (`arrivalSeedRooms`,
   *  `src/describe/verticals.ts`): where `access` counts that storey's rooms from (PS0.3). */
  arrivalRooms: readonly string[] = [],
  /** The storey's doors over a lower storey's footprint that are no way in (RM9.10,
   *  `buildingGround().notWayIn`): `access` counts no room from them. */
  notWayIn: ReadonlyMap<string, number> = NO_DOORS,
  basis?: CaptionAreaBasis,
  /** Each storey's adjacency once measured, so the top level, which repeats the lowest storey,
   *  reuses its lists and its steps are counted once. */
  adjacencies?: { byStorey: Map<ResolvedPlan, Adjacency>; plan?: { left: number } },
  /** Each storey's furniture rows once measured, for the same reason: their `clear` zones draw on a total. */
  pieces?: { byStorey: Map<ResolvedPlan, FurnitureSummary[]>; plan?: PlanSteps },
  /** Each storey's walk obstacles once read, for the same reason: the columns draw on a total of their own. */
  walks?: { byStorey: Map<ResolvedPlan, WalkSolids & { omitted?: StepStop }>; plan?: PlanSteps },
): Omit<SceneSummary, "ok" | "diagnostics"> {
  const roomEls = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const doorEls = ir.elements.filter((e): e is RDoor => e.kind === "door");
  const windowEls = ir.elements.filter((e): e is RWindow => e.kind === "window");
  const openingEls = ir.elements.filter((e): e is ROpening => e.kind === "opening");
  const furnEls = ir.elements.filter((e): e is RFurniture => e.kind === "furniture");
  const verticalEls: RVertical[] = verticalsOf(ir);
  // The walls `walls from rooms` derived, and the authored walls written `between`/`around`
  // rooms (ADR 0028 §4), as facts (§6), in source order, copied so the IR is never shared. A
  // `walls from rooms … status demolish` statement's walls are gone like an authored demolished
  // wall (B3a): they are listed under `wall_status` only.
  const derivedRows: DerivedWallRow[] = ir.elements.flatMap((e): DerivedWallRow[] => {
    if (e.kind === "walls")
      return (e as RWallsFromRooms).status === "demolish"
        ? []
        : (e as RWallsFromRooms)._derivedRows.map((r) => structuredClone(r));
    if (e.kind !== "wall" || !(e as RWallFact)._relation || (e as RWallFact).points.length === 0) return [];
    const rel = (e as RWallFact)._relation!;
    return "between" in rel
      ? [{ from: "between", name: e.id, between: [...rel.between] }]
      : [{ from: "around", name: e.id, around: [...rel.around] }];
  });
  const voidEls = ir.elements.filter((e): e is RVoid => e.kind === "void");
  const outdoorEls = ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor");
  const fenceEls = ir.elements.filter((e): e is RFence => e.kind === "fence");

  const roomRects = new Map<string, RoomBox>(roomEls.map((r) => [r.id, roomBox(r)]));

  // Under a step meter of its own: past it, the rooms it did not reach have no list.
  let adjacency = adjacencies?.byStorey.get(ir);
  if (!adjacency) {
    adjacency = meteredAdjacency(roomEls, roomRects, tol, adjacencies?.plan);
    adjacencies?.byStorey.set(ir, adjacency);
    noteAnalysisSteps(adjacency.steps);
  }
  // The storey's wall bands, once: every room's net area reads them.
  const bands = storeyNetAreaBands(ir.walls);

  const rooms: RoomSummary[] = roomSummaries(roomEls, roomRects, adjacency, bands);

  // Which rooms' perimeters does this opening sit on? (≤2 for a door, 1 for a window.)
  // Shared with the lint connectivity rules — see analyze.ts.
  // The vertical datum's gate. ONE boolean decides whether any height key appears
  // anywhere in this summary — every `...(heights ? …)` below reads this and nothing else,
  // so there is no second rule to disagree with the first. It is whole-PLAN (see
  // `ResolvedPlan._heightsAuthored`), which is why a building whose upper floor alone
  // declares a height reports heights on every page.
  const heights = ir._heightsAuthored;
  // The storey's `slab` and clear height (MF-D1, RM-D17) open the `heights` block too, and nothing
  // else: the openings' `head`/`sill`, lint, Plan JSON and the quantities keep reading
  // `_heightsAuthored` alone (RM6.1 review rulings).
  const ceiling = ceilingOf(ir);
  // The plan's `datum level <n>` and its site's `ground <mm>` (BW11) open it too: the storey's
  // elevation from the datum (absent = from the lowest storey, as always), and the one constant ground
  // level. Nothing else reads them but the height of outside `steps` (`stepsHeight`), here and in lint.
  const datumElevation = datumElevationOf(ir);
  const ground = siteBlock(ir)?.ground;
  // The site's `datum <mm> "<system>"` (BW15.1) opens it the same way: a label, reported as written
  // and added to nothing (a storey's absolute level is the consumer's `datum_absolute + elevation`).
  const siteDatum = siteBlock(ir)?.datum;
  // The site's `terrain` (BW15.3) opens it too: each wall's row then carries its ground facts, which
  // the resolver found (`groundOf`); here they are only printed, the embedment measured from this
  // storey's elevation by one exact subtraction.
  const terrain = siteBlock(ir)?.terrain;
  const heightsBlock =
    heights ||
    ceiling !== undefined ||
    datumElevation !== undefined ||
    ground !== undefined ||
    siteDatum !== undefined ||
    terrain !== undefined;
  // The walls' remodel status (B3a): a per-storey block, absent unless a wall here writes one.
  const wallStatus = wallStatusFacts(ir);
  // `wall … retaining left|right` (BW15.4), echoed as written: an annotation no other fact reads.
  const retaining = retainingFacts(ir);

  const doors: DoorSummary[] = doorSummaries(doorEls, roomRects, tol, heights, datumElevation ?? ir.elevation);

  // Plan centre (bounding-box midpoint of the union of room rectangles). Its ONLY reader
  // is `windowFacingPage`, and only as the stated tie-break for when the outward-face
  // probe cannot decide — it is NOT a datum for anything else: a courtyard plan's midpoint
  // lies in the courtyard, i.e. outside the building. Cheap and deterministic to compute
  // up front.
  const planCenter: Point = planCenterOfRooms(roomRects);

  // The plan's declared `north`, as clockwise quarter-turns off the page top. Zero for
  // the default `north up`, in which case the compass answer IS the page answer and no
  // `facingPage` key is emitted — so a plan that declares no `north` is byte-identical.
  const northTurns = northQuarterTurns(ir.north);

  // The storey's wall segments, built only when a window stands on an arc edge, the one case
  // `arcWindowRoom` reads them in.
  let segsMemo: WallSegment[] | null = null;
  const segs = (): WallSegment[] => {
    if (segsMemo === null) segsMemo = ir.walls.flatMap((x) => segmentsOfWall(x));
    return segsMemo;
  };
  const windows: WindowSummary[] = windowSummaries(windowEls, roomRects, tol, heights, planCenter, northTurns, segs);

  const openings: OpeningSummary[] = openingSummaries(openingEls, roomRects, tol, heights);

  const columnEls = ir.elements.filter((e): e is RColumn => e.kind === "column");
  const measured = pieces?.byStorey.get(ir);
  const furniture: FurnitureSummary[] = measured
    ? copyFurnitureRows(measured)
    : furnitureSummaries(furnEls, ir.walls, doorEls, columnEls, pieces?.plan);
  pieces?.byStorey.set(ir, furniture);

  const verticals: VerticalSummary[] = verticalEls.map((v) => ({
    id: v.id,
    kind: v.kind as VerticalKind,
    ...(v.kind === "elevator" ? {} : { dir: v.dir }),
    room: roomOfVertical(v, roomEls),
    bbox: rectOf(v),
    ...(v.kind === "stair" ? { flight_width: v.width, ...(v.rail ? { rail: [...v.rail] } : {}) } : {}),
    ...(isBlockStair(v) ? blockStairFacts(v) : {}),
  }));

  // A void's owning room is the room whose FLOOR holds the opening's CENTRE — through the
  // poly-aware `pointInRoomBox`, never the bounding box. The box is the wrong datum for a
  // concave room (its notch is inside the box and outside the floor).
  // A `polygon` void belongs to the room that holds most of it: each grid cell of its ring
  // votes its area for the room whose floor holds the cell's centre, and the largest total wins
  // (the first room written on a tie). The cells are a set the frame carries onto itself, so the
  // answer is the same however the void is placed, which a single probe point chosen in page
  // order (`polygonLabelPoint`'s scan, or "the largest piece") is not.
  const ownerOfRing = (v: RVoid): RRoom | undefined => {
    const votes = new Map<string, number>();
    for (const p of voidPieces(v)) {
      const c = { x: p.at.x + p.size.w / 2, y: p.at.y + p.size.h / 2 };
      const r = roomEls.find((room) => pointInRoomBox(c, roomRects.get(room.id)!));
      if (r) votes.set(r.id, (votes.get(r.id) ?? 0) + p.size.w * p.size.h);
    }
    let best: RRoom | undefined;
    for (const r of roomEls) if ((votes.get(r.id) ?? 0) > (best ? votes.get(best.id)! : 0)) best = r;
    return best;
  };
  const voids: VoidSummary[] = voidEls.map((v) => {
    const centre = { x: v.at.x + v.size.w / 2, y: v.at.y + v.size.h / 2 };
    const owner = v.parts ? ownerOfRing(v) : roomEls.find((r) => pointInRoomBox(centre, roomRects.get(r.id)!));
    return {
      id: v.id,
      at: { ...v.at },
      size: { ...v.size },
      room: owner ? owner.id : null,
      ...(v.poly ? { polygon: v.poly.map((p) => ({ ...p })), area_m2: r2(polygonArea(v.poly) / 1_000_000) } : {}),
      ...(v.rail ? { rail: [...v.rail] } : v.railEdges ? { rail: [...v.railEdges] } : {}),
    };
  });

  // Ground surfaces. The area is the EXACT shoelace for a ring and w x h for a
  // rectangle — never the bounding box, which for a garden edge would be wildly wrong and
  // is exactly the derived-position defect class the project closed six instances of.
  const outdoor: OutdoorSummary[] = outdoorEls.map((o) => ({
    id: o.id,
    kind: o.surface,
    ...(o.label !== undefined ? { label: o.label } : {}),
    area_m2: r2(outdoorAreaMm2(o) / 1_000_000),
    bbox: { x: o.at.x, y: o.at.y, w: o.size.w, h: o.size.h },
    // Present on a balcony and absent on every other kind, INCLUDING when the list is
    // empty: `rail: []` on a balcony means "no railing", which is a different fact from
    // "railings do not apply to this thing".
    ...(o.rail ? { rail: [...o.rail] } : {}),
    ...(o.steps ? { steps: stepsSummary(ir, o, o.steps) } : {}),
  }));

  const fences: FenceSummary[] = fenceEls.map((f) => {
    let len = 0;
    for (let i = 0; i + 1 < f.points.length; i++) {
      len += Math.hypot(f.points[i + 1]!.x - f.points[i]!.x, f.points[i + 1]!.y - f.points[i]!.y);
    }
    if (f.closed && f.points.length > 2) {
      const a = f.points[f.points.length - 1]!;
      const b = f.points[0]!;
      len += Math.hypot(b.x - a.x, b.y - a.y);
    }
    return { id: f.id, style: f.style, length_mm: r2(len), closed: f.closed };
  });

  // The routes (RM9.79), every one whether or not the plan shows its kind: `show` is a drawing
  // switch, so it never reaches the summary. The length is summed along the polyline as written.
  const routes: RouteSummary[] = ir.elements.flatMap((e): RouteSummary[] => {
    if (e.kind !== "route") return [];
    const r = e as RRoute;
    let len = 0;
    for (let i = 0; i + 1 < r.points.length; i++) {
      len += Math.hypot(r.points[i + 1]!.x - r.points[i]!.x, r.points[i + 1]!.y - r.points[i]!.y);
    }
    return [
      {
        id: r.id,
        kind: r.routeKind,
        ...(r.label !== undefined ? { label: r.label } : {}),
        points: r.points.map((p) => ({ x: p.x, y: p.y })),
        length_mm: r2(len),
      },
    ];
  });

  // The roof windows (RM9.146): each one that found its face; a refused one has no footprint.
  const roofWindows: RoofWindowSummary[] = ir.elements.flatMap((e): RoofWindowSummary[] => {
    if (e.kind !== "roof_window") return [];
    const r = e as RRoofWindow;
    if (r.footprint.length === 0) return [];
    return [
      {
        id: r.id,
        roof: r.roof,
        at: { x: r.at.x, y: r.at.y },
        width: r.width,
        length: r.length,
        ...(heights ? { sill: r2(r.sill), head: r2(r.head) } : {}),
        ...(r.status !== undefined ? { status: r.status } : {}),
      },
    ];
  });

  // The section marks (RM6.1), as written: a resolved plan holds only marks that resolved clean,
  // since a refused one (`E_SECTION_AXIS`, `E_SECTION_LOOK`) stops the summary.
  const sections: SectionSummary[] = ir.elements.flatMap((e): SectionSummary[] => {
    if (e.kind !== "section") return [];
    const s = e as RSection;
    if (!s.toward) return [];
    const { from, to, toward } = s;
    return [
      { id: s.name, from: { x: from.x, y: from.y }, to: { x: to.x, y: to.y }, look: s.look, toward: { ...toward } },
    ];
  });

  // The main entrance (PS0.10) rides on the access graph, appended, only on a storey with more
  // than one entrance. Circulation keeps measuring each room from its nearest entrance.
  //
  // Where a person ARRIVES: each room's depth, reachability and bottleneck are counted
  // from the ways they arrive by, while `entrances` and `edges` stay the storey's doors. A door
  // onto a balcony is no arrival for a room a door from the ground reaches (`arrivalWays`, U.1),
  // and on a storey a shaft reaches and no door from the ground does, the rooms the shafts land
  // in are where a person arrives (PS0.3: `reachable` is then the answer `W_ROOM_UNREACHABLE`
  // reads). A plan with neither has the graph it always had, byte for byte.
  const inputs = entranceInputs(ir, roomRects, upperStorey, notWayIn);
  const doorGraph = buildDoorAccessGraph(
    roomEls,
    doorEls,
    tol,
    undefined,
    openingEls,
    openRunsOf(ir, tol),
    storeyGroundOf(ir),
  );
  const arrivalGraph = arrivalAccess(doorGraph, inputs);
  // `access` walks across a roof deck it does not start from, so there the deck's doors stay (RM9.532): it
  // drops the balcony doors the walk drops, and no other.
  const dropped = new Set(doorGraph.entrances.filter((id) => !notWayIn.has(id)));
  for (const id of arrivalGraph.entrances) dropped.delete(id);
  const throughEdges =
    arrivalGraph === doorGraph ? doorGraph.edges : doorGraph.edges.filter((e) => !dropped.has(e.doorId));
  const seeds = shaftArrivalSeeds(arrivalRooms, arrivals, roomEls);
  const counted =
    seeds.length > 0
      ? accessGraphOf(
          roomEls.map((r) => r.id),
          // Walked through, not from: one node per balcony (RM1.3b, `storeyWalkEdges`).
          [...storeyWalkEdges(throughEdges, ir, false)],
          seeds,
        ).rooms
      : notWayIn.size > 0
        ? accessGraphOf(
            roomEls.map((r) => r.id),
            // A door over a storey below is no start, and a roof deck is walked across (RM9.532).
            [...storeyWalkEdges(throughEdges, ir, true, notWayIn)],
          ).rooms
        : arrivalGraph.rooms;
  const access = withMainEntrance(counted === doorGraph.rooms ? doorGraph : { ...doorGraph, rooms: counted }, inputs);
  // The columns stand in the way of a walk as furniture does (RM9.469), read once per storey.
  const known = walks?.byStorey.get(ir);
  const allowance = known ? undefined : storeyAllowance(walks?.plan);
  const walk =
    known ??
    walkSolids(furnEls, columnEls, { rooms: roomEls, walls: ir.walls, doors: doorEls, openings: openingEls }, (n) =>
      allowance!.take(n),
    );
  const unread = known ? known.omitted : walk.short ? allowance!.stop : undefined;
  walks?.byStorey.set(ir, { ...walk, omitted: unread });
  const walked = computeCirculation(
    roomEls,
    ir.walls,
    doorEls,
    openingEls,
    walk.solids,
    // `arrivals` are this storey's own: given only where no door from the ground is (PS0.3).
    walkedFromShafts(arrivalGraph, arrivals, roomEls, ir),
    tol,
    undefined,
    verticalEls,
    voidEls.flatMap(voidPieces),
    arrivals,
  );
  const circulation = walked && unread ? { ...walked, columns_omitted: unread } : walked;

  // Drawing extent: union of wall points and sized-element rectangles.
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  const ext = (x: number, y: number): void => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };
  for (const w of ir.walls) for (const p of w.points) ext(p.x, p.y);
  for (const rect of roomRects.values()) {
    ext(rect.x, rect.y);
    ext(rect.x + rect.w, rect.y + rect.h);
  }
  const bbox = minX === Infinity ? { w: 0, h: 0 } : { w: maxX - minX, h: maxY - minY };
  // The drawing already knows where each pair of straight wall ends meets.
  // Read those faces without changing the sheet's square-cap fit calculation.
  const ob = outerFaceBounds(ir.walls, [...roomRects.values()], "drawn");
  const bbox_outer = Number.isFinite(ob.minX) ? { w: ob.maxX - ob.minX, h: ob.maxY - ob.minY } : { w: 0, h: 0 };

  const union = ir._roomUnions;
  const netFloor = netRoomTotal(rooms, (r) => r.net_area_m2, union?.all);
  const floorArea = outlineRoomTotal(rooms, (r) => r.area_m2, union?.all);
  const gia = grossInternalArea(ir.walls);
  // Past its counted cap this says nothing: the figure stands, and no list is guessed at.
  const shells = gia.ok
    ? openShells({
        walls: ir.walls,
        segs: segs(),
        rooms: roomEls,
        rects: roomRects,
      })
    : null;
  const leavesOut = shells && !("refused" in shells) ? shells.rooms.map((r) => r.id) : [];
  const totals = {
    rooms: rooms.length,
    doors: doors.length,
    windows: windows.length,
    floor_area_m2: floorArea,
    // The shell's enclosure, beside the centreline sum: every resolving summary carries exactly
    // one of the two keys.
    ...(gia.ok ? { gross_internal_area_m2: r2(gia.mm2 / 1_000_000) } : { gross_internal_area_omitted: gia.reason }),
    ...(leavesOut.length > 0 ? { gross_internal_area_leaves_out: leavesOut } : {}),
    // Never a sum over a subset: one omitted room omits the total.
    ...(netFloor !== undefined ? { net_floor_area_m2: netFloor } : {}),
    // Outdoor area keeps the sum of the rounded surface rows. Spread, so a plan with no ground has no key at all.
    ...(outdoor.length > 0 ? { outdoor_area_m2: r2(outdoor.reduce((s, o) => s + o.area_m2, 0)) } : {}),
  };

  // Declared zones. Membership ROLLS UP through nesting (`west` contains everything in
  // `west.galleries`). Each zone measures the union on the same basis as the storey.
  const areaOf = new Map<string, number>(rooms.map((r) => [r.id, r.area_m2]));
  const zones: ZoneSummary[] | undefined =
    ir.zones && ir.zones.length > 0
      ? ir.zones.map((z) => {
          const members = roomEls.filter((r) => inZone(r._zone, z.path));
          return {
            id: z.id,
            ...(z.label !== undefined ? { label: z.label } : {}),
            path: z.path,
            ...(ir.level !== undefined ? { level: ir.level } : {}),
            rooms: members.map((r) => r.id),
            room_count: members.length,
            floor_area_m2: outlineRoomTotal(members, (r) => areaOf.get(r.id) ?? 0, union?.zones.get(z.path)),
          };
        })
      : undefined;

  return {
    plan: ir.name,
    caption: buildCaption({ plan: ir.name, rooms, totals, entrances: access.entrances }, basis),
    ...(ir.accTitle !== undefined ? { accTitle: ir.accTitle } : {}),
    ...(ir.accDescr !== undefined ? { accDescr: ir.accDescr } : {}),
    units: ir.units,
    ...(ir.scale !== undefined ? { scale: ir.scale } : {}),
    // Append-only: present only for a plan that declares `paper`, so every existing
    // summary is unchanged. Read straight off the IR — `resolve()` already picked the
    // operative scale, so describe() and the drawing can never disagree.
    ...(ir.sheet
      ? {
          sheet: {
            paper: ir.sheet.size,
            orientation: ir.sheet.orientation,
            scale_denominator: ir.sheet.denom,
            scale_auto: ir.sheet.auto,
            fits: ir.sheet.fits,
            // Conditional, so a sheet whose whole drawing fits describes byte-identically
            // to every payload before this key existed. See `SheetSummary.drawing_fits`.
            ...(ir.sheet.drawingFits ? {} : { drawing_fits: false as const }),
          },
        }
      : {}),
    bbox,
    bbox_outer,
    ...(ir.axes && ir.axes.length > 0
      ? {
          axes: {
            x: ir.axes.filter((a) => a.axis === "x").map((a) => ({ pos: a.pos, label: a.label })),
            y: ir.axes.filter((a) => a.axis === "y").map((a) => ({ pos: a.pos, label: a.label })),
          },
        }
      : {}),
    // Append-only: present only for a plan that declares `site`, so every existing summary
    // is unchanged. Five names, derived in closed form (`src/site.ts`) — nothing measured.
    // The two LOT facts are appended to the five direction names rather than
    // living beside them, because they come from a different half of the block: the
    // directions are a closed-form table lookup on two words, the lot is measured
    // geometry. Both absent unless the plan declares a `boundary`, so the `site` law — a
    // `site` with only `street`/`hemisphere` describes exactly as before — still holds.
    // A `site` with no `street` (RM-D144) has no `site` here, whose names it cannot give: only
    // its lot, under `lot`, when it writes a `boundary`.
    ...(ir.site ? { site: { ...deriveSite(ir.site), ...lotFacts(ir.siteBoundary) } } : {}),
    ...(ir.siteWithoutStreet ? streetlessLot(ir.siteBoundary) : {}),
    // Append-only: present only for a plan that `place`s a component, so every existing
    // summary is unchanged. Copied straight off the IR — the frames the resolver actually
    // applied, never re-derived from the elements.
    ...(ir.instances ? { instances: ir.instances.map((i) => ({ ...i })) } : {}),
    rooms,
    doors,
    windows,
    openings,
    furniture,
    ...(verticals.length > 0 ? { verticals } : {}),
    ...(voids.length > 0 ? { voids } : {}),
    ...(outdoor.length > 0 ? { outdoor } : {}),
    ...(fences.length > 0 ? { fences } : {}),
    // Append-only: present only on a storey that writes a `route` (RM9.79), shown or not.
    ...(routes.length > 0 ? { routes } : {}),
    // Append-only: present only on a storey that draws a `roof_window` (RM9.146).
    ...(roofWindows.length > 0 ? { roof_windows: roofWindows } : {}),
    // Append-only: present only on a storey that `walls from rooms` derived walls for.
    ...(derivedRows.length > 0 ? { derived_walls: derivedRows } : {}),
    // Append-only: present only on a plan that marks a section. Whole-plan: `summarizeResolved`
    // keeps it off the `levels[]` entries.
    ...(sections.length > 0 ? { sections } : {}),
    // The vertical datum, under the one gate. `walls` is present even when empty,
    // unlike the lists above: an empty `voids` means "this storey has no holes in it", but
    // an empty `walls` here would be indistinguishable from "heights are not reported",
    // and the block's presence is already the answer to that question.
    ...(heightsBlock
      ? {
          heights: {
            storey_height: ir.storeyHeight,
            elevation: datumElevation ?? ir.elevation,
            // Only when the site writes a `datum` (BW15.1), right after the elevation it labels.
            ...(siteDatum !== undefined ? { datum_absolute: siteDatum.mm, datum_system: siteDatum.system } : {}),
            // Only when the site writes a `ground` (BW11).
            ...(ground !== undefined ? { ground } : {}),
            // Only when the plan writes a `slab` or a `clear` (MF-D1, RM-D17).
            ...(ceiling ? ceilingRows(ceiling) : {}),
            // Every wall as drawn: a demolished wall (B3a) still has a height.
            walls: wallHeightRows(ir, datumElevation ?? ir.elevation),
          },
        }
      : {}),
    ...(wallStatus ? { wall_status: wallStatus } : {}),
    ...(retaining.length > 0 ? { retaining } : {}),
    access,
    circulation,
    totals,
    input_graph: buildInputGraph(roomEls, doorEls, openingEls, tol, access),
    freedom: {
      ...buildFreedom(roomEls, doorEls, windowEls, openingEls, furnEls),
      ...(derivedRows.length > 0 ? { walls: wallFreedom(ir.walls) } : {}),
    },
    // The drawn schedule, from the same pure derivation the renderer uses, measured under the
    // same per-storey net-area total in the same room order (U.22) — so the table in the SVG
    // and this JSON never disagree, a figure omitted past the total included. Opt-in only.
    // `ir.zones` is passed for exactly the same reason: the rows here must be the rows drawn,
    // grouping included.
    ...(ir.schedule === "rooms"
      ? { schedule: roomScheduleFromAreas(roomEls, ir.zones, measureRoomAreas(roomEls, ir.walls), union).rows }
      : {}),
    // `schedule outdoor`: the OUTDOOR SCHEDULE's rows as drawn, from the same derivation, zone order
    // included. Opt-in only, and never in `schedule`, which stays the room schedule's.
    ...(ir.outdoorSchedule ? { schedule_outdoor: outdoorSchedule(ir.elements, ir.zones).rows } : {}),
    ...(zones ? { zones } : {}),
  };
}

/**
 * @internal The body of `describe()` (`src/describe-full.ts`) and of
 * {@link describeWithoutClearHeights}: they differ only in the readers handed in.
 */
export function describeSource(
  source: string,
  opts: DescribeOptions,
  readers?: FactReaders,
  quantities?: typeof quantityFacts,
): SceneSummary {
  const w = opts.wastePct;
  if (w !== undefined && !(Number.isFinite(w) && w >= 0 && w <= MAX_WASTE_PCT))
    throw new RangeError(`describe: wastePct must be a number from 0 to ${MAX_WASTE_PCT}, got ${String(w)}`);
  return describeWithAutoIds(source, opts, readers, quantities).summary;
}

/**
 * `describe()` without the readers of the {@link HANDED_IN_FACTS} and of the net floor rings: every other option, and every summary that asks for none of them, is `describe()`'s. The playground's `describe` chunk serves it as its
 * `describe` (`src/describe-path.ts`), so that chunk does not carry the readers. Not part of the
 * package surface. The option type refuses them; asked for one anyway, it throws a
 * `RangeError` naming it, as `describe()` does for a bad `wastePct`: a caller's argument, never plan
 * source, and never a summary that leaves the fact out without a word.
 *
 * @internal
 */
export function describeWithoutClearHeights(
  source: string,
  opts: DescribeWithoutClearHeightsOptions = {},
): SceneSummary {
  const asked: readonly DescribeFact[] = opts.facts ?? [];
  const missing = HANDED_IN_FACTS.find((f) => asked.includes(f));
  if (missing) throw new RangeError(`describe: this build has no reader of the "${missing}" fact`);
  if (opts.netFloorRings) throw new RangeError("describe: this build has no reader of netFloorRings");
  return describeSource(source, opts);
}

/** @internal The rooms of one storey whose id was assigned, not written. */
export function autoRoomIdsOf(ir: ReturnType<typeof resolvePlan>["ir"]): Set<string> {
  const ids = new Set<string>();
  for (const e of ir?.elements ?? []) if (e.kind === "room" && (e as RRoom)._idAuthored !== true) ids.add(e.id);
  return ids;
}

/**
 * @internal `describe()`, plus the ids of the summary's top-level `rooms[]` whose id was
 * an assigned positional auto-id (`room_<n>`) rather than author-declared — read from the
 * SAME resolve, so `diffPlans` needs no second resolve and no guess from the id's spelling.
 * Not public API: `describe()`'s own output is exactly what it was (the flag never reaches
 * a `RoomSummary`), and the set is a side channel for the diff alone.
 *
 * Without `readers` the summary has none of the {@link HANDED_IN_FACTS}, asked for or not:
 * `diffPlans` reads none of them.
 */
export function describeWithAutoIds(
  source: string,
  opts: DescribeOptions = {},
  readers?: FactReaders,
  quantities = quantityFacts,
): {
  summary: SceneSummary;
  autoRoomIds: ReadonlySet<string>;
  fabric: DiffFabric;
  /** The resolve itself, for the roofs `diffPlans` compares on every storey (`src/diff-roofs.ts`). */
  resolved: ReturnType<typeof resolvePlan>;
} {
  const resolved = resolvePlan(source, opts);
  const { ir, diagnostics, levels, plan } = resolved;
  const autoRoomIds = autoRoomIdsOf(ir);
  const statements =
    readers && plan && opts.facts?.includes("depends") ? readers.depends.index(plan, opts.plugins) : undefined;
  return {
    // Each storey summarised under its own net-area total (U.22, `summarize`).
    summary: summarizeResolved(ir, diagnostics, levels, opts, statements, plan, quantities, readers),
    autoRoomIds,
    fabric: diffFabricOf(ir),
    resolved,
  };
}

/** @internal Takeoff reads the same summary, choosing its wall grouping on the same resolve. The
 * {@link HANDED_IN_FACTS} are read only with `readers` (takeoff asks for none). */
export function summarizeResolved(
  ir: ReturnType<typeof resolvePlan>["ir"],
  diagnostics: Diagnostic[],
  levels: ReturnType<typeof resolvePlan>["levels"],
  opts: DescribeOptions,
  statements?: StatementIndex,
  plan?: PlanNode,
  quantities = quantityFacts,
  readers?: FactReaders,
): SceneSummary {
  const tol = opts.adjacencyTolMm ?? DEFAULT_TOL;
  const keeps = ir ? keepResultsOf(ir, levels) : undefined;

  if (!ir) {
    return {
      ok: false,
      plan: "",
      caption: "",
      units: "mm",
      bbox: { w: 0, h: 0 },
      bbox_outer: { w: 0, h: 0 },
      rooms: [],
      doors: [],
      windows: [],
      openings: [],
      furniture: [],
      access: { entrances: [], hasEntrance: false, edges: [], rooms: [] },
      circulation: null,
      totals: { rooms: 0, doors: 0, windows: 0, floor_area_m2: 0, net_floor_area_m2: 0 },
      input_graph: {},
      freedom: emptyFreedom(),
      diagnostics,
    };
  }

  // Vertical connections are a BUILDING fact: they only exist across storeys, so they
  // are computed once from the whole level set and never per level — and BEFORE the
  // storeys are summarised, because a storey reached only by a shaft is walked from the
  // runs that arrive on it (its `circulation`).
  const ground = levels.length > 0 ? buildingGround(levels, tol) : undefined;
  const building = levels.length > 0 ? buildVerticalReport(levels, tol, ground) : undefined;
  const vertical = building?.report;
  const arrivalsOn = (level: number): readonly ArrivingRun[] => building?.arrivals.get(level) ?? [];
  const arrivalRoomsOn = (level: number): readonly string[] => building?.arrivalSeedRooms.get(level) ?? [];
  // The doors over a lower storey's footprint that are no way in on each storey (RM9.10): `access`
  // counts no room from them, as `lint`'s reachability walks no room from them.
  const notWayInOn = (level: number): ReadonlyMap<string, number> => ground?.notWayIn(level) ?? NO_DOORS;

  // Multi-storey: the top-level facts are the LOWEST storey (`levels[0].ir === ir`), and
  // `levels` adds one same-shaped summary per storey. `summarize` is reused verbatim per
  // level, so a storey's facts can never be computed a second, different way.
  const basisOf = (plan: ResolvedPlan) => (opts.captionAreaBasis ? captionBasis(plan) : undefined);
  const adjacencies = {
    byStorey: new Map<ResolvedPlan, Adjacency>(),
    plan: levels.length > 1 ? { left: MAX_ADJACENCY_PLAN_STEPS } : undefined,
  };
  const pieces = {
    byStorey: new Map<ResolvedPlan, FurnitureSummary[]>(),
    plan: levels.length > 1 ? { left: MAX_LINT_PLAN_STEPS } : undefined,
  };
  const walks = {
    byStorey: new Map<ResolvedPlan, WalkSolids & { omitted?: StepStop }>(),
    plan: levels.length > 1 ? { left: MAX_LINT_PLAN_STEPS } : undefined,
  };
  // Spend once per storey, in level order, independently for each requested fact.
  // Keep the top copy in its original property position even when the CLI will
  // spread a higher storey over it. The CLI still uses every storey's base facts.
  const onlyLevel = readers?.onlyLevel;
  let onlyIndex = onlyLevel === undefined ? undefined : -1;
  const symmetry = opts.facts?.includes("symmetry") && readers ? analysisMeter() : undefined;
  const syntax = opts.facts?.includes("syntax") ? analysisMeter() : undefined;
  const dependsSpent: DependsSpent = { steps: 0 };
  type OptionalFacts = Pick<SceneSummary, "symmetry" | "syntax" | "depends">;
  const analyses = (storey: ResolvedPlan, access: SceneSummary["access"]): OptionalFacts => {
    const result: OptionalFacts = {};
    if (symmetry && readers) {
      const run = symmetry(() => readers.symmetry(storey));
      result.symmetry =
        "value" in run ? run.value : { ...run, layers: { shell: null, rooms: null, full: null }, repeats: [] };
    }
    if (syntax) {
      const run = syntax(() => syntaxFacts(access));
      result.syntax = "value" in run ? run.value : { ...run, k: 0, cycleRank: 0, rooms: [] };
    }
    if (readers && statements) result.depends = readers.depends.storey(storey, statements, dependsSpent);
    return result;
  };
  let topFacts: OptionalFacts | undefined;
  const bases = levels.map((l) => basisOf(l.ir));
  const perLevel: LevelSummary[] | undefined =
    levels.length > 0
      ? levels.map((l, i) => {
          // The section marks are the plan's (RM6.1): the top-level summary carries them, no storey.
          const { sections: _plans, ...facts } = summarize(
            l.ir,
            tol,
            arrivalsOn(l.level),
            building?.fromBelow.has(l.level) ?? false,
            arrivalRoomsOn(l.level),
            notWayInOn(l.level),
            bases[i],
            adjacencies,
            pieces,
            walks,
          );
          if (l.level === onlyLevel) onlyIndex = i;
          const extra = onlyLevel === undefined || l.level === onlyLevel ? analyses(l.ir, facts.access) : undefined;
          topFacts ??= extra;
          return { level: l.level, ...(l.name !== undefined ? { name: l.name } : {}), ...facts, ...extra };
        })
      : undefined;

  // The lowest storey's arrivals, so the top level still repeats `levels[0]` exactly.
  const top = summarize(
    ir,
    tol,
    levels.length > 0 ? arrivalsOn(levels[0]!.level) : [],
    levels.length > 0 ? (building?.fromBelow.has(levels[0]!.level) ?? false) : false,
    levels.length > 0 ? arrivalRoomsOn(levels[0]!.level) : [],
    levels.length > 0 ? notWayInOn(levels[0]!.level) : NO_DOORS,
    levels.length ? bases[0] : basisOf(ir),
    adjacencies,
    pieces,
    walks,
  );
  // The summary and levels[0] expose independent values even though the readers ran just once.
  Object.assign(top, perLevel ? structuredClone(topFacts) : analyses(ir, top.access));
  // RM9.2: on two or more storeys every caption leads with the building's figures; the top level
  // repeats the lowest storey's, as every top-level fact does. Assigned in place, so the key keeps
  // its position.
  if (perLevel && perLevel.length > 1) {
    const caps = storeyCaptions(perLevel.map((l, i) => ({ level: l.level, name: l.name, s: l, basis: bases[i] })));
    perLevel.forEach((l, i) => {
      l.caption = caps[i]!;
    });
    top.caption = caps[0]!;
  }
  // ADR 0033 / PS4.3b: the keeps as static facts, under `depends` (the plan's every keep on the
  // top-level object, a storey's own on its `levels[]` entry), only when the plan declares one.
  if (readers && keeps && plan && top.depends) {
    const facts = readers.depends.onBudget(
      dependsSpent,
      () =>
        readers.depends.keeps(plan, ir, levels, keeps, (level) =>
          level === undefined ? top.depends : perLevel?.find((l) => l.level === level)?.depends,
        ),
      [],
    );
    top.depends = { ...top.depends, keeps: facts };
    for (const l of perLevel ?? []) {
      const own = facts.filter((f) => f.level === l.level);
      if (l.depends && own.length > 0) l.depends = { ...l.depends, keeps: own };
    }
  }
  // PS2.72: the clearance measures, last among the opt-in facts, on each storey and the top.
  if (readers && opts.facts?.includes("clearances")) {
    const c = readers.clearances(ir, levels);
    top.clearances = c.top;
    for (const l of perLevel ?? []) l.clearances = c.byLevel.get(l.level)!;
  }
  // B4: the geometric quantities, after the clearances, on each storey and the top (the lowest
  // storey's, as every top-level fact is).
  if (opts.facts?.includes("quantities")) {
    // perLevel is mapped from levels in order. Measure the lowest storey just once.
    perLevel?.forEach((l, i) => {
      l.quantities = quantities(levels[i]!.ir, opts.wastePct);
    });
    top.quantities = perLevel?.[0]?.quantities ?? quantities(ir, opts.wastePct);
  }
  // BW13: each stair's treads and risers, after the quantities, on each storey and the top (the
  // lowest storey's, as every top-level fact is).
  // RM9.298: a stair that arrives under the roof of a storey below, with the clear height over it.
  if (readers && opts.facts?.includes("stairs")) {
    if (perLevel) {
      const under = readers.stairs(
        levels.map((l) => l.ir),
        0,
        onlyIndex,
      );
      const stops = readers.stops(levels);
      perLevel.forEach((l, i) => {
        if (onlyIndex === undefined || i === onlyIndex)
          l.stairs = readers.stairSteps(levels[i]!.ir, under[i], stops[i]);
      });
      top.stairs = structuredClone(perLevel[onlyIndex ?? 0]?.stairs);
    } else top.stairs = readers.stairSteps(ir, readers.stairs([ir], 0)[0]);
  }
  // RM9.73: the clear-height bands under a declared lining, after the stairs, on each storey and the
  // top (the lowest storey's, measured once). A storey with one above is capped at its clear height.
  // RM9.75 (RM-D189): the WoFlV counted area of the same measurement, after the headroom.
  const wantHeadroom = opts.facts?.includes("headroom");
  const wantWoflv = opts.facts?.includes("woflv");
  if (readers && (wantHeadroom || wantWoflv)) {
    const storeys = perLevel ? perLevel.map((l) => levels.find((x) => x.level === l.level)!.ir) : [ir];
    const measured = readers.measure(storeys);
    if (wantHeadroom) {
      const h = readers.headroom(measured);
      top.headroom = perLevel ? structuredClone(h[0]!) : h[0]!;
      perLevel?.forEach((l, i) => {
        l.headroom = h[i]!;
      });
    }
    if (wantWoflv) {
      const w = readers.woflv(storeys, measured);
      top.woflv = perLevel ? structuredClone(w[0]!) : w[0]!;
      perLevel?.forEach((l, i) => {
        l.woflv = w[i]!;
      });
    }
  }
  // RM7.2: every wall as drawn, last among the opt-in facts, on each storey and the top (the lowest
  // storey's, as every top-level fact is). Read off the resolved walls; nothing is measured.
  if (readers && opts.facts?.includes("walls")) {
    perLevel?.forEach((l, i) => {
      l.walls = readers.walls(levels[i]!.ir);
    });
    top.walls = perLevel ? structuredClone(perLevel[0]!.walls) : readers.walls(ir);
  }
  return {
    ok: true,
    ...top,
    totals: withAllLevelsGrossArea(top.totals, perLevel),
    ...(perLevel ? { levels: perLevel } : {}),
    ...(vertical ? { vertical } : {}),
    diagnostics,
    // ADR 0033: the plan's keeps, measured, LAST and only when it declares one, so every byte
    // before it is what it was (PS4.3 design §3.3).
    ...(keeps ? { keeps: keeps.map(keepSummary) } : {}),
  };
}

/**
 * The top-level totals with the building's gross internal area inserted right after the
 * storey's own (so the key order reads storey figure, building figure): the sum over every
 * storey, or the first storey whose figure is omitted. A single-storey plan's building is its
 * one storey. On two or more storeys the building's floor area follows its gross internal area (RM9.2).
 */
function withAllLevelsGrossArea(
  totals: SceneSummary["totals"],
  perLevel: LevelSummary[] | undefined,
): SceneSummary["totals"] {
  const storeys = perLevel ? perLevel.map((l) => ({ level: l.level, t: l.totals })) : [{ level: undefined, t: totals }];
  const missing = storeys.find((s) => s.t.gross_internal_area_m2 === undefined);
  const left = storeys.flatMap((s) =>
    s.t.gross_internal_area_leaves_out
      ? [{ ...(s.level !== undefined ? { level: s.level } : {}), rooms: s.t.gross_internal_area_leaves_out }]
      : [],
  );
  const building = missing
    ? {
        gross_internal_area_all_levels_omitted: {
          ...(missing.level !== undefined ? { level: missing.level } : {}),
          reason: missing.t.gross_internal_area_omitted ?? ("no-closed-exterior-ring" as const),
        },
      }
    : {
        gross_internal_area_all_levels_m2: r2(storeys.reduce((n, s) => n + (s.t.gross_internal_area_m2 ?? 0), 0)),
        ...(left.length > 0 ? { gross_internal_area_all_levels_leaves_out: left } : {}),
      };
  // RM9.2: the building's floor area, after its gross internal area, on two or more storeys only.
  const floor = perLevel && perLevel.length > 1 ? { floor_area_all_levels_m2: buildingFloorArea(perLevel) } : {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(totals)) {
    out[k] = v;
    if (k === "gross_internal_area_m2" || k === "gross_internal_area_omitted") Object.assign(out, building, floor);
  }
  return out as SceneSummary["totals"];
}

/**
 * Top-level {@link SceneSummary} keys that are OPTIONAL and vary from storey to storey.
 *
 * {@link describeLevel} spreads that storey's facts over the whole-plan ones, so a key
 * this storey does not have must be DELETED rather than left standing from the previous
 * spread — otherwise the narrowed read reports another floor's facts under its own name.
 * Exported so a test can hold each one to that rule.
 *
 * `heights` is deliberately NOT here: its gate is whole-PLAN (`_heightsAuthored`), so
 * when the block exists at all it exists on every storey.
 */
export const PER_STOREY_OPTIONAL_KEYS = [
  "verticals",
  "voids",
  "derived_walls",
  // B3a: a storey's walls' remodel status, present only on a storey that writes one.
  "wall_status",
  // BW15.4: a storey's `retaining` markers, present only on a storey whose wall writes one.
  "retaining",
  // RM9.101: a storey's ground surfaces, fences and routes, present only on a storey that writes one.
  "outdoor",
  "fences",
  "routes",
  // AF33: a storey's zones, placed components and roof windows, present only on a storey that has one.
  "zones",
  "instances",
  "roof_windows",
] as const satisfies readonly (keyof SceneSummary)[];

/**
 * Narrow a whole-plan summary to ONE storey: that level's facts become the top-level
 * ones (they are the same shape — see {@link LevelSummary}) and `levels` narrows to it
 * alone. A plan that declares no such level is returned unchanged.
 *
 * This is a DISPLAY filter, and the law it carries is that a display filter never
 * changes a verdict: `ok` and `diagnostics` still come from the whole plan, so reading
 * one floor can never make a broken building look sound. Callers that report an exit
 * code or a status must take it from the UNFILTERED summary.
 *
 * Pure and deterministic like everything else here — it reshapes an existing summary
 * and never re-resolves the plan. Behind `arch describe --level N` and the playground's
 * storey switcher, which is why it lives in the core rather than in one of them: a
 * second copy is a second place to forget a per-storey key.
 */
export function describeLevel(summary: SceneSummary, level: number): SceneSummary {
  const want = summary.levels?.find((l) => l.level === level);
  if (!want) return summary;
  const { level: _l, name: _n, ...facts } = want;
  const out: SceneSummary = { ...summary, ...facts, levels: [want] };
  // Optional per-storey keys are absent from `facts` when THIS storey has none, so the
  // spread would leave the previous top-level value (page 1's) standing and the narrowed
  // read would lie. Whole-BUILDING keys (`vertical`) legitimately survive; per-storey
  // ones must not. A LIST rather than one `if`, because there are two of these now
  // (`voids` too) and the failure mode of forgetting the next one is silent:
  // the narrowed read reports the wrong storey's facts and says nothing.
  for (const k of PER_STOREY_OPTIONAL_KEYS) {
    if (facts[k] === undefined) delete out[k];
  }
  return out;
}
