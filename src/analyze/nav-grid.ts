/**
 * The whole-plan navigation grid circulation walks on, and the walking primitives its two
 * readers (the facts in `circulation.ts`, the overlay in `circulation-overlay.ts`) share, moved
 * verbatim from `src/analyze/circulation.ts`: the cell size ({@link navCellSizeMm}), the extent
 * and the wall rasterisation, {@link buildGrid} and `buildNav` (walls block, doors carve,
 * clearance erosion), BFS, the widest-path bottleneck, the distance transform, and each room's
 * representative cell and the routes between them.
 *
 * Invariant: integer cell coordinates, source-ordered seeds, row-major iteration, never a float
 * as a key, so the same plan always grids and walks the same way. Each grid is bounded by
 * `MAX_CELLS` and `MAX_GRID_CELLS`. Silent lint probes also prepay its cells from their step meter.
 *
 * A door's width lives only on the cells its carve opened; routes start, and rooms are reached, on
 * the room's floor (the cells walkable before any carve). A storey with no front door is seeded at
 * the arrival head of each arriving run, and whether a landing exists is decided on the plan's
 * geometry (`landingProbe`), not on cells.
 * The step meter prepays entrance probes and floor components. A local allowance
 * also bounds the work without a caller's meter.
 */

import { bodiesOf } from "../drawn-runs.js";
import { cross2, sub2 } from "../geometry/intersect.js";
import { chargeSteps, MAX_EVAL_STEPS } from "../expr.js";
import { roundAway } from "../num-format.js";
import type { RRoom, RDoor, ROpening, RFurniture, RVoid, RWall } from "../ir.js";
import type { Point } from "../ast.js";
import type { Edge, WallEndFace } from "../geometry/band.js";
import { wallEndsOf, wallEndsOfPoints } from "../ir/side-tables.js";
import { type CapReach, capReach, hasClosingSegment } from "../geometry.js";
import type { RectEdge } from "../fixture-orientation.js";
import { isBlockStair, type RVertical, verticalRect } from "../vertical.js";
import {
  type ArrivingRun,
  liftSidesAmong,
  outsideOpenEdge,
  type VerticalObstacle,
  verticalObstacles,
} from "../vertical-links.js";
import { roomBox, EXTERIOR_NODE, type AccessEdge, type AccessGraph, type BBox, type RoomBox } from "../analyze.js";
import { clearOf } from "./clear-width.js";
import { rectOf } from "./size-rect.js";
import { inwardFrom, ontoFace, plainBox } from "./door-step.js";
import { doorColumnWidths, WALK_COLUMN } from "./door-column-width.js";
import {
  behindShape,
  betweenJambs,
  DEFAULT_BODY_RADIUS_MM,
  type DoorwayWork,
  doorwayPay,
  doorwaysOver,
  outOf,
  roundDoorway,
  type EntranceLeft,
  type Gap,
  gapAt,
  gapsOf,
  laneIn,
  leftAt,
  whatStands,
} from "./entrance-left.js";
import {
  type Jamb,
  type RunGap,
  MAX_PASSAGE_MM,
  type PassagePinch,
  type PassageSide,
  type PassageWork,
  passagePay,
  passagePinches,
} from "./passage-sides.js";
import { isCirculation } from "./room-uses.js";
import { roomUses } from "./room-uses.js";
import { isBypass } from "../opening-junctions.js";
import {
  doubleSpan,
  edgeConnector,
  type NarrowerLeaf,
  narrowerLeaf,
  openPart,
  opensInMiddle,
  pairSpan,
} from "./door-pair-spans.js";
import { pointInRect } from "../geometry/rect.js";
import {
  type Arc,
  arcAngleOffset,
  arcContainsRay,
  arcExtremes,
  arcTangentAt,
  distPointToArc,
} from "../geometry/arc.js";
import {
  distToPolygonEdge,
  pointInPolygon,
  polygonCentroid,
  polygonEdges,
  polygonLabelPoint,
  RING_READS_PER_STEP,
} from "../geometry/polygon.js";
import { matchesLivingDining } from "./room-uses.js";
import { solidFurniture } from "../fixture-layers.js";
import { neighbours4 } from "./grid.js";
import { maxOf, minOf } from "../many.js";
import { nameOrId } from "../element-name.js";

export { DEFAULT_BODY_RADIUS_MM };

/**
 * Nav-grid resolution. The knob is a **target cell SIZE bounded by a total cell
 * BUDGET**, not a fixed cell count: `cell = max(MIN_CELL_MM, ceil(sqrt(area /
 * MAX_CELLS)))`, so resolution scales with the plan's area instead of being divided
 * out of it (ADR 0008 addendum). A fixed count made every measurement scale-relative —
 * at 100 × 60 m the cell reached ~775 mm, so a 900 mm door was one cell, the 300 mm
 * body-radius erosion was a third of a cell, and every clear width quantised to the
 * same number: a compliant 1.8 m corridor and an illegal 0.9 m one read identically.
 *
 * `MIN_CELL_MM` keeps a dwelling at exactly the resolution it has always had (any plan
 * up to MAX_CELLS · MIN_CELL_MM² = 2500 m² sits on 100 mm cells), and `MAX_CELLS` caps
 * the work: total cells ≈ area / cell² ≤ MAX_CELLS whichever branch wins, so the budget
 * alone bounds the grid and **no per-axis clamp is needed** — a per-axis cap would
 * re-introduce exactly the scale-relative quantisation this replaces (it silently
 * coarsened one axis of a long building).
 */
const MIN_CELL_MM = 100;
const MAX_CELLS = 250_000;
/** Hard ceiling on nx·ny, for the thin-and-huge plans the area budget does not bound. */
const MAX_GRID_CELLS = 2_000_000;

/**
 * The nav-grid cell size (mm) for a plan of `areaMm2` — the one place the whole-plan
 * grid's resolution is decided. Closed-form, integral and monotonic in the area, so it
 * is deterministic and stable: the same plan always grids the same way.
 */
export function navCellSizeMm(areaMm2: number): number {
  return Math.max(MIN_CELL_MM, Math.ceil(Math.sqrt(areaMm2 / MAX_CELLS)));
}

/**
 * Convert a cell's **body-centre freedom** — `hops` 4-connected steps from the nearest
 * clearance-eroded cell — into the clear width a walking body passes through there.
 *
 * The erosion has already inflated every obstacle by `bodyRadius`, so a free cell marks
 * where a body's CENTRE may stand and `(2·hops − 1)·cell` is the width of that centre
 * band, not of the passage. The passage is wider by exactly one body diameter, which is
 * the term this adds. Closed form, exact by construction and monotone in `hops`: leaving
 * it off subtracted the body radius twice and reported a 900 mm corridor as 300 mm, a
 * number nothing in the corridor had.
 *
 * A corollary worth stating rather than discovering: under this model no walkable route
 * can be narrower than `2·bodyRadius`, because a narrower one has no free cell at all
 * and is *sealed* rather than tight — which is why a sealed room is a reported fact
 * ({@link CirculationModel.blocked}) carrying the width of the best way in, and not an omission.
 */
export function centreFreedomToClearWidth(hops: number, cellMm: number, bodyRadiusMm: number): number {
  return Math.max(0, 2 * hops - 1) * cellMm + 2 * bodyRadiusMm;
}

/** Rooms that read as a living or dining space: their uses ({@link roomUses}: authored, else
 *  classified from the label), OR the same label classification even when the room authored
 *  other uses — so a "Kitchen / Dining" tagged only `uses kitchen` still counts here. The
 *  label half is {@link matchesLivingDining}, which is `classifyLabelUses` itself. */
export const isLivingOrDining = (r: RRoom): boolean => {
  const u = roomUses(r);
  return u.has("living") || u.has("dining") || matchesLivingDining(nameOrId(r));
};

export const r2 = (n: number): number => roundAway(n * 100) / 100;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Euclidean distance from a point to the nearest edge of an axis-aligned rect
 *  (0 inside). Used to inflate furniture footprints by the body radius. */
function footprintDistance(px: number, py: number, { rect, poly }: Pick<VerticalObstacle, "rect" | "poly">): number {
  const distance = distPointToRect(px, py, rect);
  if (!poly) return distance;
  return pointInPolygon(px, py, poly) ? 0 : distToPolygonEdge({ x: px, y: py }, poly);
}

function distPointToRect(px: number, py: number, r: BBox): number {
  const dx = Math.max(r.x - px, px - (r.x + r.w), 0);
  const dy = Math.max(r.y - py, py - (r.y + r.h), 0);
  return Math.hypot(dx, dy);
}

/** @internal The whole-plan nav grid; exported only so the grid searches' signatures can be. */
/** Record that `g` read the unequal pair `id` at its narrower leaf ({@link NavGrid.narrowLeaf}). */
function noteNarrowLeaf(g: NavGrid, id: string): void {
  if (!g.narrowLeaf) g.narrowLeaf = new Set();
  g.narrowLeaf.add(id);
}

/** An entrance a body of the grid's size does not fit through, and the width it is left
 *  ({@link leftAt}): the floor past it. */
export interface TightEntrance {
  id: string;
  cells: number[];
  clear: number;
  /** Has it a second gap a smaller body could take? */
  more: boolean;
}

/** A line across a passage as the grid holds it: of which room, by its index. A doorway's own cells can lie in another. */
export interface HeldPinch extends PassagePinch {
  passage: number;
}

/** Where the widest walks from outside start: a cell and the width the walk has there. Every cell the walk is
 *  measured from, and one in each further gap of a doorway that something divides. */
export interface WidthStarts {
  cells: number[];
  clear: number[];
  ids: string[];
  /** The gap a start is behind, where its doorway has several. */
  gaps: Array<Gap | undefined>;
  /** By cell, the gap of such a doorway that a walk over it goes through, and the entrance: the narrowest there. Its
   *  width is in the grid's `clearMm`. */
  over: Map<number, { id: string; gap: Gap }>;
  /** By cell, the line between two sides of a passage ({@link NavGrid.pinches}) already crossed on the way in to it. */
  lines: Map<number, HeldPinch>;
}

/** A nav grid built once and shared ({@link computeCirculation}'s `navCache`). */
export interface NavCache {
  grid?: NavGrid | null;
  /** Door ids where the column-free stretch limits the walk, shared by both entrance views. */
  columnGaps?: Map<string, number>;
  /** What holds each entrance narrower than its door is clear. */
  entranceBy?: Map<string, EntranceLeft>;
  /** The sides each lift is entered on, which that grid was built with ({@link liftSidesAmong}). */
  lifts?: ReadonlyMap<string, RectEdge[]>;
  /** The rooms' floors on that grid ({@link roomFloors}). */
  floors?: { roomCells: number[][]; seed: Point[]; poles: Point[][] };
}

/**
 * A work counter a caller hands {@link buildNav}: the cells of every grid it builds are added to
 * `navCells` (lint's per-run `LintWork`, `src/lint/work.ts`). A probe may refuse a grid
 * before allocation. Cache hits neither reserve nor increment the count.
 */
export interface NavStats extends DoorwayWork, PassageWork {
  navCells: number;
  reserveNavCells?: (cells: number) => void;
  /** What the sides of the passages are read on, where several runs walk one set of walls and doorways: read once for
   *  all of them, and refused for all or for none. Else each run's own. */
  passages?: PassageWork;
  /** Optional smaller allowance for the entrance scan on each grid. */
  entranceSteps?: number;
}

export interface NavGrid {
  minX: number;
  minY: number;
  cell: number;
  nx: number;
  ny: number;
  /** 1 when the cell centre is walkable (in a room, clear of eroded obstacles, or a
   *  carved threshold). */
  free: Uint8Array;
  /** Room index containing the cell centre, or −1 (walls / carved thresholds). */
  roomIdx: Int32Array;
  /** Clear width (mm) at the cell — coarse, from the distance-to-obstacle field. */
  clearMm: Float64Array;
  /** Room indices that got at least one CARVED threshold: a connector between two rooms
   *  whose Manhattan run through the wall band was actually opened. A room absent here
   *  has no modeled way in on this grid at all — every threshold across its doorways was
   *  refused, obstructed on one side or the other. Read only to give an unmeasured room
   *  an honest reason ({@link UnmeasuredRoom}); never by the routing itself. */
  carved: Set<number>;
  /** 1 on a cell a threshold carve opened — not walkable before any connector carved (a
   *  wall-band cell), though it may lie inside a room's rectangle. A room's cells — where it
   *  is reached and where a key route starts — are its floor WITHOUT these (`roomCells`,
   *  `buildNav`). Absent on a hand-built grid, where nothing was carved. */
  opened?: Uint8Array;
  /** Per opened cell, the ids of the connectors whose carve opened it (a cell two doorways
   *  share lists both). Bookkeeping only — nothing measured reads it; `roomBottlenecks`
   *  reports it so a caller can tell which doorways a walk passed. */
  openedBy?: Map<number, string[]>;
  /** 1 on a floor cell furniture closes ({@link seedCells}). Absent on a hand-built grid. */
  floorEroded?: Uint8Array;
  /** The ids of the unequal pairs read at their narrower leaf, furniture leaving only that one
   *  ({@link narrowerLeaf}): a doorway between rooms when it is carved, an entrance when a walk is
   *  seeded at it. Bookkeeping only: nothing measured reads it; `W_PATH_TOO_NARROW` names such a
   *  pair by it (card RM9.541). */
  narrowLeaf?: Set<string>;
  /** 1 for a room, by its index, that is walked into and never through: no search from the entrance steps from
   *  its floor onto a cell outside it ({@link leavesDeadEnd}). Absent where every room may be crossed. */
  deadEnd?: Uint8Array;
  /** On a cell of a passage that a line between two of its sides runs over, the shortest such line
   *  ({@link passagePinches}): no walk is wider there. */
  pinches?: Map<number, HeldPinch>;
  /** What each cell read that those lines narrowed, before they did. */
  unheld?: Map<number, number>;
  /** The sides of the storey's passages were too many to read: `pinches` is not there, and a walk may be narrower. */
  sidesUnread?: true;
}

/** `g` with the rooms of `ids` walked into and never through; `g` itself with none. */
function withDeadEnds(g: NavGrid, rooms: readonly RRoom[], ids: ReadonlySet<string> | undefined): NavGrid {
  return ids?.size ? { ...g, deadEnd: Uint8Array.from(rooms, (r) => (ids.has(r.id) ? 1 : 0)) } : g;
}

/** Does the step from `u` to `v` leave a room that is no way through? */
export function leavesDeadEnd(g: NavGrid, u: number, v: number): boolean {
  const from = g.roomIdx[u]!;
  return from >= 0 && g.deadEnd![from] === 1 && g.roomIdx[v] !== from;
}

/**
 * The cells along one axis whose CLOSED span holds coordinate `v` (relative to the grid's
 * origin), as an inclusive index range, clamped into the grid: one cell, or the two either
 * side of a lattice line `v` lies exactly on. Flooring alone would put a point on a line on
 * its +x/+y side — a page-order choice a turn or a flip does not preserve.
 */
function axisCells(v: number, cell: number, n: number): [number, number] {
  const f = Math.floor(v / cell);
  const hi = clamp(f, 0, n - 1);
  return [f * cell === v ? clamp(f - 1, 0, n - 1) : hi, hi];
}

/**
 * Step inward from a connector on a room edge to the first free cells of that room
 * (mirrors occupancy.ts' inward seeding), as a sorted set of cell indices. Empty when the
 * doorway's inward run is sealed by furniture, so a blocked doorway simply yields no seed.
 *
 * `floorEroded` (a connector's threshold, from {@link buildGrid}) seals the rectangle walk at
 * the room's first eroded FLOOR cell: it stops there and seeds nothing beyond. Without it the
 * walk stepped on through the eroded cells to whatever free cell lay past them — past a
 * fixture, or a stair's whole footprint — and the carve from that far seed stamped the
 * doorway's width on a cell nowhere near the doorway (hillside-villa's landing: `d_en2_corr`'s
 * 640 on the passage under the flight). The walk still crosses the wall band, eroded or not:
 * a halo reaching through a wall from furniture in the next room does not stand in the
 * doorway. An exterior entrance uses the same mask.
 *
 * The walk starts from EVERY cell whose closed square holds `at` ({@link axisCells}): one
 * cell for a point strictly inside a cell, and then the set is the single cell the walk
 * reaches; two for a point on a lattice line (four at a crossing), and then it holds what
 * each side's walk reaches. Flooring the point to one cell put a doorway on a line on its
 * +x/+y side, so a turned or flipped plan seeded the other side — the same doorway, a walk
 * origin a cell (or, across a wall band or eroded cells, several) away. The set is the same however the plan
 * is turned or flipped (backlog E.6/E.7/E.10).
 *
 * A POLYGON room is walked into the same way from a side of it square to the page
 * ({@link inwardFrom}), so an L answers as the rectangle does. Only a slanted or curved side
 * gives the walk no direction to take. There it takes the room's nearest floor to the doorway,
 * scanned by increasing Chebyshev ring about the cells that hold `at`: EVERY cell at the nearest
 * distance in the first ring that has one (a row-major first would be a page-order pick among
 * equidistant cells), and of those only the free ones, so floor behind a piece is never a start.
 *
 * `bandMm` is how far the search may look BEYOND the adjacency tolerance: a connector
 * sits on its host wall's CENTRELINE, so a room's floor begins half a wall thickness
 * away from it and a thick host puts every free cell out of a tolerance-sized reach.
 * The walk then starts at the face ({@link ontoFace}). The ring scan looks that much
 * further, which changes nothing where a nearer ring has floor.
 */
function seedCells(
  g: NavGrid,
  at: Point,
  rb: RoomBox,
  roomIndex: number,
  tol: number,
  bandMm = 0,
  floorEroded = g.floorEroded,
  hostAlongX?: boolean,
  pay?: (steps: number) => boolean,
): number[] {
  // Project only across the host, never past a jamb into a room beside the doorway.
  // The threshold and the floor each round by up to half a frame unit. The wall thickness stays exact.
  // An odd whole-mm wall may also have been paired with its independently rounded half.
  if (bandMm > tol && hostAlongX !== undefined)
    at = ontoFace(
      rb,
      at,
      tol,
      hostAlongX,
      (across) => across <= bandMm + FRAME_QUANTUM_MM || (bandMm % 1 === 0.5 && across === bandMm + 0.5),
    );
  if (rb.poly && pay && !pay(Math.ceil(rb.poly.length / RING_READS_PER_STEP))) return [];
  const { dx, dy } = inwardFrom(rb, at, tol, hostAlongX);
  const [x0, x1] = axisCells(at.x - g.minX, g.cell, g.nx);
  const [y0, y1] = axisCells(at.y - g.minY, g.cell, g.ny);
  if (rb.poly && dx === 0 && dy === 0) {
    // Ring 0 is the cells holding `at`, so a point on a line is equidistant, in rings,
    // from both sides of it.
    const ring = (s: number, lo: number, hi: number): number => (s < lo ? lo - s : s > hi ? s - hi : 0);
    const reach = Math.ceil((tol + bandMm) / g.cell) + 2;
    for (let rad = 0; rad <= reach; rad++) {
      const xMin = Math.max(0, x0 - rad);
      const xMax = Math.min(g.nx - 1, x1 + rad);
      const yMin = Math.max(0, y0 - rad);
      const yMax = Math.min(g.ny - 1, y1 + rad);
      if (pay && !pay((xMax - xMin + 1) * (yMax - yMin + 1))) return [];
      let best: number[] = [];
      let bestD = Infinity;
      for (let sy = yMin; sy <= yMax; sy++) {
        for (let sx = xMin; sx <= xMax; sx++) {
          if (Math.max(ring(sx, x0, x1), ring(sy, y0, y1)) !== rad) continue;
          const k = sy * g.nx + sx;
          // The nearest floor includes eroded cells in the distance comparison, but never a
          // carved threshold as floor.
          if (g.roomIdx[k] !== roomIndex || g.opened?.[k] || (!g.free[k] && !floorEroded?.[k])) continue;
          const c = centreOf(g, k);
          const d = (c.x - at.x) ** 2 + (c.y - at.y) ** 2;
          if (d < bestD) {
            bestD = d;
            best = [];
          }
          if (d === bestD && g.free[k]) best.push(k);
        }
      }
      if (bestD < Infinity) return best;
    }
    return [];
  }
  const out = new Set<number>();
  for (let iy = y0; iy <= y1; iy++) {
    for (let ix = x0; ix <= x1; ix++) {
      const k = walkInward(g, ix, iy, dx, dy, roomIndex, floorEroded, pay);
      if (k >= 0) out.add(k);
    }
  }
  return [...out].sort((a, b) => a - b);
}

