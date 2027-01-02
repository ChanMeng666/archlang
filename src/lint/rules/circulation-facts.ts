/**
 * Circulation quality as advisory warnings, built on the circulation nav-grid facts
 * (ADR 0008): a walk that squeezes below a passable width (`W_PATH_TOO_NARROW`), or
 * that wanders far from a straight line (`W_CIRCUITOUS_PATH`). Facts → advisory only,
 * never a layout change (ADR 0005/0006).
 *
 * `W_PATH_TOO_NARROW`'s domain is every room the modeled doors reach — **not** the rooms
 * the model happened to produce a measurement for. The distinction matters: a
 * sealed room has no `circulation.rooms[]` entry, so a rule that iterated that array would
 * go quiet exactly when the plan got worse — deepening one cabinet would take a plan from
 * "squeezes to 300 mm" to CLEAN. A
 * blocked route is the limit case of a narrow one — 0 mm of clear width — so it is the
 * same code, and `circulation.blocked` is what carries it — with the width of the best
 * way in MEASURED rather than printed as a zero, because a fabricated 0 mm is the same
 * defect 5.8 was filed over, one digit smaller.
 *
 * Trying the pieces at a door from outside out of it, or the door wider, charges the step meter.
 *
 * The models are built at most once per `lint()` run and
 * memoised on the (per-run) LintContext identity.
 *
 * `W_PATH_TOO_NARROW` judges the walk from the storey's MAIN entrance when it names one
 * (plan-soundness PS0.10, `src/analyze/entrance.ts`): its model, the door attribution and its
 * re-measures all read `LintContext.walkAccess()`, the access graph with only the ways in the
 * walk keeps, so a patio or balcony door no longer hides a route blocked from the front door.
 * `W_CIRCUITOUS_PATH` keeps the nearest-entrance model `describe().circulation` reports (backlog
 * C.3); the two are one model whenever the storey keeps every way in.
 */

import { footprintOutline } from "../../drawn-runs.js";
import { distToPolygonEdge, pointInPolygon } from "../../geometry/polygon.js";
import { outlinesUnread, partIn, takeOutline } from "../outline-steps.js";
import {
  type CirculationModel,
  computeCirculation,
  type NavCache,
  failedBodyWidth,
  type PassageHold,
  routeKey,
  type WayIn,
  walkedFromShafts,
} from "../../analyze/circulation.js";
import { openRunCaps, type RunCaps } from "../../analyze/open-run-widths.js";
import { roomBottlenecks } from "../../analyze/room-bottlenecks.js";
import { bestPaths } from "../../algebra/paths.js";
import { MAX_MIN } from "../../algebra/semiring.js";
import {
  type AccessEdge,
  type AccessGraph,
  DEFAULT_CLEAR_ALLOWANCE_MM,
  EXTERIOR_NODE,
  roomBox,
} from "../../analyze.js";
import {
  accessDigraph,
  buildDoorAccessGraph,
  connectorClearWidth,
  estimatedClear,
  leavesOf,
} from "../../analyze/access-graph.js";
import { clearOf } from "../../analyze/clear-width.js";
import { storeyGroundOf } from "../../analyze/ground-walk.js";
import { storeyWalkDigraph } from "../../analyze/storey-walk.js";
import { edgeIds } from "../../analyze/edge-ids.js";
import { edgeConnector, narrowerLeaf, opensInMiddle } from "../../analyze/door-pair-spans.js";
import { wallPhraseOf } from "../../wall-phrase.js";
import { WALK_COLUMN } from "../../analyze/door-column-width.js";
import { edgeNames } from "../edge-names.js";
import { entranceInputs, entranceWays, walkAccessGraph } from "../../analyze/entrance.js";
import { landedOn, type NavStats, readPassages, runWidth } from "../../analyze/nav-grid.js";
import { fmt2, snapToGrid } from "../../num-format.js";
import { roomAreaMm2, roomRing } from "../../geometry/room-ring.js";
import type { Point } from "../../ast.js";
import type { RDoor, RFurniture, ROpening, RRoom, RStair } from "../../ir.js";
import { isBypass, MEET_TOL_MM } from "../../opening-junctions.js";
import type { RVertical } from "../../vertical.js";
import type { Diagnostic } from "../../diagnostics.js";
import { ownedSpan, type PinchPlace } from "../../diagnostic-owner.js";
import { openingName, withStorey } from "../element-phrases.js";
import type { LintContext, LintRule } from "../context.js";
import { openingClauseOf } from "../../wall-ref.js";
import { distPointToRect, mm, shortfall } from "../measure.js";
import { withRise } from "../climb-rise.js";
import { widenedStair } from "../widened-stair.js";
import { MAX_ATTRIBUTION_MEASURES, MAX_PINCH_MEASURES } from "../work.js";
import { passableDoorWidthMm } from "../passable-door.js";
import { leafClearOpening } from "../../door-sizes.js";
import { bypassName } from "./doors.js";
import { stairName } from "./stairs.js";
import { cite } from "../rule-ref.js";
import {
  doorwayPay,
  type EntranceLeft,
  gapAt,
  gapsOf,
  leftAt,
  leftWithout,
  MAX_DOORWAY_READS,
  whatStands,
} from "../../analyze/entrance-left.js";
import { fileClosets, reachInRooms, walkedRound } from "../reach-in-closet.js";
import { readWalk, walkOf } from "../standing-columns.js";
import { solidFurniture } from "../../fixture-layers.js";
import { wholeLandingRect } from "../../geometry/door-rects.js";
import { maxOf, pushAll } from "../../many.js";
import { pieceName } from "../../element-name.js";

/** What holds a model's walks between two sides of a passage (RM9.984), by room or {@link routeKey}. */
const passagesOf = new WeakMap<CirculationModel, ReadonlyMap<string, PassageHold>>();
/** The entrance that holds each room's width, beside the model it was read with. */
const waysOf = new WeakMap<CirculationModel, ReadonlyMap<string, WayIn>>();
const modelCache = new WeakMap<LintContext, CirculationModel | null>();
const nearestCache = new WeakMap<LintContext, CirculationModel | null>();
/** The one nav grid both models of a storey share: they differ only in their seeds. */
const gridCache = new WeakMap<LintContext, NavCache>();

const byIdCache = new WeakMap<LintContext, ReadonlyMap<string, RDoor | ROpening>>();

/** The storey's doors and openings by id, built once per context. */
export function connectorsById(ctx: LintContext): ReadonlyMap<string, RDoor | ROpening> {
  let m = byIdCache.get(ctx);
  if (!m) {
    m = new Map(ctx.connectors.map((c) => [c.id, c]));
    byIdCache.set(ctx, m);
  }
  return m;
}

/** The transfer check runs after the walk. Only grid availability matters, never its eroded cells. */
export const hasWalkGrid = (ctx: LintContext): boolean => !!gridCache.get(ctx)?.grid;

const risenCache = new WeakMap<LintContext, RVertical[]>();

/** The storey's runs, each stair with how far it climbs ({@link withRise}), as every walk here is measured. */
function risen(ctx: LintContext): RVertical[] {
  let runs = risenCache.get(ctx);
  if (!runs) {
    runs = withRise(ctx.ir, ctx.verticals);
    risenCache.set(ctx, runs);
  }
  return runs;
}

/**
 * Which access graph a judgement reads (PS0.10): the WALK view — the ways in the main entrance
 * keeps (`LintContext.walkAccess()`), judged from the front door — or the FULL view, every way
 * a person arrives by (`LintContext.arrivalAccess()`: a balcony door is none for a room a door
 * from the ground reaches, U.1), each room from its nearest. The full view is what a room that
 * has its own door from outside is judged by (that door is a way into it), and what
 * `W_CIRCUITOUS_PATH` reads.
 */
interface View {
  from: "walk" | "nearest";
  access: AccessGraph;
  ways: ReadonlySet<string> | null;
}

const walkView = (ctx: LintContext): View => ({ from: "walk", access: ctx.walkAccess(), ways: ctx.walkWays() });
const fullView = (ctx: LintContext): View => ({ from: "nearest", access: ctx.arrivalAccess(), ways: null });

/** Files the skip for a walk that was not measured because the run's count of doorway reads was spent. */
function skipSpent(ctx: LintContext): void {
  if ((ctx.work.doorwayReads ?? 0) >= MAX_DOORWAY_READS) ctx.skip("plan-budget");
}

/**
 * {@link circulationOf} for a rule, declaring to the coverage report (PS2.13) a storey whose
 * walk is not measured because it has rooms and no way in. A plan with no room has nothing to
 * walk, which is not a skip.
 */
function measuredCirculationOf(ctx: LintContext, from: "walk" | "nearest" = "walk"): CirculationModel | null {
  const circ = circulationOf(ctx, from);
  if (!circ && ctx.rooms.length > 0 && !ctx.access().hasEntrance) ctx.skip("no-entrance");
  // Walked from the shafts, and not one seed: the model is there, and measured no room.
  if (circ && circ.rooms.length === 0 && circ.blocked === undefined && ctx.building.arrivalShafts.length > 0)
    ctx.skip("arrival-no-floor");
  // The run's count of doorway reads was spent before this storey's walk was measured.
  if (!circ && ctx.access().hasEntrance) skipSpent(ctx);
  // TODO(coverage): the model is also null for a degenerate extent (zero-width or non-finite
  // room bounds, `navExtent` in `src/analyze/nav-grid.ts`) and when `buildGrid` returns null
  // (`buildNav`'s "none"). Neither is reached by a real plan; when one is, declare it here with
  // its own reason rather than leave it silent.
  return circ;
}

/**
 * A storey with exterior doors that the circulation model nonetheless walks from its arriving
 * shafts (PS0.3, `computeCirculation`'s `walkedFrom`): a shaft lands in one of its rooms, and the
 * storey has no door from the ground, so those doors open onto balconies. The door-graph helpers
 * below start from the arrival rooms there, as the model does, and not from the exterior.
 */
function balconiesOnlyWalkedFromShafts(ctx: LintContext): boolean {
  return ctx.access().hasEntrance && landedOn(ctx.building.arrivalShafts, ctx.rooms).length > 0;
}

function shared(ctx: LintContext): NavCache {
  let c = gridCache.get(ctx);
  if (!c) {
    c = {};
    gridCache.set(ctx, c);
  }
  return c;
}

/** Every way in `describe()` walks this storey from: what the lines across its passages are read by in each view. */
const allWays = (ctx: LintContext): AccessGraph =>
  walkedFromShafts(ctx.arrivalAccess(), ctx.building.arrivalShafts, ctx.rooms, ctx.ir);

/** Read the sides of the storey's passages as `describe()` does, before any rule reads them with a door wider
 *  (`readStoreysFirst`, RM9.1046). Nothing where demolished walls went unread: no walk is measured there. */
export function readStoreyPassages(ctx: LintContext): void {
  if (ctx.openRunsStop || ctx.rooms.length === 0) return;
  const { rooms, doors, openings, voids } = ctx;
  const stats: NavStats = ctx.work;
  readPassages(
    { rooms, walls: ctx.ir.walls, doors, openings, furniture: readWalk(ctx).solids, verticals: [], voids },
    allWays(ctx),
    ctx.building.arrivalShafts,
    stats,
    ctx.openRuns,
  );
}

/**
 * The circulation model a view reads: `"walk"` judged from the ways in the walk keeps (the
 * main entrance's, PS0.10), which `W_PATH_TOO_NARROW` reads for every room without a door of its
 * own from outside; `"nearest"` from every entrance, each room from its nearest, which
 * `W_PATH_TOO_NARROW` reads for a room that has one and `W_CIRCUITOUS_PATH` reads throughout
 * (owner decision, backlog C.3: one record, one route, the ratio taken from the nearest
 * entrance, as `describe().circulation` reports it). One model when the storey keeps every way
 * in; otherwise two, sharing one nav grid.
 */
function circulationOf(ctx: LintContext, from: "walk" | "nearest" = "walk"): CirculationModel | null {
  const access = from === "walk" ? ctx.walkAccess() : ctx.arrivalAccess();
  if (from === "nearest" && access === ctx.walkAccess()) return circulationOf(ctx, "walk");
  const cache = from === "walk" ? modelCache : nearestCache;
  if (cache.has(ctx)) return cache.get(ctx) ?? null;
  const ways = new Map<string, WayIn>();
  const passages = new Map<string, PassageHold>();
  const model = computeCirculation(
    ctx.rooms,
    ctx.ir.walls,
    ctx.doors,
    ctx.openings,
    walkOf(ctx).solids,
    // The storey's own arrivals, given only where no door from the ground is (PS0.3).
    walkedFromShafts(access, ctx.building.arrivalShafts, ctx.rooms, ctx.ir),
    ctx.rules.tolMm,
    undefined,
    risen(ctx),
    ctx.voids,
    // A storey with no front door is walked from the shafts that arrive on it, so these
    // rules measure it instead of going silent while reachability already treats those
    // landings as the storey's way in.
    ctx.building.arrivalShafts,
    // The nearest-entrance model, when it is a second one, is read for its rooms alone.
    { navCache: shared(ctx), routes: from === "walk", stats: ctx.work, ways, passages, allWays: allWays(ctx) },
    ctx.openRuns,
  );
  if (model) waysOf.set(model, ways);
  if (model) passagesOf.set(model, passages);
  cache.set(ctx, model);
  return model;
}

/** What a walk is measured over: the furniture it goes round, and the rooms it enters and never crosses. */
interface Ground {
  solids: RFurniture[];
  deadEnds?: ReadonlySet<string>;
}

/**
 * The walk's model with nothing in the reach-in closets (RM9.35), read for the closets' own rooms alone. Emptied, a
 * closet could be a way through to another room, so none is crossed: a closet's reading here never leads through
 * another one. `null` when none holds anything.
 */
function emptiedCirculation(ctx: LintContext): { model: CirculationModel | null; ground: Ground } | null {
  const all = walkOf(ctx).solids;
  const solids = walkedRound(ctx, all);
  if (solids === all) return null;
  const deadEnds = reachInRooms(ctx);
  const passages = new Map<string, PassageHold>();
  const model = computeCirculation(
    ctx.rooms,
    ctx.ir.walls,
    ctx.doors,
    ctx.openings,
    solids,
    walkedFromShafts(ctx.walkAccess(), ctx.building.arrivalShafts, ctx.rooms, ctx.ir),
    ctx.rules.tolMm,
    undefined,
    risen(ctx),
    ctx.voids,
    ctx.building.arrivalShafts,
    { routes: false, stats: ctx.work, deadEnds, passages, allWays: allWays(ctx) },
    ctx.openRuns,
  );
  if (model) passagesOf.set(model, passages);
  return { model, ground: { solids, deadEnds } };
}

/** The doors from outside that are no way in from the ground: onto an `outdoor balcony`, or over the roof of a
 *  storey below (`BuildingContext.roofDoors`). */
function offGroundDoors(ctx: LintContext): ReadonlySet<string> {
  const rects = new Map(ctx.rooms.map((r) => [r.id, roomBox(r)]));
  return new Set(
    entranceWays(ctx.access(), entranceInputs(ctx.ir, rects))
      .filter((w) => w.balcony || ctx.building.roofDoors?.has(w.doorId))
      .map((w) => w.doorId),
  );
}

/**
 * The rooms with a door of their own from outside that the walk does not keep as a way in:
 * each is judged by the full view (its own door is a way into it), so no message tells a room
 * with its own front-of-house or back door that no route reaches it. A door onto an `outdoor
 * balcony` is no door from outside: a room sealed behind its balcony slider reads as blocked.
 * Empty when the walk keeps every way in.
 */
function ownDoorRooms(ctx: LintContext): ReadonlyMap<string, string[]> {
  const keep = ctx.walkWays();
  const out = new Map<string, string[]>();
  if (keep === null) return out;
  const offGround = offGroundDoors(ctx);
  for (const e of ctx.access().edges) {
    if (!ctx.access().entrances.includes(e.doorId) || keep.has(e.doorId) || offGround.has(e.doorId)) continue;
    const room = e.between[0] === EXTERIOR_NODE ? e.between[1] : e.between[0];
    out.set(room, [...(out.get(room) ?? []), ...edgeIds(e)]);
  }
  return out;
}

