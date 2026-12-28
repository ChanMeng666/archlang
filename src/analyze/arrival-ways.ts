/**
 * The ways a person arrives on a storey by, and the access graph walked from them (backlog U.1).
 * Apart from `entrance.ts` (card RM9.500), which names the main entrance: the circulation overlay,
 * which every compile loads, walks from these and never asks which door is the front door.
 */

import { type AccessEdge, type AccessGraph, EXTERIOR_NODE, type RoomBox } from "../analyze.js";
import { accessDigraph, accessGraphOf, edgeNodes } from "./access-graph.js";
import { isOutsideNode } from "./outside-node.js";
import { reachFrom } from "./reach-from.js";
import { doorFacesBalcony } from "./storey-walk.js";
import { edgeConnector } from "./door-pair-spans.js";
import type { RDoor, ROpening, ROutdoor, RRoom, ResolvedPlan } from "../ir.js";

/** What this module reads off one storey. */
export interface EntranceInputs {
  rooms: readonly RRoom[];
  doors: readonly RDoor[];
  openings: readonly ROpening[];
  outdoors: readonly ROutdoor[];
  roomRects: ReadonlyMap<string, RoomBox>;
  site: ResolvedPlan["site"];
  north: ResolvedPlan["north"];
  /** A shaft arrives on this storey from a storey below (`levelsEnteredFromBelow`): it names
   *  no main entrance (basis `upper-storey`), and its walk keeps every way in. */
  upperStorey?: boolean;
  /** The doors over the roof of a storey below that are no way in (`buildingGround().notWayIn`). */
  notWayIn?: Pick<ReadonlySet<string>, "has" | "size">;
}

/** The {@link EntranceInputs} of a resolved storey. */
export function entranceInputs(
  ir: ResolvedPlan,
  roomRects: ReadonlyMap<string, RoomBox>,
  upperStorey = false,
  notWayIn?: EntranceInputs["notWayIn"],
): EntranceInputs {
  return {
    rooms: ir.elements.filter((e): e is RRoom => e.kind === "room"),
    doors: ir.elements.filter((e): e is RDoor => e.kind === "door"),
    openings: ir.elements.filter((e): e is ROpening => e.kind === "opening"),
    outdoors: ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor"),
    roomRects,
    site: ir.site,
    north: ir.north,
    ...(upperStorey ? { upperStorey } : {}),
    ...(notWayIn && notWayIn.size > 0 ? { notWayIn } : {}),
  };
}

/** One way in from outside: an entrance edge of the access graph. */
export interface EntranceWay {
  doorId: string;
  /** Both leaves of a pair of doors (`AccessEdge.leaves`), when the way in is one. */
  leaves?: [string, string];
  /** The room it opens into. */
  room: string;
  kind: AccessEdge["kind"];
  /** It opens onto an `outdoor balcony`, not the ground ({@link doorFacesBalcony}). */
  balcony: boolean;
}

/** Every entrance edge of `graph`, in edge order, with the room it opens into. */
export function entranceWays(graph: AccessGraph, inp: EntranceInputs): EntranceWay[] {
  const balconies = inp.outdoors.filter((o) => o.surface === "balcony");
  const connectors = new Map<string, RDoor | ROpening>([...inp.doors, ...inp.openings].map((c) => [c.id, c]));
  const ids = new Set(graph.entrances);
  const out: EntranceWay[] = [];
  for (const e of graph.edges) {
    if (!ids.has(e.doorId)) continue;
    const room = edgeNodes(e)[0] === EXTERIOR_NODE ? e.between[1] : e.between[0];
    const c = edgeConnector(e, connectors);
    out.push({
      doorId: e.doorId,
      ...(e.leaves ? { leaves: e.leaves } : {}),
      room,
      kind: e.kind,
      balcony: c ? doorFacesBalcony(c, inp.rooms, balconies) : false,
    });
  }
  return out;
}

/**
 * The ways a person ARRIVES by on a storey with a door from the ground (backlog U.1): every
 * entrance, except a door onto an `outdoor balcony` ({@link doorFacesBalcony}) whose room a door
 * from the ground reaches without going outside. A balcony is a slab off a room, not the ground:
 * nobody arrives in the living room from it, so the walk to the living room starts at the front
 * door. A balcony door into a room nothing else reaches is kept, so every room the doors reach is
 * still reached from the ways kept (the same construction as {@link walkWays}), and
 * `W_ROOM_UNREACHABLE` cannot move. A door over the roof of a storey below that is no way in
 * ({@link EntranceInputs.notWayIn}, RM9.532) is dropped whatever its room: a room only it reaches is
 * walked from nowhere, as `W_ROOM_UNREACHABLE` reads it. `null` (every way in) when no door is dropped, and on
 * a storey with no door from the ground at all: its balcony doors are all it has, or a shaft
 * arrives on it and the walk starts there (PS0.3, `computeCirculation`).
 *
 * It decides where the circulation walk starts (`describe().circulation`, the nearest-entrance
 * model of the circulation rules, the circulation overlay, `repair`) and where
 * `describe().access` counts each room's depth and bottleneck from. It never removes a door from
 * `access.entrances` or `access.edges`: those stay the storey's doors to the outside.
 */
export function arrivalWays(graph: AccessGraph, inp: EntranceInputs): ReadonlySet<string> | null {
  const ways = entranceWays(graph, inp);
  const roof = (w: EntranceWay): boolean => inp.notWayIn?.has(w.doorId) ?? false;
  if (!ways.some((w) => w.balcony || roof(w))) return null;
  const ground = ways.filter((w) => !w.balcony && !roof(w));
  if (ground.length === 0) return null;
  // The rooms the doors from the ground reach without going outside.
  const inside = reachFrom(
    accessDigraph(
      graph.rooms.map((r) => r.id),
      graph.edges,
    ),
    { exterior: false, extraSources: ground.map((w) => w.room), avoid: isOutsideNode },
  );
  const keep = new Set<string>();
  for (const w of ways) if (!roof(w) && (!w.balcony || !inside.has(w.room))) keep.add(w.doorId);
  return keep.size === new Set(ways.map((w) => w.doorId)).size ? null : keep;
}

/** {@link walkAccessGraph} over {@link arrivalWays}: `graph` itself when no way is dropped. */
export function arrivalAccess(graph: AccessGraph, inp: EntranceInputs): AccessGraph {
  return walkAccessGraph(graph, arrivalWays(graph, inp));
}

/**
 * `graph` with only the entrance edges `keep` names: the access graph a walk is judged on.
 * Every other edge stays, so the rooms it reaches are `graph`'s whenever `keep` is
 * {@link walkWays}' answer. `graph` itself when `keep` is `null`.
 */
export function walkAccessGraph(graph: AccessGraph, keep: ReadonlySet<string> | null): AccessGraph {
  if (keep === null) return graph;
  const entrances = new Set(graph.entrances);
  return accessGraphOf(
    graph.rooms.map((r) => r.id),
    graph.edges.filter((e) => !entrances.has(e.doorId) || keep.has(e.doorId)),
  );
}
