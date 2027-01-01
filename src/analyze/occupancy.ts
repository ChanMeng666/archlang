/**
 * Room circulation as a fact: can a person actually step through a room's door and
 * reach its floor, or do furniture, fixtures and door swings seal it off?
 *
 * This is the one place ArchLang borrows a game/robotics idea — a grid **flood-fill
 * over a navmesh**. Each room is rasterised to a coarse occupancy grid; cells whose
 * centre falls inside a furniture/fixture footprint are blocked; we flood-fill the free
 * cells from the room's doorways and measure how much clear floor the entrance can
 * actually reach. (Door *swing* arcs are deliberately NOT occupancy here — the leaf
 * opens flat against a wall and you stand in the doorway to enter; swing clearance is
 * its own rule, `W_SWING_OBSTRUCTED`.) Pure and deterministic: one cell size per room,
 * derived closed-form from that room's area by {@link roomCellSizeMm}, integer cell
 * coordinates, source-ordered seeds, row-major iteration — no floats as keys.
 *
 * It computes a **fact** (reachable clear floor area); the lint rule decides whether
 * that is too little. It never moves anything — see ADR 0006.
 */

import { MAX_EVAL_STEPS } from "../expr.js";
import type { Point } from "../ast.js";
import type { RRoom, RDoor, ROpening, RFurniture, RWall } from "../ir.js";
import { roomBox } from "../analyze.js";
import { rectOf } from "./size-rect.js";
import { solidFurniture } from "../fixture-layers.js";
import { polarPoint } from "../geometry/arc.js";
import { type BBox, pointInRect } from "../geometry/rect.js";
import { pointInPolygon, RING_READS_PER_STEP } from "../geometry/polygon.js";
import { piecesOf, type RVertical } from "../vertical.js";
import { connectorConnection, footRoom } from "./connectors.js";
import { onPerimeter } from "./connector-facts.js";
import { roundArea } from "../num-format.js";
import { neighbours4 } from "./grid.js";

export interface RoomClearance {
  roomId: string;
  /** Has at least one door/opening on its perimeter (else circulation is moot). */
  hasConnector: boolean;
  /** Clear floor area (m²) the entrance(s) can actually reach by walking. */
  reachableClearAreaM2: number;
  /** Total clear floor area (m²) in the room, reachable or not. */
  totalClearAreaM2: number;
}

/**
 * Occupancy-grid resolution, the per-room counterpart of the whole-plan nav grid's
 * budget (`circulation.ts`, ADR 0008 addendum): the knob is a target cell **size**
 * bounded by a total cell **budget**, `cell = max(MIN_CELL_MM, ceil(sqrt(roomArea /
 * MAX_CELLS_ROOM)))`, so a big room is measured at the same resolution as a small one
 * instead of having a fixed cell count divided out of its area. A fixed count made a
 * 26 × 26 m gallery grid at ~520 mm, where blocking is "is the cell CENTRE inside the
 * footprint" — a 600 mm-deep counter could fall between two centres and vanish.
 *
 * `MIN_CELL_MM` keeps every room up to MAX_CELLS_ROOM · MIN_CELL_MM² = 250 m² on the
 * 100 mm cells it has always used, and the budget alone bounds the work (nx·ny ≤
 * roomArea / cell² ≤ MAX_CELLS_ROOM), so no per-axis clamp is needed.
 */
const MIN_CELL_MM = 100;
const MAX_CELLS_ROOM = 25_000;
/** The least depth of clear floor (mm) a person can stand on, both ways: a little under the ruleset's body depth
 *  (330 mm), so a gap that deep is never lost to the grid. A strip behind a sofa is narrower. */
const STANDING_MM = 250;
/** Hard ceiling on one room's nx·ny, for the thin-and-huge rooms the area budget does not bound. */
const MAX_GRID_CELLS_ROOM = 250_000;

/**
 * The occupancy-grid cell size (mm) for a room of `areaMm2`. Closed-form, integral and
 * monotonic in the area — the same room always grids the same way.
 */
export function roomCellSizeMm(areaMm2: number): number {
  return Math.max(MIN_CELL_MM, Math.ceil(Math.sqrt(areaMm2 / MAX_CELLS_ROOM)));
}