/**
 * The closed remedy set for `W_PATH_TOO_NARROW`, sized against the ruleset minimum.
 *
 * None of these is a machine-applicable fix: widening a door rewrites a width the author
 * chose. When doors set the limit the hints name each one and the `width` that, applied to
 * every named door, was re-measured to clear the minimum ({@link attributeBottlenecks});
 * otherwise the bottleneck is a nav-grid CELL the model cannot attribute to one element. `arch repair` is deliberately not named; it clears wall
 * intrusions, swings, doorway landings and overlaps, not a route pinch, and pointing at a
 * tool that would report "nothing to do" is worse than silence.
 */
const narrowHints = (
  min: number,
  doors: readonly AccessEdge[] | null,
  ctx: LintContext,
  view: View,
  unreached: ReadonlySet<string>,
  pinch?: Pinch,
): string[] => [...narrowRemedies(min, doors, ctx, pinch), ...mainEntranceHint(ctx, view, unreached)];

/** The door or opening an edge stands for. */
const doorOf = (e: AccessEdge, ctx: LintContext): RDoor | undefined => {
  const c = connectorsById(ctx).get(e.doorId);
  return c?.kind === "door" ? c : undefined;
};

/** A door from outside as a hint names it: both leaves of a pair. */
const wayName = (id: string, ctx: LintContext): string =>
  edgeNames(ctx.access().edges.find((e) => edgeIds(e).includes(id)) ?? { doorId: id }, (x) => `\`${x}\``);

/** `min` on the plan's `grid`: the width a flight is widened to. */
const flightWidth = (min: number, ctx: LintContext): number =>
  ctx.ir.grid > 0 ? Math.ceil(min / ctx.ir.grid) * ctx.ir.grid : Math.ceil(min);

/** For a door on a stair landing, how to widen the stair where its flights are under `min`: a wider
 *  door there is no wider a way in. A turning stair writes one `width` for every flight, and no flight
 *  may be narrower across than it (`E_STAIR_WIDTH`), so the sizes alone or the clause alone will not do. */
function flightHint(e: AccessEdge, min: number, ctx: LintContext): string[] {
  const now = e.on && doorOf(e, ctx)?._foot?.width;
  return e.on && now !== undefined && now < min
    ? [
        `Write \`width ${fmt2(flightWidth(min, ctx))}\` on stair \`${e.on.stair}\` (now ${fmt2(now)}) on every storey it stands on, with each flight, and each landing where a flight meets it, at least ${mm(flightWidth(min, ctx))} mm across: the way in from its landing is no wider than its flights.`,
      ]
    : [];
}

/**
 * The line saying where the walk was measured from (PS0.10, `src/analyze/entrance.ts`): on a
 * walk-view warning, the main entrance and the doors from outside left out. Nothing when the
 * storey names no main entrance (the coverage report's `no-main-entrance` says so), on a storey
 * with one entrance or none, nor on a room judged by its own door (the full view), so those
 * read exactly as before. Ids are hints-only. What it says of each door left out is what the
 * measured walk found (`unreached`: the rooms the walk from the main entrance does not reach),
 * so it never contradicts a warning on that room.
 */
function mainEntranceHint(ctx: LintContext, view: View, unreached: ReadonlySet<string>): string[] {
  const fact = ctx.mainEntrance();
  if (fact === null) return [];
  // A refused fact is declared to the coverage report (`no-main-entrance`), not here.
  if (fact.door === null) return [];
  if (view.from !== "walk" || view.ways === null) return [];
  const keep = view.ways;
  const dropped = ctx.access().entrances.filter((id) => !keep.has(id));
  const edgeOf = new Map(ctx.access().edges.map((e) => [e.doorId, e]));
  if (dropped.length === 0) return [];
  const offGround = offGroundDoors(ctx);
  const roof = dropped.filter((id) => ctx.building.roofDoors?.has(id));
  const why =
    fact.basis === "street"
      ? "the hinged door on the `site` street side"
      : fact.basis === "entry-room"
        ? "the door into the entry, hall or circulation space"
        : `the only door from outside, garage and balcony doors aside${roof.length > 0 ? ", and doors over the storey below" : ""}`;
  const roomOf = (id: string): string | undefined => {
    const e = edgeOf.get(id);
    return e ? (e.between[0] === EXTERIOR_NODE ? e.between[1] : e.between[0]) : undefined;
  };
  const bal = dropped.filter((id) => offGround.has(id) && !roof.includes(id));
  const lost = dropped.filter((id) => !offGround.has(id) && unreached.has(roomOf(id) ?? ""));
  const kept = dropped.filter((id) => !offGround.has(id) && !lost.includes(id));
  const named = (id: string): string => wayName(id, ctx);
  const list = (ids: readonly string[]) => ids.map(named).join(", ");
  const parts = [`Measured from the main entrance ${named(fact.door)} (${why}).`];
  if (kept.length > 0)
    parts.push(
      `${kept.length === 1 ? "The other door from outside" : "The other doors from outside"}, ${list(kept)}, ${kept.length === 1 ? "is a way into its own room" : "are ways into their own rooms"} only, since the main entrance reaches ${kept.length === 1 ? "that room" : "those rooms"} from inside.`,
    );
  if (lost.length > 0)
    parts.push(
      `${list(lost)} ${lost.length === 1 ? "opens into a room" : "open into rooms"} the walk from the main entrance does not reach: ${lost.length === 1 ? "its" : "their"} own way in, not the way the plan is entered.`,
    );
  if (bal.length > 0)
    parts.push(`${list(bal)} ${bal.length === 1 ? "opens" : "open"} onto a balcony, which is no way in.`);
  if (roof.length > 0)
    parts.push(`${list(roof)} ${roof.length === 1 ? "opens" : "open"} over the storey below, which is no way in.`);
  return [parts.join(" ")];
}

/** What closes a walk on this storey: the grid goes around furniture and columns alike, and does not say
 *  which of the two a blocked room is owed to. */
function sealedBy(ctx: LintContext): string {
  if (!walkOf(ctx).columns) return "furniture and its clearances";
  return solidFurniture(ctx.furniture).length > 0
    ? "furniture or columns, with their clearances,"
    : "columns and their clearances";
}

/** What is known of a pinch no door is named for (RM9.553). */
interface Pinch {
  /** A way there passes only connectors that clear the minimum already: what narrows that one is no door. */
  doorsClear: boolean;
  /** Another way there has a connector under the minimum. */
  narrowElsewhere?: boolean;
  /** The furniture that stands where the walk is narrowest, and that place; without a place, the furniture that
   *  closes a doorway on the way. */
  pieces?: { names: string[]; at?: Point; together?: boolean };
  /** The two sides of a passage the walk is narrowest between: no piece of furniture, and no door. */
  sides?: PassageHold;
  /** The door from outside a stair or lift stands at, which can move instead. */
  moveDoor?: string;
  /** A stair or lift shuts that door, so a second one leaves the walk from it blocked. */
  shut?: boolean;
}

/** The passage a walk is held in, as the message names it. */
const passagePhrase = (ctx: LintContext, { roomId }: PassageHold): string => {
  const room = ctx.rooms.find((r) => r.id === roomId);
  const name = room ? ctx.nameOf(room) : `"${roomId}"`;
  // A room without a label is named by what it is: "the hall".
  return name.startsWith('"') ? `the passage ${name}` : name;
};

/** The two sides the walk is held between, and where. */
function betweenSides(ctx: LintContext, { sides, from, to }: PassageHold): string {
  const posts = walkOf(ctx).solids.filter((f) => WALK_COLUMN in f);
  const [a, b] = sides.map(({ wall, column }) =>
    wall !== undefined ? wallPhraseOf(ctx.ir.walls[wall]!) : `column "${posts[column!]!.id}"`,
  );
  const near = `near (${fmt2(Math.round((from.x + to.x) / 2))},${fmt2(Math.round((from.y + to.y) / 2))})`;
  return `between ${a === b ? `two faces of ${a}` : `${a} and ${b}`}, ${near}`;
}

/** The message clause for a walk held between two sides of a passage. */
const sidesClause = (ctx: LintContext, held: PassageHold): string =>
  ` — the bottleneck is ${passagePhrase(ctx, held)}, ${mm(Math.round(held.width))} mm clear ${betweenSides(ctx, held)}`;

/** What a passage's walls and columns are known by, whichever room the warning is on: each side, by the passage
 *  and the side it stands across from. */
const sidePlaces = (ctx: LintContext, { roomId, sides }: PassageHold): PinchPlace[] => {
  const posts = walkOf(ctx).solids.filter((f) => WALK_COLUMN in f);
  const [a, b] = sides.map(({ wall, column }) => (wall !== undefined ? ctx.ir.walls[wall]! : posts[column!]!).id);
  return [
    { id: a!, how: `in ${roomId} across from ${b}` },
    { id: b!, how: `in ${roomId} across from ${a}` },
  ];
};

/** The remedy for a pinch no door is named for. Whether a column can move is not in the plan. */
function pinchRemedy(min: number, ctx: LintContext, { doorsClear, pieces, sides }: Pinch): string {
  if (sides)
    return `${doorsClear ? "Widen" : "And widen"} ${passagePhrase(ctx, sides)} to at least ${mm(min)} mm clear ${betweenSides(ctx, sides)}.`;
  const left = `so ${mm(min)} mm of clear width survives.`;
  if (pieces) {
    const [a, b] = pieces.names;
    // Two pieces with no id can read alike.
    const which =
      b === undefined
        ? a
        : pieces.together || pieces.names.length > 2
          ? listedShort(pieces.names)
          : a === b
            ? `either ${a}, or both`
            : `${a}, ${b} or both`;
    if (pieces.at === undefined)
      return `Move ${which} clear of the doorway${b === undefined ? " it closes" : "s they close"}, ${left}`;
    const where = `near (${fmt2(pieces.at.x)},${fmt2(pieces.at.y)})`;
    return `Move ${which}, ${left} The walk is narrowest ${b === undefined ? "beside it" : "between them"}, ${where}.`;
  }
  const move = doorsClear ? "Move" : "Or move";
  if (!walkOf(ctx).columns) return `${move} the furniture pinching the route ${left}`;
  return solidFurniture(ctx.furniture).length > 0
    ? `${move} the furniture pinching the route, or lead the route clear of the columns, ${left}`
    : `${doorsClear ? "Lead" : "Or lead"} the route clear of the columns ${left}`;
}

/** What holds a door from outside narrower than it is clear (RM9.777): a phrase for the message, and its names
 *  for the hint. */
interface HeldEntrance {
  clause: string;
  /** What stands across the door, said of a door nothing fits through, where a stair or lift is among it. */
  across?: string;
  /** What has to move; absent where that was not measured. */
  names?: string[];
  /** The stairs and lifts among what holds the door, for a hint where what has to move was not measured. */
  closes: string[];
  /** All of them have to move: no one of them alone leaves the minimum. */
  together: boolean;
  /** Is a stair or lift among those the hint names? */
  runs: boolean;
  door: string;
}

/** How many pieces one doorway's hint tries out of it, one by one and then row by row. */
const MAX_HELD_TRIES = 8;

const runPhrase = (id: string, ctx: LintContext): string => {
  const v = ctx.verticals.find((x) => x.id === id);
  return v?.kind === "stair"
    ? stairName(v, ctx)
    : withStorey(v?.kind === "escalator" ? "the escalator" : "the lift", ctx);
};

const acrossDoor = (runs: readonly string[], ctx: LintContext): string =>
  `${listed(runs.map((id) => runPhrase(id, ctx)))} ${runs.length === 1 ? "stands" : "stand"} across the door from outside`;

const listed = (xs: readonly string[]): string =>
  xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0]!;

/** At most this many pieces are named in one sentence; the rest are counted. */
const MAX_NAMED = 3;

const listedShort = (xs: readonly string[]): string =>
  xs.length > MAX_NAMED + 1 ? `${xs.slice(0, MAX_NAMED).join(", ")} and ${xs.length - MAX_NAMED} more` : listed(xs);

/** Pays for what a hint reads at a doorway, out of the run's one count of it (`MAX_HINT_READS`). Past that count
 *  the hint names no piece and the rule files `hint-budget`. */
function heldPay(ctx: LintContext): (n: number) => boolean {
  const pay = doorwayPay(ctx.work, "doorwayHintReads");
  return (n) => {
    const paid = pay(n);
    if (!paid) ctx.skip("hint-budget");
    return paid;
  };
}

/** What furniture, a stair or a lift leaves of the entrance `way` a room is walked to through, when that is what
 *  holds the walk. A row with a column in it is told by the remedies for columns. */
function heldEntrance(ctx: LintContext, view: View, way: WayIn, min: number): HeldEntrance | null {
  const { entranceBy } = shared(ctx);
  const holds = (d: string): boolean => entranceBy?.has(d) === true && (way.width > 0 || entranceBy.get(d)!.left === 0);
  const door = way.doors.find(holds);
  const held = door && entranceBy?.get(door);
  const e = view.access.edges.find((x) => x.doorId === door);
  // Where the leaf is what holds the walk, the door is named and not the piece beside it.
  if (!held || !e || (way.gap ?? held.gap).width > way.width) return null;
  const { shapes } = held;
  // Where a wider gap leads nowhere, what stands beside the one the walk takes is what holds it.
  const gap = way.gap && way.gap.width < held.left ? way.gap : undefined;
  const by = gap?.by ?? held.by;
  if (by.length === 0 || by.some((i) => shapes[i]!.column)) return null;
  const { solids } = walkOf(ctx);
  const spoken = (i: number): string =>
    shapes[i]!.run === undefined ? `"${pieceName(solids[shapes[i]!.piece!]!)}"` : runPhrase(shapes[i]!.run!, ctx);
  const ref = (i: number): string =>
    shapes[i]!.run === undefined ? pieceRef(solids[shapes[i]!.piece!]!) : `\`${shapes[i]!.run}\``;
  const who = [...new Set(by.map(spoken))];
  const count = new Set(by.map((i) => shapes[i]!.run ?? i)).size;
  const pay = heldPay(ctx);
  // The hint names a piece only where the doorway without it was measured. A run goes with all its parts.
  const without = (is: readonly number[]): EntranceLeft | null => {
    if (!pay(2 * shapes.length)) return null;
    const runs = new Set(is.flatMap((i) => shapes[i]!.run ?? []));
    const gone = new Set(is);
    shapes.forEach((s, i) => {
      if (s.run !== undefined && runs.has(s.run)) gone.add(i);
    });
    return leftWithout(held, gone, pay);
  };
  // Of a doorway with another, wider gap, the one the walk takes is what has to widen.
  const mid = gap && { x: (gap.from.x + gap.to.x) / 2, y: (gap.from.y + gap.to.y) / 2 };
  const gapIn = (left: EntranceLeft): { width: number; by: number[] } | null => {
    if (!mid) return { width: left.left, by: left.by };
    const gaps = gapsOf(left, pay);
    return gaps && gapAt(gaps, mid);
  };
  const clears = (i: number): boolean => {
    const left = without([i]);
    return left !== null && (gapIn(left)?.width ?? 0) >= min;
  };
  const alone = by.length <= MAX_HELD_TRIES ? by.filter(clears) : [];
  const move = [...(alone.length > 0 ? alone : by)];
  let proved = alone.length > 0;
  for (let k = 0; !proved && k < MAX_HELD_TRIES; k++) {
    const next = without(move);
    const now = next && gapIn(next);
    if (!now) break;
    proved = now.width >= min;
    if (next.by.some((i) => shapes[i]!.column)) break;
    if (!proved) pushAll(move, now.by);
  }
  // Two pieces that read alike are counted, not named twice.
  const what = who.length === 1 && count > 1 ? `${count} pieces (${who[0]})` : listedShort(who);
  const runs = (is: readonly number[]): boolean => is.some((i) => shapes[i]!.run !== undefined);
  return {
    clause: ` — ${what} ${count === 1 ? "leaves" : "leave"} ${way.width > 0 ? `${mm(way.width)} mm` : "nothing"} of ${connectorPhrase(e, ctx, view)} clear`,
    ...(runs(by) ? { across: `${what} ${count === 1 ? "stands" : "stand"} across the door from outside` } : {}),
    ...(proved ? { names: [...new Set(byIsland(move, (i) => solids[shapes[i]!.piece ?? -1]).map(ref))] } : {}),
    closes: [...new Set(by.filter((i) => shapes[i]!.run !== undefined).map(ref))],
    together: alone.length === 0,
    runs: runs(move),
    door: wayName(e.doorId, ctx),
  };
}

