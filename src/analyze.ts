/**
 * Shared semantic-analysis layer for the agent-facing tools.
 *
 * {@link describe} (semantic summary) and {@link lint} (architectural rules) both
 * need the same two things: a resolved plan, and a little rectilinear geometry over
 * room rectangles (areas, edge-touch adjacency, "is this opening on that room's
 * wall?"). That logic lives here once — pure, deterministic, zero-dep — so neither
 * tool re-implements geometry and both stay byte-stable.
 *
 * `egressWalk` charges each connector it reads and each open-air probe to the step meter.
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
import { chargeSteps, withStepMeter } from "./expr.js";
import type { PlanResolution, ResolvedLevel, ResolvedPlan, RDoor, ROutdoor, RRoom, ROpening } from "./ir.js";
import type { OutdoorKind, PlanNode } from "./ast.js";
import { BUILTIN_REGISTRY, createRegistry, type Registry } from "./registry.js";
import { groundWalkable, outdoorRing } from "./elements/outdoor.js";
import { NULL_WORLD, type World } from "./world.js";
import type { Diagnostic } from "./diagnostics.js";
import { capDiagnostics } from "./diagnostics.js";
import { withoutTerrainMissOnError } from "./terrain.js";
import type { Point } from "./ast.js";
import type { CompileOptions } from "./types.js";
import { hasClosingSegment, wallFaceProbes, type WallSegment } from "./geometry.js";
import { openRunsRead } from "./analyze/demolished-runs.js";
import type { StepStop } from "./lint/plan-steps.js";
import { mergedLength, overlap1d, type BBox } from "./geometry/rect.js";
import {
  collinearOverlapLength,
  pointInPolygon,
  polygonBounds,
  polygonsOverlap,
  rectRing,
  ringsAdjacent,
  VERTEX_EPS,
} from "./geometry/polygon.js";
import { arcAngleOffset } from "./geometry/arc.js";
import type { BandWall, EdgeLoop } from "./geometry/band.js";
import { groundName, storeyGroundOf, NO_GROUND, type StoreyGround } from "./analyze/ground-walk.js";
import { bestPaths, type Digraph } from "./algebra/paths.js";
import { BOOLEAN, MAX_MIN, MIN_PLUS } from "./algebra/semiring.js";
// Type-only (erased): a value import of `vertical.ts` from here is harmless, but the
// reverse direction is the cycle `levelIsGrounded`'s comment describes, and keeping this
// edge type-only keeps the two modules' load order trivially acyclic.
import {
  piecesOf,
  type StoreyRoomReach,
  type StoreySeeds,
  type VerticalConnection,
  verticalConnections,
  verticalReach,
  type VerticalStop,
  verticalsOf,
} from "./vertical.js";
import {
  ANCHOR_BACK_EDGES,
  BACK_EDGE_ROTATE,
  backCandidateEdges,
  backEdgeForRotate,
  backingWallForRoomEdge,
  FIXTURE_WALL_TOL_MM,
  innerFaceOfRoomEdge,
  RECT_EDGES,
  rotateForBackEdge,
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
  roomUses,
  isBedroom,
  isPrivateBedroom,
  isWetRoom,
  isKitchen,
  pointOnRoomEdge,
  roomsAtPoint,
  doorConnections,
} from "./analyze/rooms.js";
import type { RoomBox } from "./analyze/rooms.js";
import {
  EXTERIOR_NODE,
  DEFAULT_CLEAR_ALLOWANCE_MM,
  JAMB_PROBE_INSET_MM,
  alongHost,
  connectorFaces,
  connectorConnection,
  outwardProbe,
} from "./analyze/connectors.js";
import type { AccessConnector, AmbiguityPolicy, FaceReading } from "./analyze/connectors.js";
import { edgeConnector, edgeIds, pairLeaves } from "./analyze/door-pairs.js";
export {
  DEFAULT_TOL,
  rectOf,
  roomBox,
  roomRing,
  roomAreaMm2,
  pointInRoomBox,
  ROOM_CONTAINMENT_SLACK_MM,
  roomUses,
  isBedroom,
  isPrivateBedroom,
  isWetRoom,
  isKitchen,
  pointOnRoomEdge,
  roomsAtPoint,
  doorConnections,
};
export type { RoomBox };
export { EXTERIOR_NODE, DEFAULT_CLEAR_ALLOWANCE_MM, JAMB_PROBE_INSET_MM, connectorFaces, connectorConnection };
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
  backEdgeForRotate,
  backingWallForRoomEdge,
  BACK_EDGE_ROTATE,
  FIXTURE_WALL_TOL_MM,
  innerFaceOfRoomEdge,
  RECT_EDGES,
  rotateForBackEdge,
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
  /** Present only in `describe().access`, on a storey whose demolished walls were too many to read
   *  within the step budget: `budget` for the storey's own, `plan-budget` for its share of the plan's
   *  total. `edges` then holds the doors and openings alone, and `rooms` is empty: which rooms a wall
   *  that came out had parted is not known, so no room is said to be reached or cut off. */
  open_runs_omitted?: "budget" | "plan-budget";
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
 * space, so the access graph, the circulation walk and the reachability rules join them there. A run
 * stands only where no wall that stays closes it, and is as wide as a person has to pass
 * (`src/analyze/demolished-runs.ts`, card RM9.543). Empty for a plan with no demolished wall, so every
 * access graph of such a plan is the one it always was; and empty, with {@link openRunsStop} saying
 * so, for a storey whose reading passed its step budget.
 */
