/**
 * Circulation as FACTS: not just "can you reach this room?" (that is the door
 * access graph in analyze.ts and the per-room reachable-floor flood-fill in
 * occupancy.ts) but **how far, how wide and how direct** the walk is — from the
 * building's entrance to each room, and along a few key functional routes.
 *
 * The model is a whole-plan **navigation grid** with the same discipline as
 * occupancy.ts (one cell size for the whole plan — derived closed-form from its area by
 * {@link navCellSizeMm}, so RESOLUTION rather than cell count is what is held steady —
 * integer cell coordinates, source-ordered seeds, row-major iteration — never a float as
 * a key). Three things make it a *walking* model rather than a bare reachability one:
 *
 *   - WALLS BLOCK, DOORS CARVE. Walls are rasterised as blocked cells — every cell whose
 *     centre the band covers, and every cell the centreline passes through, so a wall
 *     thinner than a cell still blocks (room membership alone would let adjacent rooms leak
 *     into each other along their whole shared edge); each connector then carves a
 *     threshold slit between the two rooms' nearest free cells. Rooms connect only
 *     where a real door/opening is.
 *   - CLEARANCE EROSION. A cell is walkable only if its centre is farther than a body
 *     radius (default 300 mm) from every furniture footprint — obstacles are inflated
 *     by the space a person occupies, so a path is one a body actually fits through.
 *     An **underlay** (a rug) is not one of those footprints: you walk on it, so
 *     `solidFurniture` drops it before anything is inflated.
 *   - CLEARANCE IS DISTANCE TO FURNITURE, NOT WALLS, except in a passage. Inside a room you walk freely, so
 *     a cell's clear width comes from a distance transform seeded on the furniture-
 *     eroded cells; a doorway cell instead reads its connector's modeled clear width.
 *     Only doors and furniture pinches narrow the way there, never a room wall. In a hall, a circulation
 *     space or an entry the walls and columns do too, by exact lines across it (`passage-sides.ts`, RM9.984). The
 *     transform measures how far a BODY'S CENTRE may move, because the cells it is
 *     seeded from are already inflated by the body radius, so the width a body actually
 *     passes through is that freedom **plus the body's own diameter** — see
 *     {@link centreFreedomToClearWidth}. Leaving the diameter off subtracted the body
 *     twice and reported a 900 mm corridor as 300 mm.
 *
 * Distances come from a deterministic 4-connected uniform-cost BFS (shortest walk).
 * The bottleneck is a widest-path (max-min clearance) — the *unavoidable* squeeze on
 * the best route into a room, the cell-grid analogue of the access graph's widest-path
 * clear width, not the min along one shortest path (which degenerates wherever the path
 * hugs a wall). These are honest **coarse** numbers, rounded deterministically; facts
 * for an agent to read, never a layout the compiler generates (ADR 0005/0006/0008).
 * Pure, synchronous, zero-dependency.
 *
 * This module keeps the facts: the {@link CirculationModel} types, {@link computeCirculation}
 * and `roomBottlenecks`. The grid and the walking primitives live in `nav-grid.ts`,
 * re-exported from here. The overlay geometry lives in `circulation-overlay.ts`, which this
 * module re-exports as types only, so nothing that imports the facts loads the overlay.
 * The step meter prepays the blocked-room indexes, trial searches and floor scans.
 */

import { chargeSteps } from "../expr.js";
import { pushAll } from "../many.js";
import type { RRoom, RDoor, ROpening, RFurniture, RVoid, RWall } from "../ir.js";
import type { RVertical } from "../vertical.js";
import type { ArrivingRun } from "../vertical-links.js";
import type { AccessConnector, AccessGraph } from "../analyze.js";
import { accessDigraph } from "./access-graph.js";
import { isBedroom, isKitchen, isWetRoom } from "./room-uses.js";
import { reachFrom } from "./reach-from.js";
import type { Gap } from "./entrance-left.js";
import type { PassagePinch } from "./passage-sides.js";
import type { Point } from "../ast.js";
import type { NavCache, Nav, NavGrid, NavStats, WidthStarts } from "./nav-grid.js";
import {
  DEFAULT_BODY_RADIUS_MM,
  isLivingOrDining,
  r2,
  landedOn,
  passageStorey,
  shaftsInFrame,
  bfsNearest,
  widestBottleneck,
  toExtentFrame,
  extentOrigin,
  buildNav,
  entranceAim,
  bboxCentre,
  roomRep,
  routeBetween,
} from "./nav-grid.js";
import { type HeldWidth, openRunCaps, type RouteReading, runHold } from "./open-run-widths.js";
import { partsFrom, reachableFromAny, perRoomMax } from "./nav-reach.js";
export { walkedFromShafts } from "./shaft-walk.js";

export type { NavCache, NavGrid, NavExtent, NavStats } from "./nav-grid.js";
export {
  DEFAULT_BODY_RADIUS_MM,
  navCellSizeMm,
  centreFreedomToClearWidth,
  bfs,
  bfsNearest,
  widestBottleneck,
  distanceTransform4,
  navExtent,
  rasteriseWallSegments,
} from "./nav-grid.js";
export { reachableFromAny } from "./nav-reach.js";
export type { OverlayRoom, OverlayRoute, CirculationOverlay } from "./circulation-overlay.js";