/**
 * The nodes joined by connectors that all clear the minimum, as a label per node: two with one label have a way
 * between them no door narrows. `outside` joins through the exterior too, as a walk from outside may; a route
 * from room to room stays in.
 */
function clearParts(edges: readonly AccessEdge[], min: number, outside: boolean): (id: string) => string {
  const next = new Map<string, string[]>();
  for (const e of edges) {
    const [a, b] = e.between;
    if (e.ambiguous || a === "" || b === "" || clearOf(e) < min) continue;
    if (!outside && (a === EXTERIOR_NODE || b === EXTERIOR_NODE)) continue;
    for (const [from, to] of [
      [a, b],
      [b, a],
    ] as const) {
      const l = next.get(from);
      if (l) l.push(to);
      else next.set(from, [to]);
    }
  }
  const label = new Map<string, string>();
  for (const start of next.keys()) {
    if (label.has(start)) continue;
    label.set(start, start);
    const open = [start];
    for (let n = open.pop(); n !== undefined; n = open.pop())
      for (const m of next.get(n)!)
        if (!label.has(m)) {
          label.set(m, start);
          open.push(m);
        }
  }
  return (id) => label.get(id) ?? id;
}

/**
 * The nodes another way to which, from `from`, has a connector under the minimum: a way that passes no node
 * twice. Two connectors lie on one such way when they are in one biconnected part of the graph, so the parts are
 * found once (Tarjan), and a node is told by the parts any one way to it passes. Reads each connector twice.
 */
function narrowWays(edges: readonly AccessEdge[], min: number, from: readonly string[]): (id: string) => boolean {
  const START = "\0start";
  const links = [
    ...from.map((id) => ({ ends: [START, id] as const, narrow: false })),
    ...edges
      .filter((e) => !e.ambiguous && e.between[0] !== "" && e.between[1] !== "" && e.between[0] !== e.between[1])
      .map((e) => ({ ends: e.between, narrow: clearOf(e) < min })),
  ];
  const at = new Map<string, number[]>();
  links.forEach(({ ends }, i) => {
    for (const n of ends) {
      const l = at.get(n);
      if (l) l.push(i);
      else at.set(n, [i]);
    }
  });
  // Depth first from the start: `low` is the earliest node a subtree reaches back to.
  const seen = new Map<string, number>([[START, 0]]);
  const low = new Map<string, number>([[START, 0]]);
  const read = new Set<number>();
  const open: number[] = [];
  /** By node: does the part of the link it was found by hold a narrow one? And the node before it. */
  const part = new Map<string, boolean>();
  const before = new Map<string, string>();
  const stack: Array<{ n: string; next: number; via: number }> = [{ n: START, next: 0, via: -1 }];
  const found = new Map<string, number>();
  for (let top = stack[stack.length - 1]; top; top = stack[stack.length - 1]) {
    const i = (at.get(top.n) ?? [])[top.next++];
    if (i !== undefined) {
      if (read.has(i)) continue;
      read.add(i);
      open.push(i);
      const [a, b] = links[i]!.ends;
      const m = a === top.n ? b : a;
      const was = seen.get(m);
      if (was !== undefined) {
        low.set(top.n, Math.min(low.get(top.n)!, was));
        continue;
      }
      seen.set(m, seen.size);
      low.set(m, seen.size - 1);
      before.set(m, top.n);
      found.set(m, i);
      stack.push({ n: m, next: 0, via: i });
      continue;
    }
    stack.pop();
    const up = stack[stack.length - 1];
    if (!up) break;
    low.set(up.n, Math.min(low.get(up.n)!, low.get(top.n)!));
    if (low.get(top.n)! < seen.get(up.n)!) continue;
    // `up` cuts this part off: its links are those opened since the one that led into it.
    const mine = open.splice(open.lastIndexOf(top.via));
    const narrow = mine.some((k) => links[k]!.narrow);
    for (const k of mine) for (const n of links[k]!.ends) if (found.get(n) === k) part.set(n, narrow);
  }
  return (id) => {
    for (let n: string | undefined = id; n !== undefined && n !== START; n = before.get(n))
      if (part.get(n)) return true;
    return false;
  };
}

/** What is left of {@link MAX_PINCH_MEASURES}, by the run's own work counters, which every storey's context and
 *  every copy of one share. */
const PINCH_LEFT = new WeakMap<object, { left: number }>();

/**
 * The furniture at the narrowest place of the walk to each of `rooms` (RM9.553). The place is read off a grid
 * for a body of no width; the pieces are the nearest one there and another as near, on the walk's other side.
 * The second grid has all of them out of it, so they are named only where that proves them: the walk clears the
 * minimum then, and every room's pieces are the same ones. Where they differ, one room's may clear only with
 * another's gone, and none is named. Never a column.
 */
function pinchPieces(
  ctx: LintContext,
  rooms: ReadonlySet<string>,
  view: View,
  min: number,
  /** What those rooms' readings went round, and the rooms they did not cross. */
  { solids, deadEnds }: Ground = walkOf(ctx),
): ReadonlyMap<string, NonNullable<Pinch["pieces"]>> {
  const out = new Map<string, NonNullable<Pinch["pieces"]>>();
  const stands = new Set(solids);
  const pieces = solidFurniture(ctx.furniture).filter((f) => stands.has(f));
  if (rooms.size === 0 || pieces.length === 0) return out;
  const budget = ctx.building.pinchMeasures ?? PINCH_LEFT.get(ctx.work) ?? { left: MAX_PINCH_MEASURES };
  if (!ctx.building.pinchMeasures) PINCH_LEFT.set(ctx.work, budget);
  if (budget.left < 2) {
    ctx.skip("hint-budget");
    return out;
  }
  budget.left -= 2;
  const measure = (left: RFurniture[], narrowest?: Map<string, Point>): Map<string, number> =>
    roomBottlenecks(
      ctx.rooms,
      ctx.ir.walls,
      ctx.doors,
      ctx.openings,
      left,
      walkedFromShafts(view.access, ctx.building.arrivalShafts, ctx.rooms, ctx.ir),
      ctx.rules.tolMm,
      risen(ctx),
      ctx.voids,
      ctx.building.arrivalShafts,
      undefined,
      ctx.work,
      ctx.openRuns,
      deadEnds,
      narrowest,
      allWays(ctx),
    );
  const places = new Map<string, Point>();
  measure(solids, places);
  const found = new Map<string, RFurniture[]>();
  const away = new Set<RFurniture>();
  // A walk with no gap at all has no narrowest place: what stands before a doorway closes it.
  const depth = ctx.rules.doorwayLandingMm;
  const before = (edges: readonly AccessEdge[]): RFurniture[] => {
    const zones = edges.flatMap((e) => {
      const c = connectorsById(ctx).get(e.doorId);
      const zone = c && wholeLandingRect(c, depth);
      return zone ? [zone] : [];
    });
    return pieces.filter((f) => zones.some((z) => partIn(ctx, f, z)));
  };
  let anywhere: RFurniture[] | undefined;
  for (const roomId of rooms) {
    if (places.has(roomId)) continue;
    let set = before(view.access.edges.filter((e) => e.between.includes(roomId)));
    if (set.length === 0) set = anywhere ??= before(view.access.edges);
    if (set.length === 0 || set.length > 2) continue;
    found.set(roomId, set);
    for (const f of set) away.add(f);
  }
  for (const [roomId, p] of places) {
    if (!rooms.has(roomId)) continue;
    const near = solids
      .map((f) => {
        const box = distPointToRect(p, { x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h });
        // No nearer than its box, so one past the width asked for keeps the box's distance.
        const poly = box > min ? undefined : footprintOutline(f);
        if (!poly || !takeOutline(ctx)(poly.length)) return { f, d: box };
        return { f, d: pointInPolygon(p.x, p.y, poly) ? 0 : distToPolygonEdge(p, poly) };
      })
      .sort((a, b) => a.d - b.d);
    const first = near[0]!;
    if (WALK_COLUMN in first.f || first.d > min / 2) continue;
    // The place is a cell's centre, so the two sides of one gap can read a cell apart.
    const other = near[1];
    const pair =
      other &&
      !(WALK_COLUMN in other.f) &&
      other.d <= min / 2 &&
      first.d + other.d < min &&
      facing(first.f, other.f, p);
    const set = pair ? [first.f, other.f] : [first.f];
    found.set(roomId, set);
    for (const f of set) away.add(f);
  }
  if (found.size === 0 || outlinesUnread(ctx) || [...found.values()].some((set) => set.length !== away.size))
    return out;
  const without = measure(solids.filter((f) => !away.has(f)));
  for (const [roomId, set] of found) {
    if ((without.get(roomId) ?? 0) < min) continue;
    const at = places.get(roomId);
    out.set(roomId, { names: byIsland(set, (f) => f).map((f) => pieceRef(f)), ...(at ? { at } : {}) });
  }
  return out;
}

/** Do `a` and `b` stand on two sides of `p`, across the page or down it? */
function facing(a: RFurniture, b: RFurniture, p: Point): boolean {
  const split = (k: "x" | "y", s: "w" | "h"): boolean => {
    const [lo, hi] = a.at[k] < b.at[k] ? [a, b] : [b, a];
    return lo.at[k] + lo.size[s] <= p[k] && hi.at[k] >= p[k];
  };
  return split("x", "w") || split("y", "h");
}

/** `list` with each island named once: its stools go with its worktop, or else with the first of them. What is no stool
 *  stays, two pieces that read alike included. */
function byIsland<T>(list: readonly T[], pieceOf: (x: T) => RFurniture | undefined): T[] {
  const named = new Set(list.map(pieceOf));
  return list.filter((x) => {
    const of = pieceOf(x)?._seat?.of;
    return of === undefined || named.size < named.add(of).size;
  });
}

/** A piece as a hint names it: its id when written, else its label or category. */
const pieceRef = (f: RFurniture): string =>
  f._seat ? `island \`${f.id}\`` : f._idAuthored ? `\`${f.id}\`` : `"${pieceName(f)}"`;

function narrowRemedies(
  min: number,
  doors: readonly AccessEdge[] | null,
  ctx: LintContext,
  pinch: Pinch = { doorsClear: false },
): string[] {
  // A door on a stair landing may need the stair widened, the door, or both.
  const flights = [...new Set((doors ?? []).flatMap((e) => flightHint(e, min, ctx)))];
  const wider = (doors ?? []).filter((e) => widens(e, ctx));
  const several = flights.length + wider.length > 1;
  return doors === null
    ? [
        ...(pinch.doorsClear ? [] : [`Widen the tightest door/opening on the way to at least ${mm(min)} mm.`]),
        pinchRemedy(min, ctx, pinch),
        ...(pinch.moveDoor ? [`Or move ${pinch.moveDoor} along its wall to where the floor inside it is clear.`] : []),
        ...(pinch.doorsClear && pinch.narrowElsewhere
          ? [`Or widen the tightest door/opening on another way there until it is at least ${mm(min)} mm clear.`]
          : []),
        // The plan is still entered by the door a stair closes, whatever other door the room gets.
        ...(pinch.shut
          ? []
          : ["Or add a second way in (another door or a leafless `opening`) so the pinch is avoidable."]),
      ]
    : [
        ...flights,
        ...wider.map((e) => widerHint(e, ctx, several ? "" : `, which lets the walk clear the ${mm(min)} mm minimum`)),
        // A set is what was measured; that it needs every member is not claimed.
        ...(several
          ? [`With these widened together the walk clears the ${mm(min)} mm minimum.`]
          : flights.map(() => `With it widened the walk clears the ${mm(min)} mm minimum.`)),
        "Or add a second way in (another door or a leafless `opening`) so the pinch is avoidable.",
      ];
}

/** How to widen the connector `e` to what the minimum needs; `clears` says what that does, or nothing. */
function widerHint(e: AccessEdge, ctx: LintContext, clears: string): string {
  if (e.leaves) return widerPairHint(e, e.leaves, ctx, clears);
  const sized = sizedDoor(e, ctx);
  if (sized) {
    const to = refitted(sized, clearingWidth(e, ctx), ctx);
    const sizes = (
      [
        ["width", to.width, sized.width],
        ["leaf", to.leaf, sized.leaf],
        ["clear opening", to.clearOpening, sized.clearOpening],
      ] as const
    ).flatMap(([word, v, now]) =>
      v !== undefined && now !== undefined && v !== now ? [`\`${word} ${mm(v)}\` (now ${mm(now)})`] : [],
    );
    const list = sizes.length > 1 ? `${sizes.slice(0, -1).join(", ")} and ${sizes[sizes.length - 1]}` : sizes[0];
    return `Widen door "${e.doorId}" to ${list}${clears}.`;
  }
  const derived = openingClauseOf(connectorsById(ctx).get(e.doorId));
  const what = derived ? `the opening ${derived} derives (give it a \`width\`)` : `${e.kind} "${e.doorId}"`;
  const half = mm(clearingWidth(e, ctx) / 2);
  const leaf = opensInMiddle(doorOf(e, ctx))
    ? `; the middle two of its four panels move, so a person passes through half of it, ${half}`
    : edgeLeaves(e, ctx) === 2
      ? `; ${pairOf(e, ctx).name}, so each ${pairOf(e, ctx).leaf} is ${half}: a person passes through one`
      : "";
  return `Widen ${what} to \`width ${mm(clearingWidth(e, ctx))}\` (now ${mm(e.nominalWidth)}${leaf})${clears}.`;
}

/**
 * How to widen a doorway drawn as two leaves (RM1.3c): as one `door … double` where the pair stands,
 * since two leaves widened in place would overlap. It is the doorway {@link attributeBottlenecks}
 * re-measured.
 */
function widerPairHint(e: AccessEdge, leaves: readonly [string, string], ctx: LintContext, clears: string): string {
  const [a, b] = leaves.map((id) => connectorsById(ctx).get(id));
  const at = pairDoor(e, ctx, clearingWidth(e, ctx))!.at;
  return (
    `Write the double door \`${leaves[0]}\` and \`${leaves[1]}\` make as one \`door ... double\` with ` +
    `\`width ${mm(clearingWidth(e, ctx))}\` at (${fmt2(at.x)},${fmt2(at.y)}), in place of both (now ` +
    `${mm(a!.width)} and ${mm(b!.width)}), so each leaf is ${mm(clearingWidth(e, ctx) / 2)}: a person passes through one${clears}.`
  );
}

/**
 * A pair of leaves as the one `double` door `width` wide that would replace it, at the pair's centre
 * as the resolver would read it written: on the plan's `grid`. Where that point leaves a slanted
 * wall it stands at a leaf's own centre on the grid, or, with none there either, at the centre.
 */
function pairDoor(e: AccessEdge, ctx: LintContext, width: number): RDoor | undefined {
  const byId = connectorsById(ctx);
  const d = edgeConnector(e, byId);
  if (d?.kind !== "door") return undefined;
  const g = ctx.ir.grid;
  const h = d.host;
  let at = d.at;
  if (g > 0 && h) {
    const len = Math.hypot(h.b.x - h.a.x, h.b.y - h.a.y);
    const onWall = (p: Point): boolean =>
      Math.abs((h.b.x - h.a.x) * (p.y - h.a.y) - (h.b.y - h.a.y) * (p.x - h.a.x)) <= MEET_TOL_MM * len;
    at =
      [d.at, ...edgeIds(e).map((id) => byId.get(id)!.at)]
        .map((p) => ({ x: snapToGrid(p.x, g), y: snapToGrid(p.y, g) }))
        .find(onWall) ?? d.at;
  }
  return { ...d, at, width, doorKind: "double", leaf: undefined, clearOpening: undefined };
}

/** One run a storey walked from its shafts is reached by, narrower than the minimum. */
interface NarrowRun {
  id: string;
  kind: string;
  /** Its width across the edge a person steps off at (the walk's seed there). */
  width: number;
  /** The clause that clears the minimum, quoted as the statement writes it (`size`, or a stair's
   *  written `width`, with its `size` when the footprint is too narrow for it), or null for a run
   *  whose flight is a block stair's (its width is not one clause of its own). */
  size: string | null;
}

