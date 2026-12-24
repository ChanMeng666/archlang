/**
 * Shared semantic-analysis layer for the agent-facing tools.
 *
 * {@link describe} (semantic summary) and {@link lint} (architectural rules) both
 * need the same two things: a resolved plan, and a little rectilinear geometry over
 * room rectangles (areas, edge-touch adjacency, "is this opening on that room's
 * wall?"). That logic lives here once — pure, deterministic, zero-dep — so neither
 * tool re-implements geometry and both stay byte-stable.
 */

import {
  measureRoomAreas,
  measureRoomUnions,
  roomScheduleFromAreas,
  type RoomSchedule,
  type ZoneRef,
} from "./sheet-tables.js";
import { parse, type ParseResult } from "./parser.js";
import { link } from "./import.js";
import { checkRoomOverlaps, resolveAll } from "./ir.js";
import { withStepMeter } from "./expr.js";
import type { PlanResolution, ResolvedLevel, ResolvedPlan, RDoor, ROutdoor, RRoom, ROpening } from "./ir.js";
import type { OutdoorKind, PlanNode, UseKind } from "./ast.js";
import { BUILTIN_REGISTRY, createRegistry, type Registry } from "./registry.js";
import { groundWalkable, outdoorRing } from "./elements/outdoor.js";
import { NULL_WORLD, type World } from "./world.js";
import type { Diagnostic } from "./diagnostics.js";
import { capDiagnostics } from "./diagnostics.js";
import { withoutTerrainMissOnError } from "./terrain.js";
import type { Point } from "./ast.js";
import type { CompileOptions } from "./types.js";
import { segmentsOfWall, wallFaceProbes, type WallLike, type WallSegment } from "./geometry.js";
import { mergedLength, overlap1d, type BBox } from "./geometry/rect.js";
import {
  collinearOverlapLength,
  pointInPolygon,
  polygonEdges,
  polygonsOverlap,
  rectRing,
  ringsAdjacent,
  VERTEX_EPS,
} from "./geometry/polygon.js";
import { arcAngleOffset, fullCircleArc } from "./geometry/arc.js";
import type { BandWall, EdgeLoop } from "./geometry/band.js";
import { bestPaths, type Digraph } from "./algebra/paths.js";
import { BOOLEAN, MAX_MIN, MIN_PLUS } from "./algebra/semiring.js";
// Type-only (erased): a value import of `vertical.ts` from here is harmless, but the
// reverse direction is the cycle `levelIsGrounded`'s comment describes, and keeping this
// edge type-only keeps the two modules' load order trivially acyclic.
import { type StoreyRoomReach, type StoreySeeds, verticalReach } from "./vertical.js";
import {
  ANCHOR_BACK_EDGES,
  BACK_EDGE_ROTATE,
  backCandidateEdges,
  backEdgeForRotate,
  backedEdgeList,
  backingWallForRoomEdge,
  FIXTURE_WALL_TOL_MM,
  innerFaceOfRoomEdge,
  RECT_EDGES,
  rotateForBackEdge,
  wallBackedEdges,
} from "./fixture-orientation.js";

// Room geometry and connector helpers live in `analyze/rooms.ts` and `analyze/connectors.ts` —
// leaves below the resolver, so the sheet modules can read them without a runtime import
// cycle. Re-exported here: this is the analysis surface every importer reads from.
import {
  DEFAULT_TOL,
  rectOf,
  roomBox,
  roomRing,
  roomAreaMm2,
  pointInRoomBox,
  ROOM_CONTAINMENT_SLACK_MM,
  rectInRoomBox,
  roomUses,
  isOpenAir,
  isBedroom,
  isWetRoom,
  isKitchen,
  isGarage,
  isCirculation,
  roomsAdjacent,
  pointOnRoomEdge,
  roomsAtPoint,
  doorConnections,
} from "./analyze/rooms.js";
import type { RoomBox } from "./analyze/rooms.js";
import {
  EXTERIOR_NODE,
  DEFAULT_CLEAR_ALLOWANCE_MM,
  activeLeafWidth,
  JAMB_PROBE_INSET_MM,
  faceLengthInRoom,
  connectorFaces,
  connectorFacePath,
  connectorConnection,
  windowServesRoom,
  arcWindowRoom,
} from "./analyze/connectors.js";
import type { AccessConnector, AmbiguityPolicy, FaceReading } from "./analyze/connectors.js";
export {
  DEFAULT_TOL,
  rectOf,
  roomBox,
  roomRing,
  roomAreaMm2,
  pointInRoomBox,
  ROOM_CONTAINMENT_SLACK_MM,
  rectInRoomBox,
  roomUses,
  isOpenAir,
  isBedroom,
  isWetRoom,
  isKitchen,
  isGarage,
  isCirculation,
  roomsAdjacent,
  pointOnRoomEdge,
  roomsAtPoint,
  doorConnections,
};
export type { RoomBox };
export {
  EXTERIOR_NODE,
  DEFAULT_CLEAR_ALLOWANCE_MM,
  activeLeafWidth,
  JAMB_PROBE_INSET_MM,
  faceLengthInRoom,
  connectorFaces,
  connectorFacePath,
  connectorConnection,
  windowServesRoom,
  arcWindowRoom,
};
export type { AccessConnector, AmbiguityPolicy, FaceReading };

/** Options shared by the analysis tools: a subset of {@link CompileOptions}. */
export type AnalyzeOptions = Pick<CompileOptions, "plugins" | "world">;

// Shared rect math lives in geometry/rect.ts; re-exported here so the many
// existing `from "./analyze.js"` importers keep working unchanged.
export { overlap1d };
export type { BBox };

// Fixture orientation (back edge ⇄ quarter-turn) and per-edge wall backing live in
// `fixture-orientation.ts` — below this layer, so an element module can derive a
// rotation without a cycle through the registry. Re-exported here because this is
// the analysis surface the lint rules, `repair`, and `src/index.ts` read from.
export {
  ANCHOR_BACK_EDGES,
  backCandidateEdges,
  backedEdgeList,
  backEdgeForRotate,
  backingWallForRoomEdge,
  BACK_EDGE_ROTATE,
  FIXTURE_WALL_TOL_MM,
  innerFaceOfRoomEdge,
  RECT_EDGES,
  rotateForBackEdge,
  wallBackedEdges,
};
export type { EdgeBacking, RectEdge } from "./fixture-orientation.js";

/**
 * Run parse → link → resolve (the same pipeline as `compile`, semantics live in
 * {@link import("./ir.js").resolveAll}). Returns the resolved IR, or `null` when fatal
 * errors prevented resolution, alongside every diagnostic. Never throws on user-source
 * problems.
 *
 * Multi-storey (`level <n> { … }`): `ir` is the LOWEST storey — the same "page 1" that
 * `compile().svg` draws, so every existing single-plan consumer keeps working — while
 * `diagnostics` aggregates EVERY storey's problems (each tagged with `Diagnostic.level`),
 * so a fault on the top floor can never slip past a gate that only read `ir`. `levels`
 * carries the whole set for consumers that summarize or lint per storey; it is `[]` for a
 * single-storey plan (append-only field).
 *
 * Public from the package root (ADR 0031): fields of the result are only ever added, and the
 * semantics above are the promise; underscore-prefixed IR fields are not part of it.
 */
export function resolvePlan(
  source: string,
  opts: AnalyzeOptions = {},
): { ir: ResolvedPlan | null; diagnostics: Diagnostic[]; levels: ResolvedLevel[]; plan?: PlanNode } {
  const registry = opts.plugins?.length ? createRegistry(opts.plugins) : BUILTIN_REGISTRY;
  return resolveParsed(source, parse(source, registry), registry, opts.world ?? NULL_WORLD, resolveAll);
}

/** Shared link, resolve and diagnostic handling for analysis and unmemoised repair trials. */
export function resolveParsed(
  source: string,
  { plan, diagnostics: parseDiags }: ParseResult,
  registry: Registry,
  world: World,
  resolve: (ast: PlanNode, registry: Registry, world: World) => PlanResolution,
  parseModule = parse,
): ReturnType<typeof resolvePlan> {
  const linked = plan ? link(plan, world, registry, parseModule) : null;
  const resolved = linked ? resolve(linked.plan, registry, world) : null;
  // Capped as `compile()` caps them (EH-D8): at most MAX_DIAGNOSTICS, then one `E_DIAGNOSTIC_LIMIT`;
  // a terrain no wall stands on yields to every error, a parse or import error included (RM9.112).
  const diagnostics: Diagnostic[] = capDiagnostics(
    withoutTerrainMissOnError([...parseDiags, ...(linked?.diagnostics ?? []), ...(resolved?.diagnostics ?? [])]),
    source.length,
  );

  const hasError = diagnostics.some((d) => d.severity === "error");
  const ok = resolved !== null && !hasError;
  // The linked plan rides along only for a read that walks the source (`describe --facts
  // depends`); every other caller ignores it.
  return {
    ir: ok ? resolved.ir : null,
    diagnostics,
    levels: ok ? resolved.levels : [],
    ...(ok && linked ? { plan: linked.plan } : {}),
  };
}

