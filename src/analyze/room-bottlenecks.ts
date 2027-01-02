/**
 * The narrowest place on the way across each room, for `lint()`.
 * Apart because the playground's compiler and describe chunks take whole files (`src/compile-path.ts`, `src/describe-path.ts`), and neither reads this.
 */
import type { Point } from "../ast.js";
import type { RRoom, RDoor, ROpening, RFurniture, RVoid, RWall } from "../ir.js";
import type { RVertical } from "../vertical.js";
import type { ArrivingRun } from "../vertical-links.js";
import type { AccessGraph } from "../analyze.js";
import { accessDigraph } from "./access-graph.js";
import { reachFrom } from "./reach-from.js";
import type { NavStats } from "./nav-grid.js";
import {
  DEFAULT_BODY_RADIUS_MM,
  landedOn,
  passageStorey,
  shaftsInFrame,
  widestBottleneck,
  toExtentFrame,
  extentOrigin,
  buildNav,
} from "./nav-grid.js";
import type { AccessConnector } from "./connectors.js";
import { openRunCaps, runHold } from "./open-run-widths.js";
import { perRoomMax } from "./nav-reach.js";

/**
 * Each door-reachable room's `bottleneckClearWidthMm` and nothing else: the opening steps of
 * `computeCirculation` (the same arrivals, extent frame, nav grid and widest-route
 * search, written out the same way) without the walks, routes, sealed-room controls or the
 * blocked-room width ladder, each of which builds more grids. For a caller that re-measures a
 * plan VARIANT (a lint rule checking that widening a door would clear a room) and reads only
 * the reading. A room with no reading here has no `rooms[]` fact there either, or a reading
 * of 0. `test/circulation-room-bottlenecks.test.ts` pins it equal to `computeCirculation` on
 * every corpus room, so the two cannot drift apart.
 *
 * With `avoiding`, it also reads each requested room AVOIDING a set of connectors: the widest
 * route into it that crosses no cell those connectors' carves opened and starts from none of
 * those entrances (a cell any of them opened, or seeds, is left out whole). That is a lower
 * bound on the room's reading in the variant where those connectors are NOT widened, because
 * every cell left is free there with the same clearance (clearance is the furniture distance;
 * the stamps on the other connectors are the same). The walk the main search took is tried
 * first and costs nothing when it already avoids them; otherwise one more search runs on this
 * grid, shared by rooms avoiding the same set — never another grid build. What demolished walls leave
 * open (`runHold`) adds one search to the whole call, never one per set.
 */
