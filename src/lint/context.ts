/**
 * The shared, precomputed context every lint rule checks against — element
 * subsets, room rectangles and the hoisted wall-segment list are built exactly
 * once per `lint()` run, so no rule re-derives them.
 *
 * `LintRule` carries its `family`, its `layer` (`validity` or `drafting`) and every code it may emit
 * (`codes`); `lint/rules/index.ts` is the ordered rule list (order is contract); `lint/coverage.ts`
 * says which families ran or were skipped and why (`ctx.skip`), beside the diagnostics and never
 * inside them.
 */

import { withStools } from "../seating-stools.js";
import { ownedSpan } from "../diagnostic-owner.js";
import { prefixedElements } from "../ir/side-tables.js";
import { type D4, D4_IDENTITY, fromSpelling } from "../algebra/d4.js";
import type { PlanNode, Point, Statement } from "../ast.js";
import type { AccessConnector, AccessGraph, MainEntranceFact, RoomBox } from "../analyze.js";
import { continuingFrom, type PerimeterSegment } from "../analyze/edge-cover.js";
import { runningOn } from "./walls-in-line.js";
import { openRunsRead } from "../analyze/demolished-runs.js";
import { roomBox } from "../analyze.js";
import { drawnRoomBox } from "../analyze/rooms.js";
import { buildDoorAccessGraph } from "../analyze/access-graph.js";
import { storeyGroundOf } from "../analyze/ground-walk.js";
import { roomUses } from "../analyze/room-uses.js";
import type { RoofLit } from "../analyze/daylight.js";
import type { PlanBox, RoofLayers, StripCover } from "../analyze/carried-roof.js";
import type { StairArrival, StairRoofRead } from "../analyze/stair-headroom.js";
import { arrivalWays, entranceInputs, mainEntranceOf, walkAccessGraph } from "../analyze/entrance.js";
import { walkWays } from "../analyze/walk-ways.js";
import type { Diagnostic } from "../diagnostics.js";
import { isOpenBoundary, segmentsOfWall, type WallSegment } from "../geometry.js";
import type {
  RColumn,
  RDoor,
  RFurniture,
  ROpening,
  RRoom,
  RStair,
  RVoid,
  RWindow,
  ResolvedElement,
  ResolvedLevel,
  ResolvedPlan,
} from "../ir.js";
import type { Runtime } from "../registry.js";
import { type RVertical, verticalsOf } from "../vertical.js";
import type { ArrivingRun, VerticalConnection } from "../vertical-links.js";
import type { DwellingReading } from "../analyze/dwelling.js";
import type { EnclosureBudgetCap, LintFamily, LintSkipReason } from "./coverage.js";
import type { PlanSteps, StepStop } from "./plan-steps.js";
import { makeNaming, type NameableRoom, type Naming, nameableOf } from "../naming.js";
import type { LawnAsker } from "./lawn-ground.js";
import type { LintRuleset } from "./ruleset.js";
import type { PassingClimb } from "./passing-climbs.js";
import type { ShaftNeighbours } from "./shaft-neighbours.js";
import { voidPieces } from "../elements/void.js";
import type { AuthoringStage } from "../stages.js";
import { type LintWork, newLintWork } from "./work.js";
import { echoLabel, echoName, nameOrId } from "../element-name.js";

/**
 * What one storey's rules need to know about the BUILDING around it. A
 * single-storey plan has none of this, and the defaults below are exactly "no vertical
 * circulation anywhere", so every existing plan lints identically.
 */
