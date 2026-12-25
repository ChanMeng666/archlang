/**
 * Which side of a lift car a person steps out on (product roadmap RM9.532).
 *
 * An `elevator` writes no door side. Its conventional one is the bottom of its box, or where a `place`
 * frame has carried that ({@link import("./vertical.js").tailEdge}). A car drawn with that side against a
 * wall has no floor there, so it is entered from the opposite side where a person can stand before it,
 * else from whichever of the two flanks have floor (both, where both do: nothing drawn tells them apart).
 * With no floor on any side the conventional one stays and the answer says `sealed`.
 *
 * A side has floor when, over a stretch of it a body is wide, a straight way {@link DEEP_MM} out crosses no
 * wall (but through a door or opening cut in it), no `void` and no other stair or lift, and ends in a room.
 * Furniture is not asked: it is moved, and must not turn the lift round.
 *
 * Counted before it is read: past {@link MAX_LIFT_STEPS} on a storey every lift keeps its conventional side.
 */

import type { Point } from "./ast.js";
import type { RectEdge } from "./fixture-orientation.js";
import { oppositeSide, SIDE_NORMAL } from "./algebra/d4.js";
import { type Arc, arcAngleOffset, arcContainsRay, distPointToArc } from "./geometry/arc.js";
import { distPointToSegment, pointInPolygon } from "./geometry/polygon.js";
import { type BBox, pointInRect } from "./geometry/rect.js";
import { segmentsOfWall, type WallSegment } from "./geometry.js";
import type { RDoor, ROpening, RRoom, RVoid, RWall } from "./ir.js";

/** How deep, and how wide, the floor before a car must be: a body across (twice the walk's body radius), mm. */
const DEEP_MM = 600;
/** Ways out tried along a side, its two ends included. */
const WAYS = 9;
/** The most (lift, way, thing read) triples counted on one storey. */
export const MAX_LIFT_STEPS = 4_000_000;

/** What stands round a storey's lifts. `runs`: every piece of its stairs, lifts and escalators, by id. */
export interface LiftSurroundings {
  rooms: readonly RRoom[];
  walls: readonly RWall[];
  connectors: ReadonlyArray<RDoor | ROpening>;
  /** The voids, each in its rectangles. */
  voids: readonly Pick<RVoid, "at" | "size">[];
  runs: ReadonlyArray<{ rect: BBox; run: string }>;
}

/** A lift as this module reads it: its box, and its conventional side. */
export interface LiftCar {
  id: string;
  rect: BBox;
  tail: RectEdge;
}

export interface LiftSides {
  edges: RectEdge[];
  /** No side of it has floor in front: `edges` is the conventional one. */
  sealed?: true;
}

const cross = (o: Point, a: Point, b: Point): number => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/** Where the way `p`–`q` meets the centreline of a wall edge, or null where it does not. */
function meets(p: Point, q: Point, s: { a: Point; b: Point; arc?: Arc }): Point | null {
  const at = (t: number): Point => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
  if (s.arc) {
    const { center: c, r } = s.arc;
    const [dx, dy, fx, fy] = [q.x - p.x, q.y - p.y, p.x - c.x, p.y - c.y];
    const [A, B, C] = [dx * dx + dy * dy, 2 * (fx * dx + fy * dy), fx * fx + fy * fy - r * r];
    const disc = B * B - 4 * A * C;
    if (disc < 0) return null;
    for (const t of [(-B - Math.sqrt(disc)) / (2 * A), (-B + Math.sqrt(disc)) / (2 * A)])
      if (t >= 0 && t <= 1 && arcContainsRay(s.arc, at(t))) return at(t);
    return null;
  }
  const [d1, d2] = [cross(s.a, s.b, p), cross(s.a, s.b, q)];
  if (d1 > 0 === d2 > 0 || cross(p, q, s.a) > 0 === cross(p, q, s.b) > 0) return null;
  return at(d1 / (d1 - d2));
}

/** How far along a wall edge the point `p` of it is, mm. */
const along = (s: WallSegment, p: Point): number =>
  s.arc
    ? arcAngleOffset(s.arc, p) * s.arc.r
    : ((p.x - s.a.x) * (s.b.x - s.a.x) + (p.y - s.a.y) * (s.b.y - s.a.y)) /
      (Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) || 1);