/** {@link seedCells}' rectangle walk from one start cell: step (dx, dy) until the first
 *  free cell of the room, or −1 at the grid's edge — or, given `floorEroded`, at the room's
 *  first eroded floor cell. */
function walkInward(
  g: NavGrid,
  ix: number,
  iy: number,
  dx: number,
  dy: number,
  roomIndex: number,
  floorEroded: Uint8Array | undefined,
  pay?: (steps: number) => boolean,
): number {
  for (let step = 0; step < g.nx + g.ny; step++) {
    if (pay && !pay(1)) break;
    const sx = clamp(ix + dx * step, 0, g.nx - 1);
    const sy = clamp(iy + dy * step, 0, g.ny - 1);
    const k = sy * g.nx + sx;
    if (g.roomIdx[k] === roomIndex) {
      if (floorEroded?.[k]) break;
      if (g.free[k] && !g.opened?.[k]) return k;
    }
    const atX = dx === 0 || sx === (dx > 0 ? g.nx - 1 : 0);
    const atY = dy === 0 || sy === (dy > 0 ? g.ny - 1 : 0);
    if (atX && atY) break;
  }
  return -1;
}

/** Centre of a cell in mm. */
export function centreOf(g: NavGrid, k: number): { x: number; y: number } {
  const ix = k % g.nx;
  const iy = (k - ix) / g.nx;
  return { x: g.minX + (ix + 0.5) * g.cell, y: g.minY + (iy + 0.5) * g.cell };
}

/**
 * Where a person steps off an arriving shaft: free cells of room `roomIndex` at each of the
 * run's ARRIVAL edges — the head of the flight they came by (`arrivalRuns` in `vertical.ts`,
 * read off the run's `_tail` through `place`, so a turned or mirrored flight is stepped off at
 * the image of its authored end). The nav grid lifts the run's body-radius halo outside its
 * arrival edge as well as its entry edges ({@link withArrivalEdges}), so a person can stand
 * where they step off.
 *
 * **Whether there is a landing is decided on the plan, not on the grid.** `open` probes the
 * plan's geometry just beyond the edge ({@link landingProbe}); a cell that does not divide the
 * plan (`navCellSizeMm` above 100 mm) puts its centres in different places in a turned or
 * flipped frame, so reading "is the landing covered?" off cell centres made the same storey
 * measured in some frames and `unreachable` in others. The probe's points and tests are
 * what a turn or flip carries onto each other, so the verdict is the same in every frame.
 *
 * **Where the walk starts, given a landing.** The free cells of the ONE row (or column)
 * directly in front of the edge: beyond a `bottom` edge at `y1`, the centres with
 * `y1 < cy ≤ y1 + cell` (`top` mirrors it), within the edge's CLOSED span — a predicate on
 * cell centres, the same set however the plan is turned or flipped on a lattice-aligned grid.
 * When the grid's phase leaves that row with no free cell, the free cells of the room NEAREST
 * the edge segment instead: within `ceil(bodyRadius / cell) + 1` cells of it, on its outer
 * side or along the run's flanks (never behind it), every cell at the least distance kept.
 *
 * **Sealed.** No landing — a head against a wall, under a void, behind furniture — seeds
 * nothing, exactly as a front door whose doorway is sealed seeds nothing. Sorted by cell
 * index.
 */