export const openRunsOf = (ir: ResolvedPlan, tol: number): readonly AccessConnector[] => openRunsRead(ir, tol).runs;

/** Which count stopped {@link openRunsOf} on this storey, or `undefined`: what no run joins there is then
 *  unknown, so no caller may say that a room is cut off. */
export const openRunsStop = (ir: ResolvedPlan, tol: number): StepStop | undefined => openRunsRead(ir, tol).stop;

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
  d: Pick<RDoor, "host" | "at" | "_foot">,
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
  d: Pick<RDoor, "host" | "at" | "_foot">,
  rooms: readonly RRoom[],
  balconies: readonly ROutdoor[],
): ROutdoor | undefined {
  if (balconies.length === 0) return undefined;
  const p = pointOutside(d, rooms);
  return p === null ? undefined : balconies.find((b) => pointInPolygon(p.x, p.y, outdoorRing(b)));
}

/** {@link balconyOfDoor} over a storey's surfaces, for {@link pairLeaves}. */
const balconyReader = (rooms: readonly RRoom[], outdoors: readonly ROutdoor[]) => {
  const balconies = outdoors.filter((o) => o.surface === "balcony");
  return (d: RDoor): ROutdoor | undefined => balconyOfDoor(d, rooms, balconies);
};

/** The node one `outdoor balcony` stands for in a graph that walks THROUGH the outside
 *  ({@link separateBalconies}). `#` is no identifier character, so it never names a room. */
export const balconyNode = (balconyId: string): string => `${EXTERIOR_NODE}#${balconyId}`;

/** A storey's `outdoor` slabs off a room that nobody arrives on from the ground: its balconies, its
 *  roof decks ({@link roofDecks}), and per id of either the id of the slab it is part of. */
interface OutdoorSlabs {
  slabs: readonly ROutdoor[];
  groupOf: ReadonlyMap<string, string>;
  /** The decks among them, by id. */
  decks: ReadonlySet<string>;
}

/** Each resolved storey's {@link outdoorSlabs}: every walk of the storey asks for them, and they are
 *  read off its elements alone, so the pairs of surfaces are compared once. */
const slabsCache = new WeakMap<ResolvedPlan, OutdoorSlabs>();

/** The most pairs of surfaces and pairs of ring edges {@link roofDecks} reads on one storey. Past it no
 *  deck is a roof deck: each is ground, as every deck was before RM9.532. */
export const MAX_ROOF_DECK_STEPS = 2_000_000;

/** Union-find over `n` items: the groups, each named by its first item. */
function unions(n: number): { find(i: number): number; join(i: number, j: number): void } {
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  return {
    find,
    join: (i, j) => {
      const a = find(i);
      const b = find(j);
      if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
    },
  };
}

/** Do two surfaces overlap or share a run of edge? A shared corner alone does not join them. */
const surfacesTouch = (a: readonly Point[], b: readonly Point[]): boolean =>
  ringsAdjacent(a, b, BALCONY_TOUCH_MM) || polygonsOverlap(a, b);

/**
 * The storey's decks that nothing drawn joins to the ground (RM9.532), each with the slab it is part of,
 * balconies included: a deck is on the ground when it, or a deck or balcony it touches in turn, writes
 * `steps` or touches a surface that is ground (every other kind a person walks on but a planting bed, which
 * stands on a terrace as often as in a garden). Whether a roof is under one is {@link buildingGround}'s to say. Null when there is no such
 * deck, or past {@link MAX_ROOF_DECK_STEPS}. `withoutDeck` reads a storey with balconies and no deck too
 * ({@link egressWalk}).
 */