/** Circulation facts for one room, measured from its NEAREST building entrance. */
export interface RoomCirculation {
  roomId: string;
  /** Walking distance (mm) from the room's nearest entrance to the room's centre-nearest
   *  free cell, over the clearance-eroded nav grid — one multi-source walk seeded at
   *  every entrance at once. Grid-quantized to `cellSizeMm`; coarse. */
  walkDistanceMm: number;
  /** Narrowest unavoidable clear width (mm) on the widest route from ANY entrance into
   *  the room — a modeled door width, or a furniture pinch. Coarse and grid-quantized. */
  bottleneckClearWidthMm: number;
  /** walkDistance ÷ straight-line (the room's own entrance threshold → room target).
   *  ≥ ~1; 2 dp. */
  detourRatio: number;
  /** The entrance this room's walk is measured from: the nearest one, ties to the
   *  lowest entrance index. **Present only when the plan has more than one entrance**,
   *  so a single-entrance plan keeps the bytes it had (append-only). */
  entranceId?: string;
}

/** A key functional route between two rooms (e.g. kitchen → living). */
export interface CirculationRoute {
  fromRoomId: string;
  toRoomId: string;
  walkDistanceMm: number;
  bottleneckClearWidthMm: number;
  detourRatio: number;
}

/** The whole-plan circulation model. Null from {@link computeCirculation} when the
 *  plan has no modeled exterior entrance and no shaft arrives on it (nothing to measure
 *  a walk from). */
export interface CirculationModel {
  /** The first entrance in source order. With one entrance it is the door every walk
   *  is measured from; with several, each room carries its own
   *  ({@link RoomCirculation.entranceId}) — its nearest. On a storey with no front door
   *  that a shaft reaches, the entrances are the arriving runs, and this is a run's id. */
  entranceId: string;
  /** Nav-grid cell size (mm) — the quantum every distance is rounded to. */
  cellSizeMm: number;
  /** Body radius (mm) obstacles were inflated by. */
  bodyRadiusMm: number;
  /** One entry per room reachable from any entrance on the walkable grid (source order). */
  rooms: RoomCirculation[];
  /** Key functional routes (kitchen → nearest living/dining, bedroom → nearest bath). */
  routes: CirculationRoute[];
  /**
   * Rooms the modeled doors DO reach from an entrance but the WALKABLE grid does not —
   * furniture and its clearances leave no way in a body fits through, so the room has no
   * `rooms[]` entry. Source order; **present only when non-empty**, so a plan with
   * nothing sealed keeps the summary bytes it had.
   *
   * Without it the absence would be the whole report: a sealed room would simply fall
   * out of `rooms[]` and `W_PATH_TOO_NARROW`, whose domain is that array, would go
   * silent — a plan would get *cleaner* as an obstacle grew. A room
   * with no door path at all is NOT listed here; that is `W_ROOM_UNREACHABLE`'s fact.
   */
  blocked?: BlockedRoom[];
  /** Present only where the storey's demolished walls, or its key routes past them, were too many to
   *  search for a way around: a width may then be the access graph's although a gap with no wall
   *  drawn beside a passage is wider (`runHold`, `./open-run-widths.ts`). */
  ways_around_omitted?: "budget";
  /**
   * Set when the walls and columns beside the storey's halls, circulation spaces and entries were too many to read
   * (`MAX_PASSAGE_READS`): a walk here may be narrower than its `bottleneckClearWidthMm`.
   */
  sides_omitted?: "plan-budget";
  /**
   * Rooms with no `rooms[]` entry that {@link CirculationModel.blocked} does NOT claim —
   * each with the reason the model could not measure a walk to it. Source order;
   * **present only when non-empty**, so a plan whose every room measures keeps the
   * summary bytes it had.
   *
   * This exists because the ABSENCE was the whole report. A consumer got circulation
   * facts for five of seven rooms and nothing telling it two were missing, and could
   * not tell "this room is fine, we just could not measure it" from "nothing can walk in
   * here". `blocked` cannot carry them:
   * that key means *sealed by furniture*, a real plan defect with a piece to move, and
   * widening it to mean "we did not measure this" would manufacture exactly the false
   * positive its furniture-free control exists to prevent.
   *
   * Together with `rooms[]` and `blocked[]` this is TOTAL: every room in the plan's
   * `rooms[]` appears in exactly one of the three whenever `circulation` is non-null.
   * (A plan with no modeled entrance has no `circulation` at all — nothing to attach a
   * reason to, and `W_NO_ENTRANCE` is the fact.)
   */
  unmeasured?: UnmeasuredRoom[];
  /** Present only when the storey's columns were not read, so a walk may cross one: `budget` means the
   *  storey's step budget ran short, `plan-budget` the total across storeys, lowest first. */
  columns_omitted?: "budget" | "plan-budget";
}