export interface BuildingContext {
  /** True when the plan is made of `level` blocks. */
  multiStorey: boolean;
  /** Ids of vertical runs that also appear on some OTHER storey (i.e. real shafts). */
  verticalPeerIds: ReadonlySet<string>;
  /**
   * Rooms on THIS storey you arrive in by coming up or down a shaft from a storey that
   * is itself reachable from outside — so this storey needs no exterior door of its own.
   * Empty when the storey is grounded (it has its own entrance) or is not reached at all.
   */
  arrivalRooms: readonly string[];
  /** Only direct arrivals are known because checking transfers ran out of steps on this storey. */
  arrivalsIncomplete?: boolean;
  /**
   * Every room on THIS storey a shaft lands a person in, the trip back from a storey reached only
   * through this one included (`VerticalReach.arrivalRooms`, unfiltered): {@link arrivalRooms} and the
   * rooms a person only comes back to. For a rule that asks where shafts stand, not where the walk of
   * the storey starts (`W_STAIR_NO_TRANSFER`). Absent means {@link arrivalRooms}.
   */
  shaftRooms?: readonly string[];
  /**
   * On a storey with a way in of its own, the rooms its doors do not reach and a shaft from a reachable
   * storey does: starts of the walk beside its doors, where {@link BuildingContext.arrivalRooms} is
   * empty. A stair hall its own doors reach, through a bedroom or not, is none. Absent for none.
   */
  landedRooms?: readonly string[];
  /** The rooms of THIS storey a roof window lights (`roofLitRooms`), whichever storey writes the roof.
   *  Absent on a single-storey plan, which reads its own. */
  roofLit?: RoofLit;
  /**
   * The vertical runs on THIS storey that a person arrives by — the shafts behind
   * {@link BuildingContext.arrivalRooms}, under the same rule (empty on a grounded or
   * unreached storey). A storey with no front door is walked from their landings, so the
   * circulation rules measure it rather than going silent (`circulation-facts.ts`).
   */
  arrivalShafts: readonly ArrivingRun[];
  /**
   * The re-measures `W_PATH_TOO_NARROW`'s door attribution has left for the WHOLE `lint()`
   * run, shared by every storey's context (one object per run, created with them), and how
   * many storeys have not started yet (each keeps one for its own first union). Absent on a
   * single-storey plan, whose one context counts its own. A count, never a time.
   */
  attributionMeasures?: { left: number; storeys: number };
  /**
   * What `lint()`'s own drawing has counted on the drawing's meter over the storeys it has drawn so far
   * in this run (`meteredScene`, `src/scene-memo.ts`; card RM9.130), shared by every storey's context
   * as {@link attributionMeasures} is, so the run is held to the whole plan's caps as `compile()` is.
   * Absent on a single-storey plan, whose one drawing counts afresh. A count, never a time.
   */
  drawn?: number[];
  /** What the run may still spend on its step-metered rules over every storey (`./plan-steps.ts`, card
   *  RM9.151): one object, shared by the storeys. Absent on a single-storey plan. */
  planSteps?: PlanSteps;
  /** How many storeys the building has (`level` blocks). A message names the storey only when
   *  this is more than one: a plan of a single `level` block has nothing to tell apart. */
  storeyCount?: number;
  /** A shaft arrives on this storey from a storey below (`levelsEnteredFromBelow`): it names no
   *  main entrance, and its walk keeps every way in (PS0.10; PS0.3 owns the upper storeys). */
  enteredFromBelow?: boolean;
  /** What the whole plan's rooms read as (`dwellingReading`, PS2.18), read once over every
   *  storey. Absent means a dwelling, so a context built outside `lint()` judges as before. */
  dwelling?: DwellingReading;
  /** This is the LOWEST storey of a multi-storey plan: the one a plan-level drawing fact that
   *  every page repeats identically (a title-block row, `W_TITLE_OVERFLOW`) is reported on, so
   *  it is reported once rather than once per page. Absent on every other storey and on a
   *  single-storey plan (whose one context reports it). */
  lowestStorey?: true;
  /** This is the highest storey of a multi-storey plan: no storey stands above it. */
  topStorey?: true;
  /** The storey a `datum level` should name: a storey lies below level 0, and the plan writes no `datum level`
   *  (`storeyOverBasement`, `src/terrain.ts`). */
  datumLevelMissing?: number;
  /**
   * Does a lawn at `p` on THIS storey hang in the air: over no lower storey's drawn footprint (`onFootprint`), so no
   * roof garden (RM9.36), or over flat roofs all written lower than it, and then `lawn.drop` is told by how much (RM9.947, `./lawn-ground.ts`)?
   * `spend` is asked for each storey's work before it is read; a refusal answers `false`.
   * Absent where a lawn is the ground: the lowest storey, a storey numbered 0 or below (the garden over a
   * basement), a single-storey plan.
   */
  lawnInAir?: (p: Point, spend: (n: number) => boolean, lawn?: LawnAsker) => boolean;
  /**
   * For each vertical run id on THIS storey, the same-id run on the neighbouring stops of its
   * shaft: the nearest storey below and the nearest above that draw it (plan-soundness PS2.11e,
   * PS2.15). Identity only, as `verticalConnections` reads it (the first run of an id per
   * storey). Absent on a single-storey plan; an id with no other stop has no entry.
   */
  shaftNeighbours?: ReadonlyMap<string, ShaftNeighbours>;
  /** Every climb of the plan past a storey that does not draw its stair or escalator, and what is left of the work of reading them
   *  (`MAX_PASSING_WORK`, `./work.ts`): one count, shared by every storey; and the plan's storeys, lowest first.
   *  Absent where there is none. */
  passing?: { climbs: readonly PassingClimb[]; left: number; levels: readonly number[] };
  /** What is left of the grids that say which furniture pinches a walk (`MAX_PINCH_MEASURES`, `./work.ts`), where
   *  it is not the run's own count: a verification pass is given none (`ownBudget`, `./defining.ts`). */
  pinchMeasures?: { left: number };
  /** Another storey of the plan and what its rules read it with, by level: what a stair redrawn on every storey
   *  is checked against (`stair-redraw.ts`). Absent on a single-storey plan. */
  storeyAt?: (level: number) => { ir: ResolvedPlan; building: BuildingContext } | undefined;
  /** The storeys a person can reach from outside, shafts counted: `verticalReach`'s `reachable`,
   *  what `describe().vertical.reachable_levels` lists. Absent on a single-storey plan. */
  reachableLevels?: ReadonlySet<number>;
  /** The shafts that carried someone to THIS storey, in the order they did (`VerticalReach.landed`):
   *  a shaft that stops here and is not in it reaches nobody. Absent on a single-storey plan. */
  landedShafts?: ReadonlySet<string>;
  /** The building's shafts ({@link verticalConnections}). Absent on a single-storey plan. */
  connections?: readonly VerticalConnection[];
  /** THIS storey has a way in from the ground of its own (`buildingGround`, RM9.10): a door to
   *  the outside that opens neither onto a balcony nor onto the roof of a storey below. A storey
   *  that has none is walked from the shafts that reach it, or not at all. Absent on a plan of
   *  fewer than two storeys. */
  grounded?: boolean;
  /** The ids of THIS storey's doors and cased openings to the outside that open onto the roof of
   *  a storey below, or onto a deck on it, and so are no way in, each with the level whose roof it is
   *  (`buildingGround().notWayIn`). Absent on a plan of fewer than two storeys. */
  roofDoors?: ReadonlyMap<string, number>;
  /** Those of {@link roofDoors} with no deck drawn outside (`W_EXTERIOR_DOOR_ONTO_ROOF`). */
  bareRoofDoors?: ReadonlyMap<string, number>;
  /**
   * The roofs of the storeys below carried up onto THIS one (`src/analyze/carried-roof.ts`, the record the
   * clear-height facts read), or `undefined` when none is. Read once, at the first call, under a step meter
   * of its own; `"budget"` past it, `"plan-budget"` when the plan's total stopped it, and then nothing is
   * known of them. Absent on the lowest storey and on a single-storey plan. In a context built without
   * {@link RoofReader} (`describe()`'s, `repair`'s) it throws: no rule that reads it runs there.
   */
  roofs?: () => RoofsAbove | StepStop | undefined;
  /** {@link roofs} with this storey's own read too, for the stairs that arrive on it (`withOwnRoofs`); absent where it is. On the lowest storey, and on a
   *  single-storey plan with a stair drawn `dir down`, its own alone. */
  stairRoofs?: () => StairRoofs | StepStop | undefined;
  /** The resolved storeys up to and with THIS one, lowest first, where one below it has a standing roof with planes:
   *  what {@link roofs} cannot carry up is found here (`opening-head-slope`). Absent otherwise. */
  underRoofs?: readonly ResolvedPlan[];
  /** Dimension statements drawn on several storeys. A single storey cannot choose a new tier for them. */
  sharedDims?: ReadonlySet<string>;
  /** The door and furniture statements (`doorStatement`, `./door-statements.ts`) that draw one on two storeys or more, each with
   *  those storeys: an edit to one changes them all. Set by `lint()` alone; absent when there is none. */
  sharedDoors?: ReadonlyMap<string, readonly number[]>;
  /** What the author wrote for THIS storey: its `level` block's statements and the plan's shared ones.
   *  Absent on a single-storey plan and in a context built without the source's tree; a fix that has to
   *  know what else a statement feeds is then not offered. */
  statements?: readonly Statement[];
  /** The components those statements may call (`PlanNode.components`), beside {@link statements}. */
  components?: PlanNode["components"];
}