function landingCells(
  g: NavGrid,
  flight: Pick<RVertical, "at" | "size">,
  edges: readonly RectEdge[],
  roomIndex: number,
  bodyRadius: number,
  /** Is there floor a body can stand on at this plan point (see {@link landingProbe})? */
  open: (p: Point, edge: Point) => boolean,
): number[] {
  const r = verticalRect(flight);
  const x0 = r.x;
  const x1 = r.x + r.w;
  const y0 = r.y;
  const y1 = r.y + r.h;
  /** Cell indices along one axis whose centres satisfy `ok`, over the window [lo, hi]
   *  widened by one cell (the exact test runs per index). */
  const span = (lo: number, hi: number, origin: number, n: number, ok: (c: number) => boolean): number[] => {
    const out: number[] = [];
    const i0 = Math.max(0, Math.floor((lo - origin) / g.cell) - 1);
    const i1 = Math.min(n - 1, Math.ceil((hi - origin) / g.cell) + 1);
    for (let i = i0; i <= i1; i++) if (ok(origin + (i + 0.5) * g.cell)) out.push(i);
    return out;
  };
  const out = new Set<number>();
  for (const e of edges) {
    const horizontal = e === "top" || e === "bottom";
    const at = e === "top" ? y0 : e === "bottom" ? y1 : e === "left" ? x0 : x1;
    const sign = e === "top" || e === "left" ? -1 : 1;
    const [a0, a1] = horizontal ? [x0, x1] : [y0, y1];
    // Is there a landing at all? Nine evenly spaced points along the edge, just beyond it.
    let landing = false;
    for (let i = 0; i <= 8 && !landing; i++) {
      const q = a0 + ((a1 - a0) * i) / 8;
      const p = at + sign * LANDING_PROBE_MM;
      landing = open(horizontal ? { x: q, y: p } : { x: p, y: q }, horizontal ? { x: q, y: at } : { x: at, y: q });
    }
    if (!landing) continue; // sealed
    const [pOrigin, pN, qOrigin, qN] = horizontal ? [g.minY, g.ny, g.minX, g.nx] : [g.minX, g.nx, g.minY, g.ny];
    const cellAt = (ip: number, iq: number): number => (horizontal ? ip * g.nx + iq : iq * g.nx + ip);
    // The landing row: centres beyond the edge by at most one cell, within its closed span.
    const rowP = span(at - g.cell, at + g.cell, pOrigin, pN, (c) =>
      sign < 0 ? c >= at - g.cell && c < at : c > at && c <= at + g.cell,
    );
    const rowQ = span(a0, a1, qOrigin, qN, (c) => c >= a0 && c <= a1);
    const row: number[] = [];
    for (const ip of rowP) {
      for (const iq of rowQ) {
        const k = cellAt(ip, iq);
        if (g.roomIdx[k] === roomIndex && g.free[k]) row.push(k);
      }
    }
    if (row.length > 0) {
      for (const k of row) out.add(k);
      continue;
    }
    // The nearest free cells of the room to the edge segment, on its outer side or along
    // the run's flanks (never behind the run), within the reach.
    const reach = (Math.ceil(bodyRadius / g.cell) + 1) * g.cell;
    const far = e === "top" ? y1 : e === "bottom" ? y0 : e === "left" ? x1 : x0;
    const lo = sign < 0 ? at - reach : Math.max(far, at - reach);
    const hi = sign < 0 ? Math.min(far, at + reach) : at + reach;
    const perp = span(lo, hi, pOrigin, pN, (c) => c >= lo && c <= hi);
    const along = span(a0 - reach, a1 + reach, qOrigin, qN, (c) => c >= a0 - reach && c <= a1 + reach);
    let best: number[] = [];
    let bestD = Number.POSITIVE_INFINITY;
    for (const ip of perp) {
      for (const iq of along) {
        const k = cellAt(ip, iq);
        if (g.roomIdx[k] !== roomIndex || !g.free[k]) continue;
        const c = centreOf(g, k);
        const dp = Math.abs((horizontal ? c.y : c.x) - at);
        const q = horizontal ? c.x : c.y;
        const dq = q < a0 ? a0 - q : q > a1 ? q - a1 : 0;
        const d = Math.hypot(dp, dq);
        if (d < bestD) {
          bestD = d;
          best = [k];
        } else if (d === bestD) best.push(k);
      }
    }
    for (const k of best) out.add(k);
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * How far beyond an arrival edge {@link landingCells} probes for a landing (mm).
 *
 * The probe is a SAMPLED test: nine points evenly spaced along the edge (about 112 mm apart
 * on a 900 mm flight), each this far out. An obstruction narrower than the spacing between
 * two probe points can sit between them unseen, and a free slot narrower than it can be
 * missed, reading the landing as sealed. And only this depth is probed: floor 1 mm deep
 * counts as a landing whatever stands a few millimetres farther out (a partition 50 mm
 * beyond the head). A probe one body radius deep (a body must fit) was measured and not
 * taken: it sealed `examples/two-storey.arch`'s upper landing as then drawn — a 200 mm strip
 * between its gallery void and the stair head, which every shipped measurement read as
 * walkable (the void now spans the stairwell; `W_STAIR_HEAD_VOID` reports such a head).
 */
const LANDING_PROBE_MM = 1;

/**
 * The landing test {@link landingCells} probes with, on the plan's geometry (the nav
 * extent's frame): is point `p` floor a body can stand on in room `roomIndex`? It must be in
 * that room (the first room whose shape holds it, as the grid assigns a cell), outside every
 * wall's band unless it lies within a door or opening of its width, farther than the body
 * radius from every solid furniture footprint, outside every void, and outside every OTHER
 * vertical run's footprint and the halo it keeps (lifted outside its entry edges) — the
 * same obstacles the grid erodes, asked of a point instead of a cell centre. `runs` are those
 * obstacles; a block stair's own pieces are among them, all but the flight stepped off.
 */
function landingProbe(
  roomIndex: number,
  rects: readonly RoomBox[],
  walls: readonly RWall[],
  connectors: ReadonlyArray<RDoor | ROpening>,
  furniture: readonly RFurniture[],
  voids: readonly RVoid[],
  runs: readonly VerticalObstacle[],
  bodyRadius: number,
  atFoot: boolean,
): (p: Point, edge: Point) => boolean {
  const solid = solidFurniture(furniture as RFurniture[]).flatMap(bodiesOf);
  const holes = voids.map((v) => rectOf(v));
  const reaches = walls.map(capReach);
  const inBox = (p: Point, rb: RoomBox): boolean =>
    rb.poly ? pointInPolygon(p.x, p.y, rb.poly) : pointInRect(p.x, p.y, rb);
  return (p, edge) => {
    // A stairwell may end exactly on the last riser. Test its own boundary
    // there and keep probing beyond it for walls, furniture and voids.
    if (atFoot ? !inBox(edge, rects[roomIndex]!) : rects.findIndex((rb) => inBox(p, rb)) !== roomIndex) return false;
    for (const [wi, w] of walls.entries()) {
      const half = w.thickness / 2;
      const segs = hasClosingSegment(w) ? w.points.length : w.points.length - 1;
      for (let s = 0; s < segs; s++) {
        const a = w.points[s]!;
        const b = w.points[(s + 1) % w.points.length]!;
        const arc = w.arcs?.[s];
        const d = arc ? distPointToArc(p, arc) : distPointToSeg(p.x, p.y, a.x, a.y, b.x, b.y);
        if (d > half || runsOnTo(a, b, arc, half, reaches[wi]!(s))?.(p.x, p.y) === false) continue;
        // A wall's band is floor where a door or opening is cut through THIS segment of it:
        // a connector hosted here, within half its width of it along the segment (arc
        // length on a curve). Another wall's door never opens this band.
        const along = (q: Point): number =>
          arc
            ? arcAngleOffset(arc, q) * arc.r
            : ((q.x - a.x) * (b.x - a.x) + (q.y - a.y) * (b.y - a.y)) / Math.hypot(b.x - a.x, b.y - a.y);
        const cut = connectors.some(
          (c) => c.host?.wallId === w.id && c.host.index === s && Math.abs(along(p) - along(c.at)) <= c.width / 2,
        );
        if (!cut) return false;
      }
    }
    for (const f of solid) {
      if (distPointToRect(p.x, p.y, f.rect) > bodyRadius) continue;
      if (f.poly) chargeSteps(f.poly.length);
      if (footprintDistance(p.x, p.y, f) <= bodyRadius) return false;
    }
    for (const h of holes) if (pointInRect(p.x, p.y, h)) return false;
    for (const o of runs) {
      if (pointInRect(p.x, p.y, o.rect)) return false;
      if (outsideOpenEdge(p.x, p.y, o.rect, o.open)) continue;
      if (distPointToRect(p.x, p.y, o.rect) <= bodyRadius) return false;
    }
    return true;
  };
}

/** The width of a flight across the edge a person arrives over — the flight's width, as a
 *  doorway's clear width is the opening they come in through. `describe().access` seeds an
 *  arrival room at the same width (PS0.3), so the two cannot disagree about it. */
export function runWidth(f: RVertical, e: RectEdge): number {
  const across = e === "top" || e === "bottom" ? f.size.w : f.size.h;
  // A stair's flight `width`, when written narrower than its footprint, is what a person passes.
  return f.kind === "stair" && f.width > 0 && f.width < across ? f.width : across;
}

/** The midpoint of a flight's arrival edge — the model header's point for a storey walked
 *  from a shaft, as a front door's `at` is for one walked from the street. */
function entryMidpoint(f: Pick<RVertical, "at" | "size">, e: RectEdge): Point {
  const r = verticalRect(f);
  if (e === "top") return { x: r.x + r.w / 2, y: r.y };
  if (e === "bottom") return { x: r.x + r.w / 2, y: r.y + r.h };
  if (e === "left") return { x: r.x, y: r.y + r.h / 2 };
  return { x: r.x + r.w, y: r.y + r.h / 2 };
}

/** The point a storey walked from shaft `a` is anchored at: the middle of the edge stepped off, or of the car
 *  where a lift opens on both flanks, neither of which comes first in a mirrored plan. */
const shaftPoint = (a: ShaftArrival): Point =>
  a.flight.kind === "elevator" && a.edges.length > 1
    ? { x: a.flight.at.x + a.flight.size.w / 2, y: a.flight.at.y + a.flight.size.h / 2 }
    : entryMidpoint(a.flight, a.edges[0]!);

/**
 * The vertical obstacles with each ARRIVING run's arrival edge(s) added to the edges its halo
 * is lifted outside. `townhouse`'s middle storey is the case: you step off the ground flight
 * at its head, while the storey's own `dir up` run lifts its halo only at its foot. Only a
 * storey walked from a shaft passes arrivals, so every other grid is built exactly as before.
 *
 * An obstacle names its own run: a block stair gives one obstacle per piece, so the obstacles do
 * not line up with the runs. The edges belong to the flight stepped off ({@link steppedOff}), which
 * on a block climbing on from here is not the piece that is open.
 *
 * A second run drawn on the stepped-off flight's own rectangle ({@link standsOn}: the flight up and
 * the flight down of one stairwell under two ids) takes the edges too. It is the same piece of
 * floor, and its halo across the head would otherwise seal the landing of the flight that arrives.
 */
function withArrivalEdges(obstacles: VerticalObstacle[], arrivals: readonly ShaftArrival[]): VerticalObstacle[] {
  if (arrivals.length === 0) return obstacles;
  return obstacles.map((ob) => {
    // Every arrival it is, or stands on: with two stairs on one rectangle each may arrive, by its own
    // edge, and taking the first alone made the grid depend on which was written first.
    const extra: RectEdge[] = [];
    for (const a of arrivals) {
      if (!steppedOff(ob, a) && !standsOn(ob, a)) continue;
      for (const e of a.edges) if (!ob.open.includes(e) && !extra.includes(e)) extra.push(e);
    }
    return extra.length > 0 ? { ...ob, open: [...ob.open, ...extra] } : ob;
  });
}

/** A shaft a storey with no exterior entrance is reached by, and the room it lands in
 *  ({@link ArrivingRun.room} — the room `verticalReach` names as an arrival room), read beyond the
 *  edge of the flight stepped off. */
export interface ShaftArrival {
  run: RVertical;
  /** The edge(s) a person steps off across ({@link ArrivingRun.edges}); never empty. */
  edges: readonly RectEdge[];
  /** The flight those are edges of ({@link ArrivingRun.flight}). */
  flight: RVertical;
  roomId: string;
}

/**
 * Is `ob` the obstacle arrival `a` steps off? The run's open one, unless a block stair stands on
 * either stop, when it is the piece that stands where the flight does. A stop that draws no such
 * piece has no obstacle to step off: the flight that reaches it ends in the open.
 */
function steppedOff(ob: VerticalObstacle, a: ShaftArrival): boolean {
  if (ob.run !== a.run.id) return false;
  if (a.flight === a.run) return ob.open.length > 0;
  return sameRect(ob.rect, a.flight);
}

/** Is `ob` another run's obstacle on the very rectangle of the flight arrival `a` steps off? */
function standsOn(ob: VerticalObstacle, a: ShaftArrival): boolean {
  return ob.run !== undefined && ob.run !== a.run.id && sameRect(ob.rect, a.flight);
}

/** Is `r` flight `f`'s own rectangle? */
function sameRect(r: BBox, f: Pick<RVertical, "at" | "size">): boolean {
  return r.x === f.at.x && r.y === f.at.y && r.w === f.size.w && r.h === f.size.h;
}

/** The arriving runs that land in a room of `rooms`, each at the flight stepped off. */
export function landedOn(arrivals: readonly ArrivingRun[], rooms: readonly RRoom[]): ShaftArrival[] {
  const out: ShaftArrival[] = [];
  if (arrivals.length === 0) return out;
  // The room is read where the arrivals are, with the storey's walls ({@link ArrivingRun.room}).
  const known = new Set(rooms.map((r) => r.id));
  for (const { run, edges, flight, room, otherLanding } of arrivals) {
    if (room !== null && known.has(room) && edges.length > 0) out.push({ run, edges, flight, roomId: room });
    if (otherLanding && known.has(otherLanding.room) && otherLanding.edges.length > 0)
      out.push({ run, edges: otherLanding.edges, flight: otherLanding.flight, roomId: otherLanding.room });
  }
  return out;
}

/** Arrivals moved into the nav extent's frame with the plan ({@link toExtentFrame}). A run that is
 *  its own flight stays so, which is how {@link steppedOff} tells it from a block's. */
export function shaftsInFrame(origin: Point, landed: readonly ShaftArrival[]): ShaftArrival[] {
  const move = (v: RVertical): RVertical => toExtentFrame(origin, { ...NO_ELEMENTS, verticals: [v] }).verticals[0]!;
  return landed.map((a) => {
    const run = move(a.run);
    return { run, edges: a.edges, flight: a.flight === a.run ? run : move(a.flight), roomId: a.roomId };
  });
}

/**
 * The cells a Manhattan carve from seed `a` to seed `b` would open through the wall band
 * that separates them — or null when the run meets a furniture-eroded cell, since we
 * never carve through furniture. Pure: the caller applies the result, so a blocked
 * attempt leaves no half-open slit behind and another threshold point can be tried.
 */
function carvePath(g: NavGrid, eroded: Uint8Array, a: number, b: number, xFirst = true): number[] | null {
  let ax = a % g.nx;
  let ay = (a - ax) / g.nx;
  const bx = b % g.nx;
  const by = (b - bx) / g.nx;
  const cells: number[] = [];
  const step = (x: number, y: number): boolean => {
    const k = y * g.nx + x;
    if (eroded[k]) return false;
    cells.push(k);
    return true;
  };
  const alongX = (): boolean => {
    while (ax !== bx) {
      ax += ax < bx ? 1 : -1;
      if (!step(ax, ay)) return false;
    }
    return true;
  };
  const alongY = (): boolean => {
    while (ay !== by) {
      ay += ay < by ? 1 : -1;
      if (!step(ax, ay)) return false;
    }
    return true;
  };
  const ok = xFirst ? alongX() && alongY() : alongY() && alongX();
  return ok ? cells : null;
}

/**
 * The seed pairs a threshold carves between: every `a` with each `b` at the least Manhattan
 * (cell) distance from it, and every `b` with each `a` nearest it — a relation defined by
 * distance alone, so the pairs of a turned or flipped plan are the images of these. A
 * doorway straight across a wall pairs each column with the column facing it.
 */
function nearestPairs(g: NavGrid, as: readonly number[], bs: readonly number[]): Array<[number, number]> {
  const man = (p: number, q: number): number =>
    Math.abs((p % g.nx) - (q % g.nx)) + Math.abs(Math.floor(p / g.nx) - Math.floor(q / g.nx));
  const keep = new Set<string>();
  const out: Array<[number, number]> = [];
  const add = (a: number, b: number): void => {
    const k = `${a},${b}`;
    if (keep.has(k)) return;
    keep.add(k);
    out.push([a, b]);
  };
  for (const a of as) {
    const d = minOf(bs.map((b) => man(a, b)));
    for (const b of bs) if (man(a, b) === d) add(a, b);
  }
  for (const b of bs) {
    const d = minOf(as.map((a) => man(a, b)));
    for (const a of as) if (man(a, b) === d) add(a, b);
  }
  return out;
}

/**
 * Threshold points to try across one connector's opening: its centre **first** (so any
 * plan whose thresholds already carve is unaffected), then alternating outward along the
 * wall in whole cells, bounded by `clear`, the width a walk may use: the connector's own clear
 * width, or two leaves' whole span ({@link pairSpan}, RM1.3c; {@link doubleSpan}).
 *
 * A connector is a WIDTH, not a point. While the cell was scale-relative that made no
 * difference — the opening was about one cell wide — but at a real resolution a 4 m
 * opening spans a couple of dozen cells, and a fixture parked across one half of it must
 * not read as sealing the whole of it (the museum's servery covers 6 m of the cafe's 4 m
 * threshold; the other half is walkable and now measures that way).
 */
function thresholdPoints(
  g: NavGrid,
  at: Point,
  rb: RoomBox,
  clear: number,
  tol: number,
  /** The host wall runs along x (`true`) or y (`false`); unknown for a slanted or curved host. */
  hostAlongX?: boolean,
): Point[] {
  const point = thresholdSampler(g, at, rb, tol, hostAlongX);
  const out = [at];
  for (let i = 1; i <= thresholdSteps(g, clear); i++) out.push(point(i), point(-i));
  return out;
}

const thresholdSteps = (g: NavGrid, clear: number): number => Math.floor(Math.max(0, clear / 2 - g.cell / 2) / g.cell);

/** Signed offsets in cells. An entrance can stop before sampling the rest of the doorway. */
function thresholdSampler(g: NavGrid, at: Point, rb: RoomBox, tol: number, hostAlongX?: boolean) {
  // A polygon room's opening runs along whichever of ITS edges the connector sits on —
  // at any angle — so the walk direction is that edge's unit vector rather than a
  // choice between the two bbox axes. A host square to the page already says which.
  if (rb.poly && hostAlongX === undefined) {
    let ux = 1;
    let uy = 0;
    let bestD = Infinity;
    for (const [a, b] of polygonEdges(rb.poly)) {
      const d = distPointToSeg(at.x, at.y, a.x, a.y, b.x, b.y);
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (d < bestD && len > 0) {
        bestD = d;
        ux = (b.x - a.x) / len;
        uy = (b.y - a.y) / len;
      }
    }
    return (i: number): Point => ({ x: at.x + ux * (i * g.cell), y: at.y + uy * (i * g.cell) });
  }
  // The connector lies on a shared room edge; a horizontal edge means it spans in x.
  const spansX =
    hostAlongX !== undefined ? hostAlongX : Math.abs(at.y - rb.y) <= tol || Math.abs(at.y - (rb.y + rb.h)) <= tol;
  return (i: number): Point => (spansX ? { x: at.x + i * g.cell, y: at.y } : { x: at.x, y: at.y + i * g.cell });
}

/**
 * Can the grid tell how much of a leaf furniture leaves? A cell over half the body's radius (a plan past
 * 5,625 m²) is too coarse to: standing places are then a cell apart with nothing between them, and an
 * unequal pair of leaves is read as its wider leaf, furniture or none (RM9.519).
 */
const readsLeaves = (g: NavGrid): boolean => g.cell <= DEFAULT_BODY_RADIUS_MM / 2;

/**
 * Is a cell's centre inside a doorway `width` wide about `pts[0]`, along the way `pts`
 * ({@link thresholdPoints}) run? On a slanted or curved side a polygon room is seeded by the nearest free cells in
 * any direction ({@link seedCells}), so a point near a jamb finds the floor past it, which is no way through the door
 * (RM9.519).
 */
function inDoorway(g: NavGrid, pts: readonly Point[], width: number): (k: number) => boolean {
  const [at, next] = pts;
  if (!at || !next) return () => true;
  const dx = next.x - at.x;
  const dy = next.y - at.y;
  const half = (width / 2 + 1e-6) * Math.hypot(dx, dy);
  return (k) => {
    const c = centreOf(g, k);
    return Math.abs((c.x - at.x) * dx + (c.y - at.y) * dy) <= half;
  };
}

/** Find the nearest starts on each separate patch of floor inside a doorway. Number a
 * room's components only on the first usable start. A second door reuses them.
 * Do not join patches through a carved doorway or a neighbouring room. */
function entranceReader(g: NavGrid, floors: number[][], tol: number, radius: number, allowance = MAX_EVAL_STEPS) {
  let left = Math.min(allowance, MAX_EVAL_STEPS);
  const pay = (steps: number): boolean => {
    left -= steps;
    if (left < 0) return false;
    chargeSteps(steps);
    return true;
  };
  let labels: Int32Array | undefined;
  const counts = new Map<number, number>();
  const labelFloor = (ri: number): boolean => {
    if (counts.has(ri)) return true;
    const cells = floors[ri]!;
    // One label per grid cell. Each room's floor is indexed once and queued once.
    if (!pay((labels ? 0 : g.free.length) + 2 * cells.length)) return false;
    labels ??= new Int32Array(g.free.length);
    const queue: number[] = [];
    const nb = new Int32Array(4);
    let count = 0;
    for (const k of cells) {
      if (labels[k] || g.opened?.[k]) continue;
      labels[k] = ++count;
      queue.length = 0;
      queue.push(k);
      for (let h = 0; h < queue.length; h++) {
        for (let i = 0, n = neighbours4(queue[h]!, g.nx, g.ny, nb); i < n; i++) {
          const v = nb[i]!;
          if (labels[v] || !g.free[v] || g.roomIdx[v] !== ri || g.opened?.[v]) continue;
          labels[v] = count;
          queue.push(v);
        }
      }
    }
    counts.set(ri, count);
    return true;
  };

  return (
    at: Point,
    ri: number,
    rb: RoomBox,
    band: number,
    alongX: boolean | undefined,
    span: number,
    doorway: number,
    narrower: NarrowerLeaf | undefined,
  ): { seeds: number[]; narrow?: boolean } | null => {
    const probe = (p: Point) => seedCells(g, p, rb, ri, tol, band, g.floorEroded, alongX, pay);
    const centre = probe(at);
    if (left < 0) return null;
    const steps = thresholdSteps(g, span);
    if (!narrower && centre.length) {
      if (!steps) return { seeds: centre };
      if (!labelFloor(ri)) return null;
      if (counts.get(ri) === 1) return { seeds: centre };
    }
    if (!pay(1 + (rb.poly?.length ?? 0))) return null;
    const point = thresholdSampler(g, at, rb, tol, alongX);
    const within = inDoorway(g, [at, point(1)], doorway);
    const starts = () => {
      const nearest = new Map<number, number>();
      const seeds = new Set<number>();
      return {
        seeds,
        complete: () => nearest.size === counts.get(ri),
        add(k: number, distance: number) {
          const part = labels![k]!;
          if (!nearest.has(part)) nearest.set(part, distance);
          if (nearest.get(part) === distance) seeds.add(k);
        },
      };
    };
    const any = starts();
    const leaf = narrower && starts();
    const spots: Point[] = [];
    // Always finish a tied pair before stopping. An unequal pair also needs the
    // full set of standing places to decide which leaf sets the clearance.
    for (let i = 0; i <= steps; i++) {
      if (!pay(i ? 2 : 1)) return null;
      for (const p of i ? [point(i), point(-i)] : [at]) {
        const cells = i ? probe(p) : centre;
        if (left < 0 || !pay(cells.length)) return null;
        for (const k of cells) {
          if (!within(k)) continue;
          if (!labelFloor(ri)) return null;
          any.add(k, i);
          if (narrower && leaf) {
            const c = centreOf(g, k);
            spots.push(c);
            if (narrower.isLeft([c], radius)) leaf.add(k, i);
          }
        }
      }
      if (!narrower && any.complete()) break;
    }
    if (!pay(spots.length)) return null;
    const narrow = narrower?.isLeft(spots, radius);
    const { seeds } = narrow && leaf ? leaf : any;
    if (!pay(seeds.size)) return null;
    return { seeds: [...seeds].sort((a, b) => a - b), narrow };
  };
}

/**
 * 4-connected uniform-cost BFS from `source`; returns hop distance + parent.
 *
 * @internal Exported for `test/path-algebra.test.ts`, which proves it equals the
 * `bestPaths` engine (unit `MIN_PLUS`, constant rank). Not re-exported by `src/index.ts`.
 */
export function bfs(g: NavGrid, source: number): { dist: Int32Array; parent: Int32Array } {
  const dist = new Int32Array(g.nx * g.ny).fill(-1);
  const parent = new Int32Array(g.nx * g.ny).fill(-1);
  dist[source] = 0;
  const queue = [source];
  const nb4 = new Int32Array(4);
  for (let h = 0; h < queue.length; h++) {
    const k = queue[h]!;
    for (let i = 0, m = neighbours4(k, g.nx, g.ny, nb4); i < m; i++) {
      const nb = nb4[i]!;
      if (g.free[nb] && dist[nb]! < 0) {
        dist[nb] = dist[k]! + 1;
        parent[nb] = k;
        queue.push(nb);
      }
    }
  }
  return { dist, parent };
}

/**
 * {@link bfs} from SEVERAL sources at once: the `MIN_PLUS` sum over the entrances, in one
 * pass. `dist` is the hop distance to the NEAREST source, `parent` the BFS tree toward it,
 * and `from[k]` the index (into `sources`) of the source cell `k` was reached from.
 *
 * Ties go to the LOWEST source index, and exactly so: the queue starts with the sources in
 * index order, so every BFS layer is ordered by `from`, and a cell first reached at
 * distance d is reached from the smallest-index source among its nearest ones. A source
 * repeated in the list keeps its first index. With one source this is {@link bfs} — same
 * queue, same neighbour order, same `dist` and `parent` — which is what keeps a
 * single-entrance plan byte-identical.
 */
export function bfsNearest(
  g: NavGrid,
  sources: readonly number[],
): { dist: Int32Array; parent: Int32Array; from: Int32Array } {
  const dist = new Int32Array(g.nx * g.ny).fill(-1);
  const parent = new Int32Array(g.nx * g.ny).fill(-1);
  const from = new Int32Array(g.nx * g.ny).fill(-1);
  const queue: number[] = [];
  sources.forEach((s, i) => {
    if (dist[s]! >= 0) return;
    dist[s] = 0;
    from[s] = i;
    queue.push(s);
  });
  const nb4 = new Int32Array(4);
  for (let h = 0; h < queue.length; h++) {
    const k = queue[h]!;
    for (let i = 0, m = neighbours4(k, g.nx, g.ny, nb4); i < m; i++) {
      const nb = nb4[i]!;
      if (g.free[nb] && dist[nb]! < 0 && !(g.deadEnd && leavesDeadEnd(g, k, nb))) {
        dist[nb] = dist[k]! + 1;
        parent[nb] = k;
        from[nb] = from[k]!;
        queue.push(nb);
      }
    }
  }
  return { dist, parent, from };
}

/**
 * Widest-path bottleneck from one or more `sources` to every cell: the maximum over
 * all routes of the minimum clear width along the route. This is the *unavoidable*
 * squeeze between the sources and a cell (e.g. the narrowest door you must pass), not
 * an artifact of the shortest path hugging a wall — a max-min Dijkstra, the cell-grid
 * analogue of the access graph's widest-path clear-width. Each source is seeded with
 * `seed` — one value for all (`+Infinity` for a room→room route, so the source room's
 * internal furniture-crowding never caps it), or one per source (the entrance walk: each
 * entrance at its OWN clear width, so the widest route from any entrance wins; a cell two
 * entrances share keeps the wider).
 * Deterministic: the best value per cell is unique, so the heap's tie order does not
 * affect the result. When `pinch` is supplied it is filled with, per cell, the index
 * of the limiting (narrowest) cell on that cell's widest route — used to place the
 * overlay's bottleneck marker. When `pred` is supplied it is filled with each reached
 * cell's predecessor on one widest route (−1 at a source), so a caller can walk it back.
 *
 * @internal Exported for `test/path-algebra.test.ts` (values equal the `MAX_MIN` engine).
 */
export function widestBottleneck(
  g: NavGrid,
  sources: readonly number[],
  seed: number | readonly number[],
  pinch?: Int32Array,
  pred?: Int32Array,
): Float64Array {
  const n = g.nx * g.ny;
  const best = new Float64Array(n).fill(-Infinity);
  const done = new Uint8Array(n);

  // Binary max-heap over (key = bottleneck-so-far, cell), on parallel arrays.
  const hk: number[] = [];
  const hv: number[] = [];
  // Plain temp swaps, not destructuring: a `[a,b]=[b,a]` here allocates an array per
  // swap, which at the grid's cell budget is the single hottest allocation in analysis.
  const swap = (i: number, j: number): void => {
    const tk = hk[i]!;
    hk[i] = hk[j]!;
    hk[j] = tk;
    const tv = hv[i]!;
    hv[i] = hv[j]!;
    hv[j] = tv;
  };
  const push = (key: number, cell: number): void => {
    hk.push(key);
    hv.push(cell);
    let i = hk.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (hk[p]! >= hk[i]!) break;
      swap(i, p);
      i = p;
    }
  };
  const pop = (): number => {
    const top = hv[0]!;
    const lastK = hk.pop()!;
    const lastV = hv.pop()!;
    if (hk.length > 0) {
      hk[0] = lastK;
      hv[0] = lastV;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let big = i;
        if (l < hk.length && hk[l]! > hk[big]!) big = l;
        if (r < hk.length && hk[r]! > hk[big]!) big = r;
        if (big === i) break;
        swap(i, big);
        i = big;
      }
    }
    return top;
  };

  sources.forEach((s, i) => {
    const v = typeof seed === "number" ? seed : seed[i]!;
    if (v > best[s]!) {
      best[s] = v;
      if (pinch) pinch[s] = s;
      if (pred) pred[s] = -1;
      push(v, s);
    }
  });

  const nb4 = new Int32Array(4);
  while (hk.length > 0) {
    const u = pop();
    if (done[u]) continue;
    done[u] = 1;
    for (let i = 0, m = neighbours4(u, g.nx, g.ny, nb4); i < m; i++) {
      const nb = nb4[i]!;
      if (!g.free[nb] || done[nb] || (g.deadEnd && leavesDeadEnd(g, u, nb))) continue;
      const cand = Math.min(best[u]!, g.clearMm[nb]!);
      if (cand > best[nb]!) {
        best[nb] = cand;
        // The limiting cell is nb when it is the new narrowest, else u's limiter.
        if (pinch) pinch[nb] = g.clearMm[nb]! < best[u]! ? nb : pinch[u]!;
        if (pred) pred[nb] = u;
        push(cand, nb);
      }
    }
  }
  return best;
}

/**
 * 4-connected hop distance from the nearest of `seeds` to every cell of an `nx` × `ny`
 * grid, walls and all (−1 when there is no seed). A multi-source BFS, so the result does
 * not depend on the seeds' order.
 *
 * @internal Exported for `test/path-algebra.test.ts` (multi-source `MIN_PLUS`).
 */
export function distanceTransform4(nx: number, ny: number, seeds: readonly number[]): Int32Array {
  const D = new Int32Array(nx * ny).fill(-1);
  const q: number[] = [];
  for (const k of seeds) {
    D[k] = 0;
    q.push(k);
  }
  const nb4 = new Int32Array(4);
  for (let h = 0; h < q.length; h++) {
    const k = q[h]!;
    for (let i = 0, m = neighbours4(k, nx, ny, nb4); i < m; i++) {
      const nb = nb4[i]!;
      if (D[nb]! < 0) {
        D[nb] = D[k]! + 1;
        q.push(nb);
      }
    }
  }
  return D;
}

/** Euclidean distance from a point to a segment. */
function distPointToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * The nav grid's EXTENT and resolution: the union of the room boxes, and the closed-form
 * cell size {@link navCellSizeMm} derives from its area. `null` for a plan with no room,
 * or one whose rooms span no area — the two cases that have no grid at all.
 *
 * Split out of {@link buildGrid} (which is its only production caller, and passes the
 * result straight back into the same locals it used to compute) so that
 * {@link rasteriseWallSegments} can be handed the same extent OUTSIDE a full grid build.
 * `test/nav-grid-residual.test.ts` is what needs that: it compares the wall mask against
 * the drawn wall solid, and must therefore see the whole mask — including the parts of
 * every wall that fall outside a room box, where `NavGrid.free` is `0` for a completely
 * unrelated reason. Not part of the public surface;
 * `src/index.ts` does not re-export it.
 */
export interface NavExtent {
  /** The corner the cells are laid from: half of what whole cells leave over in from the rooms' min corner. */
  minX: number;
  minY: number;
  /** The rooms' own width and height (mm), which the cells cover. */
  w: number;
  h: number;
  /** Cell size (mm) — `navCellSizeMm` of the extent's area. */
  cell: number;
  nx: number;
  ny: number;
}

