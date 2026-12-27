/** Interior-door adjacency shared by describe(), planToJson() and checkGraph(). */
import { DEFAULT_TOL, EXTERIOR_NODE, type AccessGraph } from "../analyze.js";
import { buildDoorAccessGraph } from "../analyze/access-graph.js";
import type { RDoor, ROpening, RRoom } from "../ir.js";

/**
 * The interior-door adjacency dict (`input_graph`): every room id → the ids of
 * rooms it shares a door / cased opening with (exterior entrances excluded). Keys
 * are in room source order; each neighbour list is sorted by room source order, so
 * the result is deterministic. Shared by `planToJson`, `checkGraph`, and
 * `describe()`. A caller already holding the plan's access graph passes it as `access`.
 */
export function buildInputGraph(
  rooms: RRoom[],
  doors: RDoor[],
  openings: ROpening[],
  tol: number = DEFAULT_TOL,
  access: AccessGraph = buildDoorAccessGraph(rooms, doors, tol, undefined, openings),
): Record<string, string[]> {
  const order = rooms.map((r) => r.id);
  const rank = new Map<string, number>(order.map((id, i) => [id, i]));
  const adj = new Map<string, Set<string>>(order.map((id) => [id, new Set<string>()]));
  for (const e of access.edges) {
    if (e.ambiguous) continue;
    const [a, b] = e.between;
    if (a === EXTERIOR_NODE || b === EXTERIOR_NODE || a === "" || b === "") continue;
    if (!adj.has(a) || !adj.has(b)) continue;
    adj.get(a)!.add(b);
    adj.get(b)!.add(a);
  }
  // Define own data properties even for a room named `__proto__`.
  return Object.fromEntries(
    order.map((id) => [id, [...adj.get(id)!].sort((x, y) => (rank.get(x) ?? 0) - (rank.get(y) ?? 0))]),
  );
}
