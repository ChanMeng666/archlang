/** Measure the floor covered by room outlines once, with an optional deduction
 * for standing walls. A horizontal sweep integrates straight and circular edges.
 * The step meter charges boundaries, intersections and strip sorts before the work. */
import type { Point } from "../ast.js";
import { r2 } from "../describe/shared.js";
import { chargeSteps, tryChargeSteps, stepSite } from "../expr.js";
import { type Arc, arcPointAt } from "../geometry/arc.js";
import type { BandWall } from "../geometry/band.js";
import { splitArcYMonotone } from "../geometry/intersect.js";
import { roomCurveCount, roomEdges, roomExtent } from "../geometry/room-ring.js";
import type { RRoom } from "../ir/types.js";
import {
  type Curve,
  type NetAreaBand,
  type Split,
  boxesMeet,
  curveCrossings,
  curvesOfLoop,
  netAreaBands,
  netAreaPairWork,
} from "./net-area.js";

export interface UnionArea {
  outline: number;
  net?: number;
}

export interface StoreyRoomUnions {
  all: UnionArea;
  zones: Map<string, UnionArea>;
  groups: Map<string | undefined, UnionArea>;
}

/** A boundary monotone in y. arcSide selects the root of the circle on this branch. */
interface Branch {
  owner: number;
  a: Point;
  b: Point;
  arc?: Arc;
  arcSide: number;
}

function lineX(a: Point, b: Point, y: number): number {
  if (y === a.y) return a.x;
  if (y === b.y) return b.x;
  // Same interpolation order for an edge shared in opposite directions.
  if (a.y > b.y) return lineX(b, a, y);
  return a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x);
}

function xAt(e: Branch, y: number): number {
  if (!e.arc) return lineX(e.a, e.b, y);
  if (y === e.a.y) return e.a.x;
  if (y === e.b.y) return e.b.x;
  const { center, r } = e.arc;
  const dy = y - center.y;
  return center.x + e.arcSide * Math.sqrt(Math.max(0, (r - dy) * (r + dy)));
}

/** Integral of x dy. Relative x avoids subtracting two large world-coordinate areas.
 * A circular branch adds its signed circular segment to the chord's trapezoid. */
function integral(e: Branch, lo: number, hi: number, origin: number): number {
  const x0 = xAt(e, lo),
    x1 = xAt(e, hi);
  const chord = ((x0 - origin + (x1 - origin)) * (hi - lo)) / 2;
  if (!e.arc) return chord;
  const { r, center } = e.arc;
  const dx0 = x0 - center.x,
    dy0 = lo - center.y;
  const dx1 = x1 - center.x,
    dy1 = hi - center.y;
  const angle = Math.atan2(Math.abs(dx0 * dy1 - dy0 * dx1), dx0 * dx1 + dy0 * dy1);
  return chord + (e.arcSide * r * r * (angle - Math.sin(angle))) / 2;
}

const sortCost = (n: number): number => n * (1 + Math.ceil(Math.log2(Math.max(1, n))));

/** Endpoints are already cuts. For lines, the signed x separation is affine in
 * y; opposite signs locate an interior crossing even at a shallow angle. For
 * arcs use the closed-form roots, retaining only this pair's split points. */
function intersectionHeights(curves: readonly Curve[], heights: Set<number>): void {
  for (let i = 0; i < curves.length; i++) {
    const a = curves[i]!;
    for (let j = i + 1; j < curves.length; j++) {
      const b = curves[j]!;
      if (!boxesMeet(a.box, b.box, 0)) continue;
      if (a.t === "line" && b.t === "line") {
        const lo = Math.max(a.box.minY, b.box.minY),
          hi = Math.min(a.box.maxY, b.box.maxY);
        if (lo >= hi) continue;
        const first = lineX(a.a, a.b, lo) - lineX(b.a, b.b, lo);
        const last = lineX(a.a, a.b, hi) - lineX(b.a, b.b, hi);
        if (first * last < 0) heights.add(lo + (hi - lo) * (first / (first - last)));
      } else {
        const hits: Split[] = [];
        curveCrossings(a, b, hits, hits, 0);
        for (const hit of hits) heights.add(hit.p.y);
      }
    }
  }
}

/** Measure (union of floors) minus (union of wall bands). Between consecutive
 * vertex, extremum and intersection ordinates, crossings stay in the same order.
 * The midpoint determines their order only; each strip is integrated in closed
 * form. Nonzero winding is tracked per owner so opposite windings never cancel
 * two rooms, and a wall band can have a hole. */