/**
 * Why one room has no measured walk. A closed set — DIFFERENT facts, not shades of
 * "unknown", and each names the thing a reader would have to change:
 *
 *  - `no_door_route` — the modeled doors do not connect it to the exterior at all, so
 *    there is no walk to measure. `W_ROOM_UNREACHABLE`'s subject; `access.rooms[]`
 *    carries `reachable: false` for the same room.
 *  - `by_shaft_only` — on a storey with a door from the ground, the room is reached down (or up) a
 *    stair, lift or escalator and by none of the storey's own doors. `access.rooms[]` carries
 *    `reachable: true` for it; the walk of such a storey starts at its doors, so none is measured.
 *    Written by `describe()`, which knows the building.
 *  - `below_grid_resolution` — the room is smaller than one nav-grid cell, so it holds
 *    no cell centre and the grid cannot see it. A resolution limit, not a plan defect;
 *    `W_ROOM_TOO_SMALL`'s subject.
 *  - `other_entrance` — RETIRED, never emitted. It named a room walkable only from an
 *    entrance other than the first, back when every walk was measured from
 *    `entrances[0]`. Every walk is now measured from the room's NEAREST entrance (one
 *    multi-source search), so a room any entrance reaches is measured. Kept in the type
 *    so a consumer's exhaustive `switch` still compiles (append-only).
 *  - `no_threshold` — no doorway of this room ever became a carved opening in the
 *    walkable grid: every threshold across its connectors was refused because something
 *    stands in the run on one side or the other. `garden-house`'s study is the specimen
 *    — its one door opens onto the flank of a stair, whose clearance covers the hall
 *    side of the opening. Not `blocked`, because the obstruction is not furniture and
 *    the message would name the wrong element to move.
 *  - `unreachable` — thresholds exist and no entrance reaches it, and the same plan
 *    with its furniture removed does not reach it either, so furniture is not the cause
 *    and `blocked` would be a fiction.
 */
export type UnmeasuredReason =
  "no_door_route" | "by_shaft_only" | "below_grid_resolution" | "other_entrance" | "no_threshold" | "unreachable";

/** One room the circulation model could not measure, and why. */
export interface UnmeasuredRoom {
  roomId: string;
  reason: UnmeasuredReason;
}

/** A room no route reaches, and the width of the best way in that does exist. */
export interface BlockedRoom {
  roomId: string;
  /**
   * Largest tested diameter that reaches the room on the grid, capped by the
   * connectors actually crossed and rounded to whole millimetres. The radii are
   * half a cell apart. When only a point gets through, 1 marks that result.
   * A failed trial gives no upper bound on the physical gap between the obstacles.
   *
   * **0 means what it says**: not even a point-sized body finds a gap at this grid's
   * resolution. That is the only case the diagnostic calls a seal.
   */
  widestWayInMm: number;
  /** The stairs and lifts, by id, that close the door from outside, where the furniture is not what seals the
   *  room. Absent otherwise. */
  runs?: string[];
}

/** The entrance a room's widest walk comes through, where that entrance is what holds its width. An out-parameter of
 *  {@link computeCirculation}, for a message that says what stands there; never part of the facts. */
export interface WayIn {
  /** The entrance; of a room no gap leads to, each that would lead there. */
  doors: string[];
  width: number;
  /** The gap the walk takes, where the doorway has several. */
  gap?: Gap;
}

/** The two sides of a passage that hold a walk to its width, in the plan's own coordinates. */
export interface PassageHold extends PassagePinch {
  /** The passage. */
  roomId: string;
}

/** Of a widest search, the line between two sides of a passage ({@link NavGrid.pinches}) that holds the best cell of
 *  `cells` to its width: the first one met on the way back. */
function pinchOn(
  g: NavGrid,
  widest: Float64Array,
  pred: Int32Array,
  cells: readonly number[],
  starts?: WidthStarts,
): { line: PassagePinch; room: number } | undefined {
  if (!g.pinches) return undefined;
  let at = -1;
  for (const k of cells) if (widest[k]! > (at < 0 ? 0 : widest[at]!)) at = k;
  if (at < 0) return undefined;
  const width = widest[at]!;
  for (; at >= 0; at = pred[at]!) {
    const line = g.pinches.get(at);
    if (line?.width === width) return { line, room: g.roomIdx[at]! };
    const first = pred[at]! < 0 ? starts?.lines.get(at) : undefined;
    if (first?.width === width) return { line: first, room: g.roomIdx[at]! };
  }
  return undefined;
}

const WIDEST_START = new WeakMap<WidthStarts, Map<number, number>>();

/** By cell, the widest of the starts there, the first of equals. */
function widestStarts(starts: WidthStarts): Map<number, number> {
  let at = WIDEST_START.get(starts);
  if (at) return at;
  at = new Map();
  for (const [i, k] of starts.cells.entries()) {
    const was = at.get(k);
    if (was === undefined || starts.clear[i]! > starts.clear[was]!) at.set(k, i);
  }
  WIDEST_START.set(starts, at);
  return at;
}

/** Of a widest search from `starts`, the entrance the best cell of `cells` is reached through: the start it comes from,
 *  or a narrower gap it goes through on the way. */
function wayTo(
  widest: Float64Array,
  pred: Int32Array,
  starts: WidthStarts,
  cells: readonly number[],
): WayIn | undefined {
  let at = -1;
  for (const k of cells) if (widest[k]! > (at < 0 ? 0 : widest[at]!)) at = k;
  if (at < 0) return undefined;
  let over: { id: string; gap: Gap } | undefined;
  for (; pred[at]! >= 0; at = pred[at]!) {
    const x = starts.over.get(at);
    if (x && (!over || x.gap.width < over.gap.width)) over = x;
  }
  const best = widestStarts(starts).get(at);
  if (best === undefined) return undefined;
  return over && over.gap.width < starts.clear[best]!
    ? { doors: [over.id], width: over.gap.width, gap: over.gap }
    : { doors: [starts.ids[best]!], width: starts.clear[best]!, gap: starts.gaps[best] };
}

/** A key route in {@link computeCirculation}'s `passages`. */
export const routeKey = (from: string, to: string): string => `${from}\u0000${to}`;

const radiusStep = (cell: number): number => Math.max(1, Math.round(cell / 2));

/** For the point marker, the smallest positive diameter tested on this grid. */
export function failedBodyWidth(width: number, model: CirculationModel): number | undefined {
  if (width !== 1) return undefined;
  const step = radiusStep(model.cellSizeMm);
  return 2 * (model.bodyRadiusMm % step || Math.min(step, model.bodyRadiusMm));
}