/** {@link NavExtent} for a plan's rooms — see that interface for why it is separable. */
export function navExtent(rooms: readonly RRoom[]): NavExtent | null {
  const rects = rooms.map((r) => roomBox(r));
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const rb of rects) {
    minX = Math.min(minX, rb.x);
    minY = Math.min(minY, rb.y);
    maxX = Math.max(maxX, rb.x + rb.w);
    maxY = Math.max(maxY, rb.y + rb.h);
  }
  if (!Number.isFinite(minX)) return null;
  const W = maxX - minX;
  const H = maxY - minY;
  if (W <= 0 || H <= 0) return null;

  // A non-finite extent has no measurable grid: "unmeasured", like a plan with no room.
  if (!Number.isFinite(W) || !Number.isFinite(H)) return null;
  let cell = navCellSizeMm(W * H);
  // `W * H` can overflow to Infinity for a finite W and H; fall back to the longer side.
  if (!Number.isFinite(cell)) cell = Math.max(MIN_CELL_MM, Math.max(W, H));
  let nx = Math.max(1, Math.floor(W / cell));
  let ny = Math.max(1, Math.floor(H / cell));
  // The area budget bounds nx·ny only when both axes span at least one cell; a plan huge
  // on one axis and thin on the other is clamped to one cell on the thin axis and so
  // allocates W/cell cells. Past the hard cap the cell is DOUBLED (a coarser grid, still
  // one tiling of the same extent) until it fits. Unreachable for every real plan: the
  // budget keeps nx·ny near MAX_CELLS (250k), far under MAX_GRID_CELLS.
  while (nx * ny > MAX_GRID_CELLS) {
    cell *= 2;
    nx = Math.max(1, Math.floor(W / cell));
    ny = Math.max(1, Math.floor(H / cell));
  }
  // Whole cells rarely fit the rooms exactly. Laid from the min corner, the odd part all fell on the far side, so a
  // half turn put every cell centre somewhere else. The whole cells stand in the middle instead, and the strip left
  // along each side is under half a cell, where the outer wall is: the cells of a turned or mirrored plan are the
  // turned or mirrored cells. Overhanging both sides would do that too, but moves the outer cells into the wall,
  // where a passage beside it reads wider than it is.
  return { minX: minX - (nx * cell - W) / 2, minY: minY - (ny * cell - H) / 2, w: W, h: H, cell, nx, ny };
}

/** How near a free end's face (mm) a point is on it: float noise on a coordinate. */
const ON_FACE_MM = 1e-6;

/**
 * Whether the wall segment `ab` runs on as far as `(x,y)`, a point within half its thickness of its
 * centreline, or `null` where it does for every such point. `ends` is how far it runs on past each end
 * ({@link capReach}): a free end is drawn flush on its last point, so what lies past it is floor. At any
 * other end the body is round. A point on the end face is in the body, by {@link ON_FACE_MM}, so that a plan
 * and its mirror image answer alike. Its lengths are worked out once here, as the caller asks for many cells.
 */
function runsOnTo(
  a: Point,
  b: Point,
  arc: Arc | undefined,
  half: number,
  [back, on, faces = []]: CapReach,
): ((x: number, y: number) => boolean) | null {
  if (back === half && on === half && faces.length === 0) return null;
  /** Is the point on the wall's side of each end face the segment runs on to? */
  const short = (x: number, y: number): boolean =>
    faces.every(({ at, out }) => (x - at.x) * out.x + (y - at.y) * out.y <= ON_FACE_MM);
  if (arc) {
    // Off the sweep, the body is what lies behind the start or past the end, that far along the tangent there.
    // Where it runs on no further, that is the end face alone, which goes no further in than the curve's centre:
    // past the centre of a curve tighter than half the wall its line is the far side's floor.
    const past = (end: Point, way: 1 | -1, runsOn: number): ((x: number, y: number) => boolean) => {
      const t = arcTangentAt(arc, end);
      const c = arc.center;
      const beyondCentre = (x: number, y: number): boolean =>
        runsOn === 0 && (x - c.x) * (end.x - c.x) + (y - c.y) * (end.y - c.y) < -ON_FACE_MM * arc.r;
      return (x, y) => {
        const along = way * ((x - end.x) * t.x + (y - end.y) * t.y);
        return (
          along >= -ON_FACE_MM &&
          along <= runsOn + ON_FACE_MM &&
          Math.hypot(x - end.x, y - end.y) <= half &&
          !beyondCentre(x, y)
        );
      };
    };
    const [behind, beyond] = [past(a, -1, back), past(b, 1, on)];
    return (x, y) => arcContainsRay(arc, { x, y }) || ((behind(x, y) || beyond(x, y)) && short(x, y));
  }
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  // A repeated end point is all end: it has a body only where the wall runs on there.
  if (len === 0) return (x, y) => Math.hypot(x - a.x, y - a.y) <= Math.min(back, on) && short(x, y);
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const [lo, hi] = [-(back + ON_FACE_MM) * len, (len + on + ON_FACE_MM) * len];
  return (x, y) => {
    const along = (x - a.x) * dx + (y - a.y) * dy;
    return along >= lo && along <= hi && ((along >= 0 && along <= len * len) || short(x, y));
  };
}

/**
 * Rasterise walls as blocked cells so adjacent rooms don't leak into each other
 * across a shared partition: a cell is blocked when its CENTRE lies within half the wall
 * thickness of the centreline and not past a free end ({@link runsOnTo}), when any of a
 * straight wall's body is inside it ({@link bodyInBox}), or when the
 * centreline itself passes through it (touches its closed square). The centre test alone blocked nothing for a partition thinner than
 * a cell — an 80 mm wall on a lattice line of 100 mm cells has no cell centre within 40 mm
 * of it — so the walk leaked through a wall the drawing has (backlog C.1).
 *
 * The centreline cover closes that leak: the cells a continuous centreline touches form a
 * chain in which consecutive cells share an edge, or — where the line passes exactly
 * through a lattice corner — all four cells round that corner are touched, so a
 * 4-connected step (the walk's own neighbourhood, `neighbours4`) cannot slip between two
 * of them. It adds nothing for a curved wall of at least `cell·√2` (~142 mm on 100 mm cells): a
 * touched cell's centre is within `cell·√2/2` of the line, which the centre test already
 * blocks. A straight wall's band is covered whole: with the centre test alone, a strip of up to
 * half a cell of its body read as floor, and a passage beside it that much wider than it is. A
 * curve's is not, for its faces would be tangent to lattice lines, where a 1 mm nudge
 * moves a hand-derived walk (`test/circulation-hand-derived.test.ts`). Doors carve back
 * through afterwards, in {@link buildGrid}. Furniture-eroded cells stay eroded (never
 * reopened) — which is the caller's business, not this pass's: it only ever says
 * "block this cell", through `block`, and never reads what is already blocked.
 *
 * A CURVED segment is blocked against the arc, not against its chord. Taking the chord
 * is not a coarser approximation of the same shape, it is a different wall in a
 * different place: a closed drum — two semicircular `arc` edges sharing endpoints —
 * rasterises to a bar along its own DIAMETER, so the nav grid let a route walk through
 * 1200 mm of masonry while severing the round room inside it into two caps. That is
 * what dropped `hexagon-pavilion`'s three northern galleries and `aquarium`'s plant
 * room out of the facts with nothing said. `arcs[i]` is the
 * solve resolve already did for segment `i`, and `distPointToArc` is the exact
 * analogue of the segment distance used beside it — no tessellation either side.
 *
 * Separated from {@link buildGrid} for `test/nav-grid-residual.test.ts`, which runs this
 * exact pass into a mask of its own and compares it against the DRAWN wall solid.
 * {@link wallCells} runs it once for every grid of a run that stands on the same walls, and
 * `buildGrid` blocks the cells that kept.
 */
export function rasteriseWallSegments(
  ex: NavExtent,
  walls: readonly RWall[],
  /** `clips`: the wall takes a part of the cell only, and neither its centre nor the wall's own line. */
  block: (k: number, clips?: boolean) => void,
): void {
  const { minX, minY, cell, nx, ny } = ex;
  for (const w of walls) {
    const half = w.thickness / 2;
    // A cell the centreline touches has its centre within cell·√2/2 of it, so the centre
    // test already blocks it unless the wall is thinner than that (< ~142 mm on 100 mm
    // cells) — only then is the centreline cover consulted, and a thicker wall runs the
    // centre test alone, exactly as it always has.
    const thin = half < cell * Math.SQRT1_2;
    const reach = capReach(w);
    const pts = w.points;
    const segCount = hasClosingSegment(w) ? pts.length : pts.length - 1;
    for (let i = 0; i < segCount; i++) {
      const a = pts[i]!;
      const b = pts[(i + 1) % pts.length]!;
      const arc = w.arcs?.[i];
      const on = runsOnTo(a, b, arc, half, reach(i));
      // The band's extent: a straight run spans its endpoints, a curve its endpoints
      // plus whichever axis extremes its sweep actually reaches (closed form).
      const span = arc ? arcExtremes(arc) : [a, b];
      const loX = minOf(span.map((p) => p.x)) - half;
      const hiX = maxOf(span.map((p) => p.x)) + half;
      const loY = minOf(span.map((p) => p.y)) - half;
      const hiY = maxOf(span.map((p) => p.y)) + half;
      const ix0 = clamp(Math.floor((loX - minX) / cell), 0, nx - 1);
      const ix1 = clamp(Math.floor((hiX - minX) / cell), 0, nx - 1);
      const iy0 = clamp(Math.floor((loY - minY) / cell), 0, ny - 1);
      const iy1 = clamp(Math.floor((hiY - minY) / cell), 0, ny - 1);
      for (let iy = iy0; iy <= iy1; iy++) {
        for (let ix = ix0; ix <= ix1; ix++) {
          const cx = minX + (ix + 0.5) * cell;
          const cy = minY + (iy + 0.5) * cell;
          const d = arc ? distPointToArc({ x: cx, y: cy }, arc) : distPointToSeg(cx, cy, a.x, a.y, b.x, b.y);
          if (d <= half && (!on || on(cx, cy))) {
            block(iy * nx + ix);
            continue;
          }
          const x0 = minX + ix * cell;
          const y0 = minY + iy * cell;
          const sq = { x0, y0, x1: x0 + cell, y1: y0 + cell };
          // The centreline itself passes through this cell (touches its closed square).
          if (thin && (arc ? arcMeetsBox(arc, sq) : segMeetsBox(a, b, sq))) block(iy * nx + ix);
          else if (!arc && d < half + cell * Math.SQRT1_2 && bodyInBox(a, b, half, reach(i), sq))
            block(iy * nx + ix, true);
        }
      }
    }
  }
}

/** A closed axis-aligned box (a nav-grid cell's square). */
interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const inBox = (p: Point, s: Box): boolean => p.x >= s.x0 && p.x <= s.x1 && p.y >= s.y0 && p.y <= s.y1;

/** Does segment ab meet the CLOSED box? (Liang–Barsky clip.) */
function segMeetsBox(a: Point, b: Point, s: Box): boolean {
  let t0 = 0;
  let t1 = 1;
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return clip(-dx, a.x - s.x0) && clip(dx, s.x1 - a.x) && clip(-dy, a.y - s.y0) && clip(dy, s.y1 - a.y) && t0 <= t1;
}

/**
 * Is any of a straight wall's body inside the box, and not only against its side? A wall whose face is on a line of
 * the grid leaves the cells past that line alone, so the answer is the same on either side of the wall. The body is
 * what the centre test reads: round at a joint, and cut where the wall stops ({@link runsOnTo}).
 */
function bodyInBox(a: Point, b: Point, half: number, [back, on, faces]: CapReach, s: Box): boolean {
  // Asked of every cell along every wall of every grid: no array is made here.
  const { x0, y0, x1, y1 } = s;
  if (!segMeetsBox(a, b, s)) {
    const reach = half - ON_FACE_MM;
    const clear =
      Math.hypot(Math.max(x0 - a.x, 0, a.x - x1), Math.max(y0 - a.y, 0, a.y - y1)) >= reach &&
      Math.hypot(Math.max(x0 - b.x, 0, b.x - x1), Math.max(y0 - b.y, 0, b.y - y1)) >= reach &&
      distPointToSeg(x0, y0, a.x, a.y, b.x, b.y) >= reach &&
      distPointToSeg(x1, y0, a.x, a.y, b.x, b.y) >= reach &&
      distPointToSeg(x1, y1, a.x, a.y, b.x, b.y) >= reach &&
      distPointToSeg(x0, y1, a.x, a.y, b.x, b.y) >= reach;
    if (clear) return false;
  } else if (half <= ON_FACE_MM) return false;
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const len = Math.hypot(dx, dy);
  if (len === 0) return (back === half && on === half) || Math.min(back, on) > ON_FACE_MM;
  // A slanted wall cut square passes near a cell its corner only touches, so its own extent counts too.
  const [ux, uy] = [dx / len, dy / len];
  if (!reachesPast(a.x, b.x, ux, uy, half, back, on, x0, x1)) return false;
  if (!reachesPast(a.y, b.y, uy, ux, half, back, on, y0, y1)) return false;
  if (back === half && on === half && !faces?.length) return true;
  const along = (x: number, y: number): number => ((x - a.x) * dx + (y - a.y) * dy) / len;
  const [p, q, r, t] = [along(x0, y0), along(x1, y0), along(x1, y1), along(x0, y1)];
  return (
    Math.max(p, q, r, t) > ON_FACE_MM - back &&
    Math.min(p, q, r, t) < len + on - ON_FACE_MM &&
    (faces ?? []).every(({ at, out }) => {
      const within = (x: number, y: number): boolean => (x - at.x) * out.x + (y - at.y) * out.y < -ON_FACE_MM;
      return within(x0, y0) || within(x1, y0) || within(x1, y1) || within(x0, y1);
    })
  );
}

/** On one axis, does a wall from `p` to `q`, `back` and `on` past its ends, come between `lo` and `hi`? `u` is its
 *  direction on this axis and `v` on the other. */
function reachesPast(
  p: number,
  q: number,
  u: number,
  v: number,
  half: number,
  back: number,
  on: number,
  lo: number,
  hi: number,
): boolean {
  const [s, e] = [p - back * u, q + on * u];
  const side = half * Math.abs(v);
  return Math.min(s, e) - side < hi - ON_FACE_MM && Math.max(s, e) + side > lo + ON_FACE_MM;
}

/** By the run, and the storey's walls as written, the cells they take, by the frame and the grid they are read on. */
const WALL_CELLS = new WeakMap<object, WeakMap<readonly RWall[], Map<string, WallCells>>>();

/** The cells the walls take, and of those the ones they only clip ({@link rasteriseWallSegments}). Never written to:
 *  the grids of a run share them, for no move and no body changes a wall. */
interface WallCells {
  wall: Uint8Array;
  /** The cells `wall` marks, and the clipped ones, each in the grid's order. */
  cells: readonly number[];
  clipped: readonly number[];
}

function wallCells(ex: NavExtent, walls: readonly RWall[], of?: { work: object; storey: PassageStorey }): WallCells {
  let known: Map<string, WallCells> | undefined;
  if (of) {
    const storeys = WALL_CELLS.get(of.work) ?? new WeakMap<readonly RWall[], Map<string, WallCells>>();
    WALL_CELLS.set(of.work, storeys);
    known = storeys.get(of.storey.walls) ?? new Map<string, WallCells>();
    storeys.set(of.storey.walls, known);
  }
  const { from } = of?.storey ?? {};
  const key = [from?.x, from?.y, ex.minX, ex.minY, ex.cell, ex.nx, ex.ny].join(" ");
  const done = known?.get(key);
  if (done) return done;
  const wall = new Uint8Array(ex.nx * ex.ny);
  const clipped = new Uint8Array(ex.nx * ex.ny);
  rasteriseWallSegments(ex, walls, (k, clips) => {
    clipped[k] = clips && (!wall[k] || clipped[k]) ? 1 : 0;
    wall[k] = 1;
  });
  const read: WallCells & { cells: number[]; clipped: number[] } = { wall, cells: [], clipped: [] };
  for (let k = 0; k < wall.length; k++) {
    if (!wall[k]) continue;
    read.cells.push(k);
    if (clipped[k]) read.clipped.push(k);
  }
  known?.set(key, read);
  return read;
}

/**
 * Does an arc meet the CLOSED box? An end inside it, or its circle crossing one of the
 * box's edges, within that edge, at a radial inside the sweep — an arc that enters the box
 * with both ends outside must cross its boundary to do so.
 */
function arcMeetsBox(arc: Arc, s: Box): boolean {
  if (inBox(arc.a, s) || inBox(arc.b, s)) return true;
  const c = arc.center;
  const edges: Array<{ horizontal: boolean; fixed: number; lo: number; hi: number }> = [
    { horizontal: true, fixed: s.y0, lo: s.x0, hi: s.x1 },
    { horizontal: true, fixed: s.y1, lo: s.x0, hi: s.x1 },
    { horizontal: false, fixed: s.x0, lo: s.y0, hi: s.y1 },
    { horizontal: false, fixed: s.x1, lo: s.y0, hi: s.y1 },
  ];
  for (const e of edges) {
    const off = e.fixed - (e.horizontal ? c.y : c.x);
    const h = arc.r * arc.r - off * off;
    if (h < 0) continue;
    const mid = e.horizontal ? c.x : c.y;
    const root = Math.sqrt(h);
    for (const along of [mid - root, mid + root]) {
      if (along < e.lo || along > e.hi) continue;
      if (arcContainsRay(arc, e.horizontal ? { x: along, y: e.fixed } : { x: e.fixed, y: along })) return true;
    }
  }
  return false;
}