/**
 * Derive the room schedule from the resolved rooms. Pure tallying: area is the room's own
 * area in m² and the net area that shape less what the bands of `walls` (the storey's walls)
 * cover, the same two expressions `describe()` uses, so the table and the semantic summary
 * are one set of numbers.
 *
 * **Without zones** the rows are the rooms in **source order** — unchanged, byte for byte.
 *
 * **With zones** (`zones` given and some room declared inside one) the rows are grouped:
 * one block per innermost zone in the plan's zone-declaration order, then a trailing block
 * of un-zoned rooms. `no` is then the row's position in the TABLE (which is what the
 * number labels), not in the source. A zone that owns no room directly gets no block — a
 * heading with nothing under it would be a lie about the drawing.
 *
 * **Overlapping rooms** count once in the totals, measured under the storey's share of the
 * building's allowance; a cluster past it contributes its rounded rows. Pass `storeys`, the
 * building's storey count (`resolvePlan(source).levels.length`, or 1 for a plan of one storey),
 * for the share the drawn table and `describe()` measure with: without it a storey of a
 * multi-storey plan is measured under the whole allowance, so its total can differ from theirs.
 * The pair tests that find the clusters run under their own allowance, as the resolver runs them
 * before the drawn table measures. The drawn table also charges the storey's other elements, so
 * within that many steps of the allowance's edge this can still measure a cluster it does not.
 */
export function roomSchedule(
  rooms: readonly RRoom[],
  zones?: readonly ZoneRef[],
  // Optional because this is public API that predates net area. Without the walls nothing
  // is known about what stands on the floor, so no row carries `net_area_m2` and there is
  // no net total — omitted, never assumed equal to `area_m2`. Every caller that draws or
  // reports the figures passes the storey's walls; the sheet fit's row count (`planTableRows`)
  // passes none, since no net area changes how many rows the table has.
  walls?: readonly BandWall[],
  storeys?: number,
): RoomSchedule {
  const share = storeys !== undefined && Number.isSafeInteger(storeys) && storeys > 1 ? storeys : 1;
  const tested = withStepMeter(0, () => checkRoomOverlaps(rooms, []));
  const components = "value" in tested ? tested.value : undefined;
  const union = components ? measureRoomUnions(rooms, zones, walls ?? [], share, () => components) : undefined;
  return roomScheduleFromAreas(rooms, zones, measureRoomAreas(rooms, walls), union);
}

/**
 * A room's NET internal area in mm²: its own shape less every part of it a wall's band
 * covers (`describe().rooms[].net_area_m2`, the room schedule's NET AREA column), or
 * `undefined` when it is omitted. Beside {@link roomAreaMm2}, never instead of it: the rule
 * lives in `analyze/net-area.ts`, and takes the storey's bands from `netAreaBands`.
 */
export { netAreaBands, roomNetAreaMm2 } from "./analyze/net-area.js";

/** One connector (door or cased opening) as a graph edge between two spaces. */
export interface AccessEdge {
  /**
   * Id of the door/opening element. (`doorId` kept as the historical field name.) On an edge a
   * `status demolish` wall leaves open between two rooms ({@link openRunsOf}, B3a) it is the
   * WALL's id, with `kind: "opening"`; such a wall may give several edges the same id (one per
   * pair of rooms along it), and no door or opening element has it.
   */
  doorId: string;
  /** Whether this edge is a `door` (has a leaf) or a leaf-less `opening`. */
  kind: "door" | "opening";
  /** The two spaces it connects (room ids and/or `"exterior"`). */
  between: [string, string];
  nominalWidth: number;
  /** Clear opening width: a door loses the leaf/stop allowance from its active leaf (half a
   *  `double` door's width); an opening keeps it all. */
  estimatedClearWidth: number;
  /** Category of the host wall, if any (`"exterior"`, `"partition"`, …). */
  hostCategory?: string;
  /** Id of the host wall, if any (answers "which wall is this opening on?"). */
  hostWallId?: string;
  /** Connects the exterior to a room (an entrance edge). */
  exterior: boolean;
  /** The point touched 3+ rooms and the wall-face probe could not decide which two the
   *  connector joins — a probe landed on a room boundary, or in no floor behind an
   *  interior wall ({@link AmbiguityPolicy}). The edge is reported, its `between` the
   *  first two touching spaces, but it joins nothing: it is excluded from reachability,
   *  bottleneck and circulation. */
  ambiguous: boolean;
  /** Every room the opening's clear span covers on a face of its host wall, when a face
   *  covers more than one (a partition runs into the opening), in room order — even when
   *  those are the `between` pair. Measured one wall thickness from the host's centreline
   *  (half a thickness past each face) between probes just inside the jambs
   *  ({@link JAMB_PROBE_INSET_MM}). Absent when no face straddles. */
  straddles?: string[];
  /** The ground a connector to the outside opens onto when no one can walk on it (`water`,
   *  backlog 4.5): the edge then joins nothing, its outside end `""`. Absent otherwise. */
  onto?: OutdoorKind;
  /** The stair landing the door stands on ({@link RDoor.on}): part of the stair lies between it and the
   *  room, the one the stair climbs from, so it is no step-free way in. `estimatedClearWidth` is then no
   *  more than the flight's. Absent otherwise. */
  on?: { stair: string; landing: number };
}

/** A room as a node, with its reachability facts from the building entrance(s). */
export interface AccessRoomNode {
  id: string;
  /** Door hops from the nearest entrance (1 = opens directly outside); null if unreachable. */
  depthFromEntrance: number | null;
  /** Reachable from the exterior through modeled doors. */
  reachable: boolean;
  /** Narrowest clear width (mm) along the widest path from the exterior; null if unreachable. */
  bottleneckClearWidth: number | null;
  /** Door hops from the MAIN entrance (its room is 1) without going outside; `null` for a room
   *  reached only through another door from outside, or not at all. Present only in
   *  `describe().access` when {@link AccessGraph.mainEntrance} names a door (PS0.10). */
  depthFromMainEntrance?: number | null;
}

/** How {@link MainEntranceFact.door} was chosen, or why the choice was refused. */
export type MainEntranceBasis = "sole" | "entry-room" | "street" | "tie" | "no-candidate" | "upper-storey";

/**
 * Which exterior door is the storey's front door (plan-soundness PS0.10), when the plan says so
 * unambiguously: `src/analyze/entrance.ts` holds the rule and its refusals.
 */
export interface MainEntranceFact {
  /** The main entrance's id, or `null` when the choice is refused. */
  door: string | null;
  basis: MainEntranceBasis;
  /** The doors the deciding step singled out or compared, in entrance order: the door into the
   *  entrance space (`entry-room`), the hinged street-side door (`street`), the one door left
   *  (`sole`), or every candidate nothing singled out (`tie`). Empty with `no-candidate` and
   *  `upper-storey`. */
  candidates: string[];
}

/**
 * The modeled door access graph: rooms (and a synthetic exterior node) joined by
 * door edges, with reachability/depth and a widest-path clear-width bottleneck.
 * This is the geometric+topological *fact* layer circulation lint builds on — it is
 * a model of the *modeled doors*, not circulation truth (open-plan/cased openings
 * that are not `door`s are invisible until the language models them).
 */
export interface AccessGraph {
  /** Door ids that connect the exterior to a room. */
  entrances: string[];
  hasEntrance: boolean;
  edges: AccessEdge[];
  rooms: AccessRoomNode[];
  /** The storey's main entrance: present only in `describe().access`, and only on a storey
   *  with more than one entrance (PS0.10; `src/analyze/entrance.ts`). */
  mainEntrance?: MainEntranceFact;
}

/**
 * A connector's estimated CLEAR width from its nominal one: an opening keeps its full width
 * (no leaf); a door loses `clearAllowanceMm` for the leaf and stop, never below 0, from the one
 * leaf a person passes (`leaves`: a `double` door's width is shared by two, {@link activeLeafWidth}). The one
 * deduction behind {@link AccessEdge.estimatedClearWidth}, and so behind every circulation
 * bottleneck `W_PATH_TOO_NARROW` measures — a rule that asks "would a narrower door pass?"
 * calls this rather than restating it.
 */