/**
 * Whole-plan circulation facts. Deterministic; returns null when the plan has no
 * modeled exterior entrance AND no shaft arrives on it (there is nothing to measure a walk
 * from — mirrors how the access graph reports `hasEntrance: false`).
 *
 * A storey with no front door that a shaft reaches (`arrivals`) is walked from where the
 * shafts land: each arriving run is an entrance (its id is `entranceId`), seeded at the
 * landing in front of the edge a person steps off at (the head of the flight from the
 * arriving side, or its own entry edges for an ambiguous approach) at the run's width.
 * A stair with arrivals in two distinct rooms seeds both landings. The rooms the doors reach
 * are those walkable from the rooms the runs stand in — the same arrival rooms lint's
 * reachability rule starts from, so the two rules agree on what an entrance is upstairs.
 *
 * @param access the door access graph already built by describe (source of the
 *   canonical entrance list and each connector's resolved room endpoints).
 */
export function computeCirculation(
  rooms: RRoom[],
  walls: RWall[],
  doors: RDoor[],
  openings: ROpening[],
  furniture: RFurniture[],
  access: AccessGraph,
  tol: number,
  bodyRadiusMm: number = DEFAULT_BODY_RADIUS_MM,
  /** Vertical runs on this storey — obstacles with a walkable entry side. Append-only:
   *  omitting it means a storey with no vertical runs. */
  verticals: RVertical[] = [],
  /** Floor voids on this storey — blocked cells with a walkable edge on all four sides.
   *  Append-only: omitting it means a storey with no voids. */
  voids: RVoid[] = [],
  /** The vertical runs this storey is REACHED by, each with the edge a person steps off
   *  across (`arrivalRuns` in `vertical-links.ts`: the head of the flight they came by). Read only
   *  when `access` has no entrance: each run is then an entrance, walked from the landing in
   *  front of that edge, and the model is measured from there instead of being null (a storey
   *  whose only exterior doors open onto balconies is handed {@link walkedFromShafts}' graph).
   *  Append-only: omitting it (or a storey with a front door) changes nothing. */
  arrivals: readonly ArrivingRun[] = [],
  /**
   * Shared by two models of ONE storey that differ only in which entrances seed the walk
   * (`src/lint/rules/circulation-facts.ts`: the main entrance's walk and the nearest-entrance
   * one, PS0.10): the nav grid depends on the rooms, walls, connectors between rooms, furniture,
   * runs, voids and body radius, never on the entrances, so the second model reuses the first
   * one's grid. `routes: false`: the caller reads no key route from this model (the second of
   * the two reads its rooms only), so the routes are not walked and `routes` is empty.
   * Append-only: omitting it builds the grid and walks the routes as before. `stats` counts the
   * cells of every grid the model builds ({@link NavStats}); an out-parameter only.
   * `ways`: filled with the entrance that holds each room's width ({@link WayIn}).
   * `passages`: filled with the two sides of a passage that hold a walk's width, by room, and a key route's, by
   * {@link routeKey}, in the plan's own coordinates.
   * `deadEnds`: rooms, by id, that the walk from the entrance enters and never crosses ({@link NavGrid.deadEnd}).
   * `allWays`: where `access` keeps fewer ways in than `describe()` walks from, the graph with those
   * ({@link PassageStorey.ways}).
   */
  share: {
    navCache?: NavCache;
    routes?: boolean;
    stats?: NavStats;
    deadEnds?: ReadonlySet<string>;
    ways?: Map<string, WayIn>;
    passages?: Map<string, PassageHold>;
    allWays?: AccessGraph;
  } = {},
  /** The storey's open runs (`openRunsOf`), in the order `access` was built from. Append-only. */
  openRuns: readonly AccessConnector[] = [],
): CirculationModel | null {
  const navCache = share.navCache;
  const stats = share.stats ?? { navCells: 0 };
  const solids = furniture;
  const walkRoutes = share.routes !== false;
  // The room each arriving run lands in, read off the plan as given — the same
  // room `arrivalRuns` read beyond the edge stepped off (`ArrivingRun.room`). A run standing in no room
  // lands nowhere a walk could start.
  const landed = access.hasEntrance ? [] : landedOn(arrivals, rooms);
  if (rooms.length === 0 || (!access.hasEntrance && landed.length === 0)) return null; // buildNav's "none", before any copy
  // Every sample in the nav extent's own frame, so a translation moves no fact (see
  // `toExtentFrame` for the one ulp-level exception).
  const origin = extentOrigin(rooms);
  const written = walls;
  ({ rooms, walls, doors, openings, furniture, verticals, voids } = toExtentFrame(origin, {
    rooms,
    walls,
    doors,
    openings,
    furniture,
    verticals,
    voids,
  }));
  const shafts = shaftsInFrame(origin, landed);
  const storey = passageStorey(origin, written, openRuns, share.allWays);
  const noteSides = (key: string, held: ReturnType<typeof pinchOn>): void => {
    if (!held || !share.passages) return;
    const back = (p: Point): Point => ({ x: p.x + origin.x, y: p.y + origin.y });
    const { line, room } = held;
    share.passages.set(key, { ...line, from: back(line.from), to: back(line.to), roomId: rooms[room]!.id });
  };
  const nav = buildNav(
    rooms,
    walls,
    doors,
    openings,
    furniture,
    verticals,
    voids,
    access,
    tol,
    bodyRadiusMm,
    shafts,
    navCache,
    stats,
    share.deadEnds,
    solids,
    storey,
  );
  if (nav.kind === "none") return null;
  // Rooms the modeled doors reach: the only ones a walkability verdict is meaningful
  // for. A room with no door path is W_ROOM_UNREACHABLE's business, not this model's. On a
  // storey reached by a shaft, the doors are walked from the rooms the shafts land in —
  // the search lint's reachability rule runs on the same storey.
  const doorReachable = access.hasEntrance
    ? new Set(access.rooms.filter((n) => n.reachable).map((n) => n.id))
    : new Set(
        reachFrom(
          accessDigraph(
            rooms.map((r) => r.id),
            access.edges,
          ),
          { exterior: false, extraSources: shafts.map((a) => a.roomId) },
        ),
      );

  /**
   * The rooms no front door can be walked into — the raw candidate set behind
   * `blocked`, before the furniture control below confirms it.
   *
   * Three conditions, and each one is load-bearing: the doors must SAY you can get there
   * (else it is `W_ROOM_UNREACHABLE`), the grid must be able to SEE the room at all (a
   * room smaller than a cell occupies no cell centre — a resolution limit, and
   * `W_ROOM_TOO_SMALL`'s subject), and not one of its cells may be reachable from ANY
   * entrance (a terrace's other houses are not sealed, they are other houses).
   */
  const blockedCandidates = (nv: Nav): number[] => {
    if (nv.kind === "none") return [];
    const reach = reachableFromAny(nv.g, nv.sources);
    const out: number[] = [];
    for (let ri = 0; ri < rooms.length; ri++) {
      if (!doorReachable.has(rooms[ri]!.id)) continue;
      if (nv.roomCells[ri]!.some((k) => reach[k])) continue;
      if (!nv.g.roomIdx.includes(ri)) continue;
      out.push(ri);
    }
    return out;
  };

  /**
   * Confirm a blocked candidate against a FURNITURE-FREE control of the same plan, and
   * keep only the rooms the furniture is actually responsible for.
   *
   * The rule this feeds says "furniture and its clearances seal every way in", and that
   * sentence has to be earned. A nav grid can fail to route a plan for reasons that have
   * nothing to do with furniture — a threshold that never carves (a stair's flank over a
   * doorway, `garden-house`'s study), or a connector whose wall-face probe cannot decide
   * which rooms it joins — and reporting those as sealed rooms would be handing the user
   * a fiction. The differential is the proof: the route exists on the
   * empty plan and dies once the furniture is in, or the claim is not made.
   *
   * Paid for only when something is blocked, so a plan with nothing sealed builds one grid
   * exactly as before. Deliberately scoped to FURNITURE: a `stair` footprint or a floor
   * `void` sealing a room stays out, because the message would then be false about which
   * element to move.
   */
  const furnitureSealed = (cand: number[]): string[] | null => {
    if (cand.length === 0) return [];
    const control = buildNav(
      rooms,
      walls,
      doors,
      openings,
      [],
      verticals,
      voids,
      access,
      tol,
      bodyRadiusMm,
      shafts,
      undefined,
      stats,
      share.deadEnds,
      undefined,
      storey,
    );
    if (control.kind === "none") return null;
    const from = entrancesInto(control, cand);
    for (const [ri, doors] of from) leadIn.set(rooms[ri]!.id, doors);
    return cand.filter((ri) => from.has(ri)).map((ri) => rooms[ri]!.id);
  };

  /** The entrances that would lead into a sealed room with what seals it gone. */
  const leadIn = new Map<string, string[]>();
  /** Of the rooms `cand`, those a control grid is walked into, by index, each with the entrances that lead there. */
  const entrancesInto = (nv: Exclude<Nav, { kind: "none" }>, cand: readonly number[]): Map<number, string[]> => {
    chargeSteps(nv.g.free.length);
    const part = partsFrom(nv.g, nv.sources);
    const doors = new Map<number, Set<string>>();
    nv.sources.forEach((k, i) => {
      const ids = doors.get(part[k]!) ?? new Set();
      if (nv.kind === "ok") ids.add(nv.sourceIds[i]!);
      doors.set(part[k]!, ids);
    });
    const reach = reachableFromAny(nv.g, nv.sources);
    return new Map(
      cand.flatMap((ri): Array<[number, string[]]> => {
        const cells = nv.roomCells[ri]!.filter((k) => reach[k]);
        if (cells.length === 0) return [];
        const into = new Set(cells.map((k) => part[k]!));
        return [[ri, [...new Set([...into].flatMap((p) => [...(doors.get(p) ?? [])]))]]];
      }),
    );
  };

  /**
   * The rooms a stair or lift at an entrance seals, of the candidates furniture alone does not, each with the runs at
   * the entrances that lead to it ({@link Nav}'s `shutBy`): reached once those runs are gone. One more grid, only for
   * a plan with such an entrance.
   */
  const runsSealed = (
    cand: number[],
    known: ReadonlySet<string>,
    shutBy: ReadonlyMap<string, string[]>,
  ): Map<string, string[]> | null => {
    const left = cand.filter((ri) => !known.has(rooms[ri]!.id));
    if (left.length === 0 || shutBy.size === 0) return new Map();
    const runs = new Set([...shutBy.values()].flat());
    const control = buildNav(
      rooms,
      walls,
      doors,
      openings,
      [],
      verticals.filter((v) => !runs.has(v.id)),
      voids,
      access,
      tol,
      bodyRadiusMm,
      shafts,
      undefined,
      stats,
      share.deadEnds,
      undefined,
      storey,
    );
    if (control.kind === "none") return null;
    const out = new Map<string, string[]>();
    for (const [ri, doors] of entrancesInto(control, left)) {
      const by = [...new Set(doors.flatMap((d) => shutBy.get(d) ?? []))];
      if (by.length === 0) continue;
      out.set(rooms[ri]!.id, by);
      leadIn.set(
        rooms[ri]!.id,
        doors.filter((d) => shutBy.has(d)),
      );
    }
    return out;
  };

  /**
   * The widest way in to each sealed room — see {@link BlockedRoom.widestWayInMm}.
   * One descending ladder shared by every blocked room, so the cost is bounded by the
   * ladder (at most six grids at the default radius, including a point) rather than multiplied by the rooms,
   * and it is paid only on a plan that has something sealed.
   */
  let sidesUnread = nav.g.sidesUnread === true;
  const measureWaysIn = (ids: string[], cell: number): BlockedRoom[] | null => {
    if (ids.length === 0) return [];
    chargeSteps(rooms.length + access.rooms.length + ids.length);
    const indexOf = new Map(rooms.map((r, i) => [r.id, i]));
    // The undiscounted exterior graph is no ceiling for a walk from shaft landings.
    const caps = access.hasEntrance ? new Map(access.rooms.map((a) => [a.id, a.bottleneckClearWidth])) : undefined;
    const pending = new Set(ids);
    const found = new Map<string, number>();
    const step = radiusStep(cell);
    /** By room, the width known exactly of the entrance it is walked to from, past which a body of the plan's
     *  own size fits. */
    const past = new Map<string, number>();
    const at = new Map<string, WayIn>();
    /** By room, the width of the gap a body that reaches it goes through, where a doorway has several: the widest may
     *  lead into a dead end. */
    const through = new Map<string, WayIn>();
    const { tight } = nav;
    const several = tight.some((t) => t.more);
    const unlimited = several ? new Float64Array(nav.g.free.length).fill(Infinity) : undefined;
    if (tight.length > 0) {
      chargeSteps(2 * nav.g.free.length + ids.length);
      const starts: WidthStarts = { cells: [], clear: [], ids: [], gaps: [], over: new Map(), lines: new Map() };
      for (const t of tight)
        for (const k of t.cells) {
          starts.cells.push(k);
          starts.clear.push(t.clear);
          starts.ids.push(t.id);
        }
      const pred = new Int32Array(nav.g.free.length).fill(-1);
      const widest = widestBottleneck(nav.g, starts.cells, starts.clear, undefined, pred);
      for (const id of ids) {
        const cells = nav.roomCells[indexOf.get(id)!]!;
        let best = 0;
        for (const k of cells) best = Math.max(best, widest[k]!);
        past.set(id, Math.min(best, caps?.get(id) ?? Infinity));
        const way = wayTo(widest, pred, starts, cells);
        if (way) at.set(id, { doors: way.doors, width: way.width });
      }
    }
    for (let next = bodyRadiusMm; next > 0 && pending.size > 0; ) {
      const r = Math.max(0, next - step);
      next = r;
      // buildGrid reserves the trial grid itself (including the point trial) before allocation.
      // Prepay the widest-path search and floor scan on the same extent for all pending rooms.
      chargeSteps(2 * nav.g.free.length + pending.size);
      const nv = buildNav(
        rooms,
        walls,
        doors,
        openings,
        furniture,
        verticals,
        voids,
        access,
        tol,
        r,
        shafts,
        undefined,
        stats,
        share.deadEnds,
        solids,
        storey,
      );
      if (nv.kind === "none") return null;
      if (nv.g.sidesUnread) sidesUnread = true;
      if (nv.kind === "empty") continue;
      // A wider door elsewhere might itself be blocked. Read the widths of the entrances
      // and carved thresholds actually used, just as for a full-size walk.
      const pred = new Int32Array(nv.g.free.length).fill(-1);
      const widest = widestBottleneck(nv.g, nv.starts.cells, nv.starts.clear, undefined, pred);
      let gaps: Float64Array | undefined;
      const back = new Int32Array(unlimited ? nv.g.free.length : 0).fill(-1);
      if (unlimited) {
        chargeSteps(2 * nv.g.free.length);
        const open = { ...nv.g, clearMm: unlimited.slice() };
        for (const [k, { gap }] of nv.starts.over) open.clearMm[k] = gap.width;
        gaps = widestBottleneck(open, nv.starts.cells, nv.starts.clear, undefined, back);
      }
      for (const id of pending) {
        const ri = indexOf.get(id)!;
        let best = 0;
        for (const k of nv.roomCells[ri]!) best = Math.max(best, widest[k]!);
        if (best <= 0) continue;
        const cap = caps?.get(id) ?? Infinity;
        // The bodies tried are two cells apart at most; the sides of a passage are measured.
        const line = pinchOn(nv.g, widest, pred, nv.roomCells[ri]!, nv.starts);
        const sides = line && best <= Math.min(cap, 2 * (r + step)) ? best : 0;
        const width = Math.max(found.get(id) ?? 0, Math.min(2 * r || 1, best, cap), sides);
        if (line && width === best) noteSides(id, line);
        found.set(id, width);
        const way = wayTo(widest, pred, nv.starts, nv.roomCells[ri]!);
        if (way && !past.has(id)) at.set(id, way);
        const gap = gaps && wayTo(gaps, back, nv.starts, nv.roomCells[ri]!);
        if (gap) through.set(id, gap);
        // A smaller body could still take a different, wider doorway.
        if (width >= Math.min(cap, 2 * (r - step))) pending.delete(id);
      }
    }
    // Keep the exact width for route comparisons. Only the reported value is rounded.
    return ids.map((roomId) => {
      const tried = found.get(roomId);
      // The bodies tried are a cell apart and stand on whole cells, so what they find is up to two cells short.
      const took = through.get(roomId);
      const exact = Math.min(past.get(roomId) ?? 0, took?.width ?? Infinity);
      const width = exact > (tried ?? 0) && exact <= (tried ?? 0) + 2 * cell ? exact : tried;
      const way = exact === took?.width ? took : at.get(roomId);
      if (width === undefined) share.ways?.set(roomId, { doors: leadIn.get(roomId) ?? [], width: 0 });
      else if (way && way.width === width) share.ways?.set(roomId, way);
      return { roomId, widestWayInMm: width === undefined ? 0 : Math.max(1, Math.round(width)) };
    });
  };

  /**
   * Why each room with no `rooms[]` entry has none — see {@link UnmeasuredReason}. The
   * order of the tests IS the classification, and it is chosen so the reason names the
   * operative fact rather than the first true one. A room any entrance reaches is
   * measured (every walk starts at the nearest entrance), so no reason here needs `reach`.
   *
   * `measured` and `sealed` are excluded by the caller, so the three lists partition the
   * plan's rooms. Source order, so the output is deterministic.
   */
  const classifyUnmeasured = (nv: Nav, measured: Set<string>, sealed: Set<string>): UnmeasuredRoom[] => {
    if (nv.kind === "none") return [];
    // One pass instead of a scan per room: which room indices the grid can see at all.
    const inGrid = new Uint8Array(rooms.length);
    for (let k = 0; k < nv.g.roomIdx.length; k++) {
      const ri = nv.g.roomIdx[k]!;
      if (ri >= 0) inGrid[ri] = 1;
    }
    const out: UnmeasuredRoom[] = [];
    for (let ri = 0; ri < rooms.length; ri++) {
      const id = rooms[ri]!.id;
      if (measured.has(id) || sealed.has(id)) continue;
      const reason: UnmeasuredReason = !doorReachable.has(id)
        ? "no_door_route"
        : !inGrid[ri]
          ? "below_grid_resolution"
          : !nv.g.carved.has(ri)
            ? "no_threshold"
            : "unreachable";
      out.push({ roomId: id, reason });
    }
    return out;
  };

  // A partial search cannot establish that even a point is blocked.
  const candidates = blockedCandidates(nav);
  const sealed = furnitureSealed(candidates);
  if (!sealed) return null;
  const byRuns = runsSealed(candidates, new Set(sealed), nav.shutBy);
  if (!byRuns) return null;
  const blocked = measureWaysIn(
    rooms.flatMap(({ id }) => (sealed.includes(id) || byRuns.has(id) ? [id] : [])),
    nav.g.cell,
  )?.map((b) => (byRuns.has(b.roomId) ? { ...b, runs: byRuns.get(b.roomId)! } : b));
  if (!blocked) return null;
  pushAll(sealed, [...byRuns.keys()]);
  if (nav.kind === "empty") {
    const unmeasured = classifyUnmeasured(nav, new Set(), new Set(sealed));
    return {
      entranceId: nav.entranceId,
      cellSizeMm: nav.cellSizeMm,
      bodyRadiusMm,
      rooms: [],
      routes: [],
      ...(blocked.length > 0 ? { blocked } : {}),
      ...(unmeasured.length > 0 ? { unmeasured } : {}),
      ...(sidesUnread ? { sides_omitted: "plan-budget" as const } : {}),
    };
  }
  const { g, roomCells, seed, poles, sources, sourceIds, starts, entranceId } = nav;
  const cellSizeMm = g.cell;
  const aim = entranceAim(nav);

  // One multi-source walk: every room is measured from its NEAREST entrance.
  const { dist, from } = bfsNearest(g, sources);
  // Widest route from ANY entrance, each seeded at its own clear width.
  const pred = (share.ways || share.passages) && new Int32Array(g.free.length).fill(-1);
  const widest = widestBottleneck(g, starts.cells, starts.clear, undefined, pred);
  const roomWidest = perRoomMax(roomCells, widest); // widest route *into* each room's floor
  // Where a demolished wall stood the grid sees no doorway: the access graph's width holds (RM9.543).
  const caps = openRunCaps(access, [...doors, ...openings], shafts);
  const held = runHold(caps, g, roomCells, openRuns, origin, { cells: starts.cells, seed: starts.clear });
  /** Did a width stand at the access graph's with no way around looked for? */
  let unsearched = false;
  const clearOf = (h: HeldWidth): number => {
    if (h.unsearched) unsearched = true;
    return Math.round(h.clearMm);
  };
  // Name each room's entrance only when there is a choice, so a single-entrance plan's
  // facts keep their bytes.
  const perRoomEntrance = (access.hasEntrance ? access.entrances.length : shafts.length) > 1;

  // One representative cell per room, reachability-aware (see `roomRep`). Computed
  // once: the room facts, the key routes and the render overlay must all measure to the
  // same point or the drawing and the numbers disagree.
  const rep = new Int32Array(rooms.length);
  const repTies: number[][] = [];
  for (let ri = 0; ri < rooms.length; ri++) {
    // A room the modeled doors do not reach has no walk, whatever the raster says (a gap
    // the grid cannot see — a wall missing from the drawing, a door the access graph
    // refuses — can still leak into it). It is `no_door_route`, as `access` and lint say.
    const r = doorReachable.has(rooms[ri]!.id)
      ? roomRep(
          g,
          roomCells[ri]!,
          seed[ri]!,
          poles[ri]!,
          dist,
          (k) => aim.straightSq(k, from[k]!),
          (k) => aim.entranceOf(from[k]!),
          bboxCentre(rooms[ri]!),
        )
      : { k: -1, ties: [] };
    rep[ri] = r.k;
    repTies.push(r.ties);
  }

  const roomFacts: RoomCirculation[] = [];
  for (let ri = 0; ri < rooms.length; ri++) {
    const a = rep[ri]!;
    if (a < 0) continue; // nothing reachable from any entrance; `blocked` says whether that is a defect
    const walkExact = dist[a]! * g.cell;
    const way = pred && wayTo(widest, pred, starts, roomCells[ri]!);
    if (way && way.width === roomWidest[ri]) share.ways?.set(rooms[ri]!.id, way);
    if (pred) noteSides(rooms[ri]!.id, pinchOn(g, widest, pred, roomCells[ri]!, starts));
    // Walk & straight-line share the threshold origin: this room's own entrance (the
    // nearest of its seed cells, when it seeds both sides of a lattice line).
    const straight = aim.straight(a, from[a]!);
    roomFacts.push({
      roomId: rooms[ri]!.id,
      walkDistanceMm: Math.round(walkExact),
      bottleneckClearWidthMm: clearOf(held.room(ri, rooms[ri]!.id, roomWidest[ri]!)),
      detourRatio: straight > 0 ? r2(walkExact / straight) : 1,
      ...(perRoomEntrance ? { entranceId: sourceIds[from[a]!]! } : {}),
    });
  }

  // Key functional routes: kitchen → nearest living/dining, bedroom → nearest bath.
  const found: Omit<CirculationRoute, "bottleneckClearWidthMm">[] = [];
  const readings: RouteReading[] = [];
  const addNearestRoute = (fromIdx: number, targetIdxs: number[]): void => {
    if (rep[fromIdx]! < 0) return;
    const targets = targetIdxs.filter((tj) => tj !== fromIdx).map((tj) => ({ idx: tj, ties: repTies[tj]! }));
    const route = routeBetween(g, repTies[fromIdx]!, targets);
    if (!route) return;
    const best = route.idx;
    const walkExact = route.hops * g.cell;
    // Seed from every FLOOR cell of room A (`roomCells`) with no cap: you start inside room
    // A, so its own furniture-crowding must not limit the route — only the doors/corridors
    // between A and B should — and arrive on B's floor. A doorway's opened wall cells can lie
    // in A's rectangle, and the widest search never reads a source's own clearance: seeded at
    // +Infinity they stepped the route past every cell its door stamped (14000 through a
    // 740 mm door, or 740, by which room was written first). Not seeded, they are the way out,
    // and the door caps the route.
    const back = share.passages && g.pinches && new Int32Array(g.free.length).fill(-1);
    const into = widestBottleneck(g, roomCells[fromIdx]!, Number.POSITIVE_INFINITY, undefined, back);
    const wide = perRoomMax(roomCells, into);
    if (back) noteSides(routeKey(rooms[fromIdx]!.id, rooms[best]!.id), pinchOn(g, into, back, roomCells[best]!));
    const straight = route.straight;
    readings.push({
      index: best,
      id: rooms[best]!.id,
      from: rooms[fromIdx]!.id,
      readMm: wide[best]!,
      start: { cells: roomCells[fromIdx]!, seed: Number.POSITIVE_INFINITY },
    });
    found.push({
      fromRoomId: rooms[fromIdx]!.id,
      toRoomId: rooms[best]!.id,
      walkDistanceMm: Math.round(walkExact),
      detourRatio: straight > 0 ? r2(walkExact / straight) : 1,
    });
  };

  const livingDining = rooms.map((r, i) => (isLivingOrDining(r) ? i : -1)).filter((i) => i >= 0);
  const wetRooms = rooms.map((r, i) => (isWetRoom(r) ? i : -1)).filter((i) => i >= 0);
  for (let i = 0; i < rooms.length && walkRoutes; i++) {
    if (isKitchen(rooms[i]!)) addNearestRoute(i, livingDining);
  }
  for (let i = 0; i < rooms.length && walkRoutes; i++) {
    if (isBedroom(rooms[i]!)) addNearestRoute(i, wetRooms);
  }

  const routes = held.routes(readings).map((h, i): CirculationRoute => {
    const { detourRatio, ...route } = found[i]!;
    return { ...route, bottleneckClearWidthMm: clearOf(h), detourRatio };
  });

  const unmeasured = classifyUnmeasured(nav, new Set(roomFacts.map((r) => r.roomId)), new Set(sealed));

  return {
    entranceId,
    cellSizeMm,
    bodyRadiusMm,
    rooms: roomFacts,
    routes,
    // Absent rather than empty: a plan with nothing sealed keeps the bytes it had.
    ...(blocked.length > 0 ? { blocked } : {}),
    // Same rule, same reason: a plan whose every room measures emits no key at all.
    ...(unmeasured.length > 0 ? { unmeasured } : {}),
    ...(sidesUnread ? { sides_omitted: "plan-budget" as const } : {}),
    ...(unsearched ? { ways_around_omitted: "budget" as const } : {}),
  };
}