function roofDecks(ir: ResolvedPlan, withoutDeck = false): Map<ROutdoor, ROutdoor> | null {
  const all = outdoorsOf(ir).filter((o) => groundWalkable(o.surface) && o.surface !== "planting");
  const isSlab = (o: ROutdoor): boolean => o.surface === "deck" || o.surface === "balcony";
  if (!withoutDeck && !all.some((o) => o.surface === "deck")) return null;
  const rings = all.map(outdoorRing);
  const boxes = rings.map(polygonBounds);
  const { find, join } = unions(all.length);
  const grounded = all.map((o) => isSlab(o) && o.steps !== undefined);
  let steps = 0;
  for (let i = 0; i < all.length; i++) {
    if (!isSlab(all[i]!)) continue;
    for (let j = 0; j < all.length; j++) {
      const both = isSlab(all[j]!);
      if (both && j <= i) continue;
      if (++steps > MAX_ROOF_DECK_STEPS) return null;
      const [a, b] = [boxes[i]!, boxes[j]!];
      const t = BALCONY_TOUCH_MM;
      if (a.x > b.x + b.w + t || b.x > a.x + a.w + t || a.y > b.y + b.h + t || b.y > a.y + a.h + t) continue;
      steps += rings[i]!.length * rings[j]!.length;
      if (steps > MAX_ROOF_DECK_STEPS) return null;
      if (!surfacesTouch(rings[i]!, rings[j]!)) continue;
      if (both) join(i, j);
      else grounded[i] = true;
    }
  }
  const onGround = new Set(all.flatMap((_, i) => (grounded[i] ? [find(i)] : [])));
  const out = new Map<ROutdoor, ROutdoor>();
  all.forEach((o, i) => {
    if (isSlab(o) && !onGround.has(find(i))) out.set(o, all[find(i)]!);
  });
  return out;
}

/**
 * Balconies whose shapes overlap or share a run of edge are one slab to walk across (a balcony
 * wrapping a corner drawn as two): union-find over the pairs, each group named by its first. A roof
 * deck ({@link roofDecks}) is a slab too, with the balconies and decks it touches.
 */
function outdoorSlabs(ir: ResolvedPlan): OutdoorSlabs {
  const known = slabsCache.get(ir);
  if (known) return known;
  const balconies = ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor" && e.surface === "balcony");
  const { find, join } = unions(balconies.length);
  const rings = balconies.map((b) => rectRing({ x: b.at.x, y: b.at.y, w: b.size.w, h: b.size.h }));
  for (let i = 0; i < balconies.length; i++)
    for (let j = i + 1; j < balconies.length; j++) if (surfacesTouch(rings[i]!, rings[j]!)) join(i, j);
  const groupOf = new Map(balconies.map((b, i) => [b.id, balconies[find(i)]!.id]));
  const roof = roofDecks(ir);
  const decks = [...(roof?.keys() ?? [])].filter((o) => o.surface === "deck");
  if (roof && decks.length > 0) for (const [o, first] of roof) groupOf.set(o.id, first.id);
  const slabs: OutdoorSlabs = { slabs: [...balconies, ...decks], groupOf, decks: new Set(decks.map((o) => o.id)) };
  slabsCache.set(ir, slabs);
  return slabs;
}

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
function separateBalconies(edges: readonly AccessEdge[], ir: ResolvedPlan): readonly AccessEdge[] {
  const { slabs } = outdoorSlabs(ir);
  // Every other way out on such a storey is a door onto the roof of a storey below (RM9.10,
  // `buildingGround`; a door from the ground would have grounded it): each leads nowhere, so each
  // is its own node, and two of them never join two rooms through the air. Two onto one roof deck do (RM9.532).
  if (slabs.length === 0 && !edges.some((e) => e.exterior && e.between.includes(EXTERIOR_NODE))) return edges;
  const nodeOf = slabNodes(ir);
  let out: AccessEdge[] | null = null;
  edges.forEach((e, i) => {
    if (!e.exterior || !e.between.includes(EXTERIOR_NODE)) return;
    out ??= [...edges];
    out[i] = { ...e, between: e.between.map((n) => (n === EXTERIOR_NODE ? nodeOf(e) : n)) as [string, string] };
  });
  return out ?? edges;
}

/** The node each door to the outside of a storey leads to where it leads to no ground: the balcony or the
 *  roof deck it opens onto ({@link outdoorSlabs}; a cased opening, the roof deck), else one of its own. */
function slabNodes(ir: ResolvedPlan): (e: AccessEdge) => string {
  const { slabs, groupOf, decks } = outdoorSlabs(ir);
  const deckList = slabs.filter((o) => decks.has(o.id));
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const ways = new Map<string, RDoor | ROpening>(
    ir.elements.filter((e): e is RDoor | ROpening => e.kind === "door" || e.kind === "opening").map((c) => [c.id, c]),
  );
  return (e) => {
    const c = edgeConnector(e, ways);
    const on = c && balconyOfDoor(c, rooms, c.kind === "door" ? slabs : deckList);
    return on ? balconyNode(groupOf.get(on.id)!) : doorNode(e.doorId);
  };
}

/**
 * The edges a storey is walked on, chosen in one place for every walk (RM1.3d, RM1.3f), so no two
 * can drift apart: {@link storeyWalkDigraph}'s walks (the cross-storey reach, the reachability and
 * privacy rules, `suggestTopology`, the stair-hint re-measure in
 * `src/lint/rules/circulation-facts.ts`), `describe()`'s access counted from shaft seeds, and
 * `walkedFromShafts`. Walked from the outside (`fromOutside`, a storey with a way in from the
 * ground), the edges as they are, with the one {@link EXTERIOR_NODE} a start; walked through but not
 * from (a storey a shaft arrives on and no door from the ground reaches), one node per balcony
 * ({@link separateBalconies}).
 */
