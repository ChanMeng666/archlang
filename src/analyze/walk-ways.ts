/**
 * The ways in a walk is judged from, for the lint rules that walk a storey.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */
import type { AccessGraph, MainEntranceFact } from "../analyze.js";
import { type EntranceInputs, entranceWays } from "./arrival-ways.js";
import { mainEntranceOf, depthFromDoor } from "./entrance.js";

/**
 * The ways in a walk is judged from (this module's header): the main entrance and every other
 * entrance whose room the main entrance does not reach without going outside, but never a door over the roof of a
 * storey below ({@link EntranceInputs.notWayIn}). `null` — every
 * way in — when no main entrance is named.
 */
export function walkWays(
  graph: AccessGraph,
  inp: EntranceInputs,
  fact: MainEntranceFact | null = mainEntranceOf(graph, inp),
): ReadonlySet<string> | null {
  if (fact === null || fact.door === null) return null;
  const depth = depthFromDoor(graph, fact.door);
  const garage = new Set(inp.doors.filter((d) => d.doorKind === "garage").map((d) => d.id));
  const keep = new Set<string>();
  for (const w of entranceWays(graph, inp))
    if (!inp.notWayIn?.has(w.doorId) && (w.doorId === fact.door || garage.has(w.doorId) || !depth.has(w.room)))
      keep.add(w.doorId);
  return keep;
}