export function connectorClearWidth(
  kind: AccessConnector["kind"],
  width: number,
  clearAllowanceMm: number,
  leaves = 1,
): number {
  return kind === "opening" ? width : Math.max(0, width / leaves - clearAllowanceMm);
}

/** How many leaves a connector's width is shared by: 2 for a `double` or `glazed_sliding` door,
 *  else 1 ({@link activeLeafWidth}). */
export const leavesOf = (c: { kind: string; doorKind?: string }): number =>
  c.kind === "door" && (c.doorKind === "double" || c.doorKind === "glazed_sliding") ? 2 : 1;

/**
 * One {@link AccessEdge} per connector, in connector order. An opening keeps its full
 * width as clear (no leaf); a door loses `clearAllowanceMm` for the leaf and stop.
 * `policy` decides what a connector touching 3+ rooms joins ({@link AmbiguityPolicy}).
 */
export function connectorEdges(
  roomRects: Map<string, RoomBox>,
  connectors: readonly AccessConnector[],
  tol: number,
  clearAllowanceMm: number,
  policy: AmbiguityPolicy = "probe",
  /** The storey's `outdoor` surfaces: a connector to the outside that opens onto ground no one
   *  walks on joins nothing ({@link unwalkableGroundAt}, backlog 4.5). Append-only: omitted,
   *  every connector to the outside joins the exterior, as before. */
  outdoors: readonly ROutdoor[] = [],
): AccessEdge[] {
  return connectors.map((c) => {
    const { between, ambiguous, straddles } = connectorConnection(c, roomRects, tol, policy);
    const onto = between.includes(EXTERIOR_NODE) ? unwalkableGroundAt(c, roomRects, outdoors) : undefined;
    // A door onto a pond leads nowhere a person can go: its outside end is no node at all, so the
    // edge joins nothing (the `""` end every reader already skips), and `onto` says why.
    const ends = onto ? between.map((n) => (n === EXTERIOR_NODE ? "" : n)) : between;
    const exterior = ends.includes(EXTERIOR_NODE);
    return {
      doorId: c.id,
      kind: c.kind,
      between: [ends[0] ?? "", ends[1] ?? ""] as [string, string],
      nominalWidth: c.width,
      estimatedClearWidth: Math.min(
        connectorClearWidth(c.kind, c.width, clearAllowanceMm, leavesOf(c)),
        c._foot?.width ?? Infinity,
      ),
      ...(c.host?.category !== undefined ? { hostCategory: c.host.category } : {}),
      ...(c.host?.wallId !== undefined ? { hostWallId: c.host.wallId } : {}),
      exterior,
      ambiguous,
      ...(straddles ? { straddles } : {}),
      ...(onto ? { onto } : {}),
      ...(c.on ? { on: { ...c.on } } : {}),
    };
  });
}

/**
 * The ground connector `c` opens onto when no one can walk there (backlog 4.5), or `undefined`.
 * Probed one host-wall thickness off its centre on the side with no room, the probe
 * {@link doorFacesBalcony} reads (the shape, never a box). The TOPMOST surface at that point
 * decides, the last of `outdoors` (element order, which is draw order: a later surface is painted
 * over an earlier one) whose shape holds it: a pond drawn inside a lawn after it is water there,
 * and a `deck` or `paving` drawn over the water after it (a bridge, stepping stones) keeps the
 * door a way out. `outdoors` must be in element order. A connector with no host, or whose probe
 * cannot tell the outward side, is left as it was.
 */
export function unwalkableGroundAt(
  c: Pick<AccessConnector, "host" | "at">,
  roomRects: ReadonlyMap<string, RoomBox>,
  outdoors: readonly ROutdoor[],
): OutdoorKind | undefined {
  if (!c.host || !outdoors.some((o) => !groundWalkable(o.surface))) return undefined;
  const { plus, minus } = wallFaceProbes(c.host, c.at, Math.max(c.host.thickness, 1));
  const boxes = [...roomRects.values()];
  const onPlus = boxes.some((b) => pointInRoomBox(plus, b));
  const onMinus = boxes.some((b) => pointInRoomBox(minus, b));
  if (onPlus === onMinus) return undefined;
  const p = onPlus ? minus : plus;
  let top: ROutdoor | undefined;
  for (let i = outdoors.length - 1; i >= 0 && !top; i--)
    if (pointInPolygon(p.x, p.y, outdoorRing(outdoors[i]!))) top = outdoors[i];
  return top && !groundWalkable(top.surface) ? top.surface : undefined;
}

/** The `outdoor` surfaces of one resolved storey, for {@link connectorEdges}. */
export const outdoorsOf = (ir: ResolvedPlan): ROutdoor[] =>
  ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor");

/** Does the edge join two spaces: two endpoints, and not ambiguous? */
const joins = (e: AccessEdge): boolean => !e.ambiguous && e.between[0] !== "" && e.between[1] !== "";

/**
 * The access graph as a {@link Digraph}: nodes are {@link EXTERIOR_NODE} then the rooms,
 * and every joining edge appears in both directions, in edge order, carrying its
 * {@link AccessEdge}.
 */
export function accessDigraph(roomIds: readonly string[], edges: readonly AccessEdge[]): Digraph<string, AccessEdge> {
  const adj = new Map<string, Array<{ to: string; w: AccessEdge }>>();
  const link = (a: string, b: string, w: AccessEdge): void => {
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a)!.push({ to: b, w });
  };
  for (const e of edges) {
    if (!joins(e)) continue;
    const [a, b] = e.between;
    link(a, b, e);
    link(b, a, e);
  }
  return { nodes: [EXTERIOR_NODE, ...roomIds], out: (n) => adj.get(n) ?? [] };
}

/**
 * The spaces reachable from {@link EXTERIOR_NODE} and from `extraSources` (rooms a
 * shaft delivers you into), never entering a node `avoid` names. An avoided extra
 * source is not a source; the exterior is one unless `exterior: false` (a storey with no
 * way in of its own — the exterior node stays walkable THROUGH, it is only not a start).
 *
 * Walking through it: {@link EXTERIOR_NODE} is ONE node for every exterior connector of
 * `g`. On an ungrounded storey those are the doors {@link levelIsGrounded} discounted (they
 * open onto an `outdoor balcony`), so a caller walking such a storey hands this a graph built
 * on {@link separateBalconies}' edges, one node per balcony (RM1.3b): every caller in the core
 * does, so a room whose only way out is a door onto balcony B is not reached from a room with
 * a door onto balcony A.
 */
export function reachFrom(
  g: Digraph<string, unknown>,
  o: { extraSources?: readonly string[]; avoid?(id: string): boolean; exterior?: boolean } = {},
): ReadonlySet<string> {
  const avoid = o.avoid;
  const sources: Array<readonly [string, boolean]> = o.exterior === false ? [] : [[EXTERIOR_NODE, true]];
  for (const id of o.extraSources ?? []) if (!avoid?.(id)) sources.push([id, true]);
  const { value } = bestPaths(g, {
    s: BOOLEAN,
    weight: () => true,
    sources,
    ...(avoid ? { admit: (n: string) => !avoid(n) } : {}),
    rank: () => 0,
  });
  return new Set(value.keys());
}

/**
 * The wet rooms `W_BATH_VIA_BEDROOM` names on one storey: reachable (`reachAll`), but not
 * without passing through a bedroom (`reachNoBed`) — and only when NO wet room on the
 * storey is reachable without one. The fault is a storey whose whole bathroom provision
 * sits behind a bedroom; an en-suite beside a bathroom or WC off circulation is the
 * conventional case and is not named. A WC counts as that other room because
 * {@link isWetRoom} is the one wet-room classification there is (`bath` or `wc`).
 *
 * The one definition `lint` and `suggestTopology` share, so they cannot disagree.
 */
export function wetRoomsOnlyViaBedroom(
  rooms: ReadonlyArray<{ label?: string; id: string; uses?: UseKind[] }>,
  reachAll: ReadonlySet<string>,
  reachNoBed: ReadonlySet<string>,
): ReadonlySet<string> {
  const wet = rooms.filter(isWetRoom);
  if (wet.some((r) => reachNoBed.has(r.id))) return new Set();
  return new Set(wet.filter((r) => reachAll.has(r.id)).map((r) => r.id));
}

/**
 * Build the {@link AccessGraph} from the resolved rooms + doors. Pure and
 * deterministic, on the `"probe"` policy. Depth is unit-weight `MIN_PLUS` from the
 * single {@link EXTERIOR_NODE} (breadth-first, neighbours in door source order); the
 * bottleneck is `MAX_MIN`, ties settled in `[exterior, ...rooms]` order. Both values are
 * unique optima, so no tie-break can change them.
 */