export function storeyWalkEdges(
  edges: readonly AccessEdge[],
  ir: ResolvedPlan,
  fromOutside: boolean,
  /** Walked from the outside, doors that are no start (RM9.10, `buildingGround().notWayIn`): each
   *  is its own node, or its roof deck's, so nothing is reached through one from the outside. */
  notWayIn: IdSet = NO_IDS,
): readonly AccessEdge[] {
  if (!fromOutside) return separateBalconies(edges, ir);
  if (notWayIn.size === 0) return edges;
  const nodeOf = slabNodes(ir);
  return edges.map((e) =>
    e.exterior && notWayIn.has(e.doorId) && e.between.includes(EXTERIOR_NODE)
      ? { ...e, between: e.between.map((n) => (n === EXTERIOR_NODE ? nodeOf(e) : n)) as [string, string] }
      : e,
  );
}

/** Where one end of a connector leads, walked toward the outside ({@link egressWalk}). */
export type EgressEnd =
  | { to: "outside" }
  | { to: "room"; id: string }
  /** An `outdoor balcony` or a roof deck: `id` is the first slab of the group that touch. */
  | { to: "slab"; id: string; surface: "balcony" | "deck" }
  /** Open air the storey's walls close in, on no room. `id` is the `outdoor` surface the first
   *  connector into it opens onto, when no other courtyard is named so, else `@<that connector>`. */
  | { to: "courtyard"; id: string; face: number };

/** Why {@link egressWalk} leaves a connector out. */
export type EgressSkip =
  | "ambiguous"
  | "onto-unwalkable-ground"
  | "onto-roof"
  | "no-ground-drawn"
  | "enclosure-not-read"
  | "joins-nothing";

/** Is a point of a storey on a wall's body, and which region closed in by walls holds it (-1: none)? */
export interface EnclosureReader {
  solid(p: Point): boolean;
  faceAt(p: Point): number;
}

/** A storey's connectors as {@link egressWalk} reads them. */
export interface EgressWalk {
  links: Array<{ id: string; kind: "door" | "opening"; doorKind?: string; a: EgressEnd; b: EgressEnd }>;
  skipped: Array<{ id: string; kind: "door" | "opening"; why: EgressSkip }>;
}

/** How near two runs a demolished wall leaves open must end (mm) to be one opening. */
const RUN_TOUCH_MM = 0.5;

/**
 * A storey's connectors as they are walked toward the outside (the `egress` fact, card RM1.2b), from
 * the edges `describe().access` reports for it. It differs from the walk from the outside
 * ({@link storeyWalkEdges}) where that walk asks only "can a person start here":
 *
 * - a door or cased opening onto an `outdoor balcony` leads to that balcony on EVERY storey, one
 *   with a door from the ground included, unless the balcony is joined to the ground as a deck is
 *   ({@link roofDecks}: it writes `steps`, or it or a slab it touches in turn touches ground) or, on
 *   a storey not entered from below, touches a deck (a deck there is ground);
 * - on a storey entered from below (`fromBelow`, `levelsEnteredFromBelow`), a door to the outside is a
 *   way out only where its own storey draws ground outside it: a walkable `outdoor` surface that is
 *   no planting bed, no balcony and no deck that nothing joins to the ground. Onto such a deck it
 *   leads to the deck; with nothing drawn it leads nowhere (`no-ground-drawn`). A door over the
 *   roof of a storey below (`notWayIn`) leads nowhere, or to its roof deck, as in every walk;
 * - open air the storey's walls close in (`o.faces`: a hole of the union of every wall's body,
 *   doors not cutting it), on no room, is a courtyard: a place to cross, never the outside. A
 *   connector with no room on either face (a gate) joins the two places its faces stand in, so a
 *   courtyard with a gate in its wall leads out. An inner wall's door with no room behind it
 *   leads into the courtyard its walls close, or nowhere. Where the probe stands on a wall's
 *   body, or a door's outward side cannot be told, the connector is left out
 *   (`enclosure-not-read`): never taken for a way out;
 * - the runs demolished walls leave open between the same two rooms, end to end, are one opening,
 *   whichever wall each run was ({@link openRunsOf} cuts a run at every room vertex, and one
 *   opening may be drawn as two walls). It is named by its first run's wall; a second opening of
 *   that wall further along is `<wall>#2`.
 *
 * A pair of leaves leads outside where either leaf does. Each probe, and each pair of runs
 * compared, is charged to the step meter.
 */
