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
import { distPointToWallSegment, segmentsOfWall, type WallLike, type WallSegment } from "./geometry.js";
import { mergedLength, overlap1d, type BBox } from "./geometry/rect.js";
import { collinearOverlapLength, pointInPolygon, VERTEX_EPS } from "./geometry/polygon.js";
import { type Arc, arcAngleOffset } from "./geometry/arc.js";
import type { BandWall, EdgeLoop } from "./geometry/band.js";
import { groundName, storeyGroundOf, NO_GROUND, type StoreyGround } from "./analyze/ground-walk.js";
import { bestPaths, type Digraph } from "./algebra/paths.js";
import { BOOLEAN, MAX_MIN, MIN_PLUS } from "./algebra/semiring.js";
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
  outwardProbe,
  windowServesRoom,
  arcWindowRoom,
} from "./analyze/connectors.js";
import type { AccessConnector, AmbiguityPolicy, FaceReading } from "./analyze/connectors.js";
import { pairLeaves } from "./analyze/door-pairs.js";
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
  /** The ground a connector to the outside opens onto when barriers close it off from the street or path
   *  the storey draws (RM1.3e, `src/analyze/ground-walk.ts`): the edge is no way in, its outside end `""`.
   *  The id of the ground's first surface, and where a fence cuts one surface into several closed grounds,
   *  `#1`, `#2` … after it. The connectors that give one value join over that ground, so a room is still
   *  walked to across it. Absent otherwise. */
  closedGround?: string;
  /** The stair landing the door stands on ({@link RDoor.on}): part of the stair lies between it and the
   *  room, the one the stair climbs from, so it is no step-free way in. `estimatedClearWidth` is then no
   *  more than the flight's. Absent otherwise. */
  on?: { stair: string; landing: number };
  /** Both leaves of a pair of hinged doors written as two `door`s that close onto one shared jamb, in
   *  source order (RM1.3c): one doorway, so one edge, `doorId` its first leaf. `nominalWidth` is then
   *  the whole doorway's and `estimatedClearWidth` its wider leaf's, as a `double` door's is one
   *  leaf's. Absent otherwise. */
  leaves?: [string, string];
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
 * One {@link AccessEdge} per connector, in connector order: the two leaves of a pair are still two
 * here ({@link pairLeaves} joins them, for every access graph). An opening keeps its full
 * width as clear (no leaf); a door loses `clearAllowanceMm` for the leaf and stop.
 * `policy` decides what a connector touching 3+ rooms joins ({@link AmbiguityPolicy}).
 */