export function buildDoorAccessGraph(
  rooms: RRoom[],
  doors: RDoor[],
  tol: number,
  clearAllowanceMm: number = DEFAULT_CLEAR_ALLOWANCE_MM,
  openings: ROpening[] = [],
  openRuns: readonly AccessConnector[] = [],
  /** The storey's `outdoor` surfaces ({@link outdoorsOf}): a door onto water joins nothing
   *  (backlog 4.5). Append-only. */
  outdoors: readonly ROutdoor[] = [],
): AccessGraph {
  const roomRects = new Map<string, RoomBox>(rooms.map((r) => [r.id, roomBox(r)]));
  // Doors and cased openings are both connectors, doors first; then the runs a demolished wall
  // leaves open ({@link openRunsOf}, B3a), last, so a plan without one has the edges it had.
  const edges = connectorEdges(
    roomRects,
    [...doors, ...openings, ...openRuns],
    tol,
    clearAllowanceMm,
    "probe",
    outdoors,
  );
  return accessGraphOf(
    rooms.map((r) => r.id),
    edges,
  );
}

/**
 * The runs a `status demolish` wall leaves open between two rooms (preview-and-remodel B3a), as
 * connectors of kind `opening` named by the wall's id: where the wall stood, the two rooms are one
 * space, so the access graph, the circulation walk and the reachability rules join them there.
 *
 * Each straight segment of a demolished wall is cut at every room vertex that lies within the
 * wall's half thickness (plus `tol`) of its centreline, so each piece faces at most one room on
 * each side; a piece is kept only when it joins two rooms, unambiguously and straddling none
 * (`connectorConnection`, the `probe` policy every access graph uses). A piece with the outside
 * on one face is not kept: a demolished facade is not an entrance (the access graph's entrances
 * are doors and openings). A curved segment opens nothing. Empty for a plan with no demolished
 * wall, so every access graph of such a plan is the one it always was.
 */
export function openRunsOf(ir: ResolvedPlan, tol: number): AccessConnector[] {
  const demolished = (ir.drawn?.walls ?? []).filter((w) => w.status === "demolish");
  if (demolished.length === 0) return [];
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const roomRects = new Map<string, RoomBox>(rooms.map((r) => [r.id, roomBox(r)]));
  const out: AccessConnector[] = [];
  for (const w of demolished) {
    for (const seg of segmentsOfWall(w)) {
      if (seg.arc) continue;
      const dx = seg.b.x - seg.a.x;
      const dy = seg.b.y - seg.a.y;
      const len2 = dx * dx + dy * dy;
      if (!(len2 > 0)) continue;
      const len = Math.sqrt(len2);
      const reach = seg.thickness / 2 + tol;
      const cuts = new Set<number>([0, 1]);
      for (const box of roomRects.values()) {
        for (const v of roomRing(box)) {
          const t = ((v.x - seg.a.x) * dx + (v.y - seg.a.y) * dy) / len2;
          if (!(t > 0 && t < 1)) continue;
          const off = Math.abs((v.x - seg.a.x) * dy - (v.y - seg.a.y) * dx) / len;
          if (off <= reach) cuts.add(t);
        }
      }
      const ts = [...cuts].sort((p, q) => p - q);
      for (let k = 0; k + 1 < ts.length; k++) {
        const width = (ts[k + 1]! - ts[k]!) * len;
        if (!(width >= 1)) continue;
        const tm = (ts[k]! + ts[k + 1]!) / 2;
        const c: AccessConnector = {
          id: w.id,
          at: { x: seg.a.x + dx * tm, y: seg.a.y + dy * tm },
          width,
          host: { a: seg.a, b: seg.b, thickness: seg.thickness, category: w.category, wallId: w.id },
          kind: "opening",
        };
        const { between, ambiguous, straddles } = connectorConnection(c, roomRects, tol, "probe");
        if (ambiguous || straddles || between.length !== 2 || between.includes(EXTERIOR_NODE)) continue;
        if (between[0] === between[1]) continue;
        out.push(c);
      }
    }
  }
  return out;
}

/**
 * A room a stair or lift delivers a person into on a storey with no door from the ground
 * (`VerticalReach.arrivalRooms`, PS0.3), and the clear width they arrive by: the flight's width
 * across the edge they step off at, as the circulation model seeds that landing (`runWidth`,
 * `src/analyze/nav-grid.ts`), or `null` when no arriving run lands in the room (it is still a
 * place a person arrives, so it is a source of reach and depth, but it seeds no width).
 */
export type ShaftArrivalSeed = readonly [roomId: string, clearWidthMm: number | null];

/**
 * The {@link AccessGraph} over given connector edges: its entrances, and each room's depth,
 * reachability and bottleneck from {@link EXTERIOR_NODE}. {@link buildDoorAccessGraph} is this
 * over every connector of the storey; the walk's graph (`walkAccessGraph`,
 * `src/analyze/entrance.ts`) is this over the edges it keeps.
 *
 * With `arrivals` (non-empty; PS0.3), the storey is one a shaft reaches and no door from the
 * ground does: the rooms the shafts land in are where a person arrives, each at depth 1 (it is
 * entered straight from the arriving run, as a room behind a front door is) and at the run's
 * width, and the exterior is NOT a source. Its exterior connectors (doors onto a balcony) stay
 * walkable THROUGH, so a room reached by stepping out of one room onto the balcony and in by
 * another door is reached, as {@link reachFrom}'s `exterior: false` reads it. `edges` and
 * `entrances` are the same either way: they are the storey's doors, whatever is reached by them.
 * Without `arrivals` this is exactly the graph it always was.
 */
export function accessGraphOf(
  roomIds: readonly string[],
  edges: AccessEdge[],
  arrivals: readonly ShaftArrivalSeed[] = [],
): AccessGraph {
  const g = accessDigraph(roomIds, edges);
  const entrances: string[] = [];
  for (const e of edges) {
    const [a, b] = e.between;
    if (joins(e) && e.exterior && (a === EXTERIOR_NODE) !== (b === EXTERIOR_NODE)) entrances.push(e.doorId);
  }

  const viaShaft = arrivals.length > 0;
  // Door hops from the exterior (1 = a room opening directly outside), or from the rooms the
  // shafts land in (1 = the arrival room) on a storey a shaft reaches.
  const depthSources: Array<readonly [string, number]> = viaShaft
    ? arrivals.map(([id]) => [id, 1] as const)
    : [[EXTERIOR_NODE, 0]];
  const depth = bestPaths(g, { s: MIN_PLUS, weight: () => 1, sources: depthSources, rank: () => 0 }).value;
  // Widest path: the max over paths of the min clear width.
  const order = [EXTERIOR_NODE, ...roomIds];
  const rank = new Map<string, number>(order.map((id, i) => [id, i]));
  const widthSources: Array<readonly [string, number]> = viaShaft
    ? arrivals.flatMap(([id, w]) => (w === null ? [] : [[id, w] as const]))
    : [[EXTERIOR_NODE, Infinity]];
  const best = bestPaths(g, {
    s: MAX_MIN,
    weight: (e) => e.estimatedClearWidth,
    sources: widthSources,
    rank: (id) => rank.get(id) ?? order.length,
  }).value;

  const roomNodes: AccessRoomNode[] = roomIds.map((id) => {
    const reachable = depth.has(id);
    return {
      id,
      depthFromEntrance: reachable ? depth.get(id)! : null,
      reachable,
      bottleneckClearWidth: reachable ? (best.get(id) ?? null) : null,
    };
  });

  return { entrances, hasEntrance: entrances.length > 0, edges, rooms: roomNodes };
}

/**
 * Does door `d` open onto a balcony rather than genuinely onto the ground/street? Probes ONE
 * host-wall thickness off the door's own centre, on the side with no room — the exact
 * pattern `site.ts`'s `windowFacingPage` uses to find a window's outward side, reused
 * here because the question is the same shape: which side of this opening is "outside",
 * and what is actually out there. The SHAPE, never a bounding box — a poly balcony or a
 * poly room is tested with `pointInRoomBox`/`pointInPolygon`, exactly as those probes are
 * everywhere else in this codebase.
 *
 * A door whose probe cannot tell which side is outward (a room on BOTH sides, or on
 * NEITHER — a free-standing wall) is never called a balcony door: the ambiguous case
 * keeps the historical "this door is an entrance" answer rather than guessing.
 */
export function doorFacesBalcony(
  d: Pick<RDoor, "host" | "at">,
  rooms: readonly RRoom[],
  balconies: readonly ROutdoor[],
): boolean {
  return balconyOfDoor(d, rooms, balconies) !== undefined;
}