/**
 * The runs a storey is walked from (PS0.3: it has no door from the ground), when even the widest
 * is narrower than `min`: then the walk onto the storey is no wider than that run, and no door on
 * any way in can clear it (RM1.3b; `garden-house`'s 800 mm flight against the 900 mm advisory
 * minimum). `null` on every other storey, so their warnings read as they did.
 */
function narrowArrivals(
  ctx: LintContext,
  min: number,
): { widest: number; runs: NarrowRun[]; doorCap: ReadonlyMap<string, number> } | null {
  const landed = landedOn(ctx.building.arrivalShafts, ctx.rooms);
  if (landed.length === 0) return null;
  let widest = 0;
  const runs: NarrowRun[] = [];
  const grid = ctx.ir.grid;
  const need = grid > 0 ? Math.ceil(min / grid) * grid : Math.ceil(min);
  for (const a of landed) {
    const across = a.edges.map((e) => ({ e, w: runWidth(a.flight, e) }));
    const w = maxOf(across.map((x) => x.w));
    widest = Math.max(widest, w);
    if (runs.some((r) => r.id === a.run.id)) continue;
    const { w: sw, h: sh } = a.run.size;
    // Every edge stepped off at runs along the same dimension, or no one `size` names it.
    const along = new Set(across.map((x) => (x.e === "top" || x.e === "bottom" ? "w" : "h")));
    let size: string | null = null;
    if (a.flight === a.run && along.size === 1) {
      const footprint = along.has("w") ? `size ${fmt2(need)}x${fmt2(sh)}` : `size ${fmt2(sw)}x${fmt2(need)}`;
      // A stair that writes its flight `width` is widened by that clause (and its `size` too when
      // the footprint is narrower than the width it needs); `runWidth` reads the same `width`.
      const cross = along.has("w") ? sw : sh;
      size =
        a.run.kind === "stair" && a.run._widthAuthored
          ? need <= cross
            ? `width ${fmt2(need)}`
            : `${footprint} width ${fmt2(need)}`
          : footprint;
    }
    runs.push({ id: a.run.id, kind: a.run.kind, width: w, size });
  }
  if (widest >= min) return null;
  // Each room's door-only capacity from the rooms the runs land in (the walk view's doors, a
  // balcony walked through): widening the run alone clears a room only where every door on its
  // widest way in already clears the minimum. Walked through and not from, each balcony is its
  // own node (`storeyWalkDigraph`), as the walk itself is: a door onto one balcony is no way to a
  // room opening only onto another.
  const g = storeyWalkDigraph(
    ctx.rooms.map((r) => r.id),
    ctx.walkAccess().edges,
    ctx.ir,
    false,
  );
  const doorCap = bestPaths(g, {
    s: MAX_MIN,
    weight: clearOf,
    sources: [...new Set(landed.map((a) => a.roomId))].map((id) => [id, Number.POSITIVE_INFINITY] as const),
    rank: () => 0,
  }).value;
  return { widest, runs, doorCap };
}

/**
 * Each room's walk reading with every narrow arriving run widened to clear `min` across the edge a
 * person steps off at (the change {@link narrowRunHint} quotes), re-measured on the walk's own grid
 * as a door attribution is: the run is only named as THE bottleneck where this reading clears, so
 * furniture pinching the landing at the run's width is never blamed on the run. One re-measure,
 * drawn from the run's shared count (`MAX_ATTRIBUTION_MEASURES`, after the door attributions);
 * `null` when none is left, and then the run is not named.
 */
function readingsWithRunsWidened(
  ctx: LintContext,
  min: number,
  view: View,
  measures: { left: number; storeys: number },
  /** What the reading this re-measures went round, and the rooms it did not cross. */
  { solids, deadEnds }: Ground = walkOf(ctx),
): ReadonlyMap<string, number> | null {
  if (measures.left <= 0) return null;
  measures.left--;
  const grid = ctx.ir.grid;
  const need = grid > 0 ? Math.ceil(min / grid) * grid : Math.ceil(min);
  const narrow = new Set(
    landedOn(ctx.building.arrivalShafts, ctx.rooms)
      .filter((a) => a.flight === a.run && maxOf(a.edges.map((e) => runWidth(a.flight, e))) < min)
      .map((a) => a.run.id),
  );
  const alongOf = new Map(
    ctx.building.arrivalShafts.map((a) => [a.run.id, a.edges.every((e) => e === "top" || e === "bottom") ? "w" : "h"]),
  );
  const widen = <V extends RVertical>(v: V): V => {
    if (!narrow.has(v.id)) return v;
    const w = alongOf.get(v.id) === "w";
    const size = w ? { w: Math.max(v.size.w, need), h: v.size.h } : { w: v.size.w, h: Math.max(v.size.h, need) };
    return v.kind === "stair" ? { ...v, size, width: Math.max(v.width, need) } : { ...v, size };
  };
  // A run that is its own flight stays so (one object), as `shaftsInFrame` reads it.
  const arrivals = ctx.building.arrivalShafts.map((a) => {
    const run = widen(a.run);
    return { ...a, run, flight: a.flight === a.run ? run : a.flight };
  });
  return roomBottlenecks(
    ctx.rooms,
    ctx.ir.walls,
    ctx.doors,
    ctx.openings,
    solids,
    walkedFromShafts(view.access, arrivals, ctx.rooms, ctx.ir),
    ctx.rules.tolMm,
    risen(ctx).map(widen),
    ctx.voids,
    arrivals,
    undefined,
    ctx.work,
    ctx.openRuns,
    deadEnds,
    undefined,
    allWays(ctx),
  );
}

