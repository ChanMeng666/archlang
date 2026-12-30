/**
 * How a storey is walked and which storeys stand on the ground: balconies and roof decks as places of
 * their own, the edges a walk may take, and the building's grounded storeys. `describe()` and lint read it and no
 * drawing does, so it stays out of `analyze.ts`, which every compile loads whole (`test/compile-path-off.test.ts`).
 * The step meter prepays the opening index and the room and slab reads of each cased opening.
 * Each pass also keeps its own MAX_EVAL_STEPS allowance when there is no outer meter.
 * Transfer searches charge room nodes and connector directions to the step meter before each walk.
 */
import type { ResolvedPlan, RDoor, RRoom, ROutdoor, ROpening } from "../ir.js";
import { chargeSteps, MAX_EVAL_STEPS } from "../expr.js";
import type { StepStop } from "../lint/plan-steps.js";
import { openRunsRead } from "./demolished-runs.js";
import { EXTERIOR_NODE, DEFAULT_CLEAR_ALLOWANCE_MM } from "./connectors.js";
import type { Point } from "../ast.js";
import {
  polygonsOverlap,
  polygonBounds,
  rectRing,
  pointInPolygon,
  RING_READS_PER_STEP,
  VERTEX_EPS,
} from "../geometry/polygon.js";
import { ringsAdjacent } from "../geometry/rings-adjacent.js";
import { groundWalkable, outdoorRing } from "../elements/outdoor.js";
import { pairLeaves } from "./door-pairs.js";
import { edgeIds } from "./edge-ids.js";
import { edgeConnector } from "./door-pair-spans.js";
import type { Digraph } from "../algebra/paths.js";
import { storeyGroundOf } from "./ground-walk.js";
import { pointInRoomBox, roomBox, type RoomBox } from "./rooms.js";
import { hasClosingSegment } from "../geometry.js";
import { verticalsOf, piecesOf } from "../vertical.js";
import {
  type StoreyRoomReach,
  type VerticalConnection,
  verticalConnections,
  type VerticalStop,
  verticalReach,
  type StoreySeeds,
} from "../vertical-links.js";
import type { AccessEdge, AccessGraph } from "../analyze.js";
import {
  balconyOfDoor,
  outdoorsOf,
  accessDigraph,
  buildDoorAccessGraph,
  openRunsOf,
  pointOutside,
  connectorEdges,
  balconyReader,
} from "./access-graph.js";
import { reachFrom } from "./reach-from.js";

/** Which count stopped {@link openRunsOf} on this storey, or `undefined`: what no run joins there is then
 *  unknown, so no caller may say that a room is cut off. */
export const openRunsStop = (ir: ResolvedPlan, tol: number): StepStop | undefined => openRunsRead(ir, tol).stop;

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
export function unions(n: number): { find(i: number): number; join(i: number, j: number): void } {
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
export function roofDecks(ir: ResolvedPlan, withoutDeck = false): Map<ROutdoor, ROutdoor> | null {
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
export function outdoorSlabs(ir: ResolvedPlan): OutdoorSlabs {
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

/** Read an opening by the same outward point and closed ring as a door. Pay for both
 * room probes and the slab boxes before the scan, then only for rings the point can touch.
 * A null result means the allowance ran out. It proves neither ground nor a shared slab. */
export function slabReader(rooms: readonly RRoom[], slabs: readonly ROutdoor[], left = MAX_EVAL_STEPS) {
  const pay = (reads: number): boolean => {
    const steps = Math.ceil(reads / RING_READS_PER_STEP);
    if (steps > left) return false;
    chargeSteps(steps);
    left -= steps;
    return true;
  };
  let probeReads: number | undefined;
  return (c: RDoor | ROpening): ROutdoor | undefined | null => {
    if (c.kind === "door") return balconyOfDoor(c, rooms, slabs);
    if (slabs.length === 0) return undefined;
    if (probeReads === undefined) {
      if (!pay(rooms.length)) return null;
      probeReads = slabs.length + 2 * rooms.reduce((n, r) => n + (r.poly ? 2 * r.poly.length : 1), 0);
    }
    if (!pay(probeReads)) return null;
    const p = pointOutside(c, rooms);
    if (!p) return undefined;
    for (const slab of slabs) {
      const { at, size } = slab;
      if (
        p.x < at.x - VERTEX_EPS ||
        p.x > at.x + size.w + VERTEX_EPS ||
        p.y < at.y - VERTEX_EPS ||
        p.y > at.y + size.h + VERTEX_EPS
      )
        continue;
      if (!pay(2 * (slab.poly?.length ?? 4))) return null;
      if (pointInPolygon(p.x, p.y, outdoorRing(slab))) return slab;
    }
    return undefined;
  };
}

/** A door or cased opening off the ground joins its balcony or roof deck ({@link outdoorSlabs}),
 *  or a node of its own when there is no slab. */
function slabNodes(ir: ResolvedPlan): (e: AccessEdge) => string {
  const { slabs, groupOf } = outdoorSlabs(ir);
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const ways = new Map<string, RDoor | ROpening>(
    ir.elements.filter((e): e is RDoor | ROpening => e.kind === "door" || e.kind === "opening").map((c) => [c.id, c]),
  );
  const read = slabReader(rooms, slabs);
  return (e) => {
    const c = edgeConnector(e, ways);
    const on = c && read(c);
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
 * An entrance door or cased opening whose {@link doorFacesBalcony} probe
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
  openings: readonly ROpening[] = [],
): boolean {
  if (!graph.hasEntrance) return false;
  const entrances = onRoof.size === 0 ? graph.entrances : graph.entrances.filter((id) => !onRoof.has(id));
  if (entrances.length === 0) return false;
  const balconies = outdoors.filter((o) => o.surface === "balcony");
  if (balconies.length === 0) return true;
  chargeSteps(openings.length);
  const byId = new Map<string, RDoor | ROpening>(doors.map((d) => [d.id, d]));
  for (const opening of openings) byId.set(opening.id, opening);
  const edgeOf = new Map(graph.edges.map((e) => [e.doorId, e]));
  const read = slabReader(rooms, balconies);
  return entrances.some((id) => {
    const d = edgeConnector(edgeOf.get(id) ?? { doorId: id }, byId);
    return !d || read(d) === undefined;
  });
}

/** The ids {@link levelIsGrounded} discounts: a set, or a map keyed by them. */
export type IdSet = Pick<ReadonlySet<string>, "has" | "size">;

export const NO_IDS: IdSet = new Set<string>();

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
  return levelIsGrounded(graph, rooms, doors, outdoors, onRoof, openings);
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
    return ({ exterior, rooms: seeds, avoid }) => {
      if (avoid !== undefined) chargeSteps(rooms.length);
      return new Set(exterior === false && seeds.length === 0 ? [] : rooms.map((r) => r.id));
    };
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
    // Transfer searches pay for each node and both directions of each connector before the walk.
    if (seeds.avoid !== undefined) chargeSteps(ids.length + 2 * edges.length);
    if (seeds.exterior !== false) return reachFrom(g, { exterior: seeds.exterior, extraSources: seeds.rooms });
    through ??= storeyWalkDigraph(ids, edges, ir, false);
    return reachFrom(through, {
      exterior: false,
      extraSources: seeds.rooms,
      avoid: (id) => seeds.avoid?.has(id) ?? false,
    });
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