export function connectorEdges(
  roomRects: Map<string, RoomBox>,
  connectors: readonly AccessConnector[],
  tol: number,
  clearAllowanceMm: number,
  policy: AmbiguityPolicy = "probe",
  /** The storey's ground ({@link storeyGroundOf}): a connector to the outside that opens onto ground no one
   *  walks on joins nothing ({@link unwalkableGroundAt}, backlog 4.5), and one onto ground closed off
   *  from the street joins that ground alone (RM1.3e). Append-only: omitted, every connector to the
   *  outside joins the exterior, as before. */
  ground: StoreyGround = NO_GROUND,
): AccessEdge[] {
  return connectors.map((c) => {
    const { between, ambiguous, straddles } = connectorConnection(c, roomRects, tol, policy);
    const out = between.includes(EXTERIOR_NODE);
    const onto = out ? unwalkableGroundAt(c, roomRects, ground.outdoors) : undefined;
    const closed = out && !ambiguous && !onto ? closedGroundAt(c, roomRects, ground) : undefined;
    // A door onto a pond leads nowhere a person can go: its outside end is no node at all, so the
    // edge joins nothing (the `""` end every reader already skips), and `onto` says why.
    const ends = onto || closed !== undefined ? between.map((n) => (n === EXTERIOR_NODE ? "" : n)) : between;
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
      ...(closed !== undefined ? { closedGround: closed } : {}),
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
  c: Pick<AccessConnector, "host" | "at" | "_foot">,
  roomRects: ReadonlyMap<string, RoomBox>,
  outdoors: readonly ROutdoor[],
): OutdoorKind | undefined {
  if (!c.host || !outdoors.some((o) => !groundWalkable(o.surface))) return undefined;
  const boxes = [...roomRects.values()];
  const p = outwardProbe(c, (q) => boxes.some((b) => pointInRoomBox(q, b)))?.p;
  if (!p) return undefined;
  let top: ROutdoor | undefined;
  for (let i = outdoors.length - 1; i >= 0 && !top; i--)
    if (pointInPolygon(p.x, p.y, outdoorRing(outdoors[i]!))) top = outdoors[i];
  return top && !groundWalkable(top.surface) ? top.surface : undefined;
}

/** The closed ground connector `c` opens onto ({@link StoreyGround.closedAt}), at the probe
 *  {@link unwalkableGroundAt} reads. */
function closedGroundAt(
  c: Pick<AccessConnector, "host" | "at" | "_foot">,
  roomRects: ReadonlyMap<string, RoomBox>,
  ground: StoreyGround,
): string | undefined {
  if (!c.host || ground.outdoors.length === 0) return undefined;
  const boxes = [...roomRects.values()];
  const p = outwardProbe(c, (q) => boxes.some((b) => pointInRoomBox(q, b)))?.p;
  return p && ground.closedAt(p);
}

/**
 * The stretches of the edge `a`–`b` of a room `box` a door could only open onto closed ground from
 * ({@link StoreyGround.closedAlong}), as distances from `a` with the ground's key: read one wall
 * `thickness` off the edge, on the side the room is not.
 */
export function closedAlongEdge(
  ground: StoreyGround,
  box: RoomBox,
  a: Point,
  b: Point,
  thickness: number,
): Array<{ from: number; to: number; key: string }> {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (!(len > 0) || ground.outdoors.length === 0) return [];
  const [ux, uy] = [(b.x - a.x) / len, (b.y - a.y) / len];
  const [nx, ny] = [-uy * thickness, ux * thickness];
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const s = pointInRoomBox({ x: m.x + nx, y: m.y + ny }, box) ? -1 : 1;
  // A millimetre in from each end: a fence that runs off the building's corner stands on the end itself.
  const run = len - 2;
  if (!(run > 0)) return [];
  return ground
    .closedAlong({ x: a.x + ux + s * nx, y: a.y + uy + s * ny }, { x: b.x - ux + s * nx, y: b.y - uy + s * ny })
    .map(({ from, to, key }) => ({ from: from > 0 ? 1 + from * run : 0, to: to < 1 ? 1 + to * run : len, key }));
}

/** The node a closed ground stands for in a graph ({@link accessDigraph}); no room's id holds a `#`. */
const CLOSED_NODE = `${EXTERIOR_NODE}#ground#`;

/** Is graph node `n` the ground outside: the exterior, or ground closed off from the street
 *  ({@link AccessEdge.closedGround})? A balcony's own node ({@link balconyNode}) is not. */
export const isOutsideNode = (n: string): boolean => n === EXTERIOR_NODE || n.startsWith(CLOSED_NODE);

export { groundName, storeyGroundOf, type StoreyGround };

/** The `outdoor` surfaces of one resolved storey. */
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
    // A closed ground is a node of its own: two doors onto it join over it, and nothing starts there.
    const [a, b] =
      e.closedGround === undefined ? e.between : e.between.map((n) => n || `${CLOSED_NODE}${e.closedGround}`);
    if (e.ambiguous || !a || !b) continue;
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
 * on {@link storeyWalkEdges}' edges, one node per balcony (RM1.3b): every caller in the core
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
  /** The storey's ground ({@link storeyGroundOf}): a door onto water joins nothing (backlog 4.5), and one
   *  onto ground closed off from the street is no way in (RM1.3e). Append-only. */
  ground: StoreyGround = NO_GROUND,
): AccessGraph {
  const roomRects = new Map<string, RoomBox>(rooms.map((r) => [r.id, roomBox(r)]));
  // Doors and cased openings are both connectors, doors first; then the runs a demolished wall
  // leaves open ({@link openRunsOf}, B3a), last, so a plan without one has the edges it had.
  const edges = pairLeaves(
    connectorEdges(roomRects, [...doors, ...openings, ...openRuns], tol, clearAllowanceMm, "probe", ground),
    doors,
    balconyReader(rooms, ground.outdoors),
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
 * The `outdoor balcony` door `d` opens onto — the first of `balconies` whose shape holds the
 * {@link doorFacesBalcony} probe — or `undefined` when it opens onto none (or the probe cannot
 * tell which side is outward). The one probe behind that predicate, so the two never disagree.
 */
export function balconyOfDoor(
  d: Pick<RDoor, "host" | "at" | "_foot">,
  rooms: readonly RRoom[],
  balconies: readonly ROutdoor[],
): ROutdoor | undefined {
  if (balconies.length === 0) return undefined;
  const p = pointOutside(d, rooms);
  return p === null ? undefined : balconies.find((b) => pointInPolygon(p.x, p.y, outdoorRing(b)));
}

/** {@link balconyOfDoor} over a storey's surfaces, for {@link pairLeaves}. */
export const balconyReader = (rooms: readonly RRoom[], outdoors: readonly ROutdoor[]) => {
  const balconies = outdoors.filter((o) => o.surface === "balcony");
  return (d: RDoor): ROutdoor | undefined => balconyOfDoor(d, rooms, balconies);
};

/**
 * The point just outside connector `c` on a wall with a room on one face only: one host-wall
 * thickness off the wall's centreline at the connector's centre, on the face with no room (the
 * {@link doorFacesBalcony} probe). `null` when the probe cannot tell which side is outward (a
 * room on both faces, or on neither) or `c` has no host. A door on a stair landing: {@link outwardProbe}.
 */
export function pointOutside(c: Pick<RDoor, "host" | "at" | "_foot">, rooms: readonly RRoom[]): Point | null {
  return outwardProbe(c, (p) => rooms.some((r) => pointInRoomBox(p, roomBox(r))))?.p ?? null;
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
 * `largestPerimeterGapRing` (`analyze/perimeter-gap.ts`) for one edge, byte for byte. With `body`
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
 * `largestPerimeterGapRing` (`analyze/perimeter-gap.ts`) for an arc-edged room ring (card ARC2), on its EXACT `edges`:
 * a straight edge is measured as the ring path measures it (byte for byte, `edgeWallCover`), and
 * an arc edge as `largestPerimeterGapCircle` measures a circle, by angle against the arc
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
 *
 * No edge of a rectangle runs along a curve, so {@link wallBackedEdges} reads no curved wall. With
 * `rotate`, a piece also stands against one when both corners of its back are within `tol` of the
 * face of one curve, and the middle of its back within `2 * tol`: in a small round room both corners of
 * a wide piece in the middle of the floor are near the wall, and its back is not. That says only THAT it
 * stands there: which way it should face is still derived from straight walls alone.
 *
 * `pay` is asked for the comparisons of the curves near the back with each other, before they are made.
 * Refused, they are not, and the answer is true: a piece nobody judged is not reported or moved.
 */
export function isAgainstWall(
  rect: BBox,
  walls: WallLike[],
  tol: number,
  // Callers looping over many fixtures hoist the segment list once and pass it in.
  segs: readonly WallSegment[] = walls.flatMap((w) => segmentsOfWall(w)),
  rotate?: number,
  pay: (reads: number) => boolean = () => true,
): boolean {
  const backing = wallBackedEdges(rect, walls, tol, segs);
  if (RECT_EDGES.some((e) => backing[e] !== null)) return true;
  if (rotate === undefined) return false;
  const [p, q] = backCorners(rect, rotate);
  const middle = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  // Which of the three each curve has beside it: 1 and 2 the corners, 4 the middle.
  const close: Array<{ arc: Arc; has: number }> = [];
  let any = 0;
  for (const s of segs) {
    if (!s.arc) continue;
    const near = (at: Point, by: number): boolean => distPointToWallSegment(at, s) - s.thickness / 2 <= by;
    const has = (near(p, tol) ? 1 : 0) | (near(q, tol) ? 2 : 0) | (near(middle, 2 * tol) ? 4 : 0);
    if (has === 7) return true;
    if (has > 0) close.push({ arc: s.arc, has });
    any |= has;
  }
  if (any !== 7) return false;
  // The pieces a round wall is written in are one curve.
  if (!pay(close.length ** 2)) return true;
  return close.some((c) => close.reduce((has, d) => (sameCircle(c.arc, d.arc) ? has | d.has : has), 0) === 7);
}

/** Do two arcs lie on one circle? Each works its centre out from its own ends, and ends written in whole
 *  millimetres put it a millimetre or so off. */
const sameCircle = (a: Arc, b: Arc): boolean =>
  Math.abs(a.r - b.r) <= 1 && Math.hypot(a.center.x - b.center.x, a.center.y - b.center.y) <= 5;

/** The two corners of the edge a piece's back is on, at this quarter-turn. */
function backCorners({ x, y, w, h }: BBox, rotate: number): [Point, Point] {
  const [l, r, t, b] = [x, x + w, y, y + h];
  switch (backEdgeForRotate(rotate)) {
    case "top":
      return [
        { x: l, y: t },
        { x: r, y: t },
      ];
    case "right":
      return [
        { x: r, y: t },
        { x: r, y: b },
      ];
    case "bottom":
      return [
        { x: l, y: b },
        { x: r, y: b },
      ];
    case "left":
      return [
        { x: l, y: t },
        { x: l, y: b },
      ];
  }
}