/** Reads the roofs carried onto each of a plan's storeys, lowest first, by the storey's index. */
export type RoofReader = (
  levels: readonly ResolvedLevel[],
  plan?: PlanSteps,
) => {
  (i: number): RoofsAbove | StepStop | undefined;
  /** {@link BuildingContext.stairRoofs}; without it a storey's stairs are read under the roofs below alone. */
  stairs?: (i: number) => StairRoofs | StepStop | undefined;
};

/** What the stair rule reads of the roofs over a storey. */
export type StairRoofs = Pick<RoofsAbove, "levelOf" | "stairs">;

/** What `W_ROOM_PAST_ROOF` and `W_FLOOR_UNASSIGNED` read of the roofs carried onto a storey. */
export interface FloorUnderRoofs {
  /** {@link RoofsAbove.layers} with the wings run in (`withWings`). */
  layers: RoofLayers;
  /** The floor past their lines with no headroom for certain (`floorPastRoofs`). */
  past: ReadonlyMap<PlanBox, StripCover>;
  /** The floor beside a wing too low to stand under there (`lowJunctions`): for `W_FLOOR_UNASSIGNED` alone. */
  low: ReadonlyMap<PlanBox, StripCover>;
  /** The wings did not fit in the steps: all of it is then the main roofs' own records. Where a wing stands `W_ROOM_PAST_ROOF`
   *  then says nothing, and `W_FLOOR_UNASSIGNED` counts the floor there as in no room, as beside any other roof. */
  stop?: StepStop;
}

