/**
 * How wide a walk stays where it crosses the runs demolished walls leave open (`openRunsOf`,
 * `src/analyze.ts`; card RM9.543): the one rule the facts, the key routes, the lint re-measures and the
 * circulation overlay all read ({@link runHold}).
 *
 * The nav grid (`./nav-grid.ts`) measures clearance from furniture and stamps a doorway's width on
 * the cells its carve opens. A demolished wall is not on the grid at all, so nothing is carved where
 * it stood and the grid reads such a passage as open floor, however close the walls that stay are.
 * The access graph knows its width. So a reading whose widest way by the access graph is held by a run
 * is held to that run.
 *
 * Not in the access graph: a gap with neither a wall nor an opening drawn in it. Two rooms that touch
 * along such a gap are not joined there, as they never were, and no run stands for it. A walk can use it
 * all the same, so it must not lower a room's width: before a reading is held, the grid is searched once
 * more with each run's width on the cells where it stands, and a way around the runs that is wider is the
 * reading. A storey without a run is never held and searches nothing.
 *
 * Charges nothing to the step meter: the second search is one more over a grid already built, whose
 * cells are bounded (`nav-grid.ts`).
 */

import type { Point } from "../ast.js";
import { accessDigraph, EXTERIOR_NODE } from "../analyze.js";
import type { AccessConnector, AccessEdge, AccessGraph } from "../analyze.js";
import { bestPaths } from "../algebra/paths.js";
import { MAX_MIN } from "../algebra/semiring.js";
import type { Arc } from "../geometry/arc.js";
import { polarPoint } from "../geometry/arc.js";
import type { RWall } from "../ir.js";
import { type NavExtent, type NavGrid, rasteriseWallSegments, widestBottleneck } from "./nav-grid.js";

/** The widest way to a room by the access graph, and the open run that limits it, when one does. */
export interface RunCap {
  clearMm: number;
  /** The first run on the way at exactly that width, by its position among the storey's open runs. */
  run?: { edge: AccessEdge; index: number };
}

/** A reader of the access graph's widest ways: from the walk's sources, or from room `from` when given. */
export interface RunCaps {
  of(roomId: string, from?: string): RunCap | undefined;
  /** Every edge narrower than `min` on that way to `roomId`, the nearest first, and which are runs. */
  narrow(roomId: string, min: number, from?: string): { edge: AccessEdge; index?: number }[];
}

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
  /** The edge the way takes from `up` to the next room, the widest between the two. */
  const step = (up: string, at: string): AccessEdge | undefined => {
    let widest: AccessEdge | undefined;
    for (const { to, w } of g.out(up))
      if (to === at && (!widest || w.estimatedClearWidth > widest.estimatedClearWidth)) widest = w;
    return widest;
  };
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
      const widest = step(up, at);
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
  const pathsFrom = (from: string | undefined): Search => {
    let paths = searched.get(from);
    if (!paths) {
      paths = search(from);
      searched.set(from, paths);
    }
    return paths;
  };
  return {
    of(roomId, from) {
      const paths = pathsFrom(from);
      const clearMm = paths.value.get(roomId);
      if (clearMm === undefined) return undefined;
      const run = limitOf(paths, roomId);
      return run ? { clearMm, run } : { clearMm };
    },
    narrow(roomId, min, from) {
      const { parent } = pathsFrom(from);
      const out: { edge: AccessEdge; index?: number }[] = [];
      for (let at = roomId; ; ) {
        const up = parent.get(at);
        if (up === undefined) return out;
        const edge = step(up, at);
        if (edge && Math.round(edge.estimatedClearWidth) < min) {
          const index = runs.get(edge);
          out.push(index === undefined ? { edge } : { edge, index });
        }
        at = up;
      }
    },
  };
}

/** A reading after {@link runHold}: held by run number `run`, or the widest way around the runs, whose
 *  narrowest cell is `pinch`, or as it was. */