/** The hint naming the narrow runs ({@link narrowArrivals}): `lead` opens it. */
function narrowRunHint(lead: string, min: number, runs: readonly NarrowRun[]): string {
  const each = runs.map(
    (r) =>
      `${r.kind} \`${r.id}\` (now ${mm(r.width)} mm${r.size ? `; \`${r.size}\` on every storey it stands on` : ""})`,
  );
  return `${lead} ${runs.length === 1 ? each[0] : `one of ${each.join(", ")}`} to at least ${mm(min)} mm across the edge a person steps off at: no door on the way can clear the walk while the way onto this storey is narrower than the minimum.`;
}

/**
 * The narrowest width, on the plan's `grid` module, at which this connector stops being a
 * pinch: a door must also clear `W_DOOR_CLEARANCE` ({@link passableDoorWidthMm}, the same
 * number the swing rule's narrowing hint is bounded by); an opening keeps its whole width.
 * Rounded UP to the module because the resolver snaps a written width to it. A door on a stair landing
 * that is wide enough itself keeps its width: its flight is the pinch ({@link flightHint}).
 */
function clearingWidth(e: AccessEdge, ctx: LintContext): number {
  // A `double` door passes through one leaf: both leaves must be the passable width.
  const need =
    e.kind === "door" ? edgeLeaves(e, ctx) * passableDoorWidthMm(ctx.rules) : Math.ceil(ctx.rules.minPathClearWidthMm);
  if (need <= e.nominalWidth && (e.on || sizedDoor(e, ctx) || shared(ctx).columnGaps?.has(e.doorId)))
    return e.nominalWidth;
  const grid = ctx.ir.grid;
  return grid > 0 ? Math.ceil(need / grid) * grid : need;
}

/** The door of an edge where it writes `leaf` or `clear opening`: its `width` alone does not say what it leaves. */
const sizedDoor = (e: AccessEdge, ctx: LintContext): RDoor | undefined => {
  const d = e.leaves ? undefined : doorOf(e, ctx);
  return d && (d.leaf !== undefined || d.clearOpening !== undefined) ? d : undefined;
};

/** `d` in a doorway `width` wide, with each size it writes of its own brought up to what the minimum needs. */
function refitted(d: RDoor, width: number, ctx: LintContext): RDoor {
  return {
    ...d,
    width,
    ...(d.leaf !== undefined ? { leaf: Math.max(d.leaf, passableDoorWidthMm(ctx.rules)) } : {}),
    ...(d.clearOpening !== undefined
      ? { clearOpening: Math.max(d.clearOpening, leavesOf(d) * Math.ceil(ctx.rules.minPathClearWidthMm)) }
      : {}),
  };
}

/** What the door of an edge leaves by its own sizes, whatever flight it stands on. */
function ownClear(e: AccessEdge, ctx: LintContext): number {
  const d = sizedDoor(e, ctx);
  return d
    ? (leafClearOpening(d) ?? estimatedClear(d))
    : connectorClearWidth("door", e.nominalWidth, DEFAULT_CLEAR_ALLOWANCE_MM, edgeLeaves(e, ctx));
}

/** Does {@link widerHint} have anything to change on this connector? */
function widens(e: AccessEdge, ctx: LintContext): boolean {
  const width = clearingWidth(e, ctx);
  if (width !== e.nominalWidth) return true;
  const d = sizedDoor(e, ctx);
  if (!d) return false;
  const to = refitted(d, width, ctx);
  return to.leaf !== d.leaf || to.clearOpening !== d.clearOpening;
}

/**
 * The door PATH a room's walk is attributed to (entrance first), or `null`. Never quoted on its
 * own: {@link attributeBottlenecks} takes candidate sets from it and verifies them first.
 *
 * Built on the DOOR graph: rooms joined by their connectors, each weighted by its clear width,
 * walked from exactly the sources the circulation model walks from (the exterior through the
 * front doors; ONLY on a storey with no front door, the rooms its shafts arrive in, at their
 * own measured width: `computeCirculation`'s `viaShaft`). A widest-path search gives each
 * room a door-only capacity and one path to it; ties keep the first label settled, so the path
 * is deterministic but not guaranteed to have the fewest doors (ranking by width then door
 * count is not isotone, `src/algebra/semiring.ts`). The path is returned only when:
 *   - the room's reading equals its door capacity (otherwise furniture inside it sets it), and
 *   - every room the path passes through either reads its own door capacity or reads wider
 *     than this room (otherwise furniture in a room on the way could be the pinch).
 */
function bottleneckDoors(
  ctx: LintContext,
  widthOf: ReadonlyMap<string, number>,
  graph: ReturnType<typeof accessDigraph>,
): (roomId: string) => AccessEdge[] | null {
  const order = new Map<string, number>([
    [EXTERIOR_NODE, -1],
    ...ctx.rooms.map((r, i) => [r.id, i] as [string, number]),
  ]);
  const cap = new Map<string, number>();
  const hops = new Map<string, number>();
  const via = new Map<string, AccessEdge>();
  const prev = new Map<string, string>();
  const viaShaft = balconiesOnlyWalkedFromShafts(ctx);
  if (!viaShaft && graph.out(EXTERIOR_NODE).length) {
    cap.set(EXTERIOR_NODE, Number.POSITIVE_INFINITY);
    hops.set(EXTERIOR_NODE, 0);
  }
  // Arrival rooms are a source only where the circulation model makes them one.
  for (const id of ctx.access().hasEntrance && !viaShaft ? [] : ctx.building.arrivalRooms) {
    const w = widthOf.get(id);
    if (w !== undefined && !cap.has(id)) {
      cap.set(id, w);
      hops.set(id, 0);
    }
  }
  const done = new Set<string>();
  // A non-source with only the incoming edge has no onward relaxation. Its final
  // label and predecessor stand without putting it in the frontier.
  const pending = new Set(cap.keys());
  while (pending.size) {
    let u: string | null = null;
    for (const n of pending) {
      const c = cap.get(n)!;
      if (
        u === null ||
        c > cap.get(u)! ||
        (c === cap.get(u)! &&
          (hops.get(n)! < hops.get(u)! || (hops.get(n) === hops.get(u) && (order.get(n) ?? 0) < (order.get(u) ?? 0))))
      )
        u = n;
    }
    if (u === null) break;
    pending.delete(u);
    done.add(u);
    for (const { to: v, w: e } of graph.out(u)) {
      if (v === u || done.has(v) || v === EXTERIOR_NODE) continue;
      const nc = Math.min(cap.get(u)!, clearOf(e));
      const nh = hops.get(u)! + 1;
      const oc = cap.get(v);
      if (oc === undefined || nc > oc || (nc === oc && nh < hops.get(v)!)) {
        cap.set(v, nc);
        hops.set(v, nh);
        if (graph.out(v).length > 1) pending.add(v);
        via.set(v, e);
        prev.set(v, u);
      }
    }
  }
  return (roomId: string): AccessEdge[] | null => {
    const w = widthOf.get(roomId);
    const c = cap.get(roomId);
    if (w === undefined || c === undefined || Math.round(c) !== w) return null;
    const path: AccessEdge[] = [];
    for (let n = roomId; via.has(n); n = prev.get(n)!) {
      const e = via.get(n)!;
      path.push(e);
      const up = prev.get(n)!;
      if (up !== EXTERIOR_NODE) {
        const wu = widthOf.get(up);
        // A room on the way whose reading is under its door capacity has a furniture pinch;
        // it can only be THE pinch if it is no wider than the room's own reading.
        if (wu === undefined || (wu <= w && wu !== Math.round(cap.get(up)!))) return null;
      }
    }
    return path.reverse();
  };
}

/**
 * A connector at the width the walk read it at: an unequal pair of leaves of which furniture leaves
 * only the narrower one is that leaf's (`NavGrid.narrowLeaf`, cards RM9.519 and RM9.541), which the
 * edge's own width, the wider leaf's, does not show. A column at the threshold can limit
 * either leaf reading. The access graph itself keeps the door's intrinsic estimate.
 */
function asRead(ctx: LintContext, e: AccessEdge): AccessEdge {
  const { grid, columnGaps } = shared(ctx);
  const leaf = grid?.narrowLeaf?.has(e.doorId) ? narrowerLeaf(e, connectorsById(ctx))?.clear : undefined;
  const clear = Math.min(leaf ?? clearOf(e), columnGaps?.get(e.doorId) ?? Infinity);
  return clear < clearOf(e) ? { ...e, estimatedClearWidth: clear, clearOpening: undefined } : e;
}

/**
 * A route's pinch is PROVABLY a connector of one of its end rooms when that room's widest
 * connector is exactly the route's width: a route leaves its origin's floor and enters its
 * destination's through one of their connectors, so it passes one at least that narrow. The
 * connectors of that width are the candidates. Used only to recognise a pinch already
 * reported, never to name one.
 */
function endConnectorsAt(ctx: LintContext, roomId: string, width: number): AccessEdge[] | null {
  if (ctx.building.arrivalRooms.includes(roomId)) return null;
  const mine = ctx
    .access()
    .edges.filter((e) => !e.ambiguous && e.between.includes(roomId))
    .map((e) => asRead(ctx, e));
  if (mine.length === 0) return null;
  if (Math.round(maxOf(mine.map((e) => clearOf(e)))) !== width) return null;
  return mine.filter((e) => Math.round(clearOf(e)) === width);
}

/**
 * A door between two halls can hold a bedroom-to-bath route without touching either end room.
 * Find a column pinch on one indoor way that carries the reading. It must be the same doorway
 * on every such way if taking it out disconnects the rooms. Never infer that from width alone.
 * One adjacency list per storey, at most two linear searches per matching route.
 */
function columnOnRoute(ctx: LintContext) {
  const gaps = shared(ctx).columnGaps;
  if (!gaps) return undefined;
  const widths = new Set([...gaps.values()].map(Math.round));
  const edges = ctx
    .access()
    .edges.filter((e) => !e.exterior)
    .map((e) => asRead(ctx, e));
  const graph = accessDigraph(
    ctx.rooms.map((r) => r.id),
    edges,
  );
  return (from: string, to: string, width: number): string | undefined => {
    if (!widths.has(width)) return undefined;
    // null means connected without a matching column pinch, undefined means disconnected.
    const cross = (without?: string): string | null | undefined => {
      const reached = new Map<string, string | null>([[from, null]]);
      for (const [room, via] of reached) {
        if (room === to) return via;
        for (const { to: next, w: e } of graph.out(room)) {
          if (reached.has(next) || e.doorId === without) continue;
          const clear = Math.round(clearOf(e));
          if (clear < width) continue;
          const pinch = clear === width && gaps.get(e.doorId) === clearOf(e);
          reached.set(next, pinch ? e.doorId : via);
        }
      }
      return undefined;
    };
    const door = cross();
    return door && cross(door) === undefined ? door : undefined;
  };
}

/** One candidate set's identity: its connector ids, sorted. The ONE key this module uses. */
const setKey = (set: readonly AccessEdge[]): string =>
  set
    .map((e) => e.doorId)
    .sort()
    .join("\u0000");

/**
 * The doors to name for each warned room's pinch, VERIFIED before any is quoted: a set is
 * named only if, with every door in it widened to the width its hint quotes
 * ({@link clearingWidth}), the room's walk clears the minimum on a rebuilt circulation model.
 *
 * Candidates per room, in order: the widest door path's connectors as narrow as the reading
 * ({@link bottleneckDoors}); those plus the room's own doors of that width (two tied ways in);
 * the room's own tied doors alone; and every connector on the path under the minimum, each at
 * its own clearing width (a front door at 840 mm before a 740 mm bedroom door, under the
 * accessibility profile, needs both).
 *
 * The cost is bounded by COUNTS. Widening is monotone (a wider door can only widen a walk), so:
 *   1. the door graph first: a room whose door-only capacity with every candidate widened stays
 *      under the minimum cannot clear, and costs no grid at all (and again per tier below);
 *   2. then tier by tier — every remaining room's first candidate set, then its second, … —
 *      ONE union model per tier with every door of that tier widened ({@link roomBottlenecks},
 *      the readings alone): a room that does not clear there does not clear with its own
 *      subset either, and moves on to its next tier;
 *   3. a room that does clear there is settled by that same model when its reading AVOIDING
 *      every other widened door's doorway and entrance still clears (`roomBottlenecks`'
 *      `avoiding`: the walk it took if that already avoids them, else one more search on the
 *      same grid) — a lower bound on its reading with only its own set widened;
 *   4. otherwise the rooms left are measured again together, and at last one alone.
 * Every model in 2 and 4 counts against {@link MAX_ATTRIBUTION_MEASURES} per run, and on a
 * multi-storey plan each later storey keeps one for its own first union; past it the remaining
 * rooms get the unattributed hints. Step 3 reads the walk the grid measured, not the door
 * graph: a walk can step into another doorway's carved band to pass furniture beside it, which
 * no door-graph path shows (`test/lint-fix-texts.test.ts`, "off-path bypass").
 */
function attributeBottlenecks(
  ctx: LintContext,
  { widthOf, sealed }: { widthOf: ReadonlyMap<string, number>; sealed: ReadonlyMap<string, number> },
  warnedRooms: readonly string[],
  view: View,
  /** Where a column sets the width on the door path, for identifying repeat reports only. */
  columnPinches: Map<string, string>,
  /** The door from outside that sets the width, where what stands by it would hold it under the minimum
   *  however wide it were made: it is named, and widening it alone is not offered (RM9.777). */
  crowded: Map<string, AccessEdge>,
  /** The run's measures, when the caller shares one count across two views (PS0.10). */
  measures?: { left: number; storeys: number },
  /** What the reading this re-measures went round, and the rooms it did not cross. */
  { solids, deadEnds }: Ground = walkOf(ctx),
): Map<string, AccessEdge[]> {
  const min = ctx.rules.minPathClearWidthMm;
  if (warnedRooms.length === 0) return new Map();
  // A run a demolished wall leaves open has no leaf to widen, so it is no candidate; `openRunPinch` names the
  // ones that hold a walk. One under the minimum counts at its width where the first readings show that no
  // way round it is wider: a room at one end reads under the minimum and under the other end's reading,
  // which a wide way round would have carried over. No door before it can then clear a room behind it, and
  // the door graph drops that room without a model. Elsewhere the grid may know a way round: it limits nothing.
  const doorIds = new Set(ctx.connectors.map((c) => c.id));
  const readingOf = (id: string): number =>
    id === EXTERIOR_NODE ? Number.POSITIVE_INFINITY : (widthOf.get(id) ?? Number.POSITIVE_INFINITY);
  const holds = ({ between: [a, b] }: AccessEdge): boolean => {
    const [low, high] = [readingOf(a), readingOf(b)].sort((x, y) => x - y) as [number, number];
    return low < min && low < high;
  };
  // Each connector as the walk reads it: an unequal pair of which furniture leaves only the narrower
  // leaf is that leaf's width ({@link asRead}, RM9.541). One edge a door, so the door graph below
  // never holds a pair twice.
  const edges = view.access.edges
    .filter((e) => !e.ambiguous && e.between[0] !== "" && e.between[1] !== "")
    .map((e) => asRead(ctx, e))
    .map((e) =>
      ctx.openRuns.length === 0 || doorIds.has(e.doorId) || (clearOf(e) < min && holds(e))
        ? e
        : { ...e, estimatedClearWidth: Number.POSITIVE_INFINITY, clearOpening: undefined },
    );
  const graph = accessDigraph([], edges);
  const tree = bottleneckDoors(ctx, widthOf, graph);
  const gaps = shared(ctx).columnGaps;
  const candidates = new Map<string, AccessEdge[][]>();
  for (const roomId of warnedRooms) {
    const w = widthOf.get(roomId);
    if (w === undefined) continue;
    const path = tree(roomId)?.filter((e) => doorIds.has(e.doorId));
    const atW = (path ?? []).filter((e) => Math.round(clearOf(e)) === w);
    // The walk and its widest door path agree. Keep the identity of the obstruction even
    // when widening a leaf would not clear it. Never treat a post as proof of a widening fix.
    if (gaps && atW.length && atW.every((e) => gaps.get(e.doorId) === clearOf(e))) {
      // In a chain of tied doors, the room owns the last one. A room farther down the
      // chain listed first must not retire the earlier door's warning as well.
      columnPinches.set(roomId, atW.at(-1)!.doorId);
      continue;
    }
    // A blocked room participates only in recognising a seal. A measured zero can instead
    // be a leaf no wider than its allowance, for which widening is still worth trying.
    if (sealed.has(roomId)) continue;
    const under = (path ?? []).filter((e) => clearOf(e) < min);
    const own = graph
      .out(roomId)
      .filter(({ w: e }) => doorIds.has(e.doorId) && Math.round(clearOf(e)) === w)
      .map(({ w: e }) => e);
    const both = [...atW, ...own.filter((e) => !atW.includes(e))];
    const seen = new Set<string>();
    const sets: AccessEdge[][] = [];
    for (const set of [atW, both, own, under]) {
      const key = setKey(set);
      if (set.length === 0 || seen.has(key)) continue;
      seen.add(key);
      sets.push(set);
    }
    if (sets.length > 0) candidates.set(roomId, sets);
  }
  const named = new Map<string, AccessEdge[]>();
  if (candidates.size === 0) return named;

  const widen = (set: Iterable<AccessEdge>) => new Map([...set].map((e) => [e.doorId, clearingWidth(e, ctx)]));
  // 1. The door graph: drop rooms whose door-only capacity cannot reach the minimum.
  const all = new Set([...candidates.values()].flat(2));
  const capAll = doorCapacity(ctx, edges, widen(all));
  for (const roomId of [...candidates.keys()]) if ((capAll.get(roomId) ?? 0) < min) candidates.delete(roomId);
  if (candidates.size === 0) return named;

  // One re-measure: the readings with `wider` doors widened, and for each room of `own` the
  // reading AVOIDING every other widened door's doorway (`roomBottlenecks`' `avoiding`). That
  // second number is a lower bound on the room's reading with only its own set widened: the
  // cells it walks are free with the same clearance there (clearance comes from furniture; the
  // stamps on its own doors and on unwidened ones are the same).
  const unproved = new Set<string>();
  const short = new Set<string>(); // measured with a set of its doors widened, and still under the minimum
  type Measured = { readings: ReadonlyMap<string, number>; own: ReadonlyMap<string, number> };
  const measure = (wider: ReadonlyMap<string, number>, own: ReadonlyMap<string, readonly AccessEdge[]>): Measured => {
    // A stair widened with a door on its landing takes the floor of its new width (RM9.491).
    const stairs = new Map<string, Exclude<ReturnType<typeof widenedStair>, "unproved" | null>>();
    const want = flightWidth(min, ctx);
    const pairs = new Map(edges.filter((e) => e.leaves && wider.has(e.doorId)).map((e) => [e.doorId, e]));
    const replaced = new Set([...pairs.values()].map((e) => e.leaves![1]));
    const doors = ctx.doors
      .filter((d) => !replaced.has(d.id))
      .map((d) => {
        if (!wider.has(d.id)) return d;
        const width = wider.get(d.id)!;
        // A pair of leaves is widened as the one `double` door its hint writes in its place.
        const pair = pairs.get(d.id);
        if (pair) return pairDoor(pair, ctx, width)!;
        if (!d._foot || !d.on) return refitted(d, width, ctx);
        const v = ctx.verticals.find((x): x is RStair => x.kind === "stair" && x.id === d.on!.stair);
        const grown = v && widenedStair(v, d._foot, want);
        if (grown === "unproved") {
          unproved.add(d.id); // read as drawn, and no set that holds it is named
          return d;
        }
        if (grown) stairs.set(v.id, grown);
        return {
          ...refitted(d, width, ctx),
          _foot: { ...(grown?.foot ?? d._foot), width: Math.max(d._foot.width, want) },
        };
      });
    const verticals = risen(ctx).map((v) => {
      const wide = stairs.get(v.id)?.stair;
      return wide && v.kind === "stair" ? { ...wide, _rise: v._rise } : v;
    });
    const openings = ctx.openings.map((o) => (wider.has(o.id) ? { ...o, width: wider.get(o.id)! } : o));
    // Judged from the same ways in as the reading it re-measures (PS0.10; the arrival ways, U.1,
    // when the view keeps fewer than every entrance without naming a main entrance): widening a
    // door moves no door off its wall, so the ways kept are the same.
    const access = walkAccessGraph(
      buildDoorAccessGraph(
        ctx.rooms,
        doors,
        ctx.rules.tolMm,
        undefined,
        openings,
        ctx.openRuns,
        storeyGroundOf(ctx.ir),
      ),
      view.ways ?? (view.access === ctx.access() ? null : new Set(view.access.entrances)),
    );
    const request = new Map<string, Set<string>>();
    for (const [roomId, set] of own) request.set(roomId, new Set(set.map((e) => e.doorId)));
    const result = new Map<string, number>();
    const asked: NonNullable<Parameters<typeof roomBottlenecks>[10]> = { own: request, wider, result };
    const readings = roomBottlenecks(
      ctx.rooms,
      ctx.ir.walls,
      doors,
      openings,
      solids,
      walkedFromShafts(access, ctx.building.arrivalShafts, ctx.rooms, ctx.ir),
      ctx.rules.tolMm,
      verticals,
      ctx.voids,
      ctx.building.arrivalShafts,
      asked,
      ctx.work,
      ctx.openRuns,
      deadEnds,
    );
    // The storeys' own readings left too little for this one: the warning stands, and names no door (RM9.1046).
    if (asked.unread && !modelCache.get(ctx)?.sides_omitted) ctx.skip("hint-budget");
    return { readings, own: result };
  };
  const clearsIn = (m: Measured, roomId: string): boolean => (m.readings.get(roomId) ?? 0) >= min;
  const clearsAlone = (m: Measured, roomId: string): boolean => (m.own.get(roomId) ?? 0) >= min;
  // 2–4. Tier by tier (every remaining room's first candidate, then its second, …): ONE union
  // model per tier, with every door of that tier's sets widened, all within the count budget.
  // Shared by every storey of the run when there are several; this storey's own otherwise.
  const budget = measures ?? ctx.building.attributionMeasures ?? { left: MAX_ATTRIBUTION_MEASURES, storeys: 0 };
  // Each later storey keeps one measure for its own first union: only a first union may
  // spend into that reserve.
  const later = Math.max(0, budget.storeys);
  const tiers = maxOf([...candidates.values()].map((sets) => sets.length));
  for (let k = 0; k < tiers; k++) {
    if (budget.left - (k === 0 ? 0 : later) <= 0) break;
    const sets = new Map<string, AccessEdge[]>();
    for (const [roomId, list] of candidates) if (!named.has(roomId) && list[k]) sets.set(roomId, list[k]!);
    // The door graph again, per room for this tier: a set whose best way through it stays
    // under the minimum is dropped here (it would only widen the tier for the other rooms).
    for (const [roomId, set] of [...sets]) if (throughSet(ctx, edges, set, roomId) < min) sets.delete(roomId);
    if (sets.size === 0) continue;
    // 3. One model for the tier; 4. then for the rooms it could not prove, models for the
    // rest of them together, and at last one alone, while the budget lasts. A room whose set
    // does not clear in a model holding it does not clear with that set alone either.
    let group = [...sets.keys()];
    while (group.length > 0 && budget.left - (k === 0 && group.length === sets.size ? 0 : later) > 0) {
      budget.left--;
      const own = new Map(group.map((roomId) => [roomId, sets.get(roomId)!] as const));
      const model = measure(widen(new Set(group.flatMap((roomId) => sets.get(roomId)!))), own);
      const unproven: string[] = [];
      for (const roomId of group) {
        if (!clearsIn(model, roomId)) short.add(roomId);
        if (!clearsIn(model, roomId) || sets.get(roomId)!.some((e) => unproved.has(e.doorId))) continue;
        if (clearsAlone(model, roomId)) named.set(roomId, sets.get(roomId)!);
        else unproven.push(roomId);
      }
      // Nothing proved and nothing dropped: measure the first room alone next.
      group = unproven.length === group.length ? unproven.slice(0, 1) : unproven;
    }
  }
  const held = new Map<string, boolean>();
  for (const [roomId, sets] of candidates) {
    const [e, ...more] = sets[0]!;
    if (named.has(roomId) || !short.has(roomId) || more.length > 0 || !view.access.entrances.includes(e!.doorId))
      continue;
    if (Math.round(clearOf(e!)) !== widthOf.get(roomId)) continue;
    if (!held.has(e!.doorId)) held.set(e!.doorId, heldWhenWider(ctx, e!, solids));
    if (held.get(e!.doorId)) crowded.set(roomId, e!);
  }
  return named;
}

/** Does what stands by the entrance `e` leave less than the minimum once it is {@link clearingWidth} wide? */
function heldWhenWider(ctx: LintContext, e: AccessEdge, solids: RFurniture[]): boolean {
  const c = edgeConnector(e, connectorsById(ctx));
  const room = ctx.rooms.find((r) => e.between.includes(r.id));
  if (!c || !room || e.on) return false;
  const width = clearingWidth(e, ctx);
  const wider = e.leaves ? pairDoor(e, ctx, width) : c.kind === "door" ? refitted(c, width, ctx) : { ...c, width };
  if (!wider) return false;
  const left = leftAt(wider, wider, roomBox(room), whatStands(solids, risen(ctx)), heldPay(ctx));
  return !!left && left.left < ctx.rules.minPathClearWidthMm;
}

/** Door-only widest-path capacity of every room, with `wider` connectors at their new widths. */
function doorCapacity(
  ctx: LintContext,
  edges: readonly AccessEdge[],
  wider: ReadonlyMap<string, number>,
  from?: string,
): ReadonlyMap<string, number> {
  // Arrival rooms are sources at an unbounded width here: this is an upper bound.
  const starts =
    from !== undefined
      ? [from]
      : ctx.access().hasEntrance && !balconiesOnlyWalkedFromShafts(ctx)
        ? [EXTERIOR_NODE]
        : ctx.building.arrivalRooms;
  return bestPaths(accessDigraph([], edges), {
    s: MAX_MIN,
    weight: (e) => widenedClear(e, wider, ctx),
    sources: starts.map((id) => [id, Infinity] as const),
    rank: () => 0,
  }).value;
}

/** A connector's clear width with `wider` applied (the leaf allowance kept for a door; a
 *  `double` door's added width is shared by its two leaves). A door on a stair landing has the
 *  stair's first flight widened with it. */
function widenedClear(e: AccessEdge, wider: ReadonlyMap<string, number>, ctx: LintContext): number {
  const w = wider.get(e.doorId);
  if (w === undefined) return clearOf(e);
  const flight = e.on && doorOf(e, ctx)?._foot?.width;
  const sized = sizedDoor(e, ctx);
  if (sized) {
    const to = refitted(sized, w, ctx);
    return Math.min(
      leafClearOpening(to) ?? estimatedClear(to),
      flight === undefined ? Infinity : Math.max(flight, flightWidth(ctx.rules.minPathClearWidthMm, ctx)),
    );
  }
  return flight === undefined
    ? e.leaves
      ? connectorClearWidth("door", w, DEFAULT_CLEAR_ALLOWANCE_MM, 2)
      : clearOf(e) + (w - e.nominalWidth) / edgeLeaves(e, ctx)
    : Math.min(
        connectorClearWidth("door", w, DEFAULT_CLEAR_ALLOWANCE_MM, edgeLeaves(e, ctx)),
        Math.max(flight, flightWidth(ctx.rules.minPathClearWidthMm, ctx)),
      );
}

/** How many leaves share a connector's width ({@link leavesOf}): 2 for a `double`,
 *  `sliding` or `glazed_sliding` door, and for a pair of leaves drawn as two doors. */
const edgeLeaves = (e: AccessEdge, ctx: LintContext): number => {
  if (e.leaves) return 2;
  if (e.kind !== "door") return 1;
  const d = doorOf(e, ctx);
  return d ? leavesOf(d) : 1;
};

/** What a door whose width two leaves share is called, and what each of them is. */
const pairOf = (e: AccessEdge, ctx: LintContext): { name: string; leaf: string } => {
  const kind = doorOf(e, ctx)?.doorKind;
  return isBypass(kind) ? { name: bypassName(kind), leaf: "panel" } : { name: "a double door", leaf: "leaf" };
};

/**
 * The widest door-only way to `roomId` that USES a widened door of `set` — an upper bound on
 * what widening `set` can do for the room. Every other way is unchanged by it, and the room's
 * reading already shows none of those clears, so a set whose best way through it stays under
 * the minimum cannot clear the room (the door into a bedroom whose own door is fine but whose
 * bed blocks it). For each door of the set, either way round: the widest way to its near side
 * and from its far side to the room, each found without that door.
 */
function throughSet(
  ctx: LintContext,
  edges: readonly AccessEdge[],
  set: readonly AccessEdge[],
  roomId: string,
): number {
  const wider = new Map(set.map((e) => [e.doorId, clearingWidth(e, ctx)]));
  let best = Number.NEGATIVE_INFINITY;
  for (const e of set) {
    // A direct entrance attains the bound for this edge: both other legs have
    // unbounded capacity. No search with the entrance removed is needed.
    if (
      e.between.includes(EXTERIOR_NODE) &&
      e.between.includes(roomId) &&
      ctx.access().hasEntrance &&
      !balconiesOnlyWalkedFromShafts(ctx)
    ) {
      best = Math.max(best, widenedClear(e, wider, ctx));
      continue;
    }
    const others = edges.filter((x) => x.doorId !== e.doorId);
    const toNear = doorCapacity(ctx, others, wider);
    for (const [near, far] of [
      [e.between[0], e.between[1]],
      [e.between[1], e.between[0]],
    ] as const) {
      const reach = toNear.get(near) ?? Number.NEGATIVE_INFINITY;
      const onward =
        far === roomId
          ? Number.POSITIVE_INFINITY
          : (doorCapacity(ctx, others, wider, far).get(roomId) ?? Number.NEGATIVE_INFINITY);
      best = Math.max(best, Math.min(reach, widenedClear(e, wider, ctx), onward));
    }
  }
  return best;
}

const roomRanks = new WeakMap<LintContext, ReadonlyMap<string, { at: number; room: RRoom }>>();

/** Each room's place in one order that the order the plan is written in never changes: by its label, then its floor
 *  area, then the id its author gave it. None of those turns with the page. Rooms still alike have a numbered id, which
 *  follows the writing, so where they stand decides: the leftmost corner, the top one of two, then the whole outline. */
function roomRankOf(ctx: LintContext): ReadonlyMap<string, { at: number; room: RRoom }> {
  let ranks = roomRanks.get(ctx);
  if (!ranks) {
    const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
    const keys = ctx.rooms.map((room) => ({
      room,
      label: room.label ?? "",
      area: Math.round(roomAreaMm2(room)),
      id: room._idAuthored ? room.id : "",
    }));
    const corners = new Map<RRoom, readonly Point[]>();
    const cornersOf = (r: RRoom): readonly Point[] => {
      let ps = corners.get(r);
      if (!ps) {
        ps = [...roomRing(r)].sort((a, b) => a.x - b.x || a.y - b.y);
        corners.set(r, ps);
      }
      return ps;
    };
    const byPlace = (a: RRoom, b: RRoom): number => {
      const [p, q] = [cornersOf(a), cornersOf(b)];
      for (let i = 0; i < Math.min(p.length, q.length); i++) {
        const d = p[i]!.x - q[i]!.x || p[i]!.y - q[i]!.y;
        if (d !== 0) return d;
      }
      return p.length - q.length;
    };
    keys.sort((a, b) => byText(a.label, b.label) || a.area - b.area || byText(a.id, b.id) || byPlace(a.room, b.room));
    ranks = new Map(keys.map(({ room }, at) => [room.id, { at, room }]));
    roomRanks.set(ctx, ranks);
  }
  return ranks;
}

/** A warning a room or route already has, by what it names; `same` are the later ones it speaks for too. */
interface Filed {
  d?: Diagnostic;
  route?: boolean;
  same: string[];
  /** The narrow doors and passages it is about, for {@link DiagnosticOwner.pinch}. */
  places: PinchPlace[];
}

const hopsCache = new WeakMap<LintContext, Map<AccessGraph, ReadonlyMap<string, number>>>();

/**
 * Door hops from where this storey's walks start, per room: the exterior through the front
 * doors, or, ONLY on a storey with no front door, the rooms its shafts arrive in — the same
 * sources {@link bottleneckDoors} and the circulation model walk from. A breadth-first search
 * over the non-ambiguous connectors; a room it never reaches is absent.
 */
function hopsOf(ctx: LintContext, view: View): ReadonlyMap<string, number> {
  let byView = hopsCache.get(ctx);
  if (!byView) {
    byView = new Map();
    hopsCache.set(ctx, byView);
  }
  const memo = byView.get(view.access);
  if (memo) return memo;
  const graph = accessDigraph(
    [],
    view.access.edges.filter((e) => !e.between.includes("")),
  );
  const hops = new Map<string, number>();
  let frontier =
    ctx.access().hasEntrance && !balconiesOnlyWalkedFromShafts(ctx) ? [EXTERIOR_NODE] : [...ctx.building.arrivalRooms];
  for (const n of frontier) hops.set(n, 0);
  for (let d = 1; frontier.length > 0; d++) {
    const next: string[] = [];
    for (const u of frontier)
      for (const { to: v } of graph.out(u)) {
        if (hops.has(v)) continue;
        hops.set(v, d);
        next.push(v);
      }
    frontier = next;
  }
  byView.set(view.access, hops);
  return hops;
}

/**
 * A connector named as a reader would name it: by the rooms it joins (`the door between "Hall"
 * and "Bath"`, `the door from outside into "Hall"`), never by its id. A consumer may show the
 * message to someone who never sees the source; the id an agent edits by is in the hints
 * ({@link narrowHints}). The room fewer door hops from where the walk starts comes first
 * ({@link hopsOf}; {@link roomRankOf} on a tie), so the phrase reads in the walk's direction.
 */
function connectorPhrase(e: AccessEdge, ctx: LintContext, view: View): string {
  const ranks = roomRankOf(ctx);
  const name = (id: string): string => {
    const hit = ranks.get(id);
    return hit ? ctx.nameOf(hit.room) : "another room";
  };
  // A `double` door is passed through one leaf, so the phrase says so (its clear width is a leaf's).
  const pair = edgeLeaves(e, ctx) === 2 ? pairOf(e, ctx) : null;
  // Where the flight below a landing door is what holds the way in, the phrase leads with the stair.
  const flight = e.on !== undefined && clearOf(e) < ownClear(e, ctx);
  const what = `${flight ? "stair to the " : ""}${pair ? pair.name.replace(/^a /, "") : e.kind}`;
  const open = opensInMiddle(doorOf(e, ctx))
    ? "the middle two of its four panels"
    : `one of its two ${pair?.leaf === "leaf" ? "leaves" : "panels"}`;
  const leaf = pair && !flight ? ` (${open})` : "";
  if (e.exterior) {
    const inside = e.between[0] === EXTERIOR_NODE ? e.between[1] : e.between[0];
    return `the ${what} from outside into ${name(inside)}${leaf}`;
  }
  const depth = hopsOf(ctx, view);
  const rank = (id: string): [number, number] => [depth.get(id) ?? Number.POSITIVE_INFINITY, ranks.get(id)?.at ?? 0];
  const [a, b] = e.between;
  const [ra, rb] = [rank(a), rank(b)];
  const [first, second] = ra[0] < rb[0] || (ra[0] === rb[0] && ra[1] <= rb[1]) ? [a, b] : [b, a];
  return `the ${what} between ${name(first)} and ${name(second)}${leaf}`;
}

/** The storey's widest ways by the access graph of a view, where it has open runs: read once per view. */
const runCapsCache = new WeakMap<LintContext, Map<View["access"], RunCaps | null>>();

function runCapsOf(ctx: LintContext, view: View): RunCaps | null {
  let byView = runCapsCache.get(ctx);
  if (!byView) {
    byView = new Map();
    runCapsCache.set(ctx, byView);
  }
  let caps = byView.get(view.access);
  if (caps === undefined) {
    const walked = walkedFromShafts(view.access, ctx.building.arrivalShafts, ctx.rooms, ctx.ir);
    const landed = walked.hasEntrance ? [] : landedOn(ctx.building.arrivalShafts, ctx.rooms);
    caps = openRunCaps(walked, ctx.connectors, landed);
    byView.set(view.access, caps);
  }
  return caps;
}

/**
 * What a walk to `roomId` (from room `from`, else from its entrance) read at `reading` mm meets where a
 * demolished wall stood (`openRunsOf`, RM9.543): the clause naming the passage and its remedies, or
 * `null` when no such passage is under `min` on the way that holds it. With no reading, a passage under
 * `min` is what holds a room the grid finds no way into. There is no door to widen there: the walls that
 * stay set the width. A door as narrow on the same way is named with it, for the passage alone would
 * leave the walk as it is. So is the stair or lift the storey is reached by, given as `flight`, when it is under
 * `min` itself. `keys` names what it meets, once each.
 */
function openRunPinch(
  ctx: LintContext,
  view: View,
  roomId: string,
  reading: number | undefined,
  min: number,
  from?: string,
  flight?: { name: string; hint: string },
): { width: number; clause: string; hints: string[]; keys: string[]; places: PinchPlace[] } | null {
  if (ctx.openRuns.length === 0) return null;
  const caps = runCapsOf(ctx, view);
  const cap = caps?.of(roomId, from);
  if (!caps || !cap) return null;
  const width = Math.round(cap.clearMm);
  if (reading === undefined ? width >= min : width !== reading) return null;
  const narrow = caps.narrow(roomId, min, from, (e) => asRead(ctx, e));
  const runs = narrow.filter((x) => x.index !== undefined);
  if (runs.length === 0) return null;
  const doors = narrow.filter((x) => x.index === undefined).map((x) => x.edge);
  const names = narrow.map(({ edge, index }) => {
    const phrase = connectorPhrase(edge, ctx, view);
    const at = Math.round(clearOf(edge));
    return index === undefined
      ? `${phrase}, ${mm(at)} mm clear`
      : `${phrase.replace(/^the opening/, "the passage where a demolished wall stood")}, ${mm(at)} mm between the walls that stay`;
  });
  if (flight) names.push(flight.name);
  return {
    width,
    clause:
      names.length === 1
        ? ` — the bottleneck is ${names[0]}`
        : ` — the bottlenecks are ${names.slice(0, -1).join("; ")}; and ${names[names.length - 1]}: widen them together`,
    hints: [
      ...new Set(
        runs.map(
          (x) => `Leave at least ${mm(min)} mm between the walls that stay where \`${x.edge.doorId}\` came out.`,
        ),
      ),
      ...new Set(doors.flatMap((e) => flightHint(e, min, ctx))),
      ...doors.filter((e) => widens(e, ctx)).map((e) => widerHint(e, ctx, "")),
      ...(flight ? [flight.hint] : []),
      "Or add a second way in (another door or a leafless `opening`) so the pinch is avoidable.",
    ],
    keys: narrow.map((x) => (x.index === undefined ? x.edge.doorId : `run ${x.index}`)),
    places: narrow.map((x) => ({ id: x.edge.doorId, how: x.index === undefined ? NARROW_PLACE : `run ${x.index}` })),
  };
}