/**
 * The `outdoor balcony` door `d` opens onto — the first of `balconies` whose shape holds the
 * {@link doorFacesBalcony} probe — or `undefined` when it opens onto none (or the probe cannot
 * tell which side is outward). The one probe behind that predicate, so the two never disagree.
 */
export function balconyOfDoor(
  d: Pick<RDoor, "host" | "at">,
  rooms: readonly RRoom[],
  balconies: readonly ROutdoor[],
): ROutdoor | undefined {
  if (!d.host || balconies.length === 0) return undefined;
  const { plus, minus } = wallFaceProbes(d.host, d.at, Math.max(d.host.thickness, 1));
  const onPlus = rooms.some((r) => pointInRoomBox(plus, roomBox(r)));
  const onMinus = rooms.some((r) => pointInRoomBox(minus, roomBox(r)));
  if (onPlus === onMinus) return undefined;
  const outward = onPlus ? minus : plus;
  return balconies.find((b) => pointInPolygon(outward.x, outward.y, outdoorRing(b)));
}

/** The node one `outdoor balcony` stands for in a graph that walks THROUGH the outside
 *  ({@link separateBalconies}). `#` is no identifier character, so it never names a room. */
export const balconyNode = (balconyId: string): string => `${EXTERIOR_NODE}#${balconyId}`;

/**
 * `edges` with each door onto an `outdoor balcony` joined to THAT balcony's own node
 * ({@link balconyNode}) instead of the one {@link EXTERIOR_NODE}: for a graph walked through the
 * outside but not from it, a storey a shaft reaches and no door from the ground does (RM1.3b,
 * backlog M.4). There, every exterior door opens onto a balcony, and one node for all of them
 * joined two separate balconies: a room opening only onto balcony B was reached from a room
 * opening onto balcony A. Two doors onto ONE balcony still join (it is walked across). Only the
 * graph is rewired: the edges a summary reports are never these. The same array when the storey
 * has no balcony door.
 */
export function separateBalconies(edges: readonly AccessEdge[], ir: ResolvedPlan): readonly AccessEdge[] {
  const balconies = ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor" && e.surface === "balcony");
  // Every other way out on such a storey is a door onto the roof of a storey below (RM9.10,
  // `buildingGround`; a door from the ground would have grounded it): each leads nowhere, so each
  // is its own node, and two of them never join two rooms through the air.
  if (balconies.length === 0 && !edges.some((e) => e.exterior && e.between.includes(EXTERIOR_NODE))) return edges;
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const doors = new Map(ir.elements.filter((e): e is RDoor => e.kind === "door").map((d) => [d.id, d]));
  // Balconies whose shapes overlap or share a run of edge are one slab to walk across (a balcony
  // wrapping a corner drawn as two): union-find over the pairs, each group named by its first.
  const parent = balconies.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i]!;
    return i;
  };
  const rings = balconies.map((b) => rectRing({ x: b.at.x, y: b.at.y, w: b.size.w, h: b.size.h }));
  for (let i = 0; i < balconies.length; i++)
    for (let j = i + 1; j < balconies.length; j++)
      if (ringsAdjacent(rings[i]!, rings[j]!, BALCONY_TOUCH_MM) || polygonsOverlap(rings[i]!, rings[j]!)) {
        const a = find(i);
        const b = find(j);
        if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
      }
  const groupOf = new Map(balconies.map((b, i) => [b.id, balconies[find(i)]!.id]));
  let out: AccessEdge[] | null = null;
  edges.forEach((e, i) => {
    if (!e.exterior || !e.between.includes(EXTERIOR_NODE)) return;
    const d = doors.get(e.doorId);
    const b = d ? balconyOfDoor(d, rooms, balconies) : undefined;
    const node = b ? balconyNode(groupOf.get(b.id)!) : doorNode(e.doorId);
    out ??= [...edges];
    out[i] = { ...e, between: e.between.map((n) => (n === EXTERIOR_NODE ? node : n)) as [string, string] };
  });
  return out ?? edges;
}

/**
 * The access digraph a storey is walked on (RM1.3d), chosen in one place for three walks, so
 * they cannot drift apart: {@link storeyRoomReach} (the cross-storey reach), the reachability
 * rule and the privacy rules. Other walks still call {@link separateBalconies} themselves:
 * `describe()`'s access counted from shaft seeds, `walkedFromShafts`, and the stair-hint
 * re-measure in `src/lint/rules/circulation-facts.ts`. Walked from the outside (`fromOutside`, a
 * storey with a way in from the ground), the edges as they are, with the one {@link EXTERIOR_NODE}
 * a start; walked through but not from (a storey a shaft arrives on and no door from the ground
 * reaches), one node per balcony ({@link separateBalconies}).
 */
export function storeyWalkDigraph(
  roomIds: readonly string[],
  edges: readonly AccessEdge[],
  ir: ResolvedPlan,
  fromOutside: boolean,
  /** Walked from the outside, doors that are no start (RM9.10, `buildingGround().notWayIn`): each
   *  is its own node, so nothing is reached through one from the outside. */
  notWayIn: IdSet = NO_IDS,
): Digraph<string, AccessEdge> {
  if (!fromOutside) return accessDigraph(roomIds, separateBalconies(edges, ir));
  if (notWayIn.size === 0) return accessDigraph(roomIds, edges);
  return accessDigraph(
    roomIds,
    edges.map((e) =>
      e.exterior && notWayIn.has(e.doorId) && e.between.includes(EXTERIOR_NODE)
        ? { ...e, between: e.between.map((n) => (n === EXTERIOR_NODE ? doorNode(e.doorId) : n)) as [string, string] }
        : e,
    ),
  );
}

/** The node a door to the outside that leads nowhere stands for in a walk (RM9.10). */
const doorNode = (doorId: string): string => `${EXTERIOR_NODE}#door#${doorId}`;

/** How near two balconies' edges must lie (mm) to be one slab ({@link separateBalconies}). */
const BALCONY_TOUCH_MM = 1;

/**
 * Is a storey GROUNDED for {@link import("./vertical.js").verticalReach} purposes — does
 * it have an exterior entrance that is a real arrival point?
 *
 * A storey with an `outdoor balcony` and the door
 * [`W_BALCONY_NO_DOOR`](./error-catalog.js) requires is grounded by that door under the
 * plain "has an exterior door" reading, which is wrong: the door leads onto a slab, not
 * onto the ground, and treating it as an arrival point suppresses the stair's own
 * `arrivalRooms` entry — on `examples/garden-house.arch` the reachability BFS then enters
 * the upper storey through the main bedroom instead of the landing, and
 * `W_BATH_VIA_BEDROOM` fires on a bathroom that in fact opens straight off the landing.
 *
 * The fix is narrow, on purpose: an entrance door whose {@link doorFacesBalcony} probe
 * lands inside an `outdoor balcony` is discounted from grounding; every other exterior
 * door — including one onto an upper-storey deck that is NOT a `balcony` surface, and a
 * hillside entrance with no balcony in sight — keeps today's behaviour exactly. A storey
 * grounds as soon as ONE of its entrance doors survives the discount, so a balcony door
 * beside a real front door changes nothing. The doors `onRoof` names (a door onto the roof of
 * a storey below, {@link buildingGround}, RM9.10) are no entrance at all: they are discounted
 * too, and with none named the answer is exactly the one above.
 *
 * This governs the internal `grounded()` predicate `verticalReach` is built on — never
 * `describe()`'s per-storey `access.hasEntrance`, which stays the HONEST, undiscounted
 * fact that this floor has an exterior door (a reader asking "does this floor have its
 * own door" should not have the answer laundered by what that door opens onto). The two
 * are read together deliberately: `lint.ts` and `describe.ts` both reach this function
 * through {@link buildingGround}, so the cross-storey answer (`vertical.reachable_levels`,
 * and the reachability lint rules that key off it) can never disagree with itself between
 * the CLI and the lint pass.
 *
 * Lives here, next to {@link buildDoorAccessGraph}, rather than in `vertical.ts`: this
 * needs `pointInRoomBox`/`roomBox` (this module) and the door-normal probe geometry, and
 * `vertical.ts` is imported by the `stair` element, so `vertical.ts → analyze.ts →
 * registry.ts → elements/defs.ts → elements/stair.ts` would be a real import cycle.
 */
export function levelIsGrounded(
  graph: AccessGraph,
  rooms: readonly RRoom[],
  doors: readonly RDoor[],
  outdoors: readonly ROutdoor[],
  /** Connectors that are no entrance: doors onto the roof of a storey below (RM9.10). */
  onRoof: IdSet = NO_IDS,
): boolean {
  if (!graph.hasEntrance) return false;
  const entrances = onRoof.size === 0 ? graph.entrances : graph.entrances.filter((id) => !onRoof.has(id));
  if (entrances.length === 0) return false;
  const balconies = outdoors.filter((o) => o.surface === "balcony");
  if (balconies.length === 0) return true;
  const byId = new Map(doors.map((d) => [d.id, d]));
  return entrances.some((id) => {
    const d = byId.get(id);
    return !d || !doorFacesBalcony(d, rooms, balconies);
  });
}

