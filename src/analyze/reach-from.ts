/**
 * Which rooms a walk reaches over the access graph.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no drawing reads this.
 */
import { bestPaths, type Digraph } from "../algebra/paths.js";
import { BOOLEAN } from "../algebra/semiring-boolean.js";
import { EXTERIOR_NODE } from "./connectors.js";

/**
 * The spaces reachable from {@link EXTERIOR_NODE} and from `extraSources` (rooms a
 * shaft delivers you into), never entering a node `avoid` names. An avoided extra
 * source is not a source; the exterior is one unless `exterior: false` (a storey with no
 * way in of its own — the exterior node stays walkable THROUGH, it is only not a start).
 *
 * Walking through it: {@link EXTERIOR_NODE} is ONE node for every exterior connector of
 * `g`. On an ungrounded storey those are the doors `levelIsGrounded` discounted (they
 * open onto an `outdoor balcony`), so a caller walking such a storey hands this a graph built
 * on `storeyWalkEdges`' edges, one node per balcony (RM1.3b): every caller in the core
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