/** Does wall edge `s` stand across the way `p`–`q`, but for the doorways `cuts` in it? */
function blocks(s: WallSegment, cuts: ReadonlyArray<RDoor | ROpening>, p: Point, q: Point): boolean {
  const half = s.thickness / 2;
  const to = (x: Point): number => (s.arc ? distPointToArc(x, s.arc) : distPointToSegment(x, s.a, s.b));
  const hit =
    meets(p, q, s) ??
    (to(p) <= half ? p : to(q) <= half ? q : null) ??
    [s.a, s.b].find((e) => distPointToSegment(e, p, q) <= half) ??
    null;
  if (hit === null) return false;
  const at = along(s, hit);
  return !cuts.some((c) => Math.abs(at - along(s, c.at)) <= c.width / 2);
}

/** Does the straight way `p`–`q`, along an axis, run over some of `r`? */
const over = (r: BBox, p: Point, q: Point): boolean =>
  Math.max(p.x, q.x) > r.x &&
  Math.min(p.x, q.x) < r.x + r.w &&
  Math.max(p.y, q.y) > r.y &&
  Math.min(p.y, q.y) < r.y + r.h;

/** The side or sides each of `lifts` is stepped out on, by id ({@link LiftSides}). */
export function liftSides(
  lifts: readonly LiftCar[],
  around: LiftSurroundings,
  max = MAX_LIFT_STEPS,
): Map<string, LiftSides> {
  const out = new Map<string, LiftSides>();
  if (lifts.length === 0) return out;
  const { rooms, walls, connectors, voids, runs } = around;
  const reads =
    rooms.reduce((n, r) => n + 1 + (r.poly?.length ?? 0), 0) +
    walls.reduce((n, w) => n + w.points.length, 0) +
    connectors.length +
    voids.length +
    runs.length;
  if (lifts.length * 4 * WAYS * reads > max) {
    for (const l of lifts) out.set(l.id, { edges: [l.tail] });
    return out;
  }
  const segs = walls.flatMap((w) => segmentsOfWall(w));
  const cutsOf = new Map<string, Array<RDoor | ROpening>>();
  for (const c of connectors) {
    if (!c.host) continue;
    const k = `${c.host.wallId}#${c.host.index}`;
    const list = cutsOf.get(k);
    if (list) list.push(c);
    else cutsOf.set(k, [c]);
  }
  const holes = voids.map((v): BBox => ({ x: v.at.x, y: v.at.y, w: v.size.w, h: v.size.h }));
  const inRoom = (p: Point): boolean =>
    rooms.some((r) =>
      r.poly
        ? pointInPolygon(p.x, p.y, r.poly)
        : pointInRect(p.x, p.y, { x: r.at.x, y: r.at.y, w: r.size.w, h: r.size.h }),
    );
  for (const { id, rect, tail } of lifts) {
    const others = [...holes, ...runs.filter((o) => o.run !== id).map((o) => o.rect)];
    const hasFloor = (e: RectEdge): boolean => {
      const n = SIDE_NORMAL[e];
      const flat = n.x === 0;
      const len = flat ? rect.w : rect.h;
      const face = e === "top" ? rect.y : e === "bottom" ? rect.y + rect.h : e === "left" ? rect.x : rect.x + rect.w;
      const clear = (i: number): boolean => {
        const t = (flat ? rect.x : rect.y) + (len * i) / (WAYS - 1);
        const at = (d: number): Point => (flat ? { x: t, y: face + n.y * d } : { x: face + n.x * d, y: t });
        const [p, q] = [at(1), at(DEEP_MM)];
        if (!inRoom(q) || others.some((r) => over(r, p, q))) return false;
        return !segs.some((s) => blocks(s, cutsOf.get(`${s.wallId}#${s.index}`) ?? [], p, q));
      };
      // The longest stretch of ways out that are clear. On a car set between two walls the two at its ends run in them.
      let best = 0;
      let run = 0;
      for (let i = 0; i < WAYS; i++) {
        run = clear(i) ? run + 1 : 0;
        best = Math.max(best, run);
      }
      return best > 1 && ((best - 1) * len) / (WAYS - 1) >= Math.min(DEEP_MM, (len * (WAYS - 3)) / (WAYS - 1));
    };
    const ahead = [tail, oppositeSide(tail)].find(hasFloor);
    if (ahead) {
      out.set(id, { edges: [ahead] });
      continue;
    }
    const flanks = (["top", "right", "bottom", "left"] as const).filter(
      (e) => e !== tail && e !== oppositeSide(tail) && hasFloor(e),
    );
    out.set(id, flanks.length > 0 ? { edges: flanks } : { edges: [tail], sealed: true });
  }
  return out;
}
