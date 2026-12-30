/**
 * The door access graph of a storey: which rooms its doors, cased openings and open stretches of demolished
 * wall join, how wide, and which of them lead outdoors. Read by `describe()`, lint, the walks and the caption of an
 * accessible drawing. Apart from `../analyze.ts` (card RM9.510) because the playground's compiler chunk takes
 * whole files and no other compile reads it, nor the ground walk and the demolished runs under it
 * (`test/compile-path-off.test.ts`).
 */
import type { ResolvedPlan, RDoor, ROpening, ROutdoor, RRoom } from "../ir.js";
import type { OutdoorKind, Point } from "../ast.js";
import { groundWalkable, outdoorRing } from "../elements/outdoor.js";
import { pointInPolygon } from "../geometry/polygon.js";
import { bestPaths, type Digraph } from "../algebra/paths.js";
import { MAX_MIN, MIN_PLUS } from "../algebra/semiring.js";
import { openRunsRead } from "./demolished-runs.js";
import { NO_GROUND, type StoreyGround } from "./ground-walk.js";
import { pointInRoomBox, roomBox, type RoomBox } from "./rooms.js";
import {
  type AccessConnector,
  type AmbiguityPolicy,
  connectorConnection,
  DEFAULT_CLEAR_ALLOWANCE_MM,
  EXTERIOR_NODE,
  JAMB_PROBE_INSET_MM,
  outwardProbe,
} from "./connectors.js";
import { roomsByConnector } from "./room-index.js";
import { pairLeaves } from "./door-pairs.js";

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
  /** Room ids or the outside, always first when present. Internally the latter is EXTERIOR_NODE.
   *  On a reported edge only `exterior: true` marks the first "exterior" as the outside. */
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
  /** The wall faces could not resolve a junction, including a gap between
   *  two rooms on one side. A thick wall may have just one known endpoint.
   *  The edge is reported but excluded from reachability, bottleneck and circulation. */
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
   *  the storey draws (RM1.3e, `src/analyze/ground-walk.ts`), or, where it draws none, when the storey's own
   *  walls close it in on every side (RM9.613, `src/analyze/walled-courts.ts`): the edge is no way in, its
   *  outside end `""`. The id of the ground's first surface, and where a fence cuts one surface into several
   *  closed grounds, `#1`, `#2` … after it; `@<connector>`, the first that opens onto it, for a walled court no
   *  surface of its own names. The connectors that give one value join over that ground, so a room is still
   *  walked to across it. Absent otherwise. */
  closedGround?: string;
  /** The stair landing the door stands on ({@link RDoor.on}): part of the stair lies between it and the
   *  room, the one the stair climbs from, so it is no step-free way in. `estimatedClearWidth` is then no
   *  more than the flight's. Absent otherwise. */
  on?: { stair: string; landing: number };
  /**
   * The floor change this passage crosses, present only when the two rooms stand at
   * different floors. `kind` is `steps` when the passage writes them, else `threshold`.
   * Reachability is unchanged: a step is still a way through.
   */
  transition?: {
    kind: "steps" | "threshold";
    floors: [number, number];
    difference: number;
    risers?: number;
    going?: number;
  };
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
  /** The street/path check ran out of work. Doors onto walkable ground still count as ways in,
   *  even where barriers might shut that ground off. Water is still checked. */
  closed_ground_omitted?: "budget";
  /** With no street or path drawn, the wall or floor work limit left courtyard access
   *  uncertain. A door onto a courtyard can still count as an entrance. */
  walled_courts_omitted?: "budget";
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
  onUncertain?: () => void,
): AccessEdge[] {
  const near = roomsByConnector(roomRects, tol);
  return connectors.map((c) => {
    const { between, ambiguous, straddles } = connectorConnection(c, near(c), tol, policy);
    const out = between.includes(EXTERIOR_NODE);
    const onto = out ? unwalkableGroundAt(c, roomRects, ground.outdoors) : undefined;
    const closed = out && !ambiguous && !onto ? closedGroundAt(c, roomRects, ground, onUncertain) : undefined;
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
      ...(c.passage
        ? {
            transition: {
              kind: c.passage.kind,
              floors: floorsOf(ends, c.passage),
              difference: c.passage.rise,
              ...(c.passage.risers !== undefined ? { risers: c.passage.risers } : {}),
              ...(c.passage.going !== undefined ? { going: c.passage.going } : {}),
            },
          }
        : {}),
    };
  });
}

/** Floor offsets of an edge's two ends, in `between` order. */
function floorsOf(ends: readonly string[], passage: NonNullable<AccessConnector["passage"]>): [number, number] {
  const of = (id: string): number =>
    id === passage.lower ? passage.offsets[0] : id === passage.higher ? passage.offsets[1] : 0;
  return [of(ends[0] ?? ""), of(ends[1] ?? "")];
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
  onUncertain?: () => void,
): string | undefined {
  if (!c.host || !ground.mayClose(!!onUncertain)) return undefined;
  const p = outwardProbe(c, (q) => {
    for (const box of roomRects.values()) if (pointInRoomBox(q, box)) return true;
    return false;
  })?.p;
  return p && ground.closedAt(p, onUncertain);
}

/** The node a closed ground stands for in a graph ({@link accessDigraph}); no room's id holds a `#`. */
export const CLOSED_NODE = `${EXTERIOR_NODE}#ground#`;

/** The `outdoor` surfaces of one resolved storey. */
export const outdoorsOf = (ir: ResolvedPlan): ROutdoor[] =>
  ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor");

/** The door, opening and access lists all report the same spelling, including a lone outside end. */
export function reportedSpaces(between: [string, string]): [string, string];
export function reportedSpaces(between: string[]): string[];
export function reportedSpaces(between: string[]): string[] {
  if (between[0] !== EXTERIOR_NODE) return between;
  return between.length === 1 ? ["exterior"] : ["exterior", between[1]!];
}

/** Read either an internal edge or describe().access. A walk may already have substituted a slab
 *  or a private door node for the outside. Never translate a room, even on ["exterior", "exterior"]. */
export function edgeNodes(e: AccessEdge): [string, string] {
  return e.exterior && e.between[0] === "exterior" ? [EXTERIOR_NODE, e.between[1]] : e.between;
}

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
      e.closedGround === undefined ? edgeNodes(e) : e.between.map((n) => n || `${CLOSED_NODE}${e.closedGround}`);
    if (e.ambiguous || !a || !b) continue;
    link(a, b, e);
    link(b, a, e);
  }
  return { nodes: [EXTERIOR_NODE, ...roomIds], out: (n) => adj.get(n) ?? [] };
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
  // The ground is memoised and shared with other readers. Only this graph's probes count.
  let uncertain = false;
  const edges = pairLeaves(
    connectorEdges(roomRects, [...doors, ...openings, ...openRuns], tol, clearAllowanceMm, "probe", ground, () => {
      uncertain = true;
    }),
    doors,
    balconyReader(rooms, ground.outdoors),
  );
  const graph = accessGraphOf(
    rooms.map((r) => r.id),
    edges,
  );
  // Reading the edges above triggers the lazy ground check only for doors that need it.
  const omitted = ground.closedGroundOmitted;
  if (omitted) graph.closed_ground_omitted = omitted;
  if (uncertain) graph.walled_courts_omitted = "budget";
  return graph;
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
 * another door is reached, as `reachFrom` (`./reach-from.ts`)'s `exterior: false` reads it. `edges` and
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
    const [a, b] = edgeNodes(e);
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
