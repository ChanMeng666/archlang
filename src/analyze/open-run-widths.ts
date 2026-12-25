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
 * What it costs, in counts (never time):
 *  - The runs' widths by cell are worked out once per storey ({@link runLimits}) and shared by every grid of the
 *    same frame: the facts, both views of `lint()`, its re-measures and each candidate of `repair`. The cells
 *    of the runs' boxes are added up before one is read; past {@link MAX_RUN_STAMP_CELLS} nothing is
 *    read and every reading is held to the access graph's width, so a way around may be passed over.
 *  - One search per grid for all the rooms walked to from the entrances, however many are held, and
 *    one per key route's starting room that is held, whose own search the route already made. The routes
 *    of one grid stop at {@link MAX_ROUTE_SEARCH_CELLS}, and are then held to the access graph's width.
 *  - One search of the access graph per start, and none per room.
 */

import type { Point } from "../ast.js";
import { accessDigraph, EXTERIOR_NODE } from "../analyze.js";
import type { AccessConnector, AccessEdge, AccessGraph } from "../analyze.js";
import { bestPaths } from "../algebra/paths.js";
import { MAX_MIN } from "../algebra/semiring.js";
import type { Arc } from "../geometry/arc.js";
import { arcExtremes, polarPoint } from "../geometry/arc.js";
import type { RWall } from "../ir.js";
import { maxOf, minOf } from "../many.js";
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
  /** Does the way to `roomId` from the walk's sources pass one of these connectors? */
  passes(roomId: string, connectors: ReadonlySet<string>): boolean;
}

/**
 * {@link RunCaps} over `access`, or `null` when it has no open run. `connectors` are the storey's
 * doors and openings: every other edge is a run, in `openRunsOf`'s order.
 */