function sweep(floors: readonly NetAreaBand[], walls: readonly NetAreaBand[], admit: (n: number) => boolean) {
  if (!admit(floors.length + walls.length)) return undefined;
  const regions = [...floors, ...walls];
  const curves = [];
  const ys = new Set<number>();
  const branches: Branch[] = [];
  let orthogonal = true;
  for (const [owner, region] of regions.entries()) {
    for (const loop of region.loops) {
      if (!admit(4 * loop.length)) return undefined;
      for (const c of curvesOfLoop(loop)) {
        curves.push(c);
        if (c.t === "line") {
          ys.add(c.a.y);
          ys.add(c.b.y);
          if (c.a.y === c.b.y) continue;
          if (c.a.x !== c.b.x) orthogonal = false;
          branches.push({ owner, a: c.a, b: c.b, arcSide: 0 });
        } else {
          orthogonal = false;
          for (const arc of splitArcYMonotone(c.arc)) {
            ys.add(arc.a.y);
            ys.add(arc.b.y);
            branches.push({ owner, a: arc.a, b: arc.b, arc, arcSide: arcPointAt(arc, 0.5).x >= arc.center.x ? 1 : -1 });
          }
        }
      }
    }
  }
  // For orthogonal edges every crossing is already at a horizontal edge's ordinate.
  if (!orthogonal) {
    // Each pair can add two intersections to both split lists.
    if (!admit(curves.length + 4 * netAreaPairWork(curves.length))) return undefined;
    intersectionHeights(curves, ys);
  }
  if (!admit(sortCost(ys.size))) return undefined;
  const levels = [...ys].sort((a, b) => a - b);
  const origin = floors[0]!.box.minX;
  let area = 0,
    overlap = false;
  for (let i = 1; i < levels.length; i++) {
    const lo = levels[i - 1]!,
      hi = levels[i]!,
      mid = lo + (hi - lo) / 2;
    if (!admit(branches.length + regions.length)) return undefined;
    const hits = [];
    for (const e of branches) {
      if (Math.min(e.a.y, e.b.y) <= lo && hi <= Math.max(e.a.y, e.b.y)) hits.push({ e, x: xAt(e, mid) });
    }
    if (!admit(sortCost(hits.length))) return undefined;
    hits.sort((a, b) => a.x - b.x);
    const winding = new Int32Array(regions.length);
    let rooms = 0,
      bands = 0,
      inside = false,
      start = 0,
      lastX = 0;
    for (const { e, x } of hits) {
      if (rooms > 1 && x > lastX) overlap = true;
      const w = winding[e.owner]!;
      const next = w + (e.b.y > e.a.y ? 1 : -1);
      winding[e.owner] = next;
      const change = Number(next !== 0) - Number(w !== 0);
      if (e.owner < floors.length) rooms += change;
      else bands += change;
      const covered = rooms > 0 && bands === 0;
      if (covered !== inside) {
        const boundary = integral(e, lo, hi, origin);
        if (covered) start = boundary;
        else area += boundary - start;
        inside = covered;
      }
      lastX = x;
    }
  }
  return { area, overlap };
}

const charge = (units: number): true => {
  chargeSteps(units);
  return true;
};

/** A disjoint set keeps the historical sum of rounded room rows. Otherwise round
 * the union only once. Fold identical outlines before splitting intersections. */
export function roomUnion(
  rooms: readonly RRoom[],
  bands: () => readonly NetAreaBand[] | undefined,
): UnionArea | undefined {
  if (rooms.length < 2) return undefined;
  chargeSteps(rooms.length);
  stepSite(rooms[0]!.span, rooms[0]!._file);
  const floors: NetAreaBand[] = [];
  const seen = new Set<string>();
  for (const r of rooms) {
    chargeSteps(1 + roomCurveCount(r));
    const loop = roomEdges(r);
    const key = JSON.stringify(loop);
    if (seen.has(key)) continue;
    seen.add(key);
    floors.push({ loops: [loop], box: roomExtent(r) });
  }
  const gross = sweep(floors, [], charge)!;
  if (!gross.overlap && floors.length === rooms.length) return undefined;
  const outline = r2(gross.area / 1_000_000);
  const walls = bands();
  if (!walls || !tryChargeSteps(floors.length * walls.length)) return { outline };
  const near = walls.filter(({ box: a }) =>
    floors.some(({ box: b }) => a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY),
  );
  const net = near.length ? sweep(floors, near, tryChargeSteps)?.area : gross.area;
  return net === undefined ? { outline } : { outline, net: r2(net / 1_000_000) };
}

/** Lazily shared across every measured room set on one storey. */
export function unionBands(walls: readonly BandWall[]): () => readonly NetAreaBand[] | undefined {
  let bands: NetAreaBand[] | undefined;
  return () => {
    if (!bands) {
      if (!tryChargeSteps(walls.length)) return undefined;
      let points = 0;
      for (const w of walls) points += w.points.length;
      if (!tryChargeSteps(points)) return undefined;
      bands = netAreaBands(walls);
    }
    return bands;
  };
}

/** Zone membership rolls up through whole dotted segments. */
export function inZone(member: string | undefined, path: string): boolean {
  return member !== undefined && (member === path || member.startsWith(`${path}.`));
}