/** Two distances closer than this (mm) are a tie: the same pair of points read in a turned or
 *  flipped frame differs only by rounding noise, many orders of magnitude below it. */
const TIE_MM = 1e-6;

/**
 * The cells along one axis whose CLOSED span holds coordinate `v` (relative to the room's
 * min corner), as an inclusive index range clamped into the grid: one cell, or the two either
 * side of a cell line `v` lies on (to {@link TIE_MM}, since a stretched cell is not exact in
 * floats) — the occupancy-grid twin of the nav grid's `axisCells` (`circulation.ts`).
 */
function spanCells(v: number, cell: number, n: number): [number, number] {
  const line = Math.round(v / cell);
  const clampI = (i: number): number => Math.min(n - 1, Math.max(0, i));
  if (Math.abs(line * cell - v) <= TIE_MM) return [clampI(line - 1), clampI(line)];
  const f = clampI(Math.floor(v / cell));
  return [f, f];
}

/** One room's grid: `nx` by `ny` cells of `w` by `h` from the corner `x`,`y`. */
type CellGrid = { x: number; y: number; nx: number; ny: number; w: number; h: number };

/**
 * The cells a person coming down a stair steps onto: the row whose centres are the first past the
 * edge the flight is stepped off across, along that edge (at least one cell wide). Where no floor of
 * the room lies past it (a stairwell drawn tight round the flight), the flight's own last row.
 * None where that is outside the room too: the flight runs out past it, and nothing can be measured.
 */
function footCells({ at, size, edge }: NonNullable<RDoor["_foot"]>, g: CellGrid, poly: RRoom["poly"]): number[] {
  const flat = edge === "top" || edge === "bottom";
  const far = edge === "bottom" || edge === "right";
  const line = flat ? at.y + (far ? size.h : 0) : at.x + (far ? size.w : 0);
  const mid = flat ? at.x + size.w / 2 : at.y + size.h / 2;
  const reach = Math.max(flat ? size.w : size.h, flat ? g.w : g.h) / 2 + TIE_MM;
  const depth = flat ? g.h : g.w;
  for (const side of far ? [1, -1] : [-1, 1]) {
    const cells: number[] = [];
    for (let r = 0; r < (flat ? g.ny : g.nx); r++) {
      const past = ((flat ? g.y : g.x) + (r + 0.5) * depth - line) * side;
      if (past <= TIE_MM || past > depth + TIE_MM) continue;
      for (let i = 0; i < (flat ? g.nx : g.ny); i++) {
        const [ix, iy] = flat ? [i, r] : [r, i];
        const [x, y] = [g.x + (ix + 0.5) * g.w, g.y + (iy + 0.5) * g.h];
        if (Math.abs((flat ? x : y) - mid) <= reach && (!poly || pointInPolygon(x, y, poly)))
          cells.push(iy * g.nx + ix);
      }
    }
    if (cells.length > 0) return cells;
  }
  return [];
}

/**
 * Which cells of `free` lie in a clear square {@link STANDING_MM} on a side: floor to stand on, not a slit between
 * a piece and a wall. Three passes over the grid, whatever the square's size.
 */
function standingCells(free: Uint8Array, g: CellGrid): Uint8Array {
  const { nx, ny } = g;
  const kx = Math.min(nx, Math.ceil(STANDING_MM / g.w));
  const ky = Math.min(ny, Math.ceil(STANDING_MM / g.h));
  /** For each corner of the grid, how many marked cells lie above and to the left of it. */
  const sums = (marked: Uint8Array): Int32Array => {
    const s = new Int32Array((nx + 1) * (ny + 1));
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++)
        s[(y + 1) * (nx + 1) + x + 1] =
          marked[y * nx + x]! + s[y * (nx + 1) + x + 1]! + s[(y + 1) * (nx + 1) + x]! - s[y * (nx + 1) + x]!;
    return s;
  };
  const inBox = (s: Int32Array, x0: number, y0: number, x1: number, y1: number): number =>
    s[y1 * (nx + 1) + x1]! - s[y0 * (nx + 1) + x1]! - s[y1 * (nx + 1) + x0]! + s[y0 * (nx + 1) + x0]!;
  const clear = sums(free);
  const corner = new Uint8Array(nx * ny); // the square down and to the right of this cell is clear
  for (let y = 0; y + ky <= ny; y++)
    for (let x = 0; x + kx <= nx; x++) if (inBox(clear, x, y, x + kx, y + ky) === kx * ky) corner[y * nx + x] = 1;
  const corners = sums(corner);
  const out = new Uint8Array(nx * ny);
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++)
      if (inBox(corners, Math.max(0, x - kx + 1), Math.max(0, y - ky + 1), x + 1, y + 1) > 0) out[y * nx + x] = 1;
  return out;
}