/** The roofs carried onto one storey ({@link BuildingContext.roofs}). */
export interface RoofsAbove {
  layers: RoofLayers;
  /** The floor they leave with no headroom: read once, at the first call, under a step meter of its own. */
  floor: () => FloorUnderRoofs;
  /** The number of the storey a carried roof is written on. */
  levelOf: (c: { from: number }) => number;
  /**
   * Of the storey's stairs that arrive (`arrivals`, `arrivalsOn` read off {@link BuildingContext.shaftNeighbours}),
   * those under one of these roofs, by the stop drawn here, each with the clear height over it
   * (`src/analyze/stair-headroom.ts`). Read once per arrivals table: the same table again returns that reading, a
   * budget reached included, and another table is read afresh. Each reading has a step meter of its own; `"budget"`
   * past it. `redrawn` reads them under other voids of the storey, out of steps of its own.
   */
  stairs: (
    arrivals: readonly StairArrival[],
    redrawn?: { voids: readonly RVoid[]; steps: PlanSteps },
  ) => ReadonlyMap<RStair, StairRoofRead> | StepStop;
}

export const NO_BUILDING: BuildingContext = {
  multiStorey: false,
  verticalPeerIds: new Set(),
  arrivalRooms: [],
  arrivalShafts: [],
};

export interface LintContext {
  ir: ResolvedPlan;
  /** The compile's runtime, its plugins' registry included (AF27): the drafting rules draw the
   *  storey with it, so a plugin's element is drawn by its own def. The built-in one when absent. */
  runtime?: Runtime;
  rules: LintRuleset;
  /** The ordered rule list (`LINT_RULES`), carried so `lint/defining.ts` can re-lint a placement
   *  without importing it (a runtime import cycle). Required: no caller verifies against none. */
  lintRules: readonly LintRule[];
  rooms: RRoom[];
  doors: RDoor[];
  windows: RWindow[];
  openings: ROpening[];
  /** Every piece, then each stool an island's `seating` places (`src/seating-stools.ts`), which carries `_seat`. */
  furniture: RFurniture[];
  /** Every column on this storey, in source order. One a plugin draws may have no `size`
   *  (`hasColumnBox`): a rule that measures columns passes it over and files `unsized-column`. */
  columns: RColumn[];
  /** Vertical-circulation runs on this storey, in source order. */
  verticals: RVertical[];
  /** Floor voids on this storey — circulation obstacles, in source order, each as the
   *  rectangles its hole is made of (`voidPieces`: a `polygon` void is several, sharing its id). */
  voids: RVoid[];
  /** The multi-storey facts this storey's rules read; inert for a single-storey plan. */
  building: BuildingContext;
  /** Both doors and cased openings connect a room to its neighbours. */
  connectors: Array<RDoor | ROpening>;
  /** The runs a `status demolish` wall leaves open between two rooms ({@link openRunsOf}, B3a):
   *  joined in the access graph and read as a way in by the reachability rules. Empty on a plan
   *  with no demolished wall. Not in {@link LintContext.connectors}: no door or opening rule
   *  judges them. */
  openRuns: readonly AccessConnector[];
  /** Which count stopped the reading of {@link LintContext.openRuns}, which is then empty: what they
   *  join is unknown, and `lintOne` reports none of `OPEN_RUN_CODES` (`src/lint/open-run-codes.ts`). */
  openRunsStop?: StepStop;
  /** Per-room extent: bbox, plus the floor ring for a `room polygon`. */
  roomRects: Map<string, RoomBox>;
  /** The same rooms as drawn, for what two of them share (`drawnRoomBox`). Most often the same map. */
  drawnRects: Map<string, RoomBox>;
  /** Every wall segment, hoisted once (several rules scan them per room/fixture). */
  wallSegs: PerimeterSegment[];
  wallOpenings: Array<{ at: { x: number; y: number }; width: number }>;
  /**
   * The modeled door/opening access graph for this storey — rooms joined to each other
   * and to the synthetic `exterior` node — built at most once per `lint()` run.
   *
   * It is a function rather than a field because most plans never ask: only the rules
   * that need reachability pay for it. Sharing ONE graph is the point, though — this is
   * the same `buildDoorAccessGraph` call `describe()` makes, so "is there a way into this
   * building?" has a single answer across the whole tool. `W_NO_ENTRANCE` used to ask its
   * own, weaker question (does any WALL carry `category exterior`?) and so stood down on
   * a plan `describe().access.hasEntrance` called shut.
   */
  access(): AccessGraph;
  /** The storey's main entrance, as `describe().access.mainEntrance` reports it (PS0.10), or
   *  `null` on a storey with one entrance or none. Memoised. */
  mainEntrance(): MainEntranceFact | null;
  /**
   * The ways in a WALK is judged from (plan-soundness PS0.10, `src/analyze/entrance.ts`): the
   * main entrance and every other entrance whose room the main entrance does not reach without
   * going outside, or `null` (every way in) when the storey names no main entrance. Memoised.
   */
  walkWays(): ReadonlySet<string> | null;
  /** {@link access} with only the entrance edges a person ARRIVES by (`arrivalWays`, U.1: a door
   *  onto a balcony is none for a room a door from the ground reaches): the graph the
   *  nearest-entrance circulation model walks, as `describe().circulation` does. {@link access}
   *  itself when no way is dropped. Memoised. */
  arrivalAccess(): AccessGraph;
  /** {@link access} with only the {@link walkWays} entrance edges: the graph the circulation
   *  rules walk. {@link arrivalAccess} when `walkWays()` is `null`. Memoised. */
  walkAccess(): AccessGraph;
  /** A room's label, or its id when it has none. For a HINT, where an id is the handle an
   *  agent edits by; a message uses {@link nameOf}. */
  labelOf(r: RRoom): string;
  /**
   * How a MESSAGE names a room (PS2.29: a message never quotes an id): its quoted label, or,
   * for a room with no label, the phrase the plan's own facts give it ("the kitchen", "the
   * bedroom on the left of the plan", `src/naming.ts`). `noun` is the use the message is about
   * ("bedroom"): a labelled room reads `bedroom "Bed 2"`, an unlabelled one is named by that use
   * (a room that is both `living` and `bedroom` is "the bedroom" to a bedroom rule). The result
   * starts in lower case, so a sentence that opens with it capitalises it itself.
   */
  nameOf(r: RRoom, noun?: string): string;
  /** {@link nameOf} by place alone, never by use: for a message about how the room's use was
   *  read from its label or id (`W_ALIAS_MATCH`). */
  placeOf(r: RRoom): string;
  /** {@link nameOf} without the noun prefix on a labelled room: its quoted label, or, unlabelled,
   *  the phrase for the use the message is about ("the kitchen" to a rule about kitchens). */
  nameAs(r: RRoom, noun: string): string;
  /** Where a point stands on this storey ("in the top left of the plan"): for naming a thing that
   *  is not a room (an outdoor surface, a stair). */
  placeAt(p: { x: number; y: number }): string;
  /**
   * The location half of a diagnostic raised ON an element: its UTF-16 `span` **and the
   * file that span is measured in**.
   *
   * It takes the element rather than `el.span` on purpose — it is the ONE seam where a
   * lint diagnostic learns its provenance, so a rule cannot report a span while silently
   * forgetting which source it addresses. An element written in the compiled source
   * carries no `_file`, so the returned object is exactly `{ span }` and every existing
   * plan's diagnostics are byte-identical.
   */
  at(
    el: DiagnosticSite | ResolvedElement,
    ownerLevel?: number,
    pairedWith?: string,
  ): { span?: Diagnostic["span"]; file?: string };
  /**
   * The linear part of the frame that carried `el` into plan coordinates: the D4 element
   * of its `place` instance, composed through every enclosing `place`, or the identity for
   * an element written in the root plan.
   *
   * A rule that computes a fix value from plan-space geometry needs it. A fix edits the
   * element's SOURCE, and an element inside a component is written in the component's
   * local frame, so the value to write is the plan-space one pulled back through `g⁻¹`.
   * Read from `ir.instances`, which records for each instance the frame the resolver handed
   * `transformElement` (a nested instance's is already composed there), keyed by the dotted
   * path stamped on the element as `_instance`. `null` only if the element names an
   * instance the plan never recorded; the rule then offers no fix rather than a plan-space
   * guess.
   */
  frameOf(el: { _instance?: string }): D4 | null;
  /**
   * Declare that the running rule declined to judge something: the coverage seam
   * (`src/lint/coverage.ts`, PS2.13). Pass the room when the skip is about one room, nothing
   * for a plan-level skip. The family is the rule's own {@link LintRule.family}, attached by
   * the fold. It records only: what a rule returns never depends on it, and a context built
   * outside `lint()` (tests, `furnish`) drops every note. `cap` names the counted cap behind an
   * `enclosure-budget` skip, so the report's words can say which one tripped. An unsupported
   * doorway's host distinguishes a slanted straight wall from a local check on a curve.
   */
  skip: SkipSink;
  /**
   * The run's work counters ({@link LintWork}, `src/lint/work.ts`): a rule adds the geometric
   * tests it makes. An out-parameter only: what a rule returns never depends on it. A context
   * built outside `lint()` counts into a fresh set nobody reads.
   */
  work: LintWork;
}

