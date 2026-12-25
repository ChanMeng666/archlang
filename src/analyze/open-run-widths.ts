/**
 * How wide a walk stays where it crosses the runs demolished walls leave open (`openRunsOf`,
 * `src/analyze.ts`; card RM9.543).
 *
 * The nav grid (`./nav-grid.ts`) measures clearance from furniture and stamps a doorway's width on
 * the cells its carve opens. A demolished wall is not on the grid at all, so nothing is carved where
 * it stood and the grid reads such a passage as open floor, however close the walls that stay are.
 * The access graph knows its width. So on a storey with such a run each reading is held to the
 * widest way the access graph has, which no walk can beat. A storey without one is never capped.
 */

import { accessDigraph, EXTERIOR_NODE } from "../analyze.js";
import type { AccessEdge, AccessGraph } from "../analyze.js";
import { bestPaths } from "../algebra/paths.js";
import { MAX_MIN } from "../algebra/semiring.js";

/** The widest way to a room by the access graph, and the open run that limits it, when one does. */
export interface RunCap {
  clearMm: number;
  /** The first run on the way at exactly that width, by its position among the storey's open runs. */
  run?: { edge: AccessEdge; index: number };
}

/** A reader of {@link RunCap}: from the walk's sources, or from room `from` when one is given. */
export type RunCaps = (roomId: string, from?: string) => RunCap | undefined;

/**
 * {@link RunCaps} over `access`, or `null` when it has no open run. `connectors` are the storey's
 * doors and openings: every other edge is a run, in `openRunsOf`'s order. Edges named in `without`
 * are left out of the way.
 */
export function openRunCaps(
  access: AccessGraph,
  connectors: readonly { id: string }[],
  without: ReadonlySet<string> = new Set(),
): RunCaps | null {
  const known = new Set(connectors.map((c) => c.id));
  const runs = new Map(access.edges.filter((e) => !known.has(e.doorId)).map((e, i) => [e, i]));
  if (runs.size === 0) return null;
  const ids = access.rooms.map((r) => r.id);
  const g = accessDigraph(
    ids,
    access.edges.filter((e) => !without.has(e.doorId)),
  );
  // A storey a shaft reaches has no source in the graph but its arrival rooms, at the run's width.
  const sources: [string, number][] = access.hasEntrance
    ? [[EXTERIOR_NODE, Infinity]]
    : access.rooms.flatMap((r) =>
        r.depthFromEntrance === 1 ? [[r.id, r.bottleneckClearWidth ?? Infinity] as [string, number]] : [],
      );
  const search = (from: string | undefined) => ({
    ...bestPaths(g, {
      s: MAX_MIN,
      weight: (e: AccessEdge) => e.estimatedClearWidth,
      sources: from === undefined ? sources : [[from, Infinity]],
      rank: () => 0,
    }),
    limits: new Map<string, RunCap["run"]>(),
  });
  type Search = ReturnType<typeof search>;
  /** The nearest run back along the way to `roomId` at exactly its width; each room's step is read once. */
  const limitOf = ({ value, parent, limits }: Search, roomId: string): RunCap["run"] => {
    const passed: string[] = [];
    let run: RunCap["run"];
    for (let at = roomId; ; ) {
      if (limits.has(at)) {
        run = limits.get(at);
        break;
      }
      passed.push(at);
      const up = parent.get(at);
      if (up === undefined) break;
      let widest: AccessEdge | undefined;
      for (const { to, w } of g.out(up))
        if (to === at && (!widest || w.estimatedClearWidth > widest.estimatedClearWidth)) widest = w;
      const index = widest && runs.get(widest);
      if (widest && index !== undefined && widest.estimatedClearWidth === value.get(at)) {
        run = { edge: widest, index };
        break;
      }
      // Narrower here than at the room before: what holds this room is this step, and it is no run.
      if (value.get(up) !== value.get(at)) break;
      at = up;
    }
    for (const id of passed) limits.set(id, run);
    return run;
  };
  const searched = new Map<string | undefined, Search>();
  return (roomId, from) => {
    let paths = searched.get(from);
    if (!paths) {
      paths = search(from);
      searched.set(from, paths);
    }
    const clearMm = paths.value.get(roomId);
    if (clearMm === undefined) return undefined;
    const run = limitOf(paths, roomId);
    return run ? { clearMm, run } : { clearMm };
  };
}