/** {@link PinchPlace.how} of a door or cased opening too narrow to walk through. */
const NARROW_PLACE = "narrow";

/** The message clause naming the connectors a walk squeezes through, or nothing. */
function namedClause(doors: readonly AccessEdge[] | null, width: number, ctx: LintContext, view: View): string {
  if (doors === null) return "";
  const same = doors.every((e) => Math.round(clearOf(e)) === width);
  const list = doors.map(
    (e) => `${connectorPhrase(e, ctx, view)}${same ? "" : ` (${mm(Math.round(clearOf(e)))} mm clear)`}`,
  );
  if (list.length === 1) return ` — the bottleneck is ${list[0]}, ${mm(width)} mm clear`;
  // Each item already says "between X and Y", so the list takes a comma before its last "and".
  const joined = `${list.slice(0, -1).join(", ")}, and ${list[list.length - 1]}`;
  return ` — the bottlenecks are ${joined}${same ? `, each ${mm(width)} mm clear` : ""}: widen them together`;
}

export const pathTooNarrow: LintRule = {
  name: "path-too-narrow",
  family: "circulation",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_PATH_TOO_NARROW"],
  readsFurniture: "walk",
  check(ctx: LintContext): Diagnostic[] {
    // This storey has started: it no longer needs a measure kept back for it.
    if (ctx.building.attributionMeasures) ctx.building.attributionMeasures.storeys--;
    const circ = measuredCirculationOf(ctx);
    if (!circ) return [];
    // PS0.10: with no main entrance named, the walk starts from every exterior door.
    if (ctx.mainEntrance()?.door === null) ctx.skip("no-main-entrance");
    // PS0.10: a room with a door of its own from outside that the walk does not keep is judged by
    // the full view (that door is a way into it); every other room by the walk from the main
    // entrance. One view, and one model, when the walk keeps every way in.
    const own = ownDoorRooms(ctx);
    const walk = walkView(ctx);
    const full = fullView(ctx);
    const circFull = own.size > 0 ? (circulationOf(ctx, "nearest") ?? circ) : circ;
    // The walls and columns beside the passages were too many to read (RM9.984).
    if (circ.sides_omitted || circFull.sides_omitted) ctx.skip("plan-budget");
    // Some width stands at the access graph's with no way around looked for (RM9.543).
    if (circ.ways_around_omitted || circFull.ways_around_omitted) ctx.skip("way-around-budget");
    const viewOf = (id: string): View => (own.has(id) ? full : walk);
    fileClosets(ctx);
    const { rooms, nameOf, at } = ctx;
    const min = ctx.rules.minPathClearWidthMm;
    const flights = narrowArrivals(ctx, min);
    const roomById = new Map(rooms.map((r) => [r.id, r]));
    // One warning stands for every room a bottleneck limits, filed on the first of them by door hops from where
    // the walk starts and then {@link roomRankOf}: never the first one written.
    const ranks = roomRankOf(ctx);
    const near = (id: string): number => hopsOf(ctx, viewOf(id)).get(id) ?? rooms.length + 1;
    const nearFirst = (a: string, b: string): number => near(a) - near(b) || ranks.get(a)!.at - ranks.get(b)!.at;
    const ordered = [...rooms].sort((a, b) => nearFirst(a.id, b.id));
    const out: Diagnostic[] = [];
    // Entrance walks first, then key routes. A room's column pinch does not account
    // for a still narrower place on a route starting there.
    const warned = new Set<string>();
    // One warning per bottleneck OPENING too. A walk or route whose pinch is connectors that
    // an earlier warning already named is the same defect and still counts as warned.
    const reported = new Map<string, Filed>();
    /** The warnings that named any of `keys` speak for this walk too. */
    const sameAs = (keys: Iterable<string>, walk: string, route = false): void => {
      const filed = new Set([...keys].flatMap((k) => reported.get(k) ?? []));
      for (const f of filed) if (f.d && !!f.route === route) f.same.push(walk);
    };
    const already = (doors: readonly AccessEdge[] | null): boolean =>
      doors?.every((e) => reported.has(e.doorId)) ?? false;
    // And per passage a demolished wall left: false when every part of the pinch was named before.
    const firstOf = (gap: { keys: string[] }, mine: Filed): boolean => {
      if (gap.keys.every((k) => reported.has(k))) return false;
      for (const k of gap.keys) if (!reported.has(k)) reported.set(k, mine);
      return true;
    };
    // Walk the plan's rooms rather than `circ.rooms`, so a blocked room — which by construction
    // has no `circ.rooms` entry — lands where it belongs instead of nowhere. They are judged
    // nearest first and the warnings listed in source order.
    const factIn = (c: CirculationModel) => new Map(c.rooms.map((rc) => [rc.roomId, rc]));
    const blockedIn = (c: CirculationModel) => new Map((c.blocked ?? []).map((b) => [b.roomId, b.widestWayInMm]));
    const facts = { walk: factIn(circ), full: factIn(circFull) };
    const seals = { walk: blockedIn(circ), full: blockedIn(circFull) };
    // A reach-in closet the walk does not reach well as it is filled is read again emptied, itself alone: it has no
    // door outside, so it is always judged by the walk.
    const reachIn = reachInRooms(ctx);
    const tight = [...reachIn].filter(
      (id) => seals.walk.has(id) || (facts.walk.get(id)?.bottleneckClearWidthMm ?? min) < min,
    );
    const emptied = tight.length > 0 ? emptiedCirculation(ctx) : null;
    if (emptied && !emptied.model) skipSpent(ctx);
    if (emptied?.model) {
      const [fact, seal] = [factIn(emptied.model), blockedIn(emptied.model)];
      for (const id of tight) {
        facts.walk.delete(id);
        seals.walk.delete(id);
        if (fact.has(id)) facts.walk.set(id, fact.get(id)!);
        if (seal.has(id)) seals.walk.set(id, seal.get(id)!);
      }
    }
    const factOf = (id: string) => (own.has(id) ? facts.full : facts.walk).get(id);
    // What the measured walk from the main entrance does not reach (a seal, or no route at all).
    const unreached = new Set(rooms.filter((r) => !facts.walk.has(r.id)).map((r) => r.id));
    const blockedOf = (id: string) => (own.has(id) ? seals.full : seals.walk).get(id);
    // A fully covered door admits no seed, so its zero is in blocked rather than rooms.
    // Only a zero on the door path too can identify the same seal in another room.
    const hasGaps = shared(ctx).columnGaps !== undefined;
    const warnedIn = (fs: ReadonlyMap<string, { bottleneckClearWidthMm: number }>, seal: ReadonlyMap<string, number>) =>
      ordered
        .filter((r) =>
          seal.has(r.id) ? hasGaps && seal.get(r.id) === 0 : (fs.get(r.id)?.bottleneckClearWidthMm ?? min) < min,
        )
        .map((r) => r.id);
    const widths = (c: CirculationModel, sealed: ReadonlyMap<string, number>) => {
      const widthOf = new Map(c.rooms.map((rc) => [rc.roomId, rc.bottleneckClearWidthMm]));
      if (hasGaps) for (const [id, w] of sealed) if (w === 0) widthOf.set(id, 0);
      return { widthOf, sealed };
    };
    // ONE count of re-measures for both views (MAX_ATTRIBUTION_MEASURES per run). The walk from the
    // main entrance is attributed first: its pinches are what PS0.10 judges. The rooms judged by
    // their own door alone take what is left in the full view, and a room neither can afford gets
    // the unattributed hints.
    const measures = ctx.building.attributionMeasures ?? { left: MAX_ATTRIBUTION_MEASURES, storeys: 0 };
    // Re-measured once per storey, on first need, from what the door attributions left.
    let widened: ReadonlyMap<string, number> | null | undefined;
    let widenedEmpty: ReadonlyMap<string, number> | null | undefined;
    const clearsWithRunWidened = (roomId: string): boolean => {
      if (emptied && reachIn.has(roomId)) {
        if (widenedEmpty === undefined)
          widenedEmpty = readingsWithRunsWidened(ctx, min, walk, measures, emptied.ground);
        return (widenedEmpty?.get(roomId) ?? 0) >= min;
      }
      if (widened === undefined) widened = readingsWithRunsWidened(ctx, min, walk, measures);
      return (widened?.get(roomId) ?? 0) >= min;
    };
    const columnPinches = new Map<string, string>();
    const crowded = new Map<string, AccessEdge>();
    const namedWalk = attributeBottlenecks(
      ctx,
      widths(circ, seals.walk),
      warnedIn(facts.walk, seals.walk).filter((id) => !own.has(id) && !(emptied && reachIn.has(id))),
      walk,
      columnPinches,
      crowded,
      measures,
    );
    const namedEmpty = emptied?.model
      ? attributeBottlenecks(
          ctx,
          widths(emptied.model, seals.walk),
          warnedIn(facts.walk, seals.walk).filter((id) => reachIn.has(id)),
          walk,
          columnPinches,
          crowded,
          measures,
          emptied.ground,
        )
      : null;
    const namedFull =
      own.size > 0
        ? attributeBottlenecks(
            ctx,
            widths(circFull, seals.full),
            warnedIn(facts.full, seals.full).filter((id) => own.has(id)),
            full,
            columnPinches,
            crowded,
            measures,
          )
        : null;
    const named = {
      get: (id: string): AccessEdge[] | undefined =>
        own.has(id) ? namedFull?.get(id) : (namedWalk.get(id) ?? namedEmpty?.get(id)),
    };
    // The warning for a room judged by its own door whose walk from the main entrance fails.
    const maskedByOwnDoor = (r: (typeof rooms)[number]): Diagnostic | null => {
      // Only a SEAL from the main entrance is reported: the room is then reached only through its
      // own door. A walk from the main entrance that does reach it, narrowly, is a room with two
      // ways in, one of them wide, which is not the masking PS0.10 removes.
      const sealed = seals.walk.get(r.id);
      if (sealed === undefined) return null;
      const tail = "the room is reached only through its own door from outside";
      const failed = failedBodyWidth(sealed, circ);
      const across = acrossOf(r.id, "walk");
      const sides = sidesOf(r.id, "walk");
      const message =
        failed !== undefined
          ? `From the main entrance the walk to ${nameOf(r)} is blocked at the ${mm(min)} mm minimum. Even a body ${mm(failed)} mm wide cannot pass on the grid. Only a point gets through. The room is reached only through its own door from outside.`
          : sealed > 0
            ? `From the main entrance the walk to ${nameOf(r)} squeezes to ${mm(sealed)} mm and stops there (${mm(shortfall(min, sealed))} mm below the ${mm(min)} mm minimum)${sides ? sidesClause(ctx, sides) : ""}; ${tail}.`
            : `From the main entrance the walk to ${nameOf(r)} is blocked: ${across !== undefined ? `${across} and no way past was found` : `${sealedBy(ctx)} leave no gap at all`} (0 mm against the ${mm(min)} mm minimum); ${tail}.`;
      const ids = [...new Set((own.get(r.id) ?? []).map((id) => wayName(id, ctx)))].join(", ");
      return {
        severity: "warning",
        code: "W_PATH_TOO_NARROW",
        ...at(r),
        message,
        hints: [
          ...narrowRemedies(min, null, ctx, pinchOf(r.id, "walk")),
          `Measured from the main entrance ${wayName(ctx.mainEntrance()?.door ?? "", ctx)}. The room's own door from outside, ${ids}, is a way into it, but not the way the plan is entered.`,
        ],
      };
    };
    /** The two sides of a passage that hold the room's width, where a door named for it does not. */
    const sidesOf = (id: string, view: "walk" | "full"): PassageHold | undefined => {
      const model = view === "full" ? circFull : emptied?.model && reachIn.has(id) ? emptied.model : circ;
      const held = passagesOf.get(model)?.get(id);
      const w = seals[view].get(id) ?? facts[view].get(id)?.bottleneckClearWidthMm;
      return held && Math.round(held.width) === w && w < min ? held : undefined;
    };
    // A walk no wider than the narrow runs the storey is reached by: its hint names the run, never the furniture.
    const byRun = (doors: readonly AccessEdge[] | null, w: number): typeof flights =>
      doors === null && flights !== null && Math.round(w) <= Math.round(flights.widest) ? flights : null;
    // The rooms whose pinch no door is named for, on a way whose doors all clear the minimum: furniture (or a
    // column) sets it, and the pieces are looked for once per view, only for a room whose hint can name them.
    const solid = walkOf(ctx).solids.length > 0;
    const arrives =
      ctx.access().hasEntrance && !balconiesOnlyWalkedFromShafts(ctx) ? [EXTERIOR_NODE] : ctx.building.arrivalRooms;
    const clearWay = (view: View): ((id: string) => boolean) => {
      const part = clearParts(view.access.edges, min, true);
      const from = new Set(arrives.map(part));
      return (id) => from.has(part(id));
    };
    const allClear = { walk: clearWay(walk), full: own.size > 0 ? clearWay(full) : () => false };
    const doorsClear = {
      walk: (id: string) => solid && allClear.walk(id),
      full: (id: string) => solid && allClear.full(id),
    };
    const unnamed = (view: "walk" | "full"): ReadonlySet<string> =>
      new Set(
        rooms
          .filter((r) => {
            if ((view === "full" && !own.has(r.id)) || sidesOf(r.id, view)) return false;
            const [seal, w] = [seals[view].get(r.id), facts[view].get(r.id)?.bottleneckClearWidthMm ?? min];
            // From the main entrance, a room with its own door is read only where that door serves it and the walk is sealed.
            if (view === "walk" && own.has(r.id))
              return (
                seal !== undefined &&
                !seals.full.has(r.id) &&
                (facts.full.get(r.id)?.bottleneckClearWidthMm ?? min) >= min &&
                doorsClear.walk(r.id)
              );
            if (seal === undefined && (w >= min || byRun(named.get(r.id) ?? null, w) !== null)) return false;
            return !named.get(r.id) && doorsClear[view](r.id);
          })
          .map((r) => r.id),
      );
    const readView = (name: "walk" | "full", view: View) => {
      const ids = own.size > 0 || name === "walk" ? unnamed(name) : new Set<string>();
      // A closet read emptied is read emptied here too.
      const closets = new Set([...ids].filter((id) => emptied !== null && reachIn.has(id)));
      const others = new Set([...ids].filter((id) => !closets.has(id)));
      return {
        pieces: new Map([
          ...pinchPieces(ctx, others, view, min),
          ...pinchPieces(ctx, closets, view, min, emptied?.ground),
        ]),
        narrow: ids.size > 0 ? narrowWays(view.access.edges, min, arrives) : () => false,
      };
    };
    const pinches = { walk: readView("walk", walk), full: readView("full", full) };
    /** What holds the entrance a room is walked to through, read once for each entrance, and each gap of it. */
    const heldBy = { walk: new Map<string, HeldEntrance | null>(), full: new Map<string, HeldEntrance | null>() };
    const wayOf = (id: string, view: "walk" | "full"): WayIn | undefined =>
      waysOf.get(view === "full" ? circFull : circ)?.get(id);
    const heldIn = (way: WayIn, view: "walk" | "full"): HeldEntrance | null => {
      const { from, to } = way.gap ?? {};
      const key = [...way.doors, way.width, from?.x, from?.y, to?.x, to?.y].join("\u0000");
      let held = heldBy[view].get(key);
      if (held === undefined) {
        held = heldEntrance(ctx, view === "walk" ? walk : full, way, min);
        heldBy[view].set(key, held);
      }
      return held;
    };
    /** Each entrance that holds the room's width: one, but for a room behind several that are all shut. */
    const heldAll = (id: string, view: "walk" | "full"): HeldEntrance[] => {
      if (emptied && reachIn.has(id)) return [];
      const w = seals[view].get(id) ?? facts[view].get(id)?.bottleneckClearWidthMm;
      const way = wayOf(id, view);
      if (w === undefined || w >= min || !way || Math.round(way.width) !== w) return [];
      return way.doors.flatMap((d) => heldIn({ ...way, doors: [d] }, view) ?? []);
    };
    const heldAt = (id: string, view: "walk" | "full" = own.has(id) ? "full" : "walk"): HeldEntrance | null =>
      heldAll(id, view)[0] ?? null;
    const runsOf = (id: string, view: "walk" | "full" = own.has(id) ? "full" : "walk"): string[] =>
      (view === "full" ? circFull : circ).blocked?.find((b) => b.roomId === id)?.runs ?? [];
    /** What stands across the door of a room nothing fits into, where a stair or lift is among it. */
    const acrossOf = (id: string, view: "walk" | "full" = own.has(id) ? "full" : "walk"): string | undefined => {
      const runs = runsOf(id, view);
      const across = heldAll(id, view).flatMap((h) => h.across ?? []);
      if (across.length > 0) return across.join(", and ");
      return runs.length > 0 ? acrossDoor(runs, ctx) : undefined;
    };
    const pinchOf = (id: string, view: "walk" | "full" = own.has(id) ? "full" : "walk"): Pinch => {
      const sides = sidesOf(id, view);
      if (sides) return { doorsClear: allClear[view](id), sides };
      const held = heldAt(id, view);
      const runs = runsOf(id, view);
      const known = held?.names && { names: held.names, together: held.together };
      // Where what has to move was not measured, the stairs and lifts that stand there are still named.
      const closes = runs.length > 0 ? runs.map((x) => `\`${x}\``) : (held?.closes ?? []);
      const at =
        held?.runs && known
          ? known
          : closes.length > 0 && (runs.length > 0 || !known)
            ? { names: closes, together: true }
            : (pinches[view].pieces.get(id) ?? known);
      // With no way in recorded for the room, the door the runs stand at.
      const door =
        wayOf(id, view)?.doors[0] ??
        [...(shared(ctx).entranceBy ?? [])].find(([, h]) =>
          h.by.some((i) => runs.includes(h.shapes[i]!.run ?? "")),
        )?.[0] ??
        (view === "walk" ? circ : circFull).entranceId;
      return {
        doorsClear: (at === undefined ? doorsClear : allClear)[view](id),
        narrowElsewhere: pinches[view].narrow(id),
        ...(at ? { pieces: at } : {}),
        ...(runs.length > 0 ? { shut: true } : {}),
        ...(held?.runs ? { moveDoor: held.door } : runs.length > 0 ? { moveDoor: wayName(door, ctx) } : {}),
      };
    };
    /** The clause for a passage that holds the walk. */
    const sidesSaid = (held: PassageHold | undefined): string | undefined => held && sidesClause(ctx, held);
    /** The key this narrow place was said by already, if it was; else it is now said by `mine`. A stretch between two
     *  faces that stay as far apart is one place, whichever doorway along it is walked to; so is a spot two faces
     *  meet at. */
    const sidesTold = ({ roomId, faces, width, from, to }: PassageHold, mine: Filed): string | undefined => {
      const spot = [from, to].map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).sort();
      const ends = faces[0].flatMap((a) => faces[1].map((b) => [a, b].sort()));
      const keys = (w: number): string[] => [...ends, spot].map((k) => ["sides", roomId, w, ...k].join(" "));
      const w = Math.round(width);
      // A slanted stretch is not as wide to the millimetre all along: a point in whole millimetres stands up to 0.7 off
      // its place, so two readings of one stretch differ by up to 2.8.
      const told = [0, -1, 1, -2, 2, -3, 3].flatMap((by) => keys(w + by)).find((k) => reported.has(k));
      const by = told === undefined ? mine : reported.get(told)!;
      for (const k of keys(w)) if (!reported.has(k)) reported.set(k, by);
      return told;
    };
    const routePart = clearParts(ctx.access().edges, min, false);
    const wayInFlight = (c: CirculationModel, rc: CirculationModel["rooms"][number]): string[] => {
      const e = ctx.access().edges.find((x) => x.doorId === (rc.entranceId ?? c.entranceId));
      return e ? flightHint(e, min, ctx) : [];
    };
    // The grid opened no way into the room (`no_threshold`), or only one from a room no walk reaches either.
    const unwalked = (id: string): boolean =>
      (own.has(id) ? circFull : circ).unmeasured?.some(
        (u) => u.roomId === id && (u.reason === "no_threshold" || u.reason === "unreachable"),
      ) ?? false;
    /** The doors a stair or lift shuts a room at. With no way in recorded for the room, the runs say which. */
    const shutPlaces = (id: string, view: "walk" | "full"): PinchPlace[] => {
      const runs = runsOf(id, view);
      if (runs.length === 0) return [];
      const doors = wayOf(id, view)?.doors ?? [];
      return (doors.length > 0 ? doors : runs).map((x) => ({ id: x, how: "shut" }));
    };
    const filings = new Map<string, Filed>();
    for (const r of ordered) {
      const mine: Filed = { same: [], places: [] };
      const file = (d: Diagnostic, places: readonly PinchPlace[]): void => {
        mine.d = d;
        pushAll(mine.places, places);
        filings.set(r.id, mine);
      };
      const columnDoor = columnPinches.get(r.id);
      if (columnDoor !== undefined) mine.places.push({ id: columnDoor, how: NARROW_PLACE });
      if (columnDoor !== undefined) {
        if (reported.has(columnDoor)) {
          warned.add(r.id);
          sameAs([columnDoor], nameOf(r));
          continue;
        }
        reported.set(columnDoor, mine);
      }
      /** Say this room in the warnings that named `keys`, and let them speak for its column's door too. */
      const join = (keys: readonly string[]): void => {
        sameAs(keys, nameOf(r));
        const first = keys.map((k) => reported.get(k)).find((f) => f?.d);
        if (columnDoor !== undefined && first) reported.set(columnDoor, first);
      };
      const wayIn = blockedOf(r.id);
      if (wayIn !== undefined) {
        warned.add(r.id);
        const across = wayIn > 0 ? undefined : acrossOf(r.id);
        // A stair across the door shuts every room behind it: it is said once for each door.
        if (runsOf(r.id).length > 0) {
          const doors = wayOf(r.id, own.has(r.id) ? "full" : "walk")?.doors ?? [];
          // With no way in recorded for the room, the runs that shut it say which doorway it is.
          const shut = ["shut", ...doors, ...(doors.length > 0 ? [] : ["", ...runsOf(r.id)])].join("\u0000");
          if (reported.has(shut)) {
            join([shut]);
            continue;
          }
          reported.set(shut, mine);
        }
        const sides = sidesOf(r.id, own.has(r.id) ? "full" : "walk");
        const told = sides && sidesTold(sides, mine);
        if (told) {
          join([told]);
          continue;
        }
        // Two different claims, and saying the stronger one when the weaker is true is
        // the whole of 5.8. A room with a real but too-narrow way in gets that width, in
        // the same measured-deficit style as every other rule; only a room with no gap
        // at all is called a seal.
        const failed = failedBodyWidth(wayIn, own.has(r.id) ? circFull : circ);
        const message =
          failed !== undefined
            ? `The walk from the entrance to ${nameOf(r)} is blocked at the ${mm(min)} mm minimum. Even a body ${mm(failed)} mm wide cannot pass on the grid. Only a point gets through.`
            : wayIn > 0
              ? `The walk from the entrance to ${nameOf(r)} squeezes to ${mm(wayIn)} mm and stops there — no way in is wider, so no route reaches the room (${mm(shortfall(min, wayIn))} mm below the ${mm(min)} mm minimum)${sidesSaid(sides) ?? heldAt(r.id)?.clause ?? ""}.`
              : across !== undefined
                ? `The walk from the entrance to ${nameOf(r)} is blocked: ${across} and no way past was found (0 mm against the ${mm(min)} mm minimum).`
                : `The walk from the entrance to ${nameOf(r)} is blocked: ${sealedBy(ctx)} leave no gap at all (0 mm against the ${mm(min)} mm minimum).`;
        file(
          {
            severity: "warning",
            code: "W_PATH_TOO_NARROW",
            ...at(r),
            message,
            hints: narrowHints(min, null, ctx, viewOf(r.id), unreached, pinchOf(r.id)),
          },
          sides ? sidePlaces(ctx, sides) : shutPlaces(r.id, own.has(r.id) ? "full" : "walk"),
        );
        continue;
      }
      const rc = factOf(r.id);
      if (!rc || rc.bottleneckClearWidthMm >= min) {
        // PS0.10: a room its own door from outside serves well, but the walk from the main
        // entrance does not reach (or reaches too narrowly), is the masking PS0.10 removes: say so.
        const masked = own.has(r.id) ? maskedByOwnDoor(r) : null;
        if (masked) {
          warned.add(r.id);
          const sides = sidesOf(r.id, "walk");
          file(masked, sides ? sidePlaces(ctx, sides) : shutPlaces(r.id, "walk"));
        } else if (!rc && unwalked(r.id)) {
          // Too tight a run for the grid to find any way in through: the access graph still knows it.
          const gap = openRunPinch(ctx, viewOf(r.id), r.id, undefined, min);
          if (gap) warned.add(r.id);
          if (gap && !firstOf(gap, mine)) join(gap.keys);
          else if (gap) {
            file(
              {
                severity: "warning",
                code: "W_PATH_TOO_NARROW",
                ...at(r),
                message: `The walk from the entrance to ${nameOf(r)} squeezes to ${mm(gap.width)} mm (${mm(shortfall(min, gap.width))} mm below the ${mm(min)} mm minimum)${gap.clause}.`,
                hints: gap.hints,
              },
              gap.places,
            );
          }
        }
        continue;
      }
      warned.add(r.id);
      const doors = named.get(r.id) ?? null;
      const crowd = doors === null ? crowded.get(r.id) : undefined;
      const met = doors ?? (crowd ? [crowd] : null);
      if (already(met)) {
        join(met!.map((e) => e.doorId));
        continue;
      }
      for (const e of met ?? []) if (!reported.has(e.doorId)) reported.set(e.doorId, mine);
      const w = rc.bottleneckClearWidthMm;
      // On a storey reached only by runs all narrower than the minimum, no door can clear the
      // walk (so none is named), and the hint says the run is what must widen (RM1.3b). The message
      // names the run as THE bottleneck only as it names a door: where widening it alone clears
      // the walk, i.e. the room reads the run's width and every door on its widest way in already
      // clears the minimum. Otherwise the door hint stays and the run's is added to it.
      const viaRun = byRun(doors, w);
      // Every door on the way already clears: the run, or furniture tying with it, is the pinch.
      const runOrFurniture =
        viaRun !== null &&
        Math.round(w) === Math.round(viaRun.widest) &&
        (viaRun.doorCap.get(r.id) ?? Number.POSITIVE_INFINITY) >= min;
      const atRun = runOrFurniture && clearsWithRunWidened(r.id);
      const kinds = new Set(viaRun?.runs.map((x) => x.kind) ?? []);
      const runWord = viaRun?.runs.length === 1 ? `${[...kinds][0]} it is reached by` : "widest run it is reached by";
      // A passage narrower than the minimum past a run that is too: both are named, there is no door to widen.
      const flight = viaRun && {
        name: `the ${runWord}, ${mm(viaRun.widest)} mm wide`,
        hint: narrowRunHint("And widen", min, viaRun.runs),
      };
      const gap =
        doors === null && !runOrFurniture
          ? openRunPinch(ctx, viewOf(r.id), r.id, w, min, undefined, flight ?? undefined)
          : null;
      if (gap && !firstOf(gap, mine)) {
        join(gap.keys);
        continue;
      }
      const sides = doors === null && !gap ? sidesOf(r.id, own.has(r.id) ? "full" : "walk") : undefined;
      const told = sides && sidesTold(sides, mine);
      if (told) {
        join([told]);
        continue;
      }
      file(
        {
          severity: "warning",
          code: "W_PATH_TOO_NARROW",
          ...at(r),
          message: `The walk from the entrance to ${nameOf(r)} squeezes to ${mm(w)} mm (${mm(shortfall(min, w))} mm below the ${mm(min)} mm minimum)${atRun ? ` — the bottleneck is the ${runWord}, ${mm(viaRun.widest)} mm wide` : (gap?.clause ?? sidesSaid(sides) ?? (doors === null ? heldAt(r.id)?.clause : undefined) ?? namedClause(met, w, ctx, viewOf(r.id)))}.`,
          hints: gap
            ? [...gap.hints, ...mainEntranceHint(ctx, viewOf(r.id), unreached)]
            : viaRun === null
              ? [
                  // No door is named: the flight below the landing door it is walked from still holds the walk.
                  ...(doors === null ? wayInFlight(own.has(r.id) ? circFull : circ, rc) : []),
                  ...narrowHints(min, doors, ctx, viewOf(r.id), unreached, pinchOf(r.id)),
                ]
              : atRun
                ? [
                    narrowRunHint("Widen", min, viaRun.runs),
                    `Or reach this storey by another stair, elevator or escalator at least ${mm(min)} mm wide.`,
                    ...mainEntranceHint(ctx, viewOf(r.id), unreached),
                  ]
                : runOrFurniture
                  ? [
                      // No door to widen: the run and (unproved) the furniture by it are what is left.
                      narrowRunHint("Widen", min, viaRun.runs),
                      pinchRemedy(min, ctx, { doorsClear: false }),
                      ...mainEntranceHint(ctx, viewOf(r.id), unreached),
                    ]
                  : [
                      narrowRemedies(min, null, ctx)[0]!,
                      narrowRunHint("And widen", min, viaRun.runs),
                      ...narrowRemedies(min, null, ctx).slice(1),
                      ...mainEntranceHint(ctx, viewOf(r.id), unreached),
                    ],
        },
        gap?.places ?? (sides ? sidePlaces(ctx, sides) : (met ?? []).map((e) => ({ id: e.doorId, how: NARROW_PLACE }))),
      );
    }
    for (const r of rooms) {
      const d = filings.get(r.id)?.d;
      if (d) out.push(d);
    }
    const routeDoor = circ.routes.length ? columnOnRoute(ctx) : undefined;
    // Judged nearest first, and listed in the order the model gives them. One route speaks for the room it starts
    // from: the narrowest, then the shortest, then the first of the uses they serve.
    const routes = [...circ.routes].sort(
      (a, b) =>
        nearFirst(a.fromRoomId, b.fromRoomId) ||
        a.bottleneckClearWidthMm - b.bottleneckClearWidthMm ||
        a.walkDistanceMm - b.walkDistanceMm,
    );
    const routeFilings = new Map<(typeof routes)[number], Filed>();
    for (const rt of routes) {
      const w = rt.bottleneckClearWidthMm;
      if (w >= min) continue;
      if (warned.has(rt.fromRoomId)) {
        if (!columnPinches.has(rt.fromRoomId) || w >= (factOf(rt.fromRoomId)?.bottleneckClearWidthMm ?? 0)) continue;
      }
      const from = roomById.get(rt.fromRoomId);
      if (!from) continue;
      const to = roomById.get(rt.toRoomId);
      warned.add(rt.fromRoomId);
      // A tighter door after a column may have no widening hint. If the destination
      // already warned at this width and has just one connector that passes it, both
      // readings necessarily cross that door.
      const ends = endConnectorsAt(ctx, rt.toRoomId, w);
      if (already(ends) || already(endConnectorsAt(ctx, rt.fromRoomId, w))) continue;
      if (hasGaps && ends?.length === 1 && warned.has(rt.toRoomId) && factOf(rt.toRoomId)?.bottleneckClearWidthMm === w)
        continue;
      const mine: Filed = { route: true, same: [], places: [] };
      const way = `${nameOf(from)} to ${to ? nameOf(to) : "another room"}`;
      const id = routeDoor?.(rt.fromRoomId, rt.toRoomId, w);
      if (id !== undefined) {
        if (reported.has(id)) {
          sameAs([id], way, true);
          continue;
        }
        reported.set(id, mine);
        mine.places.push({ id, how: NARROW_PLACE });
      }
      const gap = openRunPinch(ctx, walk, rt.toRoomId, w, min, rt.fromRoomId);
      if (gap && !firstOf(gap, mine)) {
        sameAs(gap.keys, way, true);
        continue;
      }
      const between = gap ? undefined : passagesOf.get(circ)?.get(routeKey(rt.fromRoomId, rt.toRoomId));
      const sides = between && Math.round(between.width) === w ? between : undefined;
      const told = sides && sidesTold(sides, mine);
      if (told) {
        sameAs([told], way, true);
        continue;
      }
      pushAll(mine.places, gap?.places ?? (sides ? sidePlaces(ctx, sides) : []));
      mine.d = {
        severity: "warning",
        code: "W_PATH_TOO_NARROW",
        ...at(from),
        message: `The route from ${way} squeezes to ${mm(w)} mm (${mm(shortfall(min, w))} mm below the ${mm(min)} mm minimum)${gap?.clause ?? sidesSaid(sides) ?? ""}.`,
        // A route runs room to room: where the walk starts says nothing about it.
        hints:
          gap?.hints ??
          narrowRemedies(min, null, ctx, {
            doorsClear: (solid || !!sides) && routePart(rt.fromRoomId) === routePart(rt.toRoomId),
            ...(sides ? { sides } : {}),
          }),
      };
      routeFilings.set(rt, mine);
    }
    for (const rt of circ.routes) {
      const d = routeFilings.get(rt)?.d;
      if (d) out.push(d);
    }
    for (const f of [...filings.values(), ...routeFilings.values()]) {
      const { span } = f.d!;
      if (span && f.places.length > 0) f.d!.span = ownedSpan(span, { pinch: f.places });
      if (f.same.length > 0)
        f.d!.message += ` The ${f.route ? "route from" : "walk to"} ${listedShort(f.same)} meets the same bottleneck.`;
    }
    // RM1.6b: every pinch here is measured against the one minimum.
    for (const d of out) cite(ctx.rules, "minPathClearWidthMm", d);
    return out;
  },
};