/** The stairs a walk goes round ({@link computeRoomClearances}), and the allowance their cells are taken from
 *  before they are read; `short` is called when it is spent, and the stair is then read as open floor. */
export interface WalkedStairs {
  verticals: readonly RVertical[];
  /** The least clear floor a room is asked to have. */
  minAreaM2: number;
  take: (steps: number) => boolean;
  short: () => void;
}

/** The middle of one leaf of a `door … double`, and whether a point is between the doorway's jambs. */
interface LeafSeed {
  at: Point;
  within: (p: Point) => boolean;
}

/** A `door … double`'s two leaves, along its wall; none for any other door. */
function leafSeeds(d: RDoor): LeafSeed[] {
  if (d.doorKind !== "double" || !d.host) return [];
  const { a, b, arc } = d.host;
  const t = arc ? Math.atan2(d.at.y - arc.center.y, d.at.x - arc.center.x) : 0;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (!arc && !(len > 0)) return [];
  // Along the wall at the door: its own way, or an arc's tangent.
  const u = arc ? { x: -Math.sin(t), y: Math.cos(t) } : { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  const within = (p: Point): boolean => Math.abs((p.x - d.at.x) * u.x + (p.y - d.at.y) * u.y) <= d.width / 2 + TIE_MM;
  return [-d.width / 4, d.width / 4].map((o) => ({
    at: arc ? polarPoint(arc.center, t + o / arc.r, arc.r) : { x: d.at.x + u.x * o, y: d.at.y + u.y * o },
    within,
  }));
}

/**
 * Compute, per room, how much clear floor its doorways can reach. Deterministic and
 * allocation-light: one boolean grid per room, 4-connected BFS from the doorway cells.
 *
 * Nobody walks through the stair a room is entered by (RM9.491): its flights and landings are no floor,
 * as on the walking grid, but for the row a person steps off from where no floor lies past it.
 */
export function computeRoomClearances(
  rooms: RRoom[],
  furniture: RFurniture[],
  doors: RDoor[],
  openings: ROpening[],
  _walls: RWall[],
  tolMm: number,
  stairs?: WalkedStairs,
): RoomClearance[] {
  // An underlay (a rug) is walked ON, not round, so it is not an obstacle here either — the
  // predicate is `fixtures-catalog.ts`'s, shared with the whole-plan nav grid so the two
  // cannot disagree about what a rug is.
  const pieces = solidFurniture(furniture).map((f) => ({ rect: rectOf(f), poly: f.poly }));
  const connectors = [
    ...doors.filter((d) => !d._foot).map((d) => ({ el: d, leaves: leafSeeds(d) })),
    ...openings.map((o) => ({ el: o, leaves: [] })),
  ];
  const rects = new Map(rooms.map((r) => [r.id, roomBox(r)]));
  const perimeter = onPerimeter(connectors, rects, tolMm);
  // A door on a stair landing lets a person onto the floor at the foot of the stair, along the whole
  // edge stepped off, and into the room beyond its wall at the door; never into the one under the landing.
  const landed = doors.flatMap((d) =>
    d._foot
      ? [
          {
            at: d.at,
            stair: d.on?.stair,
            foot: d._foot,
            room: footRoom(d._foot, rects),
            joins: connectorConnection(d, rects, tolMm).between,
          },
        ]
      : [],
  );

  return rooms.map((r) => {
    const rb = rects.get(r.id)!;
    const onPerim: Array<{ at: Point; leaves?: readonly LeafSeed[] }> = [];
    for (const {
      link: { el, leaves },
      at,
    } of perimeter(rb)) {
      // Move each double-door seed across the wall by the same amount as its centre.
      const shift = (leaf: LeafSeed): LeafSeed => ({
        ...leaf,
        at: { x: leaf.at.x + (at.x - el.at.x), y: leaf.at.y + (at.y - el.at.y) },
      });
      onPerim.push({ at, leaves: at === el.at ? leaves : leaves.map(shift) });
    }
    const climbed = new Map<string | undefined, (typeof landed)[number]["foot"]>(); // one foot a stair, however many doors are on its landings
    for (const l of landed) {
      if (l.room !== r.id) {
        if (l.joins.includes(r.id)) onPerim.push(l);
      } else climbed.set(l.stair, l.foot);
    }
    if (onPerim.length === 0 && climbed.size === 0) {
      return { roomId: r.id, hasConnector: false, reachableClearAreaM2: 0, totalClearAreaM2: 0 };
    }

    // Cell size: never coarser than the room's area budget asks for, never finer than
    // MIN_CELL_MM. The cell is then stretched to tile the room exactly (cellW/cellH),
    // so the measured areas still sum to the room's own area.
    const cell = roomCellSizeMm(rb.w * rb.h);
    let nx = Math.max(1, Math.floor(rb.w / cell));
    let ny = Math.max(1, Math.floor(rb.h / cell));
    // The area budget bounds nx·ny only when both axes span a cell; a room long on one
    // axis and thin on the other is clamped to 1 on the thin one. Past the hard cap the
    // grid gets FEWER, larger cells (cellW/cellH below stretch to tile the room exactly,
    // so areas still sum to the room's). Unreachable for any real room: nx·ny ≤ 25,000.
    if (nx * ny > MAX_GRID_CELLS_ROOM) {
      nx = Math.min(nx, MAX_GRID_CELLS_ROOM);
      ny = Math.min(ny, MAX_GRID_CELLS_ROOM);
      const s = Math.min(1, Math.sqrt(MAX_GRID_CELLS_ROOM / (nx * ny)));
      nx = Math.max(1, Math.floor(nx * s));
      ny = Math.max(1, Math.floor(ny * s));
    }
    const cellW = rb.w / nx;
    const cellH = rb.h / ny;
    const cellMm2 = cellW * cellH;
    const area1 = cellMm2 / 1_000_000;

    // free[iy*nx+ix] — true when the cell centre is clear of every furniture footprint.
    // Every cell starts free and each piece then clears the cells inside its own bbox
    // window (the exact containment test still runs per cell, widened by one so a
    // boundary centre is never missed). Same predicate on the same cells as a per-cell
    // scan over every piece, but O(cells + covered) instead of O(cells × pieces) —
    // which is what makes the finer, area-budgeted grid affordable.
    const free = new Uint8Array(nx * ny).fill(1);
    // A POLYGON room is rasterised onto the same bbox grid, with every cell whose CENTRE
    // falls outside the ring taken out first — the same "is the centre inside?" rule the
    // rect path applies implicitly, so the flood-fill measures the real floor and the
    // notch of an L never counts as reachable area.
    if (r.poly) {
      const ring = r.poly;
      for (let iy = 0; iy < ny; iy++) {
        const cy = rb.y + (iy + 0.5) * cellH;
        for (let ix = 0; ix < nx; ix++) {
          if (!pointInPolygon(rb.x + (ix + 0.5) * cellW, cy, ring)) free[iy * nx + ix] = 0;
        }
      }
    }
    const windowOf = (fr: BBox): [number, number, number, number] => [
      Math.max(0, Math.floor((fr.x - rb.x) / cellW) - 1),
      Math.min(nx - 1, Math.ceil((fr.x + fr.w - rb.x) / cellW)),
      Math.max(0, Math.floor((fr.y - rb.y) / cellH) - 1),
      Math.min(ny - 1, Math.ceil((fr.y + fr.h - rb.y) / cellH)),
    ];
    const block = (free: Uint8Array, fr: BBox, keep?: ReadonlySet<number>, poly?: Point[]): void => {
      const [ix0, ix1, iy0, iy1] = windowOf(fr);
      for (let iy = iy0; iy <= iy1; iy++) {
        const cy = rb.y + (iy + 0.5) * cellH;
        for (let ix = ix0; ix <= ix1; ix++) {
          const k = iy * nx + ix;
          const cx = rb.x + (ix + 0.5) * cellW;
          if (free[k] && !keep?.has(k) && (poly ? pointInPolygon(cx, cy, poly) : pointInRect(cx, cy, fr))) free[k] = 0;
        }
      }
    };
    const grid = { x: rb.x, y: rb.y, nx, ny, w: cellW, h: cellH };
    const feet = [...climbed.values()].flatMap((foot) => footCells(foot, grid, r.poly));
    if (onPerim.length === 0 && feet.length === 0)
      return { roomId: r.id, hasConnector: false, reachableClearAreaM2: 0, totalClearAreaM2: 0 };
    /** The clear floor of a mask, and how much of it the entrances reach. */
    const flood = (free: Uint8Array): { reached: number; totalFree: number; seen: Uint8Array } => {
      let totalFree = 0;
      for (let k = 0; k < free.length; k++) if (free[k]) totalFree++;

      // Seed BFS from the doorway. The connector sits on a room edge, so step inward
      // (perpendicular to that edge) to the first free cell — a doorway whose whole
      // inward column/row is blocked by furniture contributes no seed (it's sealed).
      const seen = new Uint8Array(nx * ny);
      const queue: number[] = [];
      const seed = (k: number): void => {
        if (!seen[k]) {
          seen[k] = 1;
          queue.push(k);
        }
      };
      for (const k of feet) if (free[k]) seed(k);
      // A `double` door is entered by its middle or by either leaf, as the walk reads it (RM9.519).
      const entries: Array<{ at: Point; within?: LeafSeed["within"] }> = onPerim.flatMap((o) => [
        { at: o.at },
        ...(o.leaves ?? []),
      ]);
      for (const c of entries) {
        // Every cell whose CLOSED span holds the connector, per axis: one, or the two either
        // side of a cell line the connector sits on. Flooring alone put a doorway on a line on
        // its +x/+y side, so a mirrored plan seeded the other side — a different column, which
        // furniture could seal on one side only (backlog PS0.13).
        const [ixLo, ixHi] = spanCells(c.at.x - rb.x, cellW, nx);
        const [iyLo, iyHi] = spanCells(c.at.y - rb.y, cellH, ny);
        // A POLYGON room's doorway is not on a bbox side, so "step inward perpendicular to
        // the edge it lies on" has no meaning: seed the FREE cells nearest the connector
        // instead — EVERY one at the nearest distance (to a micron), never a row-major first,
        // which is a page-order pick a turn or flip does not preserve. Equivalent in spirit —
        // you stand in the doorway and take the first clear floor — and a doorway sealed by
        // furniture still contributes no seed, because a blocked cell is never free.
        if (r.poly) {
          let bestD = Infinity;
          const dist = (k: number): number =>
            Math.hypot(rb.x + ((k % nx) + 0.5) * cellW - c.at.x, rb.y + (Math.floor(k / nx) + 0.5) * cellH - c.at.y);
          // The nearest cell to a leaf can be the floor past the jamb, which is no way through the door.
          const open = (k: number): boolean =>
            !!free[k] &&
            (!c.within ||
              c.within({ x: rb.x + ((k % nx) + 0.5) * cellW, y: rb.y + (Math.floor(k / nx) + 0.5) * cellH }));
          // Out of reach of the doorway (further than a cell diagonal + the tolerance) is
          // a sealed entrance, not a seed.
          const reach = Math.hypot(cellW, cellH) + tolMm;
          // Only a cell that near can be the nearest or tie with it, so only the window of cells
          // round the connector is read, in the grid's own order: the same seeds in the same
          // order as a scan of the whole room, for each entrance (RM9.541).
          const [ix0, ix1, iy0, iy1] = windowOf({
            x: c.at.x - reach - TIE_MM,
            y: c.at.y - reach - TIE_MM,
            w: 2 * (reach + TIE_MM),
            h: 2 * (reach + TIE_MM),
          });
          const near: number[] = [];
          for (let iy = iy0; iy <= iy1; iy++)
            for (let ix = ix0; ix <= ix1; ix++) {
              const k = iy * nx + ix;
              if (open(k)) {
                near.push(k);
                bestD = Math.min(bestD, dist(k));
              }
            }
          if (bestD <= reach) for (const k of near) if (dist(k) <= bestD + TIE_MM) seed(k);
          continue;
        }
        // Inward step from whichever edge the connector lies on, from each of its cells.
        const dx = Math.abs(c.at.x - rb.x) <= tolMm ? 1 : Math.abs(c.at.x - (rb.x + rb.w)) <= tolMm ? -1 : 0;
        const dy = Math.abs(c.at.y - rb.y) <= tolMm ? 1 : Math.abs(c.at.y - (rb.y + rb.h)) <= tolMm ? -1 : 0;
        for (let ix = ixLo; ix <= ixHi; ix++) {
          for (let iy = iyLo; iy <= iyHi; iy++) {
            for (let step = 0; step < nx + ny; step++) {
              const sx = Math.min(nx - 1, Math.max(0, ix + dx * step));
              const sy = Math.min(ny - 1, Math.max(0, iy + dy * step));
              const k = sy * nx + sx;
              if (free[k]) {
                seed(k);
                break;
              }
              if ((dx === 0 || sx === (dx > 0 ? nx - 1 : 0)) && (dy === 0 || sy === (dy > 0 ? ny - 1 : 0))) break;
            }
          }
        }
      }
      let reached = queue.length;
      const nb4 = new Int32Array(4);
      for (let h = 0; h < queue.length; h++) {
        for (let i = 0, m = neighbours4(queue[h]!, nx, ny, nb4); i < m; i++) {
          const nb = nb4[i]!;
          if (free[nb] && !seen[nb]) {
            seen[nb] = 1;
            queue.push(nb);
            reached++;
          }
        }
      }
      return { reached, totalFree, seen };
    };
    /** Take the stair a room is entered by off a mask; false when its cells could not be read. */
    const blockStairs = (free: Uint8Array): boolean => {
      const pieces = stairs!.verticals.flatMap((v) => (climbed.has(v.id) ? piecesOf(v) : []));
      const cells = pieces.reduce((n, fr) => {
        const [ix0, ix1, iy0, iy1] = windowOf(fr);
        return n + Math.max(0, ix1 - ix0 + 1) * Math.max(0, iy1 - iy0 + 1);
      }, 0);
      // With the flood that follows, which visits every cell of the grid a few times.
      if (!stairs!.take(Math.ceil((stairs!.verticals.length + cells + 16 * nx * ny) / RING_READS_PER_STEP))) {
        stairs!.short();
        return false;
      }
      const keep = new Set(feet);
      for (const fr of pieces) block(free, fr, keep);
      return true;
    };
    const bare = stairs && climbed.size > 0 ? free.slice() : null;
    let polygonSteps = 0;
    for (const { rect, poly } of pieces) {
      if (!poly) continue;
      const [ix0, ix1, iy0, iy1] = windowOf(rect);
      polygonSteps += Math.max(0, ix1 - ix0 + 1) * Math.max(0, iy1 - iy0 + 1) * poly.length;
    }
    if (polygonSteps > MAX_EVAL_STEPS || (polygonSteps > 0 && stairs && !stairs.take(polygonSteps))) {
      stairs?.short();
      return { roomId: r.id, hasConnector: false, reachableClearAreaM2: 0, totalClearAreaM2: 0 };
    }
    for (const { rect, poly } of pieces) block(free, rect, undefined, poly);
    let read = flood(free);
    // Where the stair alone leaves less floor than a room is asked to have (a stairwell drawn round it), it is
    // no piece's doing: the room is read as if a person could walk under the stair, as any other room is.
    if (bare && blockStairs(bare) && area1 * flood(bare).reached >= stairs!.minAreaM2 && blockStairs(free)) {
      const round = flood(free);
      // The total stays the one with the floor under the stair, or a piece that covers the floor at the foot
      // would leave too little to call the room shut. Only where a person can step off, and gets to all the floor
      // left to stand on, is nothing shut off: the room is just full. A slit at the foot is no floor to step onto,
      // and one behind a sofa is none that is shut off (RM9.503).
      const stand = standingCells(free, grid);
      const full =
        area1 * read.reached >= stairs!.minAreaM2 &&
        stand.some((s, k) => s === 1 && round.seen[k] === 1) &&
        !stand.some((s, k) => s === 1 && round.seen[k] === 0);
      read = { ...round, totalFree: full ? round.totalFree : read.totalFree };
    }
    const { reached, totalFree } = read;

    return {
      roomId: r.id,
      hasConnector: true,
      reachableClearAreaM2: roundArea(reached * cellMm2),
      totalClearAreaM2: roundArea(totalFree * cellMm2),
    };
  });
}