export function openRunCaps(access: AccessGraph, connectors: readonly { id: string }[]): RunCaps | null {
  const known = new Set(connectors.map((c) => c.id));
  const runs = new Map(access.edges.filter((e) => !known.has(e.doorId)).map((e, i) => [e, i]));
  if (runs.size === 0) return null;
  const ids = access.rooms.map((r) => r.id);
  const g = accessDigraph(ids, access.edges);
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
    passes(roomId, connectors) {
      const { parent } = pathsFrom(undefined);
      for (let at = roomId; ; ) {
        const up = parent.get(at);
        if (up === undefined) return false;
        const edge = step(up, at);
        if (edge && connectors.has(edge.doorId)) return true;
        at = up;
      }
    },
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

/** The most cells the runs' boxes may hold on one storey for their widths to be put on the grid: 32 times
 *  the cells a storey is gridded to (`MAX_CELLS`, `nav-grid.ts`). A run of 1 m takes about 100. */
export const MAX_RUN_STAMP_CELLS = 8_000_000;
/** The most cells the key routes' second searches of one grid may visit: 64 searches of the largest storey. */
export const MAX_ROUTE_SEARCH_CELLS = 16_000_000;

type HeldRun = Pick<AccessConnector, "at" | "width" | "host">;

/** {@link runHold}'s reader: the reading of room `index` (`id`), which the grid read as `readMm` from `start`.
 *  `avoids`, when given, is asked of each cell of the way around: one it refuses is no way around. */
export type HoldReader = (
  index: number,
  id: string,
  readMm: number,
  start: WalkStart,
  avoids?: (cell: number) => boolean,
) => HeldWidth;

/**
 * The one capping rule (this module's header) over a built grid. `runs` are the storey's open runs in
 * `openRunsOf`'s order and `origin` is where the grid's frame stands in the plan.
 */
export function runHold(
  caps: RunCaps | null,
  g: NavGrid,
  roomCells: readonly (readonly number[])[],
  runs: readonly HeldRun[],
  origin: Point,
): HoldReader {
  if (!caps) return (_index, _id, clearMm) => ({ clearMm });
  const size = g.nx * g.ny;
  let routeCells = MAX_ROUTE_SEARCH_CELLS;
  let stamped: NavGrid | undefined;
  type Around = { best: Float64Array; pinch: Int32Array; pred: Int32Array };
  const searched = new Map<string | undefined, Around | null>();
  const around = (start: WalkStart): Around | null => {
    const limits = runLimits(g, runs, origin);
    if (!limits) return null;
    if (start.from !== undefined) {
      if (routeCells < size) return null;
      routeCells -= size;
    }
    if (!stamped) {
      const clearMm = g.clearMm.slice();
      for (const [k, width] of limits) clearMm[k] = Math.min(clearMm[k]!, width);
      stamped = { ...g, clearMm };
    }
    const pinch = new Int32Array(size).fill(-1);
    const pred = new Int32Array(size).fill(-1);
    return { best: widestBottleneck(stamped, start.cells, start.seed, pinch, pred), pinch, pred };
  };
  return (index, id, readMm, start, avoids) => {
    const cap = caps.of(id, start.from);
    if (!cap?.run || cap.clearMm >= readMm) return { clearMm: readMm };
    const held = { clearMm: cap.clearMm, run: cap.run.index };
    let way = searched.get(start.from);
    if (way === undefined) {
      way = around(start);
      searched.set(start.from, way);
    }
    if (!way) return held;
    let cell = -1;
    for (const k of roomCells[index]!) if (cell < 0 || way.best[k]! > way.best[cell]!) cell = k;
    if (cell < 0 || way.best[cell]! <= cap.clearMm) return held;
    if (avoids) for (let k = cell; k >= 0; k = way.pred[k]!) if (!avoids(k)) return held;
    return { clearMm: way.best[cell]!, pinch: way.pinch[cell]! };
  };
}

/** Each storey's {@link runLimits}, by its runs, and the grid frame they were worked out in. */
const limitsOf = new WeakMap<readonly HeldRun[], { frame: string; limits: ReadonlyMap<number, number> | null }>();

/**
 * The narrowest run's width on each cell of the runs' ways through, or `null` when their boxes hold more
 * than {@link MAX_RUN_STAMP_CELLS}. It reads the frame of the grid alone (its origin, cell and size),
 * which the rooms set, so no furniture and no door width changes it.
 */
function runLimits(g: NavGrid, runs: readonly HeldRun[], origin: Point): ReadonlyMap<number, number> | null {
  const frame = [origin.x, origin.y, g.minX, g.minY, g.cell, g.nx, g.ny].join(" ");
  const known = limitsOf.get(runs);
  if (known?.frame === frame) return known.limits;
  const bands = runs.flatMap((run) => (run.host ? [bandOf(run, run.host, g.cell, origin)] : []));
  let cells = 0;
  for (const b of bands) cells += boxCells(g, b);
  let limits: Map<number, number> | null = null;
  if (cells <= MAX_RUN_STAMP_CELLS) {
    const of = new Map<number, number>();
    for (const b of bands)
      rasteriseWallSegments(g as unknown as NavExtent, [b as unknown as RWall], (k) => {
        of.set(k, Math.min(of.get(k) ?? Number.POSITIVE_INFINITY, b.width));
      });
    limits = of;
  }
  limitsOf.set(runs, { frame, limits });
  return limits;
}

interface Band {
  points: [Point, Point];
  thickness: number;
  arcs?: [Arc];
  /** The run's clear width. */
  width: number;
}

/** A run's way through: one thickness either side of where the wall stood, and a cell past each end, so
 *  that no walk slips between a run and the wall it ends at. */
function bandOf({ at, width }: HeldRun, host: NonNullable<HeldRun["host"]>, cell: number, origin: Point): Band {
  const c = { x: at.x - origin.x, y: at.y - origin.y };
  const half = width / 2 + cell;
  const thickness = 2 * Math.max(host.thickness, 1);
  if (host.arc) {
    const { r, sweep } = host.arc;
    const center = { x: host.arc.center.x - origin.x, y: host.arc.center.y - origin.y };
    const mid = Math.atan2(c.y - center.y, c.x - center.x);
    const turn = Math.min(half / r, Math.PI * 0.99) * (sweep >= 0 ? 1 : -1);
    const [a, b] = [polarPoint(center, mid - turn, r), polarPoint(center, mid + turn, r)];
    return { points: [a, b], thickness, arcs: [{ center, r, a, b, start: mid - turn, sweep: 2 * turn }], width };
  }
  const len = Math.hypot(host.b.x - host.a.x, host.b.y - host.a.y) || 1;
  const d = { x: ((host.b.x - host.a.x) / len) * half, y: ((host.b.y - host.a.y) / len) * half };
  return {
    points: [
      { x: c.x - d.x, y: c.y - d.y },
      { x: c.x + d.x, y: c.y + d.y },
    ],
    thickness,
    width,
  };
}

/** The cells `rasteriseWallSegments` tests for a band, those of its box, and one for the band itself. */
function boxCells({ minX, minY, cell, nx, ny }: NavGrid, { points, thickness, arcs }: Band): number {
  const span = arcs ? arcExtremes(arcs[0]) : points;
  const along = (vs: number[], min: number, n: number): number => {
    const at = (v: number): number => Math.min(n - 1, Math.max(0, Math.floor((v - min) / cell)));
    return at(maxOf(vs) + thickness / 2) - at(minOf(vs) - thickness / 2) + 1;
  };
  return (
    1 +
    along(
      span.map((p) => p.x),
      minX,
      nx,
    ) *
      along(
        span.map((p) => p.y),
        minY,
        ny,
      )
  );
}