/** What {@link LintContext.at} needs off an element: where it is, and in which file. */
export interface DiagnosticSite {
  /** The element's id: recorded beside the diagnostic (`src/diagnostic-owner.ts`), never in it. */
  id?: string;
  span?: Diagnostic["span"];
  _file?: string;
}

/**
 * Whether a rule that describes a defect of a home judges this plan (PS2.18): always under
 * {@link LintRuleset.assumeDwelling} (`residential-basic`), otherwise unless the plan reads as
 * non-residential. A rule that gets `false` declines and files a `non-dwelling` skip.
 */
export function judgesAsDwelling(ctx: LintContext): boolean {
  return ctx.rules.assumeDwelling || ctx.building.dwelling !== "non-residential";
}

/** The soundness layer a lint rule judges (ADR 0032): the plan itself, or only its annotation. */
export type LintLayer = "validity" | "drafting";

/**
 * How far a lint finding can be trusted (ruling RM-D60, card AF11), most certain first. Metadata
 * only: `explain`, the capabilities resource and the docs say it; nothing in `lint()`'s output
 * carries it, and no rule reads it.
 *
 * - `correctness`: the plan contradicts what it states itself, a fact that reads no judgement
 *   threshold and that no design intends (a `dim` text its own line contradicts, a declared
 *   `clear front` that is not free, two roofs at different heights over one wall).
 * - `suspicious`: very likely a mistake, but a deliberate design can look like this (a room with
 *   no window, a clearance under a standard's figure).
 * - `style`: a convention of drafting that sound plans also break (two dimension numbers
 *   printed over each other, a title wider than its row).
 * - `pedantic`: a strict or heuristic reading that is often not a defect (a use inferred from an
 *   alias, a roundabout route).
 */