/** The ids {@link levelIsGrounded} discounts: a set, or a map keyed by them. */
type IdSet = Pick<ReadonlySet<string>, "has" | "size">;
const NO_IDS: IdSet = new Set<string>();
const NO_ROOF: ReadonlyMap<string, number> = new Map();

/**
 * {@link levelIsGrounded} for one resolved storey. The tolerance is explicit because the
 * callers use their own (`LintRuleset.tolMm`, `DescribeOptions.adjacencyTolMm`).
 */
export function storeyGrounded(ir: ResolvedPlan, tol: number, onRoof: IdSet = NO_IDS): boolean {
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const doors = ir.elements.filter((e): e is RDoor => e.kind === "door");
  const openings = ir.elements.filter((e): e is ROpening => e.kind === "opening");
  const outdoors = ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor");
  const graph = buildDoorAccessGraph(rooms, doors, tol, undefined, openings, openRunsOf(ir, tol), outdoors);
  return levelIsGrounded(graph, rooms, doors, outdoors, onRoof);
}

/**
 * The point just outside connector `c` on a wall with a room on one face only: one host-wall
 * thickness off the wall's centreline at the connector's centre, on the face with no room (the
 * {@link doorFacesBalcony} probe). `null` when the probe cannot tell which side is outward (a
 * room on both faces, or on neither) or `c` has no host.
 */
export function pointOutside(c: Pick<RDoor, "host" | "at">, rooms: readonly RRoom[]): Point | null {
  if (!c.host) return null;
  const { plus, minus } = wallFaceProbes(c.host, c.at, Math.max(c.host.thickness, 1));
  const onPlus = rooms.some((r) => pointInRoomBox(plus, roomBox(r)));
  const onMinus = rooms.some((r) => pointInRoomBox(minus, roomBox(r)));
  if (onPlus === onMinus) return null;
  return onPlus ? minus : plus;
}

/**
 * Does a point lie on a storey's drawn footprint: on one of its rooms (the shape, never a box),
 * or inside its closed `exterior` wall rings read even-odd, so a ring inside another is a hole (a
 * courtyard)? Edges count as inside. A curved ring is not read: its centreline is no polygon of
 * its points.
 */
export function onFootprint(p: Point, ir: ResolvedPlan): boolean {
  for (const e of ir.elements) if (e.kind === "room" && pointInRoomBox(p, roomBox(e as RRoom))) return true;
  let inside = false;
  for (const w of ir.walls)
    if (w.category === "exterior" && w.closed && !(w.arcs ?? []).some((a) => a !== undefined))
      if (pointInPolygon(p.x, p.y, w.points)) inside = !inside;
  return inside;
}

/**
 * Which storeys of a building have a way in from the ground of their own, and which doors open
 * over a lower storey's footprint (RM9.10, ruling RM-D72): the `grounded()` predicate and the
 * room reach `describe().vertical`, `lint()`, `repair()` and `suggestTopology` hand to
 * `verticalReach`, stated once so they cannot disagree.
 *
 * The plan states no ground level (0 and negative levels are legal, a walk-out basement and a
 * garage under the house both have doors at grade), so no storey is called the entrance storey.
 * What the geometry does say: a door to the outside whose point just outside ({@link pointOutside})
 * lies on a LOWER storey's drawn footprint ({@link onFootprint}, any storey below, the nearest
 * named) opens over that storey, unless its own storey draws an `outdoor` surface there (a
 * balcony, a deck, a terrace's paving, the ground of a hillside): {@link onRoof}.
 *
 * Such a door may be a roof door or the front door of a storey whose lower neighbour reaches
 * further into a hill, and only the rest of the building tells them apart. So it stops being a way
 * in ONLY when its storey still has another arrival: a door from the ground that opens over no
 * footprint, or a shaft from a storey grounded by such a door ({@link notWayIn},
 * `W_EXTERIOR_DOOR_ONTO_ROOF`). Otherwise it keeps the role it always had: it grounds its storey
 * and is walked from. The shaft is read on the building whose storeys are grounded by doors over
 * no footprint alone, and the answer is not iterated. A building with no door over a lower
 * storey's footprint has exactly the grounded storeys and the room reach it always had.
 */
export function buildingGround(
  levels: readonly { level: number; ir: ResolvedPlan }[],
  tol: number,
): {
  grounded(level: number): boolean;
  /** Storey `level`'s doors and cased openings to the outside that open over a lower storey's
   *  footprint, each with the level of the nearest storey below whose footprint holds the point. */
  onRoof(level: number): ReadonlyMap<string, number>;
  /** The doors of {@link onRoof} that are no way in, because the storey has another arrival:
   *  the ones `W_EXTERIOR_DOOR_ONTO_ROOF` names and every walk leaves out as a start. */
  notWayIn(level: number): ReadonlyMap<string, number>;
  /** The room reach `verticalReach` is handed, walked with {@link notWayIn} left out. */
  roomReach: StoreyRoomReach;
  /** The level whose footprint a connector at `c` on storey `level` would open over, or `null`
   *  (`suggestTopology` asks before it offers a door). */
  roofUnder(level: number, c: Pick<RDoor, "host" | "at">): number | null;
} {
  const index = new Map(levels.map((l, i) => [l.level, i]));
  const roofUnder = (level: number, c: Pick<RDoor, "host" | "at">): number | null => {
    const i = index.get(level);
    if (i === undefined || i === 0) return null;
    const ir = levels[i]!.ir;
    const p = pointOutside(
      c,
      ir.elements.filter((e): e is RRoom => e.kind === "room"),
    );
    if (p === null) return null;
    const outdoors = ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor");
    if (outdoors.some((o) => pointInPolygon(p.x, p.y, outdoorRing(o)))) return null;
    for (let j = i - 1; j >= 0; j--) if (onFootprint(p, levels[j]!.ir)) return levels[j]!.level;
    return null;
  };
  const roofMemo = new Map<number, ReadonlyMap<string, number>>();
  const onRoof = (level: number): ReadonlyMap<string, number> => {
    let s = roofMemo.get(level);
    if (s) return s;
    const i = index.get(level);
    s = NO_ROOF;
    if (i !== undefined && i > 0) {
      const ir = levels[i]!.ir;
      const ways = new Map<string, RDoor | ROpening>(
        ir.elements
          .filter((e): e is RDoor | ROpening => e.kind === "door" || e.kind === "opening")
          .map((c) => [c.id, c]),
      );
      const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
      const graph = buildDoorAccessGraph(
        rooms,
        ir.elements.filter((e): e is RDoor => e.kind === "door"),
        tol,
        undefined,
        ir.elements.filter((e): e is ROpening => e.kind === "opening"),
        openRunsOf(ir, tol),
        outdoorsOf(ir),
      );
      const ids = new Map<string, number>();
      for (const e of graph.edges) {
        const c = e.exterior ? ways.get(e.doorId) : undefined;
        const roof = c && !ids.has(c.id) ? roofUnder(level, c) : null;
        if (c && roof !== null) ids.set(c.id, roof);
      }
      if (ids.size > 0) s = ids;
    }
    roofMemo.set(level, s);
    return s;
  };
  // Grounded by a door that opens over no footprint (and not onto a balcony).
  const strictMemo = new Map<number, boolean>();
  const strict = (level: number): boolean => {
    let g = strictMemo.get(level);
    if (g === undefined) {
      const i = index.get(level);
      g = i === undefined ? false : storeyGrounded(levels[i]!.ir, tol, onRoof(level));
      strictMemo.set(level, g);
    }
    return g;
  };
  // The storeys whose doors over a footprint keep their role: no other door from the ground, and no
  // shaft from a storey `strict` grounds. Decided once, on first use.
  let keep: ReadonlySet<number> | null = null;
  const kept = (): ReadonlySet<number> => {
    if (keep !== null) return keep;
    const flagged = levels.filter((l) => onRoof(l.level).size > 0);
    if (flagged.length === 0) {
      keep = new Set();
      return keep;
    }
    const reached = verticalReach(
      levels,
      strict,
      buildingRoomReach(levels, tol, (lv) => (strict(lv) ? onRoof(lv) : NO_ROOF)),
    ).reachable;
    keep = new Set(
      flagged.filter((l) => !strict(l.level) && !reached.has(l.level) && storeyGrounded(l.ir, tol)).map((l) => l.level),
    );
    return keep;
  };
  const notWayIn = (level: number): ReadonlyMap<string, number> => (kept().has(level) ? NO_ROOF : onRoof(level));
  return {
    grounded: (level) => strict(level) || kept().has(level),
    onRoof,
    notWayIn,
    roomReach: buildingRoomReach(levels, tol, notWayIn),
    roofUnder,
  };
}