export function egressWalk(
  edges: readonly AccessEdge[],
  ir: ResolvedPlan,
  o: { tol: number; notWayIn?: IdSet; fromBelow?: boolean; faces: EnclosureReader | null },
): EgressWalk {
  // Ground a fence closes off from the street ({@link AccessEdge.closedGround}, RM1.3e) is the outside here.
  edges = edges.map((e) => {
    if (e.closedGround === undefined) return e;
    const [a, b] = e.between;
    return { ...e, exterior: true, between: a === "" ? [EXTERIOR_NODE, b] : [a, EXTERIOR_NODE] };
  });
  const walked = storeyWalkEdges(edges, ir, true, o.notWayIn ?? NO_IDS);
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const roomIds = new Set(rooms.map((r) => r.id));
  const boxes = rooms.map(roomBox);
  const onRoom = (p: Point): boolean => boxes.some((b) => pointInRoomBox(p, b));
  const ways = new Map<string, RDoor | ROpening>(
    ir.elements.filter((e): e is RDoor | ROpening => e.kind === "door" || e.kind === "opening").map((c) => [c.id, c]),
  );
  const outdoors = outdoorsOf(ir);
  const { groupOf } = outdoorSlabs(ir);
  // The slabs nothing drawn joins to the ground, a balcony on a storey with no deck included.
  const offGround = roofDecks(ir, true);
  const offSlab = (s: ROutdoor): boolean =>
    (s.surface === "balcony" || s.surface === "deck") && (offGround ? offGround.has(s) : s.surface === "balcony");
  // On a storey not entered from below a deck is ground, and so is a balcony that touches one.
  const deckGroups = new Set<ROutdoor | undefined>();
  for (const [slab, group] of offGround ?? []) if (slab.surface === "deck") deckGroups.add(group);
  const probeWork = rooms.length + outdoors.length + 1;
  /** Per walled region a connector opens into: the surface the first one stands on, and that connector. */
  const courts = new Map<number, { surface?: string; via: string }>();
  let reading = "";

  /** What open air at `p` is, on this storey: a slab, a courtyard, the outside, or nothing to stand on. */
  const openAir = (p: Point): EgressEnd | EgressSkip => {
    chargeSteps(probeWork);
    const here = outdoors.filter((s) => pointInPolygon(p.x, p.y, outdoorRing(s)));
    // A balcony is off the ground unless the drawing joins it to it; so is a deck on a storey entered from below.
    const off = here.find((s) => offSlab(s) && (o.fromBelow || !deckGroups.has(offGround?.get(s))));
    if (off) {
      // Named and typed by the first slab of the group that touch.
      const id = groupOf.get(off.id) ?? off.id;
      const first = outdoors.find((s) => s.id === id) ?? off;
      return { to: "slab", id, surface: first.surface === "deck" ? "deck" : "balcony" };
    }
    if (o.fromBelow && !here.some((s) => groundWalkable(s.surface) && s.surface !== "planting"))
      return "no-ground-drawn";
    if (o.faces === null) return { to: "outside" };
    if (o.faces.solid(p)) return "enclosure-not-read";
    const face = o.faces.faceAt(p);
    if (face < 0) return { to: "outside" };
    if (!courts.has(face)) courts.set(face, { ...(here[0] ? { surface: here[0].id } : {}), via: reading });
    return { to: "courtyard", id: "", face };
  };
  /** Where the outside end of edge `e` leads: past either leaf of a pair is a way out. */
  const outside = (e: AccessEdge): EgressEnd | EgressSkip => {
    let first: EgressEnd | EgressSkip | undefined;
    for (const id of edgeIds(e)) {
      const c = ways.get(id);
      const p = c && outwardProbe(c, onRoom)?.p;
      // The outward side cannot be told: never taken for a way out.
      const end: EgressEnd | EgressSkip = p ? openAir(p) : "enclosure-not-read";
      if (typeof end !== "string" && end.to === "outside") return end;
      first ??= end;
    }
    return first ?? { to: "outside" };
  };

  // The trailing edges are the runs of the demolished walls, in `openRunsOf`'s order.
  const runs = openRunsOf(ir, o.tol);
  const firstRun = edges.length - runs.length;
  const runEnds = (k: number): [Point, Point] => {
    const { host, at, width } = runs[k]!;
    return [alongHost(host!, at, -width / 2), alongHost(host!, at, width / 2)];
  };
  const touch = (p: Point, q: Point): boolean => Math.hypot(p.x - q.x, p.y - q.y) <= RUN_TOUCH_MM;
  // Runs between the same two rooms that meet end to end are one opening, whichever wall each was.
  const runPair = runs.map((_, k) => [...(walked[firstRun + k]?.between ?? [])].sort().join("\u0000"));
  const runEnd = runs.map((_, k) => runEnds(k));
  const { find, join } = unions(runs.length);
  chargeSteps(runs.length * runs.length);
  for (let i = 0; i < runs.length; i++)
    for (let j = i + 1; j < runs.length; j++)
      if (runPair[i] === runPair[j] && runEnd[i]!.some((p) => runEnd[j]!.some((q) => touch(p, q)))) join(i, j);
  /** Per run, the name of the opening it is the first run of; undefined for a run joined to an earlier one. */
  const openingName: Array<string | undefined> = [];
  const perWall = new Map<string, number>();
  const seenGroup = new Set<number>();
  runs.forEach((r, k) => {
    const g = find(k);
    if (seenGroup.has(g)) return;
    seenGroup.add(g);
    const n = (perWall.get(r.id) ?? 0) + 1;
    perWall.set(r.id, n);
    openingName[k] = n > 1 ? `${r.id}#${n}` : r.id;
  });

  const out: EgressWalk = { links: [], skipped: [] };
  const read = (e: AccessEdge, i: number): EgressSkip | null => {
    const kind = e.kind;
    chargeSteps(1);
    if (e.ambiguous) return "ambiguous";
    if (e.onto !== undefined) return "onto-unwalkable-ground";
    let id = e.doorId;
    const run = i - firstRun;
    if (run >= 0 && runs[run]?.id === e.doorId) {
      const name = openingName[run];
      if (name === undefined) return null;
      id = name;
    }
    reading = e.doorId;
    const to: EgressEnd[] = [];
    const [n0, n1] = e.between;
    if ((n0 === EXTERIOR_NODE && n1 === "") || (n0 === "" && n1 === EXTERIOR_NODE)) {
      // No room on either face: a gate joins what its two faces stand in.
      const c = edgeConnector(e, ways);
      if (!c?.host) return "joins-nothing";
      const { plus, minus } = wallFaceProbes(c.host, c.at, Math.max(c.host.thickness, 1));
      for (const p of [plus, minus]) {
        const end = openAir(p);
        if (typeof end === "string") return end;
        to.push(end);
      }
    } else {
      for (const n of e.between) {
        if (roomIds.has(n)) to.push({ to: "room", id: n });
        else if (n === EXTERIOR_NODE) {
          const end = outside(e);
          if (typeof end === "string") return end;
          to.push(end);
        } else if (n === "" && e.between.some((m) => roomIds.has(m))) {
          // An inner wall's door with no room behind it: into a courtyard its walls close, or nowhere.
          const end = outside(e);
          if (typeof end === "string") return end;
          if (end.to !== "courtyard") return "joins-nothing";
          to.push(end);
        } else {
          // Rewired by the walk from the outside: a roof deck's node, or a door that leads nowhere.
          const slab = n.startsWith(`${EXTERIOR_NODE}#`) ? n.slice(EXTERIOR_NODE.length + 1) : "";
          if (slab === "" || slab.includes("#"))
            return n !== "" && edges[i]!.between.includes(EXTERIOR_NODE) ? "onto-roof" : "joins-nothing";
          to.push({
            to: "slab",
            id: slab,
            surface: outdoors.find((s) => s.id === slab)?.surface === "deck" ? "deck" : "balcony",
          });
        }
      }
    }
    const [a, b] = to as [EgressEnd, EgressEnd];
    const same =
      a.to === "courtyard" || b.to === "courtyard"
        ? a.to === "courtyard" && b.to === "courtyard" && a.face === b.face
        : a.to === b.to && (a.to === "outside" || a.id === (b as typeof a).id);
    if (same) return "joins-nothing";
    const c = kind === "door" ? ways.get(e.doorId) : undefined;
    out.links.push({
      id,
      kind,
      ...(c?.kind === "door" ? { doorKind: c.doorKind ?? "hinged" } : {}),
      a,
      b,
    });
    return null;
  };
  for (const [i, e] of walked.entries()) {
    const why = read(e, i);
    if (why !== null) out.skipped.push({ id: e.doorId, kind: e.kind, why });
  }
  // Name each courtyard: by the surface its first connector stands on where that names one courtyard only.
  const named = new Map<string, number>();
  for (const c of courts.values()) if (c.surface !== undefined) named.set(c.surface, (named.get(c.surface) ?? 0) + 1);
  for (const l of out.links)
    for (const end of [l.a, l.b]) {
      if (end.to !== "courtyard") continue;
      const c = courts.get(end.face)!;
      end.id = c.surface !== undefined && named.get(c.surface) === 1 ? c.surface : `@${c.via}`;
    }
  return out;
}