export const LINT_CATEGORIES = ["correctness", "suspicious", "style", "pedantic"] as const;
export type LintCategory = (typeof LINT_CATEGORIES)[number];

/** One sentence per {@link LintCategory}, for `explain`, the capabilities resource and the docs. */
export const LINT_CATEGORY_MEANINGS: Readonly<Record<LintCategory, string>> = /* @__PURE__ */ Object.freeze({
  correctness: "the plan contradicts what it states itself; no judgement threshold is read and nobody intends it",
  suspicious: "very likely a mistake, though a deliberate plan can look like this",
  style: "a drafting convention that sound plans also break",
  pedantic: "a strict or heuristic reading that is often not a defect",
});

/** A lint rule's authoring stage (PS7.1): every stage of `AUTHORING_STAGES` but `brief`, which
 *  holds no lint finding. */
export type LintStage = Exclude<AuthoringStage, "brief">;

/** One architectural-soundness rule (or an order-preserving composite of several). */
export interface LintRule {
  /** Stable name for tests/debugging (not user-facing). */
  name: string;
  /** The family the coverage report files this rule's runs and skips under. */
  family: LintFamily;
  /**
   * Which layer of plan soundness the rule judges (ADR 0032): `"validity"` for a defect of the
   * plan itself, `"drafting"` for a defect of the drawing's annotation only (the `annotation`
   * family). Required, so the compiler refuses a rule with no layer. `taste()` caps its score on
   * validity-layer warnings only; nothing in `lint()`'s output reads it.
   */
  layer: LintLayer;
  /**
   * How far the rule's findings can be trusted (ruling RM-D60, card AF11): one
   * {@link LintCategory} for every code, or, for a rule whose codes differ, one per code in
   * {@link codes} (exactly those). Declared by each rule, never derived from its {@link layer}.
   * Required, like the layer, so the compiler refuses a rule with no category. Read by `explain`,
   * the capabilities resource and the docs; `lint()` never reads it and never prints it.
   */
  category: LintCategory | Readonly<Record<string, LintCategory>>;
  /**
   * Every code the rule may emit. A diagnostic does not name the rule that raised it, so this is
   * what maps a code to its {@link layer} (`lintWithCoverage().layers`). Each `W_*` code belongs
   * to exactly one rule (`test/lint-layers.test.ts`).
   */
  codes: readonly string[];
  /**
   * The authoring stage at which the rule's findings mean something (plan-soundness PS7.1,
   * `src/stages.ts`): the earliest stage at which the rule can judge, as it is defined (the stage
   * whose elements it needs, present or absent); a later stage may still add or re-raise its
   * findings. One stage for every code, or, for a rule whose codes judge different
   * things, one per code in {@link codes} (exactly those). Required, like {@link layer}, so the
   * compiler refuses a rule with no stage. `validate --stage` reads it; `lint()` never does.
   */
  stage: LintStage | Readonly<Record<string, LintStage>>;
  /**
   * The rule's output can move when furniture is added to a room in a way the per-piece
   * placement checks of a quoted fixture hint do not see (plan-soundness PS2.17): a hint's set
   * of pieces is re-linted against these rules alone before it is quoted. Set only on the rules
   * whose output a pasted hint was measured to move (`test/lint-hint-paste.test.ts` holds the
   * list). `"walk"` marks a rule that walks the whole storey (a nav model per pass), run only
   * when a quoted piece stands closer than the walk's minimum clear width to something;
   * `"wet-door"` a rule that reads furniture only to judge a doorway between a wet room and the
   * room the pieces stand in, run only when that room is a bath or WC or opens onto one.
   */
  readsFurniture?: true | "walk" | "wet-door";
  check(ctx: LintContext): Diagnostic[];
}