export const circuitousPath: LintRule = {
  name: "circuitous-path",
  family: "circulation",
  layer: "validity",
  category: "pedantic",
  stage: "openings",
  codes: ["W_CIRCUITOUS_PATH"],
  // Reads the same nav grid as the walk: a quoted set that closes a way through a room sends
  // the walk round (measured on multi-room fuzz, `test/lint-hint-paste.test.ts`).
  readsFurniture: "walk",
  check(ctx: LintContext): Diagnostic[] {
    const circ = measuredCirculationOf(ctx, "nearest");
    if (!circ) return [];
    const { rooms, nameOf, at } = ctx;
    const max = ctx.rules.maxDetourRatio;
    const roomById = new Map(rooms.map((r) => [r.id, r]));
    const out: Diagnostic[] = [];
    for (const rc of circ.rooms) {
      if (rc.detourRatio <= max) continue;
      const r = roomById.get(rc.roomId);
      if (!r) continue;
      // One record is one route (owner decision, backlog C.3): the ratio is the walk from
      // the room's NEAREST entrance by walk, over the straight line from that SAME entrance —
      // not the least ratio over every entrance. So the message names the door it measures
      // from; a single-entrance plan's model carries it in the header.
      const entrance = rc.entranceId ?? circ.entranceId;
      // Named by the rooms it joins (an id is for the hint); an id that is no door or opening here
      // (a stair arrival) is just "the entrance".
      const door = ctx.connectors.find((c) => c.id === entrance);
      const from = door ? `the entrance (${openingName(ctx, door)})` : "the entrance";
      out.push(
        cite(ctx.rules, "maxDetourRatio", {
          severity: "warning",
          code: "W_CIRCUITOUS_PATH",
          ...at(r),
          message: `The walk from ${from} to ${nameOf(r)} is ${rc.detourRatio}× the straight-line distance from that entrance (over ${max}×).`,
          hints: [
            "Add a more direct connection — a door or a hall — so the room isn't reached the long way round.",
            `The entrance it is measured from is \`${entrance}\`.`,
          ],
        }),
      );
    }
    return out;
  },
};