/** Build the clearance-eroded nav grid, then stitch it through the connectors. */
function buildGrid(
  rooms: RRoom[],
  walls: RWall[],
  connectors: Array<{
    id?: string;
    at: Point;
    between: [string, string];
    clear: number;
    /** Uninterrupted span between the jambs after columns, independent of the width probed. */
    columnGap?: number;
    /** The width its threshold is probed across, where wider than `clear`: a pair of leaves' whole span. */
    span?: number;
    /** The width it is probed across where furniture leaves less than `clear` of its middle: a `double` door's whole span. */
    beside?: number;
    /** The whole doorway of two leaves, which `span` and `beside` are clear widths of. */
    doorway?: number;
    /** An unequal pair's narrower leaf, whose clear width is less than `clear`. */
    narrower?: NarrowerLeaf;
    bandMm: number;
    hostAlongX?: boolean;
  }>,
  furniture: RFurniture[],
  verticals: RVertical[],
  voids: RVoid[],
  roomIndexById: Map<string, number>,
  tol: number,
  bodyRadius: number,
  entranceStairs: ReadonlyMap<string, number>,
  /** On a storey walked from a shaft, the arriving runs: each also has its halo lifted
   *  outside its arrival edge(s), where a person steps off. Empty otherwise. */
  arrivals: readonly ShaftArrival[] = [],
  /** The sides each lift is entered on ({@link liftSidesAmong}). */
  lifts?: ReadonlyMap<string, RectEdge[]>,
  reserveNavCells?: NavStats["reserveNavCells"],
  /** The storey's passages, each with the lines across it; `null` where they were too many to read. */
  passages: readonly PassageLines[] | null = [],
  /** What the walls' cells are kept by, where several grids stand on one set of walls. */
  run?: { work: object; storey: PassageStorey },
): NavGrid | null {
  const rects = rooms.map((r) => plainBox(roomBox(r)));
  const ex = navExtent(rooms);
  if (!ex) return null;
  const { minX, minY, cell, nx, ny } = ex;
  reserveNavCells?.(nx * ny);

  // Obstacles: furniture footprints (halo on every side) plus each vertical run's
  // footprint, whose halo is suppressed outside its entry edge(s) — you have to be able
  // to stand at the foot of a flight to use it (see `src/vertical.ts`).
  /** The columns a line across a passage runs to: {@link byLines} reads those by their lines. One further from
   *  everything than the widest doorway holds no walk, and is read as it is anywhere else. */
  const standing = new Set((passages ?? []).flatMap((p) => p.lines.flatMap((l) => l.sides.map((side) => side.column))));
  const lined = new Set<RFurniture>(furniture.filter((f) => WALK_COLUMN in f).filter((_, i) => standing.has(i)));
  const obstacles: Array<VerticalObstacle & { column?: boolean }> = [
    ...solidFurniture(furniture).flatMap((f) =>
      bodiesOf(f).map((b) => ({ ...b, open: [] as VerticalObstacle["open"], column: lined.has(f) })),
    ),
    ...withArrivalEdges(verticalObstacles(verticals, lifts), arrivals),
    // A floor void blocks the cells inside it — you cannot walk across a hole — with the
    // body-radius halo suppressed on EVERY edge: you can stand at the railing. Same
    // mechanism a stair's entry edge uses, with the whole rectangle "open".
    ...voids.map((v) => ({ rect: rectOf(v), open: ["top", "bottom", "left", "right"] as VerticalObstacle["open"] })),
  ];
  const free = new Uint8Array(nx * ny);
  const roomIdx = new Int32Array(nx * ny).fill(-1);
  const eroded = new Uint8Array(nx * ny); // in-room cell blocked by furniture (never carved)
  const carved = new Set<number>();
  const g: NavGrid = { minX, minY, cell, nx, ny, free, roomIdx, clearMm: new Float64Array(nx * ny), carved };
  if (passages === null) g.sidesUnread = true;
  const furnObstacle: number[] = []; // in-room cells eroded by furniture (clearance seeds)

  /** Cell-index window covering an mm range, widened by one so a boundary cell centre
   *  is never missed — the exact containment test still runs per cell. */
  const window = (lo: number, hi: number, origin: number, n: number): [number, number] => [
    Math.max(0, Math.floor((lo - origin) / cell) - 1),
    Math.min(n - 1, Math.ceil((hi - origin) / cell)),
  ];

  // Each cell takes the FIRST room (source order) whose closed rect holds its centre.
  // Filling per-rect in REVERSE source order — so an earlier room overwrites a later
  // one where they touch — is equivalent to the per-cell "first match wins" scan, but
  // costs O(sum of room areas) instead of O(cells × rooms). At the grid's cell budget
  // that is the difference between usable and unusable.
  for (let j = rects.length - 1; j >= 0; j--) {
    const rb = rects[j]!;
    const [ix0, ix1] = window(rb.x, rb.x + rb.w, minX, nx);
    const [iy0, iy1] = window(rb.y, rb.y + rb.h, minY, ny);
    for (let iy = iy0; iy <= iy1; iy++) {
      const cy = minY + (iy + 0.5) * cell;
      for (let ix = ix0; ix <= ix1; ix++) {
        // Membership is "is the cell CENTRE inside the room?" — the polygon ring when the
        // room has one, the rectangle otherwise. Same predicate, same cells.
        const cx = minX + (ix + 0.5) * cell;
        const inside = rb.poly ? pointInPolygon(cx, cy, rb.poly) : pointInRect(cx, cy, rb);
        if (inside) roomIdx[iy * nx + ix] = j;
      }
    }
  }
  // Every in-room cell starts walkable; the erosion below takes cells back.
  for (let k = 0; k < roomIdx.length; k++) if (roomIdx[k]! >= 0) free[k] = 1;

  // Clearance erosion, scanned per furniture piece over its body-radius-inflated bbox
  // rather than per cell over every piece — the same predicate on the same cells.
  let footprintSteps = 0;
  /** The cells something other than such a column closes. */
  const other = lined.size > 0 ? new Uint8Array(nx * ny) : undefined;
  const onlyPosts = (k: number): boolean => other !== undefined && !other[k];
  for (const ob of obstacles) {
    const fr = ob.rect;
    const entryRoom = ob.run ? entranceStairs.get(ob.run) : undefined;
    const foot = ob.open[0];
    const [ix0, ix1] = window(fr.x - bodyRadius, fr.x + fr.w + bodyRadius, minX, nx);
    const [iy0, iy1] = window(fr.y - bodyRadius, fr.y + fr.h + bodyRadius, minY, ny);
    if (ob.poly) {
      footprintSteps += Math.max(0, ix1 - ix0 + 1) * Math.max(0, iy1 - iy0 + 1) * ob.poly.length;
      if (footprintSteps > MAX_EVAL_STEPS) return null;
    }
    for (let iy = iy0; iy <= iy1; iy++) {
      const cy = minY + (iy + 0.5) * cell;
      for (let ix = ix0; ix <= ix1; ix++) {
        const k = iy * nx + ix;
        if (roomIdx[k]! < 0 || (eroded[k] && (ob.column || !onlyPosts(k)))) continue; // outside every room, or already eroded
        const cx = minX + (ix + 0.5) * cell;
        // The halo (but never the footprint itself) is lifted on an entry side.
        if (ob.open.length > 0 && outsideOpenEdge(cx, cy, fr, ob.open)) continue;
        // As in occupancy.footCells, when the stairwell has no row past
        // the foot, stand on its last row. Only this flight yields it.
        // Walls, voids, furniture and other flights still erode those cells.
        if (foot && entryRoom === roomIdx[k]) {
          const horizontal = foot === "top" || foot === "bottom";
          const last = foot === "bottom" || foot === "right";
          const i = horizontal ? iy : ix;
          const n = horizontal ? ny : nx;
          const step = (horizontal ? nx : 1) * (last ? 1 : -1);
          const end = horizontal ? fr.y + (last ? fr.h : 0) : fr.x + (last ? fr.w : 0);
          if (
            Math.abs((horizontal ? cy : cx) - end) < cell &&
            (i === (last ? n - 1 : 0) || roomIdx[k + step] !== roomIdx[k])
          ) {
            // It is where a person steps off to either side, not a way across the flight (RM9.491): the
            // cells on its centreline are no floor, though they take no clearance from those beside them.
            // Three cells across at least, so one is left to step off from on each side.
            const [middle, across] = horizontal ? [fr.x + fr.w / 2, fr.w] : [fr.y + fr.h / 2, fr.h];
            if (across >= 3 * cell && Math.abs((horizontal ? cx : cy) - middle) <= cell / 2 + 1e-6) free[k] = 0;
            continue;
          }
        }
        if (footprintDistance(cx, cy, ob) <= bodyRadius) {
          eroded[k] = 1;
          free[k] = 0;
          if (other && !ob.column) other[k] = 1;
        }
      }
    }
  }
  // Row-major, exactly as the old single pass collected them. The distance transform
  // below is a multi-source BFS, so its result is seed-order independent anyway.
  for (let k = 0; k < eroded.length; k++) if (eroded[k]) furnObstacle.push(k);

  // Walls block (see `rasteriseWallSegments`, which is this pass verbatim and is shared
  // with the residual gate). Doors carve back through below; the furniture-eroded cells
  // collected above stay eroded, because the carve — not this pass — is what reopens.
  const { wall: wallCell, cells: inWall, clipped } = wallCells(ex, walls, run);
  for (const k of inWall) free[k] = 0;
  // The eroded cells a threshold's inward walk may not cross (`seedCells`): an eroded cell
  // under a wall is a halo reaching through it, not floor in front of the doorway.
  const floorEroded = new Uint8Array(nx * ny);
  for (let k = 0; k < eroded.length; k++) if (eroded[k] && !wallCell[k]) floorEroded[k] = 1;

  // Clearance comes from distance to FURNITURE, not to walls: inside a room you walk
  // freely, so only a furniture pinch (or a doorway) narrows the way. Seed a
  // 4-connected distance transform from the furniture-eroded cells; the hop count is a
  // body CENTRE's freedom and `centreFreedomToClearWidth` adds back the body diameter
  // the erosion took out. A cell with no furniture in reach reads BIG (an open room),
  // so it never sets the bottleneck — only doors and furniture gaps do, and the lines across a passage
  // (`passage-sides.ts`), stamped once the doorways are carved.
  const BIG = ex.w + ex.h;
  const D = distanceTransform4(nx, ny, furnObstacle);
  // In a passage the lines across it measure what a column leaves, as they do for a wall: away from furniture the
  // field there keeps what furniture holds. A body still keeps off a column as it does off a piece of furniture.
  const posts = furniture.filter((f) => WALK_COLUMN in f).map((f) => rectOf(f));
  const inPassage = new Map((passages ?? []).map((p) => [p.room, p.widest]));
  const loose =
    inPassage.size > 0 && lined.size > 0
      ? distanceTransform4(
          nx,
          ny,
          furnObstacle.filter((k) => !onlyPosts(k)),
        )
      : D;
  const widthAt = (d: number): number => (d >= 0 ? centreFreedomToClearWidth(d, cell, bodyRadius) : BIG);
  /** In a passage, with no furniture near enough to hold the walk. */
  const byLines = (k: number): boolean => {
    const widest = inPassage.get(roomIdx[k]!);
    return widest !== undefined && widthAt(loose[k]!) >= widest;
  };
  // Where two walls of a passage come so near that the cells they only clip would close the way between them, those
  // cells are floor: the line across says how wide the way is.
  // So are those the line itself crosses.
  for (const { room, lines } of passages ?? []) {
    const near = lines.filter((l) => l.width < CLIPPED_CELLS * cell);
    if (near.length === 0) continue;
    chargeSteps(wallCell.length);
    const spare = new Set<number>();
    for (const k of clipped) if (roomIdx[k] === room && !eroded[k] && byLines(k)) spare.add(k);
    if (closesWay(g, room, spare)) for (const k of spare) free[k] = 1;
    chargeSteps(near.length * spare.size);
    for (const k of spare) {
      const { x, y } = cellCentre(g, k);
      if (near.some(({ from: a, to: b }) => distPointToSeg(x, y, a.x, a.y, b.x, b.y) <= (cell * Math.SQRT2) / 2))
        free[k] = 1;
    }
  }
  // Between two columns a body needs its own width. Where they leave it hardly more, no cell centre may stand clear of
  // both, so there the cells its middle crosses are floor: every one within half a cell's diagonal of it.
  const half = (cell * Math.SQRT2) / 2;
  const pairs = (passages ?? []).flatMap((p) =>
    p.lines.filter((l) => l.sides.every((side) => side.column !== undefined)).map((l) => ({ ...l, room: p.room })),
  );
  const fits = (l: PassagePinch): boolean => l.width >= 2 * bodyRadius - 1e-6;
  const tight = new Set(
    pairs
      .filter((l) => fits(l) && l.width < 2 * (bodyRadius + half))
      .flatMap((l) => l.sides.map((side) => posts[side.column!]!)),
  );
  if (tight.size > 0) {
    const near = new Uint8Array(nx * ny); // 1 beside a tight column, 2 too close to one of any kind
    for (const at of posts) {
      const [ix0, ix1] = window(at.x - bodyRadius, at.x + at.w + bodyRadius, minX, nx);
      const [iy0, iy1] = window(at.y - bodyRadius, at.y + at.h + bodyRadius, minY, ny);
      for (let iy = iy0; iy <= iy1; iy++)
        for (let ix = ix0; ix <= ix1; ix++) {
          const k = iy * nx + ix;
          const c = cellCentre(g, k);
          const d = distPointToRect(c.x, c.y, at);
          if (d <= Math.max(0, bodyRadius - half)) near[k] = 2;
          else if (d <= bodyRadius && near[k] === 0 && tight.has(at)) near[k] = 1;
        }
    }
    for (const l of pairs)
      if (!fits(l)) for (const k of cellsAlong(g, l.ends[0], l.ends[1])) if (roomIdx[k] === l.room) near[k] = 2;
    for (const k of furnObstacle) {
      if (near[k] !== 1 || wallCell[k] || !onlyPosts(k) || !byLines(k)) continue;
      free[k] = 1;
      eroded[k] = 0;
      floorEroded[k] = 0;
    }
  }
  /** The clearance of a cell the furniture leaves free. */
  const clearanceOf = (k: number): number => (loose !== D && byLines(k) ? BIG : widthAt(D[k]!));

  // Stitch: carve a threshold through the wall band at each internal connector,
  // recording the connector's clear width at the (grid-degenerate) carved cells.
  const clearAt = new Map<number, number>();
  const openedBy = new Map<number, string[]>();
  // Walkable before any threshold is carved: a carve stamps its connector's width on the
  // cells it OPENS and nowhere else — never on a room cell, the far seed included, whose
  // clearance is the room's own (a furniture pinch must stay a pinch; see the stamp below).
  const wasFree = free.slice();
  // Seeds are read off that same pre-carve mask, for EVERY connector. Reading the live mask
  // let a threshold point seed on a cell an earlier carve had just opened — an earlier point
  // of the same connector (they run centre, +d, −d in the frame's own axis order, which a
  // turn or flip reverses) or an earlier connector (source order). Either way which room
  // cell became a far seed (which, while far seeds were stamped, took a connector's width)
  // depended on an order the plan does not mean (a hole in E.10's symmetric carve). With every seed fixed before any
  // carve, opening cells and stamping the narrower width commute: neither point order nor
  // connector order changes the result.
  const before: NavGrid = { ...g, free: wasFree };
  for (const c of connectors) {
    if (c.columnGap === 0) continue; // No point of this threshold is open, even to the smallest body.
    const ai = roomIndexById.get(c.between[0]);
    const bi = roomIndexById.get(c.between[1]);
    if (ai === undefined || bi === undefined) continue; // exterior / unknown endpoint
    // Every carve a threshold point opens: each seed on one side to its NEAREST seed on the
    // other (and back), by both L-shaped runs (x-then-y and y-then-x), each kept only if it
    // meets no furniture. Nearest, not every pair: a doorway on a lattice line seeds a
    // column either side of it, and pairing a column with the OTHER side's other column
    // would run an L along a row inside a room, stamping the doorway's width over cells
    // whose clearance is a furniture pinch.
    const pathsAt = (at: Point, within?: (k: number) => boolean): Array<{ from: number; cells: number[] }> => {
      let as = seedCells(before, at, rects[ai]!, ai, tol, c.bandMm, floorEroded, c.hostAlongX);
      let bs = seedCells(before, at, rects[bi]!, bi, tol, c.bandMm, floorEroded, c.hostAlongX);
      if (within) [as, bs] = [as.filter(within), bs.filter(within)];
      const out: Array<{ from: number; cells: number[] }> = [];
      for (const [a, b] of nearestPairs(g, as, bs)) {
        const xy = carvePath(g, eroded, a, b, true);
        if (xy) out.push({ from: a, cells: xy });
        // The two runs coincide when the seeds share a row or a column.
        if (a % g.nx === b % g.nx || Math.floor(a / g.nx) === Math.floor(b / g.nx)) continue;
        const yx = carvePath(g, eroded, a, b, false);
        if (yx) out.push({ from: a, cells: yx });
      }
      return out;
    };
    const apply = (path: number[], clear: number): void => {
      for (const k of path) {
        g.free[k] = 1;
        if (!wasFree[k]) {
          clearAt.set(k, Math.min(clearAt.get(k) ?? Infinity, clear));
          if (c.id !== undefined) {
            const by = openedBy.get(k);
            if (!by) openedBy.set(k, [c.id]);
            else if (!by.includes(c.id)) by.push(c.id);
          }
        }
      }
    };
    // Carve EVERY walkable part of the connector's width, the centre included. Stopping
    // at the centre when the centre happened to be walkable is what made the reported
    // width non-monotone in an obstacle's depth: a cabinet whose halo just misses the
    // opening's midpoint left a ONE-CELL doorway pinned at the cabinet's own corner,
    // while a deeper cabinet — one whose halo covered the midpoint — fell through to
    // this loop and opened the whole metre of threshold still walkable beside it. So the
    // plan with MORE furniture measured WIDER (1500 mm of gap
    // read 700 mm and 1100 mm of gap read 840). A connector is a width, not a point, and
    // which part of it a route may use cannot depend on the phase of its midpoint.
    const across = (width: number) => thresholdPoints(g, c.at, rects[ai]!, width, tol, c.hostAlongX);
    // Two leaves are walked inside their doorway; a `double`'s middle as any door's is.
    const pts = across(c.span ?? c.clear);
    const pair = c.span !== undefined ? inDoorway(g, pts, c.doorway!) : undefined;
    const ways = pts.map((pt) => pathsAt(pt, pair));
    // A `double` door is one leaf's width about its middle while that much is left there. Where furniture
    // leaves less, the walk looks for the rest of the door: either leaf is a way through (RM9.519).
    const left = maxOf([0, ...ways.flat().map((p) => Math.min(clearanceOf(p.from), clearanceOf(p.cells.at(-1)!)))]);
    if (c.beside !== undefined && left < c.clear) {
      const wider = across(c.beside);
      const within = inDoorway(g, wider, c.doorway!);
      for (const pt of wider.slice(ways.length)) ways.push(pathsAt(pt, within));
    }
    // An unequal pair is its wider leaf's width while that leaf is a way through, on both sides of the
    // wall; where only the narrower one is, the doorway is that one's.
    const spots = (end: 0 | -1): Point[] => ways.flat().map((p) => centreOf(g, end === 0 ? p.from : p.cells.at(-1)!));
    const own =
      c.narrower && readsLeaves(g) && ([0, -1] as const).some((end) => c.narrower!.isLeft(spots(end), bodyRadius));
    const clear = Math.min(own ? c.narrower!.clear : c.clear, c.columnGap ?? Infinity);
    if (own && c.id !== undefined) noteNarrowLeaf(g, c.id);
    for (const paths of ways) {
      for (const p of paths) apply(p.cells, clear);
      if (paths.length > 0) {
        carved.add(ai);
        carved.add(bi);
      }
    }
  }

  for (let k = 0; k < free.length; k++) {
    g.clearMm[k] = free[k] ? clearanceOf(k) : 0;
  }
  // A carved doorway is a slit the whole path must cross; its real clearance is the
  // connector's modeled clear width, so stamp that over the cells the carve OPENED — the
  // only cells it stamps. Every walk or route through a door crosses at least one of them:
  // a rasterised wall blocks at least one cell between the two rooms' seeds (a thin wall by
  // the closed-square touch test in `rasteriseWallSegments`), a walk starts only at
  // entrances, and a room's cells — where a route starts and arrives — are its floor, never
  // an opened cell (`buildNav`). So the door caps every route through it.
  //
  // The FAR seed (the last cell of each carve path, a floor cell of `between[1]`) keeps the
  // room's own clearance. It used to take the door's width too — first replacing that
  // clearance, which erased a furniture pinch narrower than the door, then as the minimum of
  // the two. Once routes and rooms were read on the floor the stamp could no longer cap a path
  // THROUGH the door (that path already crosses an opened cell); it capped only paths that
  // pass the far seed without using the door, and since the far seed is always `between[1]`'s,
  // by room source order: a 1000 mm way along a hall read the 700 mm door it never used, or not
  // (backlog E.6–E.10's far-seed question, closed by dropping the stamp). Before the floor rule
  // the stamp was load-bearing — a route seeded on the opened cells inside its from-room
  // bypassed them (`min-bedroom-flat`, 740 → 14000) — so the order of those fixes matters.
  // `test/far-seed-pinch.test.ts` holds the corpus to "no walk or key route is wider than the
  // widest door path it must take", as a guard.
  for (const [k, cw] of clearAt) g.clearMm[k] = cw;

  // The cells a carve opened: walkable now, not before any connector carved.
  const opened = new Uint8Array(nx * ny);
  for (let k = 0; k < free.length; k++) if (free[k] && !wasFree[k]) opened[k] = 1;
  g.opened = opened;
  g.openedBy = openedBy;
  g.floorEroded = floorEroded;

  const hold = (k: number, line: HeldPinch): void => {
    g.pinches ??= new Map();
    const was = g.pinches.get(k);
    if (!was || line.width < was.width) g.pinches.set(k, line);
  };
  const jambs = new Map<string, { door: Jamb; end: 0 | 1; line: HeldPinch }>();
  for (const { room, lines } of passages ?? [])
    for (const across of lines) {
      const line: HeldPinch = { ...across, passage: room };
      // A line to a jamb runs on over the doorway's own cells, or a walk would slip past its end there. One that
      // stands in the room beyond holds nothing of the doorway.
      const mid = { x: (line.from.x + line.to.x) / 2, y: (line.from.y + line.to.y) / 2 };
      const here = cellsAt(g, mid).some((k) => roomIdx[k] === room);
      for (const k of cellsAlong(g, line.ends[0], line.ends[1]))
        if (opened[k] ? here : roomIdx[k] === room) hold(k, line);
      for (const end of here ? ([0, 1] as const) : []) {
        const door = line.jambs[end];
        if (door === undefined) continue;
        const at = end === 0 ? line.from : line.to;
        const key = [door.id, Math.round(at.x), Math.round(at.y)].join(" ");
        const was = jambs.get(key);
        if (!was || line.width < was.line.width) jambs.set(key, { door, end, line });
      }
    }
  // In a slanted wall a doorway's cells stand partly in the wall beside it. Who walks over those comes round the
  // jamb: the narrowest line to it holds them too.
  const byDoor = new Map<string, number[]>();
  if (jambs.size > 0) {
    chargeSteps(openedBy.size);
    for (const [k, ids] of openedBy)
      for (const id of ids) {
        const cells = byDoor.get(id);
        if (cells) cells.push(k);
        else byDoor.set(id, [k]);
      }
  }
  for (const { door, end, line } of jambs.values()) {
    const at = end === 0 ? line.from : line.to;
    const into = sub2(line.ends[end], at);
    const side = cross2(into, sub2(door.middle, at));
    const cells = byDoor.get(door.id) ?? [];
    chargeSteps(cells.length);
    for (const k of cells) if (cross2(into, sub2(cellCentre(g, k), at)) * side < 0) hold(k, line);
  }
  holdPinches(g);

  return g;
}