export interface HeldWidth {
  clearMm: number;
  run?: number;
  pinch?: number;
}

/** Where a search of the grid starts, as {@link widestBottleneck} takes it. */
export interface WalkStart {
  cells: readonly number[];
  seed: number | readonly number[];
  /** The room it starts in, for a key route. */
  from?: string;
}

/**
 * The one capping rule (this module's header) over a built grid. `readMm` is the grid's own reading of
 * room `index` (`id`) from `start`; `runs` are the storey's open runs in `openRunsOf`'s order and `origin`
 * is where the grid's frame stands in the plan.
 */
export function runHold(
  caps: RunCaps | null,
  g: NavGrid,
  roomCells: readonly (readonly number[])[],
  runs: readonly Pick<AccessConnector, "at" | "width" | "host">[],
  origin: Point,
): (index: number, id: string, readMm: number, start: WalkStart) => HeldWidth {
  if (!caps) return (_index, _id, clearMm) => ({ clearMm });
  let stamped: NavGrid | undefined;
  const searched = new Map<string | undefined, { best: Float64Array; pinch: Int32Array }>();
  return (index, id, readMm, start) => {
    const cap = caps.of(id, start.from);
    if (!cap?.run || cap.clearMm >= readMm) return { clearMm: readMm };
    let around = searched.get(start.from);
    if (!around) {
      stamped ??= stampRuns(g, runs, origin);
      const pinch = new Int32Array(g.nx * g.ny).fill(-1);
      around = { best: widestBottleneck(stamped, start.cells, start.seed, pinch), pinch };
      searched.set(start.from, around);
    }
    let cell = -1;
    for (const k of roomCells[index]!) if (cell < 0 || around.best[k]! > around.best[cell]!) cell = k;
    const wide = cell < 0 ? Number.NEGATIVE_INFINITY : around.best[cell]!;
    if (wide <= cap.clearMm) return { clearMm: cap.clearMm, run: cap.run.index };
    return { clearMm: wide, pinch: around.pinch[cell]! };
  };
}

/** The grid with each run's width on the cells of its way through: one thickness either side of where the
 *  wall stood, and a cell past each end, so that no walk slips between a run and the wall it ends at. */
function stampRuns(g: NavGrid, runs: Parameters<typeof runHold>[3], origin: Point): NavGrid {
  const clearMm = g.clearMm.slice();
  for (const { at, width, host } of runs) {
    if (!host) continue;
    const c = { x: at.x - origin.x, y: at.y - origin.y };
    const half = width / 2 + g.cell;
    let ends: [Point, Point];
    let arc: Arc | undefined;
    if (host.arc) {
      const { r, sweep } = host.arc;
      const center = { x: host.arc.center.x - origin.x, y: host.arc.center.y - origin.y };
      const mid = Math.atan2(c.y - center.y, c.x - center.x);
      const turn = Math.min(half / r, Math.PI * 0.99) * (sweep >= 0 ? 1 : -1);
      ends = [polarPoint(center, mid - turn, r), polarPoint(center, mid + turn, r)];
      arc = { center, r, a: ends[0], b: ends[1], start: mid - turn, sweep: 2 * turn };
    } else {
      const len = Math.hypot(host.b.x - host.a.x, host.b.y - host.a.y) || 1;
      const d = { x: ((host.b.x - host.a.x) / len) * half, y: ((host.b.y - host.a.y) / len) * half };
      ends = [
        { x: c.x - d.x, y: c.y - d.y },
        { x: c.x + d.x, y: c.y + d.y },
      ];
    }
    const band = { points: ends, thickness: 2 * Math.max(host.thickness, 1), ...(arc ? { arcs: [arc] } : {}) };
    rasteriseWallSegments(g as unknown as NavExtent, [band as unknown as RWall], (k) => {
      clearMm[k] = Math.min(clearMm[k]!, width);
    });
  }
  return { ...g, clearMm };
}