/** {@link accessDigraph} over {@link storeyWalkEdges}: the digraph a storey is walked on. */
export function storeyWalkDigraph(
  roomIds: readonly string[],
  edges: readonly AccessEdge[],
  ir: ResolvedPlan,
  fromOutside: boolean,
  notWayIn: IdSet = NO_IDS,
): Digraph<string, AccessEdge> {
  return accessDigraph(roomIds, storeyWalkEdges(edges, ir, fromOutside, notWayIn));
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
 * hillside entrance with no balcony in sight — keeps today's behaviour exactly, but for a deck on
 * the roof of a storey below ({@link buildingGround}). A storey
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
  const edgeOf = new Map(graph.edges.map((e) => [e.doorId, e]));
  return entrances.some((id) => {
    const d = edgeConnector(edgeOf.get(id) ?? { doorId: id }, byId);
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
  const graph = buildDoorAccessGraph(rooms, doors, tol, undefined, openings, openRunsOf(ir, tol), storeyGroundOf(ir));
  return levelIsGrounded(graph, rooms, doors, outdoors, onRoof);
}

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
 * Does a point lie on a storey's drawn footprint: on one of its rooms (the shape, never a box),
 * or inside its closed `exterior` wall rings read even-odd, so a ring inside another is a hole (a
 * courtyard)? Edges count as inside. A curved ring is not read: its centreline is no polygon of
 * its points.
 */
export function onFootprint(p: Point, ir: ResolvedPlan): boolean {
  for (const e of ir.elements) if (e.kind === "room" && pointInRoomBox(p, roomBox(e as RRoom))) return true;
  let inside = false;
  for (const w of ir.walls)
    if (w.category === "exterior" && hasClosingSegment(w) && !(w.arcs ?? []).some((a) => a !== undefined))
      if (pointInPolygon(p.x, p.y, w.points)) inside = !inside;
  return inside;
}

/** The storey's `outdoor` surfaces that hold `p`. */
const outdoorsAt = (ir: ResolvedPlan, p: Point): ROutdoor[] =>
  outdoorsOf(ir).filter((o) => pointInPolygon(p.x, p.y, outdoorRing(o)));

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
 * balcony, a terrace's paving, the ground of a hillside): {@link onRoof}. A deck that nothing drawn
 * joins to the ground ({@link roofDecks}) does not count: it stands on that storey's roof (RM9.532),
 * unless another door onto it opens over no footprint, or a stair, lift or escalator from a storey below
 * stops on it or against it in no room: then the whole deck is ground.
 *
 * Such a door may be a roof door or the front door of a storey whose lower neighbour reaches
 * further into a hill, and only the rest of the building tells them apart. So it stops being a way
 * in ONLY when its storey still has another arrival: a door from the ground that opens over no
 * footprint, or a shaft from a storey grounded by such a door that lands in one of its rooms ({@link notWayIn},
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
   *  every walk leaves them out as a start. */
  notWayIn(level: number): ReadonlyMap<string, number>;
  /** Those of them with no deck drawn outside: the ones `W_EXTERIOR_DOOR_ONTO_ROOF` names. */
  ontoBareRoof(level: number): ReadonlyMap<string, number>;
  /** The room reach `verticalReach` is handed, walked with {@link notWayIn} left out. */
  roomReach: StoreyRoomReach;
  /** The level whose footprint a connector at `c` on storey `level` would open over, or `null`
   *  (`suggestTopology` asks before it offers a door). */
  roofUnder(level: number, c: Pick<RDoor, "host" | "at" | "_foot">): number | null;
} {
  const index = new Map(levels.map((l, i) => [l.level, i]));
  /** Per storey, the decks a door from the ground opens onto too: ground, whatever is below ({@link onRoof}). */
  const groundDecks = new Map<number, ReadonlySet<string>>();
  const roofUnder = (level: number, c: Pick<RDoor, "host" | "at" | "_foot">): number | null => {
    const i = index.get(level);
    if (i === undefined || i === 0) return null;
    const ir = levels[i]!.ir;
    const p = pointOutside(
      c,
      ir.elements.filter((e): e is RRoom => e.kind === "room"),
    );
    if (p === null) return null;
    // A roof deck is no ground, whoever drew it (RM9.532); any other surface there is what it says.
    if (outdoorsAt(ir, p).some((o) => !outdoorSlabs(ir).decks.has(o.id) || groundDecks.get(level)?.has(o.id)))
      return null;
    return below(i, p);
  };
  /** The nearest storey under storey index `i` whose footprint holds `p`, or null. */
  const below = (i: number, p: Point): number | null => {
    for (let j = i - 1; j >= 0; j--) if (onFootprint(p, levels[j]!.ir)) return levels[j]!.level;
    return null;
  };
  const roofMemo = new Map<number, ReadonlyMap<string, number>>();
  /** `level:door` of each door of {@link onRoof} that opens onto a deck. */
  const decked = new Set<string>();
  let shafts: readonly VerticalConnection[] | undefined;
  /** The decks of storey index `i`, by slab, that a run from a storey below stops on or against, standing in no
   *  room there. All of them past {@link MAX_ROOF_DECK_STEPS}: each is ground, as {@link roofDecks} has it. */
  const shaftDecks = (i: number, deckList: readonly ROutdoor[], groupOf: ReadonlyMap<string, string>): Set<string> => {
    const { level, ir } = levels[i]!;
    shafts ??= verticalConnections(levels);
    /** The room a person coming up from below steps off in: a turning stair's own, where its ends part. */
    const lands = (s: VerticalStop): string | null => (s.steps_off?.below === undefined ? s.room : s.steps_off.below);
    const outside = new Set(
      shafts.flatMap((c) => (c.stops.some((s, k) => k > 0 && s.level === level && lands(s) === null) ? [c.id] : [])),
    );
    const found = new Set<string>();
    if (outside.size === 0) return found;
    const rings = deckList.map((o) => {
      const ring = outdoorRing(o);
      return { slab: groupOf.get(o.id)!, ring, box: polygonBounds(ring) };
    });
    let steps = 0;
    for (const v of verticalsOf(ir)) {
      if (!outside.delete(v.id)) continue; // the first run of an id is its stop
      for (const r of piecesOf(v))
        for (const { slab, ring, box } of rings) {
          const t = BALCONY_TOUCH_MM;
          const apart =
            r.x > box.x + box.w + t || box.x > r.x + r.w + t || r.y > box.y + box.h + t || box.y > r.y + r.h + t;
          steps += apart ? 1 : 1 + 4 * ring.length;
          if (steps > MAX_ROOF_DECK_STEPS) return new Set(rings.map((x) => x.slab));
          if (!apart && surfacesTouch(rectRing(r), ring)) found.add(slab);
        }
    }
    return found;
  };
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
        storeyGroundOf(ir),
      );
      const ids = new Map<string, number>();
      for (const e of graph.edges) {
        if (!e.exterior || ids.has(e.doorId)) continue;
        // A pair of leaves opens over a roof only where both do: past either other leaf is a way in.
        const roofs = edgeIds(e).map((id) => (ways.has(id) ? roofUnder(level, ways.get(id)!) : null));
        if (roofs.every((r) => r !== null)) ids.set(e.doorId, roofs[0]!);
      }
      // One deck is one place. Where a door onto it stands past the footprint below, the deck runs on to the
      // ground there (a terrace round a house on a slope); where a stair or lift from below comes up onto it, in
      // no room, people arrive on it. Every door onto it is then from the ground.
      const { slabs, groupOf, decks } = outdoorSlabs(ir);
      if (decks.size > 0) {
        const deckList = slabs.filter((o) => decks.has(o.id));
        const deckOf = (id: string): string | undefined => {
          const c = ways.get(id);
          const on = c && balconyOfDoor(c, rooms, deckList);
          return on && groupOf.get(on.id);
        };
        const onto = new Map<string, string[]>();
        const grounds = shaftDecks(i, deckList, groupOf);
        for (const e of graph.edges) {
          if (!e.exterior) continue;
          const on = edgeIds(e)
            .map(deckOf)
            .filter((d): d is string => d !== undefined);
          onto.set(e.doorId, on);
          for (const id of edgeIds(e)) {
            const deck = deckOf(id);
            const p = deck === undefined ? null : pointOutside(ways.get(id)!, rooms);
            if (p !== null && below(i, p) === null) grounds.add(deck!);
          }
        }
        for (const [door, on] of onto) {
          if (on.length === 0) continue;
          if (on.some((d) => grounds.has(d))) ids.delete(door);
          else if (ids.has(door)) decked.add(`${level}:${door}`);
        }
        groundDecks.set(level, new Set(deckList.filter((o) => grounds.has(groupOf.get(o.id)!)).map((o) => o.id)));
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
  // shaft from a storey `strict` grounds that lands in one of its rooms. Decided once, on first use.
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
    ).arrivalRooms;
    keep = new Set(
      flagged
        .filter((l) => !strict(l.level) && !reached.get(l.level)?.length && storeyGrounded(l.ir, tol))
        .map((l) => l.level),
    );
    return keep;
  };
  const notWayIn = (level: number): ReadonlyMap<string, number> => (kept().has(level) ? NO_ROOF : onRoof(level));
  return {
    grounded: (level) => strict(level) || kept().has(level),
    onRoof,
    notWayIn,
    ontoBareRoof: (level) => {
      const all = notWayIn(level);
      const bare = [...all].filter(([id]) => !decked.has(`${level}:${id}`));
      return bare.length === all.size ? all : new Map(bare);
    },
    roomReach: buildingRoomReach(levels, tol, notWayIn),
    roofUnder: (level, c) => {
      onRoof(level); // which of its decks are ground
      return roofUnder(level, c);
    },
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
  // Past the budget nothing says which rooms a demolished wall joined: none is called unreached.
  if (openRunsStop(ir, tol))
    return ({ exterior, rooms: seeds }) =>
      new Set(exterior === false && seeds.length === 0 ? [] : rooms.map((r) => r.id));
  const ways = [...doors, ...openings, ...openRunsOf(ir, tol)];
  const edges = pairLeaves(
    connectorEdges(roomRects, ways, tol, DEFAULT_CLEAR_ALLOWANCE_MM, "probe", storeyGroundOf(ir)),
    doors,
    balconyReader(rooms, outdoorsOf(ir)),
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