/** Hold the cells of the passages to the lines across them: done again once the entrances are stamped over them. */
function holdPinches(g: NavGrid): void {
  if (!g.pinches) return;
  g.unheld = new Map(g.unheld);
  for (const [k, { width }] of g.pinches) {
    const clear = g.clearMm[k]!;
    if (clear < width) g.unheld.delete(k);
    if (clear <= width) continue;
    g.unheld.set(k, clear);
    g.clearMm[k] = width;
  }
}

/** The narrowest line across a passage on the way straight in from a doorway at `at` to the cell `k` it is started
 *  from, that cell's own included. */
function lineOnWayIn(g: NavGrid, at: Point, alongX: boolean | undefined, k: number): HeldPinch | undefined {
  if (!g.pinches) return undefined;
  const to = cellCentre(g, k);
  const from = alongX === undefined ? at : alongX ? { x: to.x, y: at.y } : { x: at.x, y: to.y };
  let best: HeldPinch | undefined;
  for (const c of [k, ...cellsAlong(g, from, to)]) {
    const line = g.pinches.get(c);
    if (line && line.width < (best?.width ?? Number.POSITIVE_INFINITY)) best = line;
  }
  return best;
}

/** What {@link buildNav} is told of the storey for the sides of its passages. */
export interface PassageStorey {
  /** The storey's own walls, as it is written: what is read of them is known again by this list. */
  walls: readonly RWall[];
  /** The stretches demolished walls leave open, in the grid's frame. */
  gaps: readonly RunGap[];
  /** Where that frame stands in the plan; absent where the walls are read as they are written. */
  from?: Point;
  /** The ways in whose widest doorway the lines are read up to, where the walk keeps fewer of them: every view of
   *  one storey is then paid for by one reading, the one `describe()` makes (RM9.1046), and takes its own lines. */
  ways?: AccessGraph;
}

/** The storey with those walls and open runs, in the frame whose origin stands at `o`. */
export function passageStorey(
  o: Point,
  walls: readonly RWall[],
  runs: readonly RunGap[],
  ways?: AccessGraph,
): PassageStorey {
  const by = (p: Point): Point => ({ x: p.x - o.x, y: p.y - o.y });
  const gaps = runs.map(({ at, width, host }) => ({
    at: by(at),
    width,
    host: host && {
      ...host,
      a: by(host.a),
      b: by(host.b),
      ...(host.arc ? { arc: { ...host.arc, center: by(host.arc.center) } } : {}),
    },
  }));
  return { walls, gaps, from: o, ...(ways ? { ways } : {}) };
}

/** A hall, a circulation space or an entry, by its index, with the lines across it ({@link passagePinches}) and the
 *  width of the widest doorway of the storey, {@link MAX_PASSAGE_MM} at most, past which no line is read. */
interface PassageLines {
  room: number;
  widest: number;
  lines: readonly PassagePinch[];
}

/** Nearer than this many cells, two walls can take a part of every cell between them, or leave no way from one free cell
 *  to the next. */
const CLIPPED_CELLS = 6;

/** Do the cells `spare` of a room stand between two parts of its free floor, or take in more than the edge of it: a
 *  cell over two steps from any that is free? */
function closesWay(g: NavGrid, room: number, spare: ReadonlySet<number>): boolean {
  if (spare.size === 0) return false;
  const part = new Int32Array(g.free.length).fill(-1);
  const step = new Uint8Array(g.free.length);
  const queue: number[] = [];
  const nb = new Int32Array(4);
  for (let k = 0; k < part.length; k++) {
    if (!g.free[k] || g.roomIdx[k] !== room || part[k]! >= 0) continue;
    part[k] = k;
    queue.push(k);
    for (let i = queue.length - 1; i < queue.length; i++) {
      const n = neighbours4(queue[i]!, g.nx, g.ny, nb);
      for (let j = 0; j < n; j++) {
        const v = nb[j]!;
        if (!g.free[v] || g.roomIdx[v] !== room || part[v]! >= 0) continue;
        part[v] = k;
        queue.push(v);
      }
    }
  }
  let reached = 0;
  for (let i = 0; i < queue.length; i++) {
    const u = queue[i]!;
    const n = neighbours4(u, g.nx, g.ny, nb);
    for (let j = 0; j < n; j++) {
      const v = nb[j]!;
      if (part[v]! >= 0 && part[v] !== part[u]) return true;
      if (part[v]! >= 0 || !spare.has(v)) continue;
      if (step[u]! >= 2) return true;
      part[v] = part[u]!;
      step[v] = step[u]! + 1;
      reached++;
      queue.push(v);
    }
  }
  return reached < spare.size;
}

/** The lines read with those columns; `null` where the work was refused. */
interface PassageRead {
  posts: readonly BBox[];
  lines: PassageLines[] | null;
}

/** By the run that pays, and the storey's walls, the lines read, by what else they are read from: every grid of one
 *  storey has the same, the trial grids and the plan's own repeat of its lowest storey included. */
const LINES = new WeakMap<PassageWork, WeakMap<readonly RWall[], Map<string, PassageRead[]>>>();

/** By the run that pays, what reads the passages of every storey of the plan ({@link readStoreysFirst}). */
const FIRST = new WeakMap<PassageWork, () => void>();

/**
 * Have `read` run before anything of a passage is paid for out of `work`: it reads each storey of the plan as it is
 * drawn ({@link readPassages}), lowest first. What a rule reads again with its doors wider is then paid for out of what
 * is left, and takes no storey's own reading (RM9.1046).
 */
export function readStoreysFirst(work: PassageWork, read: () => void): void {
  FIRST.set(work, read);
}

const sameBox = (a: BBox, b: BBox): boolean => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/** What `read` has for the columns `posts`, where all of them are among those it was read with, in their order:
 *  no line between two sides depends on a third, so the others' lines are left out. */
function withPosts({ posts: all, lines }: PassageRead, posts: readonly BBox[]): PassageLines[] | null | undefined {
  const now = new Map<number, number>();
  all.forEach((r, i) => {
    if (now.size < posts.length && sameBox(posts[now.size]!, r)) now.set(i, now.size);
  });
  if (now.size < posts.length) return undefined;
  if (lines === null || now.size === all.length) return lines;
  chargeSteps(lines.reduce((n, p) => n + p.lines.length, 0));
  const side = (s: PassageSide): PassageSide => (s.column === undefined ? s : { column: now.get(s.column)! });
  return lines.map((p) => ({
    ...p,
    lines: p.lines.flatMap((l): PassagePinch[] =>
      l.sides.some((s) => s.column !== undefined && !now.has(s.column))
        ? []
        : [{ ...l, sides: [side(l.sides[0]), side(l.sides[1])] }],
    ),
  }));
}

/** The storey's passages with the lines across them, read once a run; `null` where the work is refused. */
function passagesOf(
  access: AccessGraph,
  rooms: readonly RRoom[],
  walls: readonly RWall[],
  doorways: readonly (RDoor | ROpening)[],
  furniture: readonly RFurniture[],
  shafts: readonly ShaftArrival[],
  work: PassageWork,
  storey: PassageStorey,
  /** The grid is for more than one view of the storey, and keeps the lines of all of them. */
  everyView = false,
): PassageLines[] | null {
  const halls = rooms.flatMap((r, room) => (isCirculation(r) ? [room] : []));
  if (halls.length === 0) return [];
  const first = FIRST.get(work);
  if (first) {
    FIRST.delete(work);
    first();
  }
  const posts = furniture.filter((f) => WALK_COLUMN in f).map((f) => rectOf(f));
  const storeys = LINES.get(work) ?? new WeakMap<readonly RWall[], Map<string, PassageRead[]>>();
  LINES.set(work, storeys);
  const widestOf = ({ edges }: AccessGraph): number =>
    Math.min(MAX_PASSAGE_MM, maxOf([0, ...edges.map(clearOf), ...shafts.map((a) => runWidth(a.flight, a.edges[0]!))]));
  const own = widestOf(access);
  const widest = storey.ways ? widestOf(storey.ways) : own;
  /** The lines this walk can be held to: none longer than its own widest doorway. Another view on the same grid can
   *  have a wider way in, and is held to more of them; no walk is made narrower by a line longer than its doorways. */
  const held = (lines: PassageLines[] | null): PassageLines[] | null => {
    if (everyView || lines === null || own >= widest) return lines;
    chargeSteps(lines.reduce((n, p) => n + p.lines.length, 0));
    return lines.map((p) => ({ ...p, widest: own, lines: p.lines.filter((l) => l.width < own) }));
  };
  const passages = halls.map((room) => ({ box: roomBox(rooms[room]!), widest }));
  const known = storeys.get(storey.walls) ?? new Map<string, PassageRead[]>();
  storeys.set(storey.walls, known);
  const key = JSON.stringify([passages, storey.gaps, doorways.map((d) => [d.at, d.width])]);
  const reads = known.get(key) ?? [];
  known.set(key, reads);
  for (const r of reads) {
    const done = withPosts(r, posts);
    if (done === undefined) continue;
    if (r.posts.length !== posts.length) reads.unshift({ posts, lines: done });
    return held(done);
  }
  const lines = passagePinches(passages, walls, doorways, posts, passagePay(work), storey.gaps);
  const read = lines && halls.map((room, i) => ({ room, widest, lines: lines[i]! }));
  reads.push({ posts, lines: read });
  return held(read);
}

/** Read the lines across the passages of a storey as its walk is about to, with the inputs of `computeCirculation`,
 *  and keep them for it. */
export function readPassages(
  storey: Parameters<typeof toExtentFrame>[1],
  access: AccessGraph,
  arrivals: readonly ArrivingRun[],
  work: PassageWork,
  openRuns: readonly RunGap[],
): void {
  const { rooms, walls } = storey;
  const landed = access.hasEntrance ? [] : landedOn(arrivals, rooms);
  if (!rooms.some(isCirculation) || (!access.hasEntrance && landed.length === 0)) return;
  const origin = extentOrigin(rooms);
  const at = toExtentFrame(origin, storey);
  passagesOf(
    access,
    at.rooms,
    at.walls,
    [...at.doors, ...at.openings],
    at.furniture,
    shaftsInFrame(origin, landed),
    work,
    passageStorey(origin, walls, openRuns),
  );
}

/** The dyadic lattice (mm) {@link toExtentFrame} snaps relative coordinates to: 2⁻¹⁰. */
const FRAME_QUANTUM_MM = 1 / 1024;

/** Measure a threshold in plan coordinates. Snapping the door and the post independently can
 *  put a post exactly 1 mm off a decimal wall face just outside the flush tolerance. */
const PLAN_CONNECTOR = Symbol("plan-connector");
type FramedConnector = (RDoor | ROpening) & { [PLAN_CONNECTOR]?: RDoor | ROpening };

/** A coordinate, and a point, snapped to {@link FRAME_QUANTUM_MM}. */
const snapToFrame = (v: number): number => Math.round(v / FRAME_QUANTUM_MM) * FRAME_QUANTUM_MM;
const snapPoint = (p: Point): Point => ({ x: snapToFrame(p.x), y: snapToFrame(p.y) });

/**
 * The circulation inputs moved into the rooms' OWN frame: every coordinate minus the
 * rooms' min corner, so the grid stands in the middle of a box at (0, 0) and every sample — a cell centre,
 * a room's seed point, a threshold point, a distance to a wall or a footprint — is taken in
 * coordinates relative to it.
 *
 * Why: the grid used to sample in ABSOLUTE float coordinates, and a curve's tessellated
 * vertices do not survive a translation bit for bit — `9071.796769724491` placed 20 m out
 * is stored as `29071.79676972449`, one ulp of the larger number coarser — so the ring's
 * label point, a point-to-edge distance or a membership test resolved an exact tie the
 * other way, and a pure translation moved a walk (`library`'s reading room 25 500 →
 * 25 300 mm) or a detour (`aquarium`'s rotunda 1.01 → 1).
 *
 * So each coordinate is taken relative to the min corner and then snapped to a dyadic
 * lattice of {@link FRAME_QUANTUM_MM} — far coarser than any ulp a translation can cost
 * (≈ 1e-10 mm at a kilometre), far finer than anything a 100 mm grid can see. Both sides
 * of a translation then read the same number, so every fact is invariant EXCEPT when a
 * relative coordinate's residue lies within about an ulp of a half-quantum — the one place
 * a rounding still depends on the ulp (measured: 0 moves over 69 non-integer translations
 * of 8 examples; `test/circulation-translation.test.ts`). An integer or dyadic coordinate —
 * every rectangle, every authored point — is unchanged by the snap, and so is every plan
 * whose extent starts at (0, 0) and draws no curve.
 *
 * Translated, exactly: `rooms[].at`, `.poly`, `.circle.c`; `walls[].points` and each arc's
 * `center`, `a`, `b`; `at` of every door, opening, furniture, vertical and void. Left in
 * ABSOLUTE coordinates because nothing on the nav grid reads them: `door.host`/
 * `opening.host` (the wall segment — the grid reads the wall list, and only `hostWallId`
 * through the access graph), `room.labelAt`, `_placement` and every span.
 */
export function toExtentFrame(
  origin: Point,
  plan: {
    rooms: RRoom[];
    walls: RWall[];
    doors: RDoor[];
    openings: ROpening[];
    furniture: RFurniture[];
    verticals: RVertical[];
    voids: RVoid[];
  },
): typeof plan {
  const snap = snapToFrame;
  const p = (q: Point): Point => ({ x: snap(q.x - origin.x), y: snap(q.y - origin.y) });
  const at = <T extends { at: Point }>(e: T): T => ({ ...e, at: p(e.at) });
  const run = (v: RVertical): RVertical =>
    isBlockStair(v) ? { ...at(v), flights: v.flights.map(at), landings: v.landings.map(at) } : at(v);
  const floor = <R extends Pick<RRoom, "at" | "poly" | "circle" | "edges">>(r: R): R => ({
    ...at(r),
    ...(r.poly ? { poly: r.poly.map(p) } : {}),
    ...(r.circle ? { circle: { ...r.circle, c: p(r.circle.c) } } : {}),
    // An arc-edged ring's exact edges move with its tessellation (card ARC2), as a wall's arcs do.
    ...(r.edges
      ? {
          edges: r.edges.map(
            (e): Edge =>
              e.t === "line"
                ? { t: "line", a: p(e.a), b: p(e.b) }
                : { t: "arc", arc: { ...e.arc, center: p(e.arc.center), a: p(e.arc.a), b: p(e.arc.b) } },
          ),
        }
      : {}),
  });
  return {
    rooms: plan.rooms.map((r) => ({ ...floor(r), ...(r._contact ? { _contact: floor(r._contact) } : {}) })),
    walls: plan.walls.map((w) => ({
      ...w,
      points: movedPoints(w.points, p),
      ...(w.arcs ? { arcs: w.arcs.map((a) => (a ? { ...a, center: p(a.center), a: p(a.a), b: p(a.b) } : a)) } : {}),
    })),
    doors: plan.doors.map((d) => ({ ...at(d), [PLAN_CONNECTOR]: d, ...(d._foot ? { _foot: at(d._foot) } : {}) })),
    openings: plan.openings.map((o) => ({ ...at(o), [PLAN_CONNECTOR]: o })),
    furniture: plan.furniture.map((f) => (f.poly ? { ...at(f), poly: f.poly.map(p) } : at(f))),
    verticals: plan.verticals.map(run),
    voids: plan.voids.map(at),
  };
}

/** A wall's points moved by `p`, still known by what its two ends are drawn as, moved with them: a copy that
 *  lost that would be read with a cap at each end. */
function movedPoints(points: Point[], p: (q: Point) => Point): Point[] {
  const out = points.map(p);
  const ends = wallEndsOf({ points });
  const face = (f: WallEndFace): WallEndFace => ({
    ...f,
    plus: p(f.plus),
    minus: p(f.minus),
    ...(f.via ? { via: f.via.map(p) } : {}),
  });
  if (ends)
    wallEndsOfPoints.set(out, {
      ...ends,
      ...(ends.start ? { start: face(ends.start) } : {}),
      ...(ends.end ? { end: face(ends.end) } : {}),
    });
  return out;
}

/** An empty {@link toExtentFrame} input, to move one list of elements on its own. */
const NO_ELEMENTS: Parameters<typeof toExtentFrame>[1] = {
  rooms: [],
  walls: [],
  doors: [],
  openings: [],
  furniture: [],
  verticals: [],
  voids: [],
};

/** The rooms' min corner — the origin {@link toExtentFrame} moves a plan to. */
export function extentOrigin(rooms: readonly RRoom[]): Point {
  if (!navExtent(rooms)) return { x: 0, y: 0 };
  const rects = rooms.map((r) => roomBox(r));
  return { x: minOf(rects.map((r) => r.x)), y: minOf(rects.map((r) => r.y)) };
}

/** Shared nav-grid setup for both the facts and overlay entry points: the grid, each
 *  room's free-cell list and seed point, and every entrance's seed cells (each with its
 *  clear width stamped). `none` → no entrance/rooms or incomplete scan (null circulation);
 *  `empty` → entrances, but not
 *  one with a walkable cell behind it (facts return an empty model). */