/** Where {@link LintContext.skip} sends a note; the default drops it. */
export type SkipSink = (
  reason: LintSkipReason,
  room?: RRoom,
  cap?: EnclosureBudgetCap,
  host?: WallSegment,
  /** `SkipNote.inRun` (`./coverage.ts`). */
  inRun?: boolean,
  /** `SkipNote.codes`: the warnings it left unfinished, where that is not all the rule raises. */
  codes?: readonly string[],
) => void;
const DROP_SKIP: SkipSink = () => {};

export function buildLintContext(
  ir: ResolvedPlan,
  rules: LintRuleset,
  lintRules: readonly LintRule[],
  building: BuildingContext = NO_BUILDING,
  onSkip: SkipSink = DROP_SKIP,
  work: LintWork = newLintWork(),
  runtime?: Runtime,
): LintContext {
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const doors = ir.elements.filter((e): e is RDoor => e.kind === "door");
  const windows = ir.elements.filter((e): e is RWindow => e.kind === "window");
  const openings = ir.elements.filter((e): e is ROpening => e.kind === "opening");
  const furniture = withStools(ir.elements.filter((e): e is RFurniture => e.kind === "furniture"));
  const columns = ir.elements.filter((e): e is RColumn => e.kind === "column");
  let accessMemo: AccessGraph | null = null;
  let waysMemo: {
    fact: MainEntranceFact | null;
    keep: ReadonlySet<string> | null;
    arrive: ReadonlySet<string> | null;
  } | null = null;
  let walkMemo: AccessGraph | null = null;
  let arrivalMemo: AccessGraph | null = null;
  let framesMemo: Map<string, D4> | null = null;
  // The storey's naming (`src/naming.ts`), built the first time a message names a room. The
  // storey is named only on a plan of several (`building.storeyCount`): one `level` block says
  // nothing a reader needs.
  let namingMemo: { naming: Naming; by: Map<string, NameableRoom> } | null = null;
  const namingOf = (): { naming: Naming; by: Map<string, NameableRoom> } => {
    if (namingMemo === null) {
      const list = rooms.map((x) => nameableOf(x, [...roomUses(x)]));
      namingMemo = {
        naming: makeNaming(list, (building.storeyCount ?? 1) > 1 ? ir.level : undefined),
        by: new Map(list.map((x) => [x.id, x] as const)),
      };
    }
    return namingMemo;
  };
  const roomRects = new Map<string, RoomBox>(rooms.map((r) => [r.id, roomBox(r)]));
  const drawnRects = rooms.some((r) => r._contact)
    ? new Map<string, RoomBox>(rooms.map((r) => [r.id, drawnRoomBox(r)]))
    : roomRects;
  const { runs: openRuns, stop: openRunsStop } = openRunsRead(ir, rules.tolMm);
  const access = (): AccessGraph =>
    (accessMemo ??= buildDoorAccessGraph(rooms, doors, rules.tolMm, undefined, openings, openRuns, storeyGroundOf(ir)));
  const mainOf = (): MainEntranceFact | null => {
    if (waysMemo === null) {
      const inp = entranceInputs(ir, roomRects, building.enteredFromBelow === true, building.roofDoors);
      const fact = mainEntranceOf(access(), inp);
      waysMemo = { fact, keep: walkWays(access(), inp, fact), arrive: arrivalWays(access(), inp) };
    }
    return waysMemo.fact;
  };
  const walkWaysOf = (): ReadonlySet<string> | null => {
    mainOf();
    return waysMemo!.keep;
  };
  const arrivalAccessOf = (): AccessGraph => {
    mainOf();
    if (arrivalMemo === null) arrivalMemo = walkAccessGraph(access(), waysMemo!.arrive);
    return arrivalMemo;
  };
  // The main entrance's walk already leaves out every balcony door into a room the main entrance
  // reaches (`walkWays`); with no main entrance named, the walk is the arrival ways' (U.1).
  const walkAccessOf = (): AccessGraph => {
    if (walkMemo === null) {
      const keep = walkWaysOf();
      walkMemo = keep === null ? arrivalAccessOf() : walkAccessGraph(access(), keep);
    }
    return walkMemo;
  };
  return {
    ir,
    runtime,
    rules,
    lintRules,
    rooms,
    doors,
    windows,
    openings,
    furniture,
    columns,
    verticals: verticalsOf(ir),
    voids: ir.elements.filter((e): e is RVoid => e.kind === "void").flatMap(voidPieces),
    building,
    connectors: [...doors, ...openings],
    openRuns,
    ...(openRunsStop ? { openRunsStop } : {}),
    roomRects,
    drawnRects,
    wallSegs: runningOn(
      ir.walls.flatMap((w) =>
        segmentsOfWall(w).map((s, i, segs) => {
          if (isOpenBoundary(w)) return { ...s, openRun: true };
          const before = continuingFrom(s, segs[i - 1] ?? segs[segs.length - 1]!);
          if (!before) return s;
          // Written out, not spread, so that these segments keep one plain shape on every engine, Node 18 and 20 too
          // (pinned by `test/tools-dishwasher-door.test.ts`). One with a `before` has no `arc` (`continuingFrom`).
          const { a, b, thickness, category, wallId, index } = s;
          return { a, b, thickness, category, wallId, index, ...(s.arcWall ? { arcWall: true as const } : {}), before };
        }),
      ),
    ),
    wallOpenings: ir.walls.flatMap((w) => w.openings),
    access,
    mainEntrance: mainOf,
    walkWays: walkWaysOf,
    arrivalAccess: arrivalAccessOf,
    walkAccess: walkAccessOf,
    labelOf: (r) => echoName(nameOrId(r)),
    nameOf: (r, noun) => {
      // `label ""` draws no name (`room.render`), so it names nothing here either.
      const label = echoLabel(r);
      if (label) return noun === undefined ? `"${label}"` : `${noun} "${label}"`;
      const { naming, by } = namingOf();
      const n = by.get(r.id);
      return n ? naming.phrase(n, noun !== undefined ? { noun } : {}) : "an unlabelled room";
    },
    placeOf: (r) => {
      const label = echoLabel(r);
      if (label) return `"${label}"`;
      const { naming, by } = namingOf();
      const n = by.get(r.id);
      return n ? naming.phrase(n, { byUse: false }) : "an unlabelled room";
    },
    nameAs: (r, noun) => {
      const label = echoLabel(r);
      if (label) return `"${label}"`;
      const { naming, by } = namingOf();
      const n = by.get(r.id);
      return n ? naming.phrase(n, { noun }) : "an unlabelled room";
    },
    placeAt: (p) => namingOf().naming.placeAt(p),
    at: (el, level, pairedWith) => ({
      ...(el.span
        ? {
            span:
              el.id === undefined
                ? el.span
                : ownedSpan(el.span, {
                    id: el.id,
                    kind: "kind" in el ? el.kind : undefined,
                    placement: "kind" in el && el.kind === "room" ? el._placement : undefined,
                    derived: "_derived" in el && !!el._derived,
                    prefixed: "kind" in el ? prefixedElements.get(el) : undefined,
                    ...(level !== undefined ? { level } : {}),
                    ...(pairedWith !== undefined ? { pairedWith } : {}),
                  }),
          }
        : {}),
      ...(el._file !== undefined ? { file: el._file } : {}),
    }),
    frameOf: (el) => {
      if (el._instance === undefined) return D4_IDENTITY;
      framesMemo ??= new Map((ir.instances ?? []).map((i) => [i.name, fromSpelling(i.rotate, i.mirror)]));
      return framesMemo.get(el._instance) ?? null;
    },
    skip: onSkip,
    work,
  };
}