export function roomBottlenecks(
  rooms: RRoom[],
  walls: RWall[],
  doors: RDoor[],
  openings: ROpening[],
  furniture: RFurniture[],
  access: AccessGraph,
  tol: number,
  verticals: RVertical[] = [],
  voids: RVoid[] = [],
  arrivals: readonly ArrivingRun[] = [],
  // Each room avoids every widened connector except its own. Keep the shared set
  // once, rather than allocating its complement for every room.
  avoiding?: {
    own: ReadonlyMap<string, ReadonlySet<string>>;
    wider: ReadonlyMap<string, number>;
    result: Map<string, number>;
    /** Set where the passages could not be read again with those doors, so nothing was measured. */
    unread?: true;
  },
  /** Counts the cells of the grid this builds ({@link NavStats}). Out only; append-only. */
  stats?: NavStats,
  /** The storey's open runs, in the order `access` was built from. Append-only. */
  openRuns: readonly AccessConnector[] = [],
  /** The rooms, by id, that the walk enters and never crosses ({@link NavGrid.deadEnd}). Append-only. */
  deadEnds?: ReadonlySet<string>,
  /** Filled with where the widest way into each room is narrowest, read for a body of no width, so a room
   *  nothing fits into has one too. For a hint that says what stands there. Out only; append-only. */
  narrowest?: Map<string, Point>,
  /** The ways in of {@link PassageStorey.ways}, where `access` keeps fewer. Append-only. */
  ways?: AccessGraph,
): Map<string, number> {
  const out = new Map<string, number>();
  const landed = access.hasEntrance ? [] : landedOn(arrivals, rooms);
  if (rooms.length === 0 || (!access.hasEntrance && landed.length === 0)) return out;
  const solids = furniture;
  const origin = extentOrigin(rooms);
  const written = walls;
  ({ rooms, walls, doors, openings, furniture, verticals, voids } = toExtentFrame(origin, {
    rooms,
    walls,
    doors,
    openings,
    furniture,
    verticals,
    voids,
  }));
  const shafts = shaftsInFrame(origin, landed);
  const nav = buildNav(
    rooms,
    walls,
    doors,
    openings,
    furniture,
    verticals,
    voids,
    access,
    tol,
    narrowest ? 0 : DEFAULT_BODY_RADIUS_MM,
    shafts,
    undefined,
    stats,
    deadEnds,
    solids,
    passageStorey(origin, written, openRuns, ways),
  );
  // Read for what a wider door would clear, a walk whose passages were too many to read proves nothing.
  if (nav.kind !== "ok") return out;
  if (avoiding && nav.g.sidesUnread) {
    avoiding.unread = true;
    return out;
  }
  const doorReachable = access.hasEntrance
    ? new Set(access.rooms.filter((n) => n.reachable).map((n) => n.id))
    : new Set(
        reachFrom(
          accessDigraph(
            rooms.map((r) => r.id),
            access.edges,
          ),
          { exterior: false, extraSources: shafts.map((a) => a.roomId) },
        ),
      );
  const pred = avoiding ? new Int32Array(nav.g.nx * nav.g.ny).fill(-1) : undefined;
  const pinch = narrowest ? new Int32Array(nav.g.nx * nav.g.ny).fill(-1) : undefined;
  const widest = widestBottleneck(nav.g, nav.starts.cells, nav.starts.clear, pinch, pred);
  const roomWidest = perRoomMax(nav.roomCells, widest);
  const caps = openRunCaps(access, [...doors, ...openings], shafts);
  const start = { cells: nav.starts.cells, seed: nav.starts.clear };
  const held = runHold(caps, nav.g, nav.roomCells, openRuns, origin, start, !!avoiding);
  const indexOf = new Map<string, number>();
  rooms.forEach((r, ri) => {
    if (!doorReachable.has(r.id)) return;
    out.set(r.id, Math.round(held.room(ri, r.id, roomWidest[ri]!).clearMm));
    indexOf.set(r.id, ri);
  });
  if (narrowest && pinch)
    for (const [roomId, ri] of indexOf) {
      let at = -1;
      for (const k of nav.roomCells[ri]!) if (pinch[k]! >= 0 && (at < 0 || widest[k]! > widest[at]!)) at = k;
      if (at < 0) continue;
      const { minX, minY, cell, nx } = nav.g;
      const k = pinch[at]!;
      narrowest.set(roomId, {
        x: origin.x + minX + ((k % nx) + 0.5) * cell,
        y: origin.y + minY + (Math.floor(k / nx) + 0.5) * cell,
      });
    }
  if (!avoiding || !pred) return out;
  const g = nav.g;
  const seeds = new Map<number, number[]>();
  nav.starts.cells.forEach((k, i) => {
    const list = seeds.get(k);
    if (list) list.push(i);
    else seeds.set(k, [i]);
  });
  /** The grid and its ways in with those connectors' doorways and entrances left out, made on first need. */
  const without = (ex: ReadonlySet<string>) => {
    const free = g.free.slice();
    for (const [k, ids] of g.openedBy ?? []) if (ids.some((id) => ex.has(id))) free[k] = 0;
    const cells: number[] = [];
    const seed: number[] = [];
    nav.starts.cells.forEach((src, i) => {
      if (ex.has(nav.starts.ids[i]!)) free[src] = 0;
    });
    nav.starts.cells.forEach((src, i) => {
      if (free[src]) {
        cells.push(src);
        seed.push(nav.starts.clear[i]!);
      }
    });
    const left = { ...g, free };
    let widest: Float64Array | undefined;
    return {
      widest: () => (widest ??= widestBottleneck(left, cells, seed)),
    };
  };
  const searched = new Map<string, ReturnType<typeof without>>();
  for (const [roomId, own] of avoiding.own) {
    const ri = indexOf.get(roomId);
    if (ri === undefined) continue;
    const excluded = (id: string) => avoiding.wider.has(id) && !own.has(id);
    const touches = (k: number) =>
      g.openedBy?.get(k)?.some(excluded) || seeds.get(k)?.some((i) => excluded(nav.starts.ids[i]!));
    const cells = nav.roomCells[ri]!;
    // An entrance seed on the room's own floor can itself witness the maximum,
    // even when the first equally wide cell got its path from another entrance.
    // Removing other cells cannot improve it. A shared seed must survive whole.
    let at = -1;
    let direct = false;
    for (const k of cells) {
      if (at < 0 || widest[k]! > widest[at]!) at = k;
      if (seeds.get(k)?.some((i) => nav.starts.clear[i] === roomWidest[ri]) && !touches(k)) {
        direct = true;
        break;
      }
    }
    let clean = at >= 0;
    if (!direct) for (let k = at; clean && k >= 0; k = pred[k]!) if (touches(k)) clean = false;
    let best = clean ? roomWidest[ri]! : Number.NEGATIVE_INFINITY;
    // Materialise exclusions and copy the grid only for a search that needs them.
    const ex = !clean || caps ? new Set([...avoiding.wider.keys()].filter(excluded)) : undefined;
    if (!clean) {
      const key = [...ex!].sort().join("\u0000");
      let w = searched.get(key);
      if (!w) {
        w = without(ex!);
        searched.set(key, w);
      }
      for (const k of cells) best = Math.max(best, w.widest()[k]!);
    }
    // 3. Where demolished walls leave runs, the widths this grid was held to above, never a search of its
    // own: they stand while the ways they were read off avoid those connectors. Where one does not, the
    // reading is not known: 0, the bound that proves nothing.
    if (caps?.passes(roomId, ex!)) best = 0;
    else best = held.room(ri, roomId, best, (k) => !touches(k)).clearMm;
    avoiding.result.set(roomId, Math.round(Math.max(0, best)));
  }
  return out;
}