export type Nav =
  | { kind: "none" }
  /** ALL entrances are sealed — not one has a walkable cell behind it — so there is no walk
   *  to measure. (One sealed entrance among several is `ok`: the others seed the walk.) The
   *  grid still comes back, because "nothing can be measured from a front door" is not the
   *  same as "nothing can be said". */
  | {
      kind: "empty";
      entranceId: string;
      cellSizeMm: number;
      g: NavGrid;
      roomCells: number[][];
      sources: number[];
      starts: WidthStarts;
      tight: TightEntrance[];
      shutBy: ReadonlyMap<string, string[]>;
    }
  | {
      kind: "ok";
      g: NavGrid;
      roomCells: number[][];
      /** Per room, the point its facts are measured to — the same label point the room's
       *  name is drawn at (poly-aware); `roomRep` measures to its nearest REACHABLE cell. */
      seed: Point[];
      /** Per room, the widest poles of inaccessibility its label-point scan finds on the
       *  ring turned and flipped ({@link labelPointOrbit}); empty unless the room is
       *  concave with its centroid off its floor. */
      poles: Point[][];
      /**
       * Every entrance's seed cell whose doorway is not sealed, in entrance (source)
       * order — the walk's sources, all at once: each room is measured from its NEAREST
       * one. A plan may have several front doors serving disjoint parts of the drawing
       * (`examples/terrace-row.arch` is four dwellings on one sheet), and a room is
       * walked to from its own.
       */
      sources: number[];
      /** Per source, its entrance's id. */
      sourceIds: string[];
      starts: WidthStarts;
      /** Per source, the ordinal (into `entranceSeeds`) of the entrance it seeds. */
      sourceEntrance: number[];
      /** Per seeding entrance, in entrance order, every seed cell it contributes. */
      entranceSeeds: number[][];
      /** Per seeding entrance, how far its nearest seed stands from the wall's inner face ({@link faceToSeed}). */
      entranceLead: number[];
      /** The first entrance's id and point (the model's header; the overlay's anchor). */
      entranceId: string;
      entrancePoint: Point;
      /** The entrances no walk of this body starts at although a gap is left. */
      tight: TightEntrance[];
      /** By entrance, the stairs and lifts that close it, or leave it too tight for this body. */
      shutBy: ReadonlyMap<string, string[]>;
    };

export function buildNav(
  rooms: RRoom[],
  walls: RWall[],
  doors: RDoor[],
  openings: ROpening[],
  furniture: RFurniture[],
  verticals: RVertical[],
  voids: RVoid[],
  access: AccessGraph,
  tol: number,
  bodyRadius: number,
  /** The shafts this storey is reached by, each with the room it lands in — read ONLY
   *  when the storey has no exterior entrance of its own ({@link ShaftArrival}). */
  arrivals: readonly ShaftArrival[] = [],
  /** A grid already built from these same inputs ({@link NavCache}). */
  cache?: NavCache,
  /** Reserve and count cells only when this call builds the grid. */
  stats?: NavStats,
  /** The rooms that are walked into and never through, by id ({@link NavGrid.deadEnd}). */
  deadEnds?: ReadonlySet<string>,
  /** The plan's furniture this walk is measured with, as one object for every grid of it: its doorways are read once. */
  solids?: readonly RFurniture[],
  /** The storey as its passages are read ({@link passageStorey}). Append-only. */
  storey: PassageStorey = { walls, gaps: [] },
): Nav {
  // A storey with an exterior entrance walks from it, whatever shafts land here; one
  // without walks from where its shafts land, or not at all.
  const viaShaft = !access.hasEntrance;
  if (rooms.length === 0 || (viaShaft && arrivals.length === 0)) return { kind: "none" };

  const roomIndexById = new Map<string, number>(rooms.map((r, i) => [r.id, i]));
  const rects = rooms.map((r) => plainBox(roomBox(r)));
  const connectorById = new Map([...doors, ...openings].map((c): [string, RDoor | ROpening] => [c.id, c]));
  // walkSolids reserves the column reads before handing us the parts. Limit the stamp only:
  // a gap at one jamb is not a narrower opening centred on the original midpoint.
  const posts =
    doors.length || openings.length
      ? furniture.filter((f): f is RFurniture & { [WALK_COLUMN]: BBox } => WALK_COLUMN in f).map((f) => f[WALK_COLUMN])
      : [];
  const gap = posts.length ? doorColumnWidths(posts) : undefined;
  const planConnectors = {
    get(id: string): RDoor | ROpening | undefined {
      const d: FramedConnector | undefined = connectorById.get(id);
      return d?.[PLAN_CONNECTOR] ?? d;
    },
  };
  const columnGap = (e: AccessEdge): number | undefined => {
    if (!gap) return undefined;
    const d = edgeConnector(e, planConnectors);
    if (!d || (d.kind === "door" && d.doorKind === "garage")) return undefined;
    const left = gap(openPart(d));
    if (cache && left < clearOf(e)) {
      cache.columnGaps ??= new Map();
      cache.columnGaps.set(e.doorId, left);
    }
    return left;
  };
  /** Where an edge's doorway is centred: a pair of leaves', on the whole pair (RM1.3c). */
  const atOf = (e: AccessEdge | undefined): Point | undefined => e && edgeConnector(e, connectorById)?.at;
  /** Which axis a connector's straight host runs along — the axis its threshold spans. */
  const alongXById = new Map<string, boolean>();
  for (const e of [...doors, ...openings]) {
    const h = e.host;
    if (!h || h.arc) continue;
    if (h.a.y === h.b.y && h.a.x !== h.b.x) alongXById.set(e.id, true);
    else if (h.a.x === h.b.x && h.a.y !== h.b.y) alongXById.set(e.id, false);
  }

  // Internal connectors (two real room endpoints) become carved thresholds, tagged
  // with the door/opening clear width the access graph already estimated.
  const halfThicknessById = new Map<string, number>(walls.map((w) => [w.id, w.thickness / 2]));
  /** How far a seed may look past the adjacency tolerance for this connector's room:
   *  the connector sits on its host's centreline, so the floor starts half a thickness
   *  off. Unknown host → 0, i.e. exactly the pre-existing reach. */
  const bandOf = (wallId: string | undefined): number =>
    (wallId !== undefined ? halfThicknessById.get(wallId) : undefined) ?? 0;

  // Several open runs can carry a wall's id. Keep the first edge, as find did.
  const edgeById = new Map<string, AccessEdge>();
  const entranceStairs = new Map<string, number>();
  const connectors = access.edges
    .filter((e) => {
      if (!edgeById.has(e.doorId)) edgeById.set(e.doorId, e);
      // A landing door carves no floor here. Its entrance is the foot of its stair.
      if (e.on && e.exterior) {
        const ri = roomIndexById.get(e.between[0] === EXTERIOR_NODE ? e.between[1] : e.between[0]);
        if (ri !== undefined) entranceStairs.set(e.on.stair, ri);
      }
      return !e.on && !e.ambiguous && roomIndexById.has(e.between[0]) && roomIndexById.has(e.between[1]);
    })
    .map((e) => ({
      at: atOf(e)!,
      between: e.between,
      clear: clearOf(e),
      columnGap: columnGap(e),
      span: pairSpan(e, connectorById),
      beside: doubleSpan(e, connectorById),
      doorway: e.nominalWidth,
      narrower: narrowerLeaf(e, connectorById),
      bandMm: bandOf(e.hostWallId),
      hostAlongX: alongXById.get(e.doorId),
      id: e.doorId,
    }))
    .filter((c) => c.at !== undefined);

  const lifts = cache?.lifts ?? liftSidesAmong(verticals, { rooms, walls, connectors: [...doors, ...openings], voids });
  if (cache) cache.lifts = lifts;
  let built: NavGrid | null;
  if (cache && cache.grid !== undefined) built = cache.grid;
  else {
    const work = stats?.passages ?? stats ?? {};
    built = buildGrid(
      rooms,
      walls,
      connectors,
      furniture,
      verticals,
      voids,
      roomIndexById,
      tol,
      bodyRadius,
      entranceStairs,
      viaShaft ? arrivals : [],
      lifts,
      stats?.reserveNavCells,
      passagesOf(access, rooms, walls, [...doors, ...openings], furniture, arrivals, work, storey, cache !== undefined),
      { work, storey },
    );
    if (cache) cache.grid = built;
    if (stats && built) stats.navCells += built.nx * built.ny;
  }
  if (!built) return { kind: "none" };
  // Seeding stamps entrance widths into `clearMm`, the one array touched after the build, so a
  // shared grid is seeded on its own copy of it.
  const g = withDeadEnds(cache ? { ...built, clearMm: built.clearMm.slice() } : built, rooms, deadEnds);

  // Each room's full free-cell list, row-major (route bottlenecks seed the whole source
  // room so its internal crowding can't cap the route), and the point it is measured to.
  //
  // The seed is where you would stand in the room: its centroid — but a concave (L, U, C)
  // ring can put its exact centroid in its own notch, OFF the floor, and the nearest free
  // cell to an off-floor point is pinned to the lip of the notch rather than sitting in
  // the room's body. `polygonLabelPoint` is the same closed-form centroid whenever the
  // centroid is legal (so nothing that already measured correctly moves) and the ring's
  // pole of inaccessibility — the middle of the widest part of the floor — only when it
  // is not. Same rule the label text uses, so the drawn walk ends where the name is.
  //
  // Snapped to the frame's dyadic lattice, like every input coordinate: a ring's centroid
  // is a float sum, and a curved room's tessellated centroid lands an ulp or two off its
  // exact centre — `library`'s drum read (25000.000000000004, 15999.999999999995) — which
  // decided a tie between the four cells round a lattice corner by rounding noise instead
  // of by `roomRep`'s key, and the noise does not turn with the plan.
  const floors = cache?.floors ?? roomFloors(g, rooms, rects);
  if (cache) cache.floors = floors;
  const { roomCells, seed, poles } = floors;
  const entranceId = viaShaft ? arrivals[0]!.run.id : access.entrances[0]!;
  // The walk from a door on a stair landing starts at the foot of the stair: no one walks under the
  // landing, and the climb itself is not counted, as on a storey a shaft reaches.
  const footById = new Map(doors.flatMap((d) => (d._foot ? [[d.id, { ...d._foot, run: d.on?.stair }] as const] : [])));
  const foot0 = viaShaft ? undefined : footById.get(entranceId);
  const entrancePoint = viaShaft
    ? shaftPoint(arrivals[0]!)
    : foot0
      ? entryMidpoint(foot0, foot0.edge)
      : atOf(edgeById.get(entranceId));

  // Every entrance's inner seed cells, source order: the walk's sources, all at once. An
  // entrance on a lattice line seeds BOTH sides of it (`seedCells`), so one entrance may
  // contribute several sources, including starts on separate patches of floor.
  // `sourceEntrance` maps each back to its entrance's ordinal.
  const sources: number[] = [];
  const sourceIds: string[] = [];
  const starts: WidthStarts = { cells: [], clear: [], ids: [], gaps: [], over: new Map(), lines: new Map() };
  const startAt = (k: number, width: number, id: string, gap?: Gap): void => {
    starts.cells.push(k);
    starts.clear.push(width);
    starts.ids.push(id);
    starts.gaps.push(gap);
  };
  const sourceEntrance: number[] = [];
  const entranceSeeds: number[][] = [];
  const entranceLead: number[] = [];
  // A storey reached only by a shaft: each arriving run is an entrance whose seeds are the
  // landing in front of its entry edge(s), multi-source exactly as front doors are, each
  // seed carrying the run's width the way a doorway's seed carries its clear width.
  let obstacles: VerticalObstacle[] | undefined;
  /** The landing in front of `edges` of flight `f`, `own` the obstacle that flight is. */
  const seedsOff = (
    f: Pick<RVertical, "at" | "size">,
    edges: readonly RectEdge[],
    ri: number,
    own: (o: VerticalObstacle) => boolean,
  ): number[] => {
    obstacles ??= verticalObstacles(verticals, lifts);
    const runs = obstacles.filter((o) => !own(o));
    const open = landingProbe(ri, rects, walls, [...doors, ...openings], furniture, voids, runs, bodyRadius, !viaShaft);
    return landingCells(g, f, edges, ri, bodyRadius, open);
  };
  for (const a of viaShaft ? arrivals : []) {
    const ri = roomIndexById.get(a.roomId);
    if (ri === undefined) continue;
    const ks = seedsOff(a.flight, a.edges, ri, (o) => steppedOff(o, a) || standsOn(o, a));
    if (ks.length === 0) continue; // that landing is covered; another run's may not be
    const ordinal = entranceSeeds.length;
    entranceSeeds.push(ks);
    entranceLead.push(0);
    const clear = runWidth(a.flight, a.edges[0]!);
    for (const k of ks) {
      g.clearMm[k] = clear;
      sources.push(k);
      sourceIds.push(a.run.id);
      sourceEntrance.push(ordinal);
      startAt(k, clear, a.run.id);
    }
  }
  const readEntrance = entranceReader(g, roomCells, tol, bodyRadius, stats?.entranceSteps);
  const standing = viaShaft ? [] : whatStands(furniture, verticals, lifts);
  const tight: TightEntrance[] = [];
  const shutBy = new Map<string, string[]>();
  // Shape reads, charged as the evaluator's steps in whole units as they add up.
  let reads = 0;
  const readCap = Math.min(stats?.entranceSteps ?? MAX_EVAL_STEPS, MAX_EVAL_STEPS) * RING_READS_PER_STEP;
  const pay = (n: number): boolean => {
    const before = Math.floor(reads / RING_READS_PER_STEP);
    reads += n;
    if (reads > readCap) return false;
    chargeSteps(Math.floor(reads / RING_READS_PER_STEP) - before);
    return true;
  };
  const work: DoorwayWork = stats ?? {};
  const payDoorway = doorwayPay(work);
  const doorways = doorwaysOver(work, solids);
  /** What is left of an entrance and its gaps, read once; `null` where the work is refused. */
  const doorwayAt = (own: RDoor | ROpening, inPlan: RDoor | ROpening, ri: number) => {
    const key = [own.id, own.width, own.at.x, own.at.y, ri].join(" ");
    let read = doorways.get(key);
    if (!read) {
      const held = leftAt(own, inPlan, rects[ri]!, standing, payDoorway);
      const gaps = held && held.left > 0 ? gapsOf(held, payDoorway) : [];
      if (held === null || gaps === null) return null;
      read = { ...(held ? { held } : {}), gaps };
      doorways.set(key, read);
    }
    return read;
  };
  const feet = new Map<string | undefined, number[]>(); // by stair: its landings' doors share one foot
  for (const id of viaShaft ? [] : access.entrances) {
    const edge = edgeById.get(id);
    const roomId = edge?.between.find((x) => x !== EXTERIOR_NODE && x !== "");
    const ri = roomId !== undefined ? roomIndexById.get(roomId) : undefined;
    const at = atOf(edge);
    if (!edge || ri === undefined || at === undefined) continue;
    const foot = footById.get(id);
    let clear = clearOf(edge);
    let door = Infinity;
    let gaps: Gap[] = [];
    let ks: number[];
    if (foot) {
      ks = feet.get(foot.run) ?? seedsOff(foot, [foot.edge], ri, (o) => o.run === foot.run && sameRect(o.rect, foot));
      feet.set(foot.run, ks);
    } else {
      if (roomCells[ri]!.length === 0) continue;
      const d = connectorById.get(id);
      // Either half of a bypass door can provide the start. Only one leaf
      // contributes to the width stamped below. A four-panel door opens in the middle alone.
      const span =
        d?.kind === "door" && isBypass(d.doorKind) && !opensInMiddle(d)
          ? edge.nominalWidth
          : (pairSpan(edge, connectorById) ?? doubleSpan(edge, connectorById) ?? clear);
      const narrower = readsLeaves(g) ? narrowerLeaf(edge, connectorById) : undefined;
      const start = readEntrance(
        at,
        ri,
        rects[ri]!,
        bandOf(edge.hostWallId),
        alongXById.get(id),
        span,
        edge.nominalWidth,
        narrower,
      );
      if (!start) return { kind: "none" };
      ks = start.seeds;
      if (start.narrow && narrower) {
        clear = narrower.clear;
        noteNarrowLeaf(built, id);
      }
    }
    if (gap) {
      const left = columnGap(edge);
      if (left === 0) continue;
      clear = Math.min(clear, left ?? Infinity);
    }
    const own = edgeConnector(edge, connectorById);
    const inPlan = edgeConnector(edge, planConnectors);
    const read = foot || !own || !inPlan ? undefined : doorwayAt(own, inPlan, ri);
    if (read === null) return { kind: "none" };
    const held = read?.held;
    if (held) {
      const { left, by, shapes } = held;
      const runs = [...new Set(by.flatMap((i) => shapes[i]!.run ?? []))];
      const closes = (): void => {
        if (runs.length > 0) shutBy.set(id, runs);
      };
      door = clear;
      gaps = read!.gaps;
      if (cache && gaps.some((x) => x.width < clear)) {
        cache.entranceBy ??= new Map();
        cache.entranceBy.set(id, held);
      }
      if (left < clear) {
        clear = left;
        if (cache && (left > 0 || runs.length > 0)) {
          cache.columnGaps ??= new Map();
          cache.columnGaps.set(id, left);
          cache.entranceBy ??= new Map();
          cache.entranceBy.set(id, held);
        }
      }
      if (left === 0) {
        closes();
        continue;
      }
      if (ks.length === 0) {
        if (left >= 2 * bodyRadius) {
          const lane = laneIn(
            held,
            2 * bodyRadius,
            g.cell / 2,
            (p) => {
              const cells = cellsAt(g, p).filter((k) => g.roomIdx[k] === ri && !g.opened?.[k]);
              const open = cells.filter((k) => g.free[k]);
              return open.length > 0 ? open : cells.some((k) => g.floorEroded?.[k]);
            },
            pay,
          );
          ks = lane ?? ks;
        } else {
          if (!pay(roomCells[ri]!.length)) return { kind: "none" };
          const round = roundDoorway(held);
          tight.push({
            id,
            more: gaps.length > 1,
            cells: roomCells[ri]!.filter((k) => round(cellCentre(g, k))),
            clear,
          });
        }
        if (reads > readCap) return { kind: "none" };
        if (ks.length === 0) closes();
      }
    }
    if (ks.length === 0) continue; // that doorway is sealed by furniture; the others may not be
    const ordinal = entranceSeeds.length;
    entranceSeeds.push(ks);
    entranceLead.push(foot || !own || !inPlan ? 0 : faceToSeed(g, ks, own.at, inPlan, bandOf(edge.hostWallId)));
    // Of several gaps, each start takes the width of the one it is behind, and the floor each gap runs across
    // takes that gap's: a start between the door and the pieces pays for the gap it leaves by. Each gap has a start
    // of its own past it too, for the width alone, where a cell this body can stand on is in reach.
    const behind = ks.map((k) => (gaps.length > 1 ? gapAt(gaps, cellCentre(g, k)) : undefined));
    if (held && gaps.length > 1)
      for (const x of gaps) {
        for (const k of cellsAlong(g, x.from, x.to)) {
          if (!g.free[k] || g.roomIdx[k] !== ri) continue;
          const was = starts.over.get(k);
          if (!was || x.width < was.gap.width) starts.over.set(k, { id, gap: x });
        }
        const past = pastGap(g, held, x, ri, bodyRadius, payDoorway);
        if (!past) return { kind: "none" };
        for (const k of past) startAt(k, Math.min(door, x.width), id, x);
      }
    for (const [i, k] of ks.entries()) {
      const width = Math.min(door, behind[i]?.width ?? clear);
      // A doorway in the outer wall has no exterior cells to carve, so its inner seed
      // reads a degenerate 1-cell width; stamp the connector's own clear width there.
      g.clearMm[k] = width;
      sources.push(k);
      sourceIds.push(id);
      sourceEntrance.push(ordinal);
      // The seed a widest-path search starts this entrance at. A single entrance reads the
      // cell's stamped width, exactly as its seed always did. A line across the passage that the way from the
      // doorway to the cell has crossed holds it already.
      const line = foot ? undefined : lineOnWayIn(g, at, alongXById.get(id), k);
      if (line && line.width < width) {
        const was = starts.lines.get(k);
        if (!was || line.width > was.width) starts.lines.set(k, line);
      }
      startAt(k, Math.min(width, line?.width ?? width), id, behind[i]);
    }
  }

  for (const [k, { gap }] of starts.over) g.clearMm[k] = Math.min(g.clearMm[k]!, gap.width);
  holdPinches(g);

  // Sealed front doors are not "no information": the grid still has something to say
  // about which rooms can be walked into at all.
  if (sources.length === 0 || entrancePoint === undefined) {
    return { kind: "empty", entranceId, cellSizeMm: g.cell, g, roomCells, sources, starts, tight, shutBy };
  }

  return {
    kind: "ok",
    g,
    roomCells,
    seed,
    poles,
    sources,
    sourceIds,
    starts,
    sourceEntrance,
    entranceSeeds,
    entranceLead,
    entranceId,
    entrancePoint,
    tight,
    shutBy,
  };
}