/**
 * The rooms of one resolved storey walkable from a set of seeds — the exterior and/or the
 * rooms a shaft lands in — on the `"probe"` access graph that `describe().access` and lint
 * reachability read. The graph is built once; each call is one {@link reachFrom}. With
 * `exterior: false` the outside is not a start but stays walkable through, one node per
 * balcony ({@link separateBalconies}, RM1.3b): a stair in a room reachable only from
 * balcony B is no longer counted reachable from a landing whose bedroom opens onto balcony A.
 * `notWayIn` (RM9.10, {@link buildingGround}) names doors that are no start from the outside.
 */
export function storeyRoomReach(
  ir: ResolvedPlan,
  tol: number,
  notWayIn: IdSet = NO_IDS,
): (seeds: StoreySeeds) => ReadonlySet<string> {
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const doors = ir.elements.filter((e): e is RDoor => e.kind === "door");
  const openings = ir.elements.filter((e): e is ROpening => e.kind === "opening");
  const roomRects = new Map<string, RoomBox>(rooms.map((r) => [r.id, roomBox(r)]));
  const edges = connectorEdges(
    roomRects,
    [...doors, ...openings],
    tol,
    DEFAULT_CLEAR_ALLOWANCE_MM,
    "probe",
    outdoorsOf(ir),
  );
  const ids = rooms.map((r) => r.id);
  const g = storeyWalkDigraph(ids, edges, ir, true, notWayIn);
  // Walked through but not from, the outside is one node per balcony (`separateBalconies`).
  let through: Digraph<string, AccessEdge> | undefined;
  return (seeds) => {
    if (seeds.exterior !== false) return reachFrom(g, { exterior: seeds.exterior, extraSources: seeds.rooms });
    through ??= storeyWalkDigraph(ids, edges, ir, false);
    return reachFrom(through, { exterior: false, extraSources: seeds.rooms });
  };
}

/**
 * The {@link StoreyRoomReach} callback for a whole building, as `describe` and `lint` hand
 * it to `verticalReach`: one {@link storeyRoomReach} per storey, built on first use. The
 * tolerance is the caller's own, the same one its `grounded()` callback uses. A level the
 * building does not have reaches nothing.
 */
export function buildingRoomReach(
  levels: readonly { level: number; ir: ResolvedPlan }[],
  tol: number,
  /** Per storey, the doors that are no start from the outside ({@link buildingGround}). */
  notWayIn: (level: number) => IdSet = () => NO_IDS,
): StoreyRoomReach {
  const byLevel = new Map<number, (seeds: StoreySeeds) => ReadonlySet<string>>();
  return (level, seeds) => {
    let reach = byLevel.get(level);
    if (!reach) {
      const l = levels.find((x) => x.level === level);
      if (!l) return new Set<string>();
      reach = storeyRoomReach(l.ir, tol, notWayIn(level));
      byLevel.set(level, reach);
    }
    return reach(seeds);
  };
}

/**
 * How open a room's perimeter is (mm): the uncovered length of its WORST edge. For
 * each of the four axis-aligned edges, the orthogonal wall segments collinear with it
 * (within `tol`) are clipped to the edge and merged, and that edge's
 * `edgeLength − coveredLength` is its uncovered total — summed over every gap on the
 * edge, not the longest contiguous run. The largest per-edge total is returned.
 *
 * Openings (doors/windows) are not split out of wall centerlines — they live in
 * `RWall.openings` and are only subtracted at render time — so a wall carrying a
 * door still counts as fully enclosing. Only a genuine missing wall registers as a
 * gap (e.g. a partition that stops short, leaving a wet room open to a living space).
 * Angled walls match no edge and contribute nothing; the rule is for orthogonal rooms.
 */
export function largestPerimeterGap(
  rect: BBox,
  walls: WallLike[],
  tol: number,
  // Callers looping over many rooms hoist the segment list once and pass it in.
  segs: readonly WallSegment[] = walls.flatMap((w) => segmentsOfWall(w)),
): number {
  const edges = [
    { axis: "h" as const, fixed: rect.y, lo: rect.x, hi: rect.x + rect.w },
    { axis: "h" as const, fixed: rect.y + rect.h, lo: rect.x, hi: rect.x + rect.w },
    { axis: "v" as const, fixed: rect.x, lo: rect.y, hi: rect.y + rect.h },
    { axis: "v" as const, fixed: rect.x + rect.w, lo: rect.y, hi: rect.y + rect.h },
  ];
  let worst = 0;
  for (const e of edges) {
    const covered: Array<[number, number]> = [];
    for (const s of segs) {
      const isH = Math.abs(s.a.y - s.b.y) < 1e-6;
      const isV = Math.abs(s.a.x - s.b.x) < 1e-6;
      if (e.axis === "h") {
        if (!isH || Math.abs((s.a.y + s.b.y) / 2 - e.fixed) > tol) continue;
        const slo = Math.min(s.a.x, s.b.x);
        const shi = Math.max(s.a.x, s.b.x);
        if (overlap1d(slo, shi, e.lo, e.hi) > 0) covered.push([Math.max(slo, e.lo), Math.min(shi, e.hi)]);
      } else {
        if (!isV || Math.abs((s.a.x + s.b.x) / 2 - e.fixed) > tol) continue;
        const slo = Math.min(s.a.y, s.b.y);
        const shi = Math.max(s.a.y, s.b.y);
        if (overlap1d(slo, shi, e.lo, e.hi) > 0) covered.push([Math.max(slo, e.lo), Math.min(shi, e.hi)]);
      }
    }
    const gap = e.hi - e.lo - mergedLength(covered);
    if (gap > worst) worst = gap;
  }
  return worst;
}

/**
 * {@link largestPerimeterGap} for an arbitrary room RING: the worst run of any edge —
 * at any angle — not backed by a collinear wall centerline. Same measure, same
 * tolerance, expressed with the parallel-and-within-`tol` test from
 * {@link collinearOverlapLength} instead of the four axis-aligned edge cases, so a
 * trapezoid's sloping wall counts as enclosing it exactly as a square's side does.
 *
 * Kept separate from the rect version deliberately: the rect path is byte-pinned by
 * the lint corpus and must keep its own float arithmetic.
 */
export function largestPerimeterGapRing(
  ring: readonly Point[],
  walls: WallLike[],
  tol: number,
  segs: readonly WallSegment[] = walls.flatMap((w) => segmentsOfWall(w)),
): number {
  let worst = 0;
  for (const [a, b] of polygonEdges(ring)) {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len === 0) continue;
    const gap = len - mergedLength(edgeWallCover(a, b, segs, tol));
    if (gap > worst) worst = gap;
  }
  return worst;
}

/**
 * How {@link edgeWallCover} decides that a wall stands on an edge by its BODY, not its
 * centreline: the segment is parallel to the edge and its body (centreline ± half its
 * thickness, widened by `slack` on each side) meets the strip `halfGap` either side of the
 * edge's line (the gap between two rooms drawn to a wall's faces; 0 when they share a line).
 */
export interface WallBodyTest {
  halfGap: number;
  slack: number;
}

/**
 * The runs of the edge `a`→`b` that a wall backs: every segment of `segs` parallel to the edge
 * with its line within `tol` ({@link collinearOverlapLength}), clipped to the edge, as
 * intervals in mm from `a` (unmerged, in `segs` order). The measure behind
 * {@link largestPerimeterGapRing} for one edge, byte for byte. With `body`
 * ({@link WallBodyTest}, `W_BOUNDARY_NO_WALL`'s reading of the run two rooms share) a segment
 * counts by its body instead, and `tol` is not read; that caller passes only straight
 * segments, since an arc's chord is not a wall.
 */
export function edgeWallCover(
  a: Point,
  b: Point,
  segs: readonly Pick<WallSegment, "a" | "b" | "thickness">[],
  tol: number,
  body?: WallBodyTest,
): Array<[number, number]> {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len === 0) return [];
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const covered: Array<[number, number]> = [];
  for (const s of segs) {
    if (body) {
      const sx = s.b.x - s.a.x;
      const sy = s.b.y - s.a.y;
      const sl = Math.hypot(sx, sy);
      if (sl < VERTEX_EPS || Math.abs(ux * sy - uy * sx) / sl > 1e-9) continue;
      const across = Math.abs((s.a.x - a.x) * -uy + (s.a.y - a.y) * ux);
      if (across - s.thickness / 2 - body.slack > body.halfGap) continue;
    } else if (collinearOverlapLength(a, b, s.a, s.b, tol) <= 0) continue;
    const t1 = (s.a.x - a.x) * ux + (s.a.y - a.y) * uy;
    const t2 = (s.b.x - a.x) * ux + (s.b.y - a.y) * uy;
    const lo = Math.max(0, Math.min(t1, t2));
    const hi = Math.min(len, Math.max(t1, t2));
    if (hi > lo) covered.push([lo, hi]);
  }
  return covered;
}