const cellCentre = (g: NavGrid, k: number): Point => ({
  x: g.minX + ((k % g.nx) + 0.5) * g.cell,
  y: g.minY + (Math.floor(k / g.nx) + 0.5) * g.cell,
});

/**
 * From the inner face of a door's wall, `half` off its host's line, to the nearest of its seeds `ks`. A walk starts at
 * a cell's centre, and how deep in the room that is depends on where the cells fall: a ratio counts it on both sides.
 * The door is `at` in the grid's frame. Its host is written in the plan's, where `inPlan` stands.
 */
function faceToSeed(g: NavGrid, ks: readonly number[], at: Point, inPlan: RDoor | ROpening, half: number): number {
  if (!inPlan.host) return 0;
  const { a, b, arc } = inPlan.host;
  const off = ks.map((k) => {
    const s = cellCentre(g, k);
    const c = { x: s.x - at.x + inPlan.at.x, y: s.y - at.y + inPlan.at.y };
    return arc
      ? Math.abs(Math.hypot(c.x - arc.center.x, c.y - arc.center.y) - arc.r)
      : Math.abs((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
  });
  return Math.max(0, minOf(off) - half);
}

/** The cells the segment `a`–`b` runs over, or along a side of: no walk from cell to cell crosses it past them. One it
 *  only touches at a point is left out. */
function cellsAlong(g: NavGrid, a: Point, b: Point): number[] {
  const out: number[] = [];
  const { minX, minY, cell, nx, ny } = g;
  const dy = b.y - a.y;
  const top = axisCells(Math.min(a.y, b.y) - minY, cell, ny)[0];
  const end = axisCells(Math.max(a.y, b.y) - minY, cell, ny)[1];
  for (let iy = top; iy <= end; iy++) {
    // The stretch of the segment in this row of cells.
    let t0 = 0;
    let t1 = 1;
    if (dy !== 0) {
      const ta = (minY + iy * cell - a.y) / dy;
      const tb = (minY + (iy + 1) * cell - a.y) / dy;
      t0 = Math.max(0, Math.min(ta, tb));
      t1 = Math.min(1, Math.max(ta, tb));
      if (t0 >= t1) continue;
    }
    const p = a.x + (b.x - a.x) * t0;
    const q = a.x + (b.x - a.x) * t1;
    const [lo, hi] = [Math.min(p, q), Math.max(p, q)];
    const x0 = axisCells(lo - minX, cell, nx)[0];
    const x1 = axisCells(hi - minX, cell, nx)[1];
    for (let ix = x0; ix <= x1; ix++) {
      const left = minX + ix * cell;
      if (lo === hi || Math.min(hi, left + cell) > Math.max(lo, left)) out.push(iy * nx + ix);
    }
  }
  return out;
}

/** The nearest free cells of the room `ri` straight past the gap `x`, as far as a body `bodyRadius` wide either way
 *  has to step back from the two sides of it. `null` where `pay` refuses. */
function pastGap(
  g: NavGrid,
  held: EntranceLeft,
  x: Gap,
  ri: number,
  bodyRadius: number,
  pay: (n: number) => boolean,
): number[] | null {
  const mid = { x: (x.from.x + x.to.x) / 2, y: (x.from.y + x.to.y) / 2 };
  const n = outOf(held, x);
  const beyond = (p: Point): number => (p.x - mid.x) * n.x + (p.y - mid.y) * n.y;
  const round = 1 + Math.ceil(bodyRadius / g.cell);
  const isFloor = (k: number): boolean => g.roomIdx[k] === ri && !g.opened?.[k] && !!(g.free[k] || g.floorEroded?.[k]);
  // On the near side of the gap, and in the thickness of the wall between the jambs, no floor is asked for.
  const open = (k: number): boolean => {
    const c = cellCentre(g, k);
    return isFloor(k) || beyond(c) <= 0 || betweenJambs(held, c);
  };
  const far = (k: number): number => {
    const c = cellCentre(g, k);
    return Math.hypot(c.x - mid.x, c.y - mid.y);
  };
  const near = cellsAt(g, mid, round)
    .filter((k) => g.free[k] && isFloor(k) && beyond(cellCentre(g, k)) >= 0)
    .sort((a, b) => far(a) - far(b) || a - b);
  const out: number[] = [];
  for (const k of near) {
    if (out.length > 0 && far(k) > far(out[0]!)) break;
    const c = cellCentre(g, k);
    if (!cellsAlong(g, mid, c).every(open)) continue;
    if (!pay(held.near.length)) return null;
    if (!behindShape(held, mid, c)) out.push(k);
  }
  return out;
}

/** The cells whose closed square holds `p`, and those within `round` cells of them. */
function cellsAt(g: NavGrid, p: Point, round = 0): number[] {
  const [x0, x1] = axisCells(p.x - g.minX, g.cell, g.nx);
  const [y0, y1] = axisCells(p.y - g.minY, g.cell, g.ny);
  const out: number[] = [];
  for (let iy = Math.max(0, y0 - round); iy <= Math.min(g.ny - 1, y1 + round); iy++)
    for (let ix = Math.max(0, x0 - round); ix <= Math.min(g.nx - 1, x1 + round); ix++) out.push(iy * g.nx + ix);
  return out;
}

/**
 * Each room's floor cells, the point its facts are measured to, and its widest poles, read off
 * a built grid ({@link buildNav}). They depend on the grid and the rooms alone, never on the
 * entrances, so two models sharing a grid share them too ({@link NavCache}).
 */
function roomFloors(
  g: NavGrid,
  rooms: readonly RRoom[],
  rects: readonly RoomBox[],
): { roomCells: number[][]; seed: Point[]; poles: Point[][] } {
  const roomCells: number[][] = rooms.map(() => []);
  const seed = rects.map((rb) =>
    snapPoint(rb.poly ? polygonLabelPoint(rb.poly) : { x: rb.x + rb.w / 2, y: rb.y + rb.h / 2 }),
  );
  // A pole of inaccessibility is found by a scan that keeps the FIRST of equally wide arms
  // (a page-order tie), so such a room is measured to every widest pole the same scan finds
  // on the ring turned or flipped — the orbit — and its walk is the shortest of them.
  const poles = rects.map((rb) => (rb.poly ? labelPointOrbit(rb.poly).map(snapPoint) : []));
  // A room is its FLOOR: the cells walkable before any threshold was carved. A cell belongs
  // to the room whose rectangle holds its centre, so a doorway's opened wall cells can lie in
  // a room; they read the door's width, and a room read at its best cell took them, reporting
  // the door for a floor reached only through a narrower pinch just past it. They are the way
  // in and out (a walk or route crosses them), never where a room is reached or a route
  // starts. A room with no floor cell at all keeps the cells it has.
  const openedCells: number[][] = rooms.map(() => []);
  for (let k = 0; k < g.free.length; k++) {
    const ri = g.roomIdx[k]!;
    if (!g.free[k] || ri < 0) continue;
    (g.opened?.[k] ? openedCells : roomCells)[ri]!.push(k);
  }
  roomCells.forEach((cells, ri) => {
    if (cells.length === 0) roomCells[ri] = openedCells[ri]!;
  });
  return { roomCells, seed, poles };
}

/** The eight signed permutations of D4 as `[a, b, c, d]`: `(x, y) ↦ (a·x + b·y, c·x + d·y)`. */
const D4_MATS: readonly (readonly [number, number, number, number])[] = [
  [1, 0, 0, 1],
  [0, -1, 1, 0],
  [-1, 0, 0, -1],
  [0, 1, -1, 0],
  [-1, 0, 0, 1],
  [0, 1, 1, 0],
  [1, 0, 0, -1],
  [0, -1, -1, 0],
];

/**
 * The poles of inaccessibility a concave ring whose centroid is off its floor is measured
 * to: `polygonLabelPoint` run on the ring turned and flipped by each element of D4 about
 * its bounding-box centre and carried back, keeping the WIDEST of them — or `[]` when the
 * centroid is on the floor (the label point is then the centroid, and nothing is scanned).
 *
 * The label-point scan keeps the first of equally wide arms, which is a page-order
 * choice: a U-shaped gallery turned 180° is measured in its other arm. The ORBIT is not a
 * choice — it is the same set however the ring is drawn, because turning the ring first
 * only permutes the eight scans. Centring on the bounding box keeps every transformed
 * coordinate exact (a signed permutation of values that are already on the snapped
 * lattice), so the orbit of a turned ring is exactly the turned orbit.
 */
function labelPointOrbit(poly: readonly Point[]): Point[] {
  // The centroid is the scan's answer whenever it is on the floor: no scan, no tie.
  const centroid = polygonCentroid(poly);
  if (pointInPolygon(centroid.x, centroid.y, poly)) return [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const centred = poly.map((p) => ({ x: p.x - cx, y: p.y - cy }));
  // The scan is a coarse grid search refined locally, so on some turns it settles on a
  // worse local maximum; only the widest poles found (to a micron) are genuine ties.
  const found = D4_MATS.map(([a, b, c, d]) => {
    const ring = centred.map((p) => ({ x: a * p.x + b * p.y, y: c * p.x + d * p.y }));
    const l = polygonLabelPoint(ring);
    // The inverse of a signed permutation is its transpose.
    return { at: { x: a * l.x + c * l.y + cx, y: b * l.x + d * l.y + cy }, width: distToPolygonEdge(l, ring) };
  });
  const widest = maxOf(found.map((f) => f.width));
  const out: Point[] = [];
  const seen = new Set<string>();
  for (const f of found) {
    const key = `${f.at.x},${f.at.y}`;
    if (f.width < widest - 1e-3 || seen.has(key)) continue;
    seen.add(key);
    out.push(f.at);
  }
  return out;
}

/**
 * Where a walk starts, as the straight line sees it: from a cell to the NEAREST seed cell of
 * the entrance the walk to it came from (source `s` of the multi-source search). An entrance
 * that seeds one cell reads exactly that cell's centre, as it always did; one on a lattice
 * line seeds both sides, and which side the search reached a cell from first is a queue
 * order, so the straight line takes the nearer side — the same number however the plan is
 * turned or flipped. `detour` is the ratio of `walk` mm to that line, both taken from the door's inner face.
 */
export function entranceAim(nav: Extract<Nav, { kind: "ok" }>): {
  straightSq(k: number, s: number): number;
  detour(walk: number, k: number, s: number): number;
  entranceOf(s: number): number;
} {
  const { g, sourceEntrance, entranceSeeds, entranceLead } = nav;
  const seedsOf = (s: number): number[] => entranceSeeds[sourceEntrance[s]!]!;
  return {
    straightSq(k, s) {
      const c = centreOf(g, k);
      let best = Infinity;
      for (const e of seedsOf(s)) {
        const o = centreOf(g, e);
        best = Math.min(best, (c.x - o.x) ** 2 + (c.y - o.y) ** 2);
      }
      return best;
    },
    detour(walk, k, s) {
      const c = centreOf(g, k);
      let best = Infinity;
      for (const e of seedsOf(s)) {
        const o = centreOf(g, e);
        best = Math.min(best, Math.hypot(c.x - o.x, c.y - o.y));
      }
      const lead = entranceLead[sourceEntrance[s]!]!;
      return best > 0 ? r2((walk + lead) / (best + lead)) : 1;
    },
    entranceOf: (s) => sourceEntrance[s]!,
  };
}

/** A room's bounding-box centre (exact: a half-sum of snapped coordinates). Not a derived
 *  position (so no `r.poly` branch): only `roomRep`'s D4-symmetric tie-break key is taken
 *  about it, and a plan symmetry maps a box centre to its image's, so the key is invariant. */
export const bboxCentre = (r: RRoom): Point => ({ x: r.at.x + r.size.w / 2, y: r.at.y + r.size.h / 2 });

/**
 * The cell a room's facts are measured AT, and the point it was chosen for: the
 * **reachable** free cell nearest the room's seed point (the label point its name is drawn
 * at) — or, for a concave room with {@link labelPointOrbit} poles, nearest any pole.
 *
 * Reachable, because the plain nearest free cell is not enough, and the difference is not
 * academic. Furniture can leave the label point's own neighbourhood in a pocket the
 * entrance cannot reach — the gap behind a kitchen island, the strip beside a bath — while
 * the rest of the room is perfectly walkable. Measuring "is the nearest cell reachable?"
 * then answers a question about one derived POINT and reports it as a fact about the ROOM,
 * and the room used to drop out of the facts entirely on the strength of it: silently,
 * because nothing looked at what was missing. Two of `examples/furnished-flat.arch`'s seven
 * rooms were in exactly that state. −1 only when NO free cell of the room can be reached —
 * the honest "you cannot walk in here at all".
 *
 * Among EQUIDISTANT nearest cells — a room whose seed point sits on a lattice line or a
 * crossing (every even-celled rectangle), or whose seed is covered by furniture so the
 * nearest free cells form a ring round it — the pick is D4-symmetric, not the row-major
 * first: the one the walk reaches first, then the key below (backlog E.6, E.8, E.9).
 */
export function roomRep(
  g: NavGrid,
  cells: number[],
  seed: Point,
  poles: readonly Point[],
  dist: Int32Array,
  /** Squared straight line from cell `k` to the nearest seed cell of the entrance its walk
   *  starts at. */
  straightSq: (k: number) => number,
  /** The ordinal (entrance order) of the entrance the walk to cell `k` starts at. */
  entranceOf: (k: number) => number,
  /** The room's bounding-box centre — the point the D4-invariant key is taken about. */
  centre: Point,
): { k: number; seed: Point; ties: number[] } {
  const points = poles.length > 0 ? poles : [seed];
  // Every reachable cell nearest to the seed point (or to ANY pole of the orbit) — the
  // whole tie set, not the row-major first — so the candidates are the same set however
  // the plan is drawn.
  const cand: Array<{ k: number; seed: Point }> = [];
  for (const p of points) {
    let bestD = Infinity;
    const at: number[] = [];
    for (const k of cells) {
      if (dist[k]! < 0) continue;
      const c = centreOf(g, k);
      const d = (c.x - p.x) ** 2 + (c.y - p.y) ** 2;
      if (d < bestD) {
        bestD = d;
        at.length = 0;
      }
      if (d === bestD) at.push(k);
    }
    for (const k of at) cand.push({ k, seed: p });
  }
  if (cand.length === 0) return { k: -1, seed: points[0]!, ties: [] };
  // Then a D4-symmetric order: fewest hops, then nearest (straight line) to the walk's own
  // entrance, then the candidate's offsets from the room's centre as a sorted multiset of
  // magnitudes (what a turn or flip about that centre preserves), then the entrance's
  // source order. Candidates that tie on all of them read the same room facts (walk,
  // entrance, detour) but need not sit where a symmetry of the plan maps one onto the other
  // — two cells mirrored about the entrance's own axis tie with the rest of the plan
  // asymmetric — so they are ALL returned (`ties`): a key route measures from the whole set
  // (`routeBetween`), never from the one the cell index picks. `k` is that page-order pick,
  // kept only to draw the overlay's walk.
  const key = (k: number): [number, number, number, number, number] => {
    const c = centreOf(g, k);
    const [lo, hi] = [Math.abs(c.x - centre.x), Math.abs(c.y - centre.y)].sort((a, b) => a - b);
    return [dist[k]!, straightSq(k), lo!, hi!, entranceOf(k)];
  };
  const cmpKey = (x: readonly number[], y: readonly number[]): number => {
    let cmp = 0;
    for (let i = 0; i < 5 && cmp === 0; i++) cmp = x[i]! - y[i]!;
    return cmp;
  };
  let best = cand[0]!;
  let bk = key(best.k);
  for (const c of cand.slice(1)) {
    const cmp = cmpKey(key(c.k), bk);
    if (cmp < 0 || (cmp === 0 && c.k < best.k)) {
      best = c;
      bk = key(c.k);
    }
  }
  const ties = [...new Set(cand.filter((c) => cmpKey(key(c.k), bk) === 0).map((c) => c.k))].sort((a, b) => a - b);
  return { ...best, ties };
}

/**
 * A key route from one room to the nearest of `targets`, measured between TIE SETS: the walk
 * is the fewest hops from any of the source room's tied cells to any of a target's
 * ({@link roomRep}'s `ties`), the target is the nearest by that walk (ties to the one
 * written first), and the straight line a detour divides by is the shortest between a pair
 * that realises the walk. Every term is a minimum over sets a turn or flip of the plan maps
 * onto their images, so no page-order pick inside a tie set can move a route's numbers. A
 * room with one tied cell (the usual case) is measured exactly as from that one cell.
 *
 * Also returns the realising pair and its BFS parents (the first such pair in cell order)
 * for the overlay to draw.
 */
export function routeBetween(
  g: NavGrid,
  fromTies: readonly number[],
  targets: ReadonlyArray<{ idx: number; ties: readonly number[] }>,
): { idx: number; hops: number; straight: number; a: number; b: number; parent: Int32Array } | null {
  const searches = fromTies.map((a) => ({ a, r: bfs(g, a) }));
  let best: { idx: number; hops: number; straight: number; a: number; b: number; parent: Int32Array } | null = null;
  for (const t of targets) {
    let hops = Number.POSITIVE_INFINITY;
    for (const { r } of searches) for (const b of t.ties) if (r.dist[b]! >= 0) hops = Math.min(hops, r.dist[b]!);
    if (!Number.isFinite(hops) || (best && hops >= best.hops)) continue;
    let straight = Number.POSITIVE_INFINITY;
    let pick: { a: number; b: number; parent: Int32Array } | null = null;
    for (const { a, r } of searches) {
      for (const b of t.ties) {
        if (r.dist[b] !== hops) continue;
        const ca = centreOf(g, a);
        const cb = centreOf(g, b);
        straight = Math.min(straight, Math.hypot(cb.x - ca.x, cb.y - ca.y));
        pick ??= { a, b, parent: r.parent };
      }
    }
    best = { idx: t.idx, hops, straight, ...pick! };
  }
  return best;
}