/**
 * {@link largestPerimeterGap} for a CIRCULAR room (`room circle`, centre `c`, radius
 * `r`): the length (mm) of its circumference NOT backed by a concentric arc wall —
 * measured by angle, never by the 48-gon tessellation, so the answer cannot move with
 * `ARC_STEP_DEG`. (The ring path matches wall centrelines PARALLEL to each facet; an
 * arc wall enters it only by its chord, which is parallel to no facet, so a fully
 * walled drum used to read as open by exactly one facet, 2R·sin 3.75°.)
 *
 * **What counts.** Only an `arc` wall segment whose centre is within `tol` of `c` and
 * whose radius is within `tol` of `r` — the circle analogue of "collinear within `tol`".
 * Both tests read the wall's CENTRELINE, exactly as the rect path does: an arc wall whose
 * inner face sits on `r` but whose half-thickness exceeds `tol` (a 420 mm wall has its
 * centreline at `r + 210`) backs nothing, and the room reads as open all the way round.
 *
 * Each admitted arc covers the angular interval between its two ENDPOINTS as seen from
 * the ROOM's centre `c` — never its own `|sweep|` hung off one endpoint — walked in the
 * reference direction (clockwise as drawn, from east — `fullCircleArc`): from `a` to `b`
 * for a clockwise arc, from `b` to `a` for a counter-clockwise one. So when the wall's
 * centre is off `c` by up to `tol`, two arcs that meet at a vertex still meet in angle
 * about `c` and the chain closes (the projection the rect/ring paths get from clipping a
 * parallel wall to the edge). `c` lies inside the arc's circle (the offset is ≤ `tol`,
 * far below any real radius), so the angle about `c` runs monotonically along the arc
 * and the interval is exactly the arc's footprint. Intervals wrap at 2π and are merged,
 * and the gap is `r × (2π − covered)` — ONE figure for the whole circumference (a
 * circle has no "worst edge"), which is also what the rect/ring versions' per-edge total
 * becomes when the whole perimeter is one edge.
 *
 * **Straight walls never count**, deliberately: a straight run touches a circle in at
 * most a point (a tangent) or crosses it, so it backs no finite length of the curve.
 * A circle room ringed by a FACETED polyline wall therefore reads as fully open
 * (`2πr`) — author the enclosure as `arc` edges (as every shipped circle room does).
 *
 * **Floats.** Each endpoint angle is `arcAngleOffset`'s one `Math.atan2` (two per arc),
 * taken about the ROOM's centre. `atan2` is not exactly rounded across engines, so the
 * result may differ in the last ulps between platforms; that is ~1e-12 mm on a real
 * radius, and the only consumer (`W_ROOM_NOT_ENCLOSED`) compares it to a whole-millimetre
 * threshold and prints `Math.round` of it. No other transcendental call is made.
 */
export function largestPerimeterGapCircle(c: Point, r: number, segs: readonly WallSegment[], tol: number): number {
  // The reference circle: `start` 0 (east), `sweep` +2π, so `arcAngleOffset(ref, p)` is
  // p's clockwise angle from east about `c`, in [0, 2π).
  const ref = fullCircleArc(c, r);
  const full = ref.sweep;
  const covered: Array<[number, number]> = [];
  for (const s of segs) {
    const arc = s.arc;
    if (!arc) continue;
    if (Math.hypot(arc.center.x - c.x, arc.center.y - c.y) > tol) continue;
    if (Math.abs(arc.r - r) > tol) continue;
    // Walk the arc clockwise: it starts at `a` when it runs clockwise, else at `b`.
    const cw = arc.sweep >= 0;
    const lo = arcAngleOffset(ref, cw ? arc.a : arc.b);
    const end = arcAngleOffset(ref, cw ? arc.b : arc.a);
    const hi = end < lo ? end + full : end;
    if (hi <= full) covered.push([lo, hi]);
    else covered.push([lo, full], [0, hi - full]);
  }
  return r * (full - mergedLength(covered));
}

/**
 * {@link largestPerimeterGapRing} for an arc-edged room ring (card ARC2), on its EXACT `edges`:
 * a straight edge is measured as the ring path measures it (byte for byte, `edgeWallCover`), and
 * an arc edge as {@link largestPerimeterGapCircle} measures a circle, by angle against the arc
 * walls concentric with it (centre and radius within `tol`), never by its tessellation's facets,
 * which no wall centreline is parallel to. An admitted wall arc covers the angles between its two
 * endpoints along the room's arc (from the room arc's start, in its direction; either way round,
 * since a wall may run against the ring), clipped to the room arc's sweep; the edge's gap is
 * `r × (|sweep| − covered)`. The worst edge is the answer, as on any ring.
 */
export function largestPerimeterGapEdges(edges: EdgeLoop, segs: readonly WallSegment[], tol: number): number {
  let worst = 0;
  for (const e of edges) {
    let gap: number;
    if (e.t === "line") {
      const len = Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y);
      if (len === 0) continue;
      gap = len - mergedLength(edgeWallCover(e.a, e.b, segs, tol));
    } else {
      const arc = e.arc;
      const mag = Math.abs(arc.sweep);
      const covered: Array<[number, number]> = [];
      for (const s of segs) {
        const w = s.arc;
        if (!w) continue;
        if (Math.hypot(w.center.x - arc.center.x, w.center.y - arc.center.y) > tol) continue;
        if (Math.abs(w.r - arc.r) > tol) continue;
        // Walk the wall arc in the room arc's direction: from `a` when they turn alike, else from `b`.
        const alike = w.sweep >= 0 === arc.sweep >= 0;
        const lo = arcAngleOffset(arc, alike ? w.a : w.b);
        const len = Math.abs(w.sweep);
        // The interval, and its copy one turn back (a start just short of a full turn is near 0).
        for (const start of [lo, lo - 2 * Math.PI]) {
          const a = Math.max(0, start);
          const b = Math.min(mag, start + len);
          if (b > a) covered.push([a, b]);
        }
      }
      gap = arc.r * (mag - mergedLength(covered));
    }
    if (gap > worst) worst = gap;
  }
  return worst;
}

/**
 * The activity-clearance rectangle directly in front of a fixture — the space a
 * person needs to use it. "Front" is the face opposite the symbol's back, derived
 * from its quarter-turn `rotate` (0 = back north → front south, 90 → front west, …).
 * Used by the clearance lint; returns a zero-area rect when `clearance` is 0.
 */
export function frontClearanceRect(
  f: { at: Point; size: { w: number; h: number }; rotate?: number },
  clearance: number,
): BBox {
  const { x, y } = f.at;
  const { w, h } = f.size;
  const rot = (((f.rotate ?? 0) % 360) + 360) % 360;
  switch (rot) {
    case 90:
      return { x: x - clearance, y, w: clearance, h }; // front west
    case 180:
      return { x, y: y - clearance, w, h: clearance }; // front north
    case 270:
      return { x: x + w, y, w: clearance, h }; // front east
    default:
      return { x, y: y + h, w, h: clearance }; // rot 0 → front south
  }
}

/**
 * Is any edge of `rect` backed by a wall over at least half its length (within
 * `tol` of a collinear wall centerline)? Distinguishes a fixture placed against a
 * wall from one floating in the middle of a room. `tol` should comfortably exceed a
 * wall's half-thickness (a fixture's back sits at the wall *face*, half a thickness
 * off the centerline) plus a small installation setback.
 *
 * The boolean summary of {@link wallBackedEdges} (same per-edge test, same order) —
 * kept as the entry point every existing caller already uses. Ask
 * {@link wallBackedEdges} / {@link backingWallForRoomEdge} instead when you need to
 * know *which* edge is backed (which way a fixture should face).
 */
export function isAgainstWall(
  rect: BBox,
  walls: WallLike[],
  tol: number,
  // Callers looping over many fixtures hoist the segment list once and pass it in.
  segs: readonly WallSegment[] = walls.flatMap((w) => segmentsOfWall(w)),
): boolean {
  const backing = wallBackedEdges(rect, walls, tol, segs);
  return RECT_EDGES.some((e) => backing[e] !== null);
}
