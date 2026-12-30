/**
 * Which side of a lift car a person steps out on (product roadmap RM9.532).
 *
 * An `elevator` writes no door side. Its conventional one is the bottom of its box, or where a `place`
 * frame has carried that ({@link import("./vertical.js").tailEdge}). A car drawn with that side against a
 * wall has no floor there, so it is entered from the opposite side where a person can stand before it,
 * else from whichever of the two flanks have floor (both, where both do: nothing drawn tells them apart).
 * With no floor on any side the conventional one stays.
 *
 * A side has floor when, over a stretch of it a body is wide, a straight way {@link DEEP_MM} out crosses no
 * wall (but through a door or opening cut in it), no `void` and no other stair or lift, starts in the car's own
 * room (the first room there, as the walk reads it: it starts nowhere else) and stays over room floor.
 * The floor is read in slabs between edge crossings, including thresholds. Only walls use ways at most
 * {@link STEP_MM} apart. They may occupy a quarter of a narrow car's face.
 * Furniture is not asked: it is moved, and must not turn the lift round.
 *
 * Counted as it is read: past {@link MAX_LIFT_STEPS} on a storey every lift keeps its conventional side.
 */

import type { Point } from "./ast.js";
import type { RectEdge } from "./fixture-orientation.js";
import { oppositeSide, SIDE_NORMAL } from "./algebra/d4.js";
import { type Arc, arcAngleOffset, arcContainsRay, distPointToArc } from "./geometry/arc.js";
import { edgesOf, pairReads, sideCover, slabBreaks, slabReads } from "./geometry/slab-intervals.js";
import { distPointToSegment, pointInPolygon, polygonBounds, rectRing, VERTEX_EPS } from "./geometry/polygon.js";
import { type BBox, pointInRect } from "./geometry/rect.js";
import { segmentsOfWall, type WallSegment } from "./geometry.js";
import type { RDoor, ROpening, RRoom, RVoid, RWall } from "./ir.js";

/** How deep, and how wide, the floor before a car must be: a body across (twice the walk's body radius), mm. */
const DEEP_MM = 600;
/** The most two neighbouring ways out tried along a side stand apart, mm: a stretch that counts is never missed. */
const STEP_MM = 50;
/** Halvings that find where a stretch ends between two ways: 50 mm to under a thousandth. */
const HALVINGS = 16;
/** How far short of the width it needs a measured stretch may fall, mm: what the halvings leave at its two ends. */
const SLACK_MM = 0.01;
/** The most things read (rooms, walls, doorways, voids and runs, each time one is) on one storey. */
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

/** A lift as this module reads it: its box, its conventional side, and the room it stands in. */
export interface LiftCar {
  id: string;
  rect: BBox;
  tail: RectEdge;
  /** `roomOfVertical`; a car in no room is walked from nowhere, and asks no room of its first step. */
  room: string | null;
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

/** The floor between the jambs and faces of a straight wall. Clip to the host segment,
 * as for a stair landing. A door and an unfilled opening both have a threshold. */
function threshold(s: WallSegment, cut: RDoor | ROpening): Point[] {
  const length = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
  const mid = along(s, cut.at);
  const lo = Math.max(0, mid - cut.width / 2);
  const hi = Math.min(length, mid + cut.width / 2);
  if (hi - lo <= VERTEX_EPS) return [];
  const dx = (s.b.x - s.a.x) / length;
  const dy = (s.b.y - s.a.y) / length;
  const half = s.thickness / 2;
  const at = (t: number, h: number) => ({ x: s.a.x + t * dx - h * dy, y: s.a.y + t * dy + h * dx });
  return [at(lo, half), at(hi, half), at(hi, -half), at(lo, -half)];
}

/** A box round a wall edge's band. */
const bandBox = (s: WallSegment): BBox => {
  const half = s.thickness / 2;
  if (s.arc) {
    const r = s.arc.r + half;
    return { x: s.arc.center.x - r, y: s.arc.center.y - r, w: 2 * r, h: 2 * r };
  }
  const [x, y] = [Math.min(s.a.x, s.b.x), Math.min(s.a.y, s.b.y)];
  return { x: x - half, y: y - half, w: Math.abs(s.a.x - s.b.x) + 2 * half, h: Math.abs(s.a.y - s.b.y) + 2 * half };
};

const touch = (a: BBox, b: BBox): boolean =>
  a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;

/** The side or sides each of `lifts` is stepped out on, by id. */
export function liftSides(
  lifts: readonly LiftCar[],
  around: LiftSurroundings,
  max = MAX_LIFT_STEPS,
): Map<string, RectEdge[]> {
  if (lifts.length === 0) return new Map();
  const { rooms, walls, connectors, voids, runs } = around;
  let steps = 0;
  /** Counts `n` things read; false past the cap. */
  const spend = (n: number): boolean => {
    steps += n;
    return steps <= max;
  };
  const usual = (): Map<string, RectEdge[]> => new Map(lifts.map((l) => [l.id, [l.tail]]));
  const cutsOf = new Map<string, Array<RDoor | ROpening>>();
  for (const c of connectors) {
    if (!c.host) continue;
    const k = `${c.host.wallId}#${c.host.index}`;
    const list = cutsOf.get(k);
    if (list) list.push(c);
    else cutsOf.set(k, [c]);
  }
  const segs = walls.flatMap((w) =>
    segmentsOfWall(w).map((s) => ({ s, box: bandBox(s), cuts: cutsOf.get(`${s.wallId}#${s.index}`) ?? [] })),
  );
  const floors = rooms.map((r) => ({
    id: r.id,
    poly: r.poly,
    box: r.poly ? polygonBounds(r.poly) : { x: r.at.x, y: r.at.y, w: r.size.w, h: r.size.h },
  }));
  const holes = [
    ...voids.map((v) => ({ box: { x: v.at.x, y: v.at.y, w: v.size.w, h: v.size.h }, run: undefined })),
    ...runs.map((o) => ({ box: o.rect, run: o.run })),
  ];
  const holds = (f: (typeof floors)[number], p: Point): boolean =>
    f.poly ? pointInPolygon(p.x, p.y, f.poly) : pointInRect(p.x, p.y, f.box);

  /** Has side `e` of the car floor in front? Null past the cap. */
  const hasFloor = ({ id, rect, room }: LiftCar, e: RectEdge): boolean | null => {
    const n = SIDE_NORMAL[e];
    const flat = n.x === 0;
    const [lo, len] = flat ? [rect.x, rect.w] : [rect.y, rect.h];
    const face = e === "top" ? rect.y : e === "bottom" ? rect.y + rect.h : e === "left" ? rect.x : rect.x + rect.w;
    const at = (t: number, d: number): Point => (flat ? { x: t, y: face + n.y * d } : { x: face + n.x * d, y: t });
    // What stands anywhere in front, read once; the ways then read that alone.
    if (!spend(segs.length + floors.length + holes.length)) return null;
    if (len < DEEP_MM) return false;
    const [a, b] = [at(lo, 0), at(lo + len, DEEP_MM)];
    const front = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
    const near = {
      segs: segs.filter((x) => touch(x.box, front)),
      floors: floors.filter((x) => touch(x.box, front)),
      holes: holes.filter((x) => x.run !== id && touch(x.box, front)),
    };
    // Along the face, split wherever the order of floor edges can change, including
    // crossings with the strip boundaries and the first step (1 mm out). Within
    // each slab the uncovered depth intervals keep the same endpoints' order.
    // Pay for each threshold and all four of its edges before forming any rings.
    const thresholds = near.segs.reduce((k, x) => k + (x.s.arc ? 0 : x.cuts.length), 0);
    const floorEdges = near.floors.reduce((k, f) => k + (f.poly?.length ?? 4), 4 * thresholds);
    if (!spend(pairReads(5 + floorEdges) + 2 * near.holes.length)) return null;
    const rings = near.floors.map((f) => [f.poly ?? rectRing(f.box)]);
    for (const { s, cuts } of near.segs) if (!s.arc) for (const cut of cuts) rings.push([threshold(s, cut)]);
    const edges = edgesOf(rectRing(front), rings, !flat);
    const firstStep = face + n.x + n.y;
    const cuts = slabBreaks(
      [...edges, { ax: lo, bx: lo + len, ay: firstStep, by: firstStep, g: 0 }],
      lo,
      lo + len,
      near.holes.flatMap(({ box: r }) => (flat ? [r.x, r.x + r.w] : [r.y, r.y + r.h])),
    );
    const cost = near.segs.reduce((k, x) => k + 1 + x.cuts.length, 0);
    const read = near.holes.length + rings.length + floorEdges;
    if (!spend(slabReads(cuts.length, edges.length) + (cuts.length - 1) * read)) return null;
    const floor = (t: number): boolean => {
      const p = at(t, 1);
      if (room !== null && near.floors.find((f) => holds(f, p))?.id !== room) return false;
      if (near.holes.some((h) => over(h.box, at(t, 0), at(t, DEEP_MM)))) return false;
      // Opposite windings can interpolate a shared slope a few ulps apart.
      // As at a stair landing, a seam at vertex precision has no depth.
      return !sideCover(edges, rings.length + 1, t, 1).some(([a, b]) => b - a > VERTEX_EPS);
    };
    let short = false;
    const clear = (t: number): boolean => {
      if (short || !spend(cost)) {
        short = true;
        return false;
      }
      const [p, q] = [at(t, 1), at(t, DEEP_MM)];
      return !near.segs.some((x) => blocks(x.s, x.cuts, p, q));
    };
    /** Where the clear stretch ends between a way that is clear and one that is not. */
    const edge = (inside: number, outside: number): number => {
      for (let i = 0; i < HALVINGS && !short; i++) {
        const mid = (inside + outside) / 2;
        if (clear(mid)) inside = mid;
        else outside = mid;
      }
      return inside;
    };
    // On a 600–800 mm car the side walls can occupy up to a quarter of
    // the face. This allowance applies to walls, never to missing floor.
    const need = Math.min(DEEP_MM, 0.75 * len) - SLACK_MM;
    const wallFree = (lo: number, len: number): boolean => {
      if (len + VERTEX_EPS < DEEP_MM) return false;
      if (!near.segs.length) return true;
      const gaps = Math.max(1, Math.ceil(len / STEP_MM));
      const way = (i: number): number => lo + (len * i) / gaps;
      let first = -1;
      for (let i = 0; i <= gaps + 1 && !short; i++) {
        if (i <= gaps && clear(way(i))) {
          if (first < 0) first = i;
          continue;
        }
        // A stretch from way `first` to way `i - 1`: at most a gap longer at each end.
        if (first >= 0 && way(i - 1) - way(first) + (2 * len) / gaps >= need) {
          const from = first === 0 ? lo : edge(way(first), way(first - 1));
          const to = i > gaps ? lo + len : edge(way(i - 1), way(i));
          if (!short && to - from >= need) return true;
        }
        first = -1;
      }
      return false;
    };
    let start = lo;
    for (let i = 1; i < cuts.length; i++) {
      const end = cuts[i]!;
      const prev = cuts[i - 1]!;
      if (end - prev <= VERTEX_EPS || floor((prev + end) / 2)) continue;
      if (wallFree(start, prev - start)) return true;
      if (short) return null;
      start = end;
    }
    if (wallFree(start, lo + len - start)) return true;
    return short ? null : false;
  };

  const out = new Map<string, RectEdge[]>();
  for (const l of lifts) {
    const back = oppositeSide(l.tail);
    let edges: RectEdge[] = [];
    for (const e of [l.tail, back]) {
      const has = hasFloor(l, e);
      if (has === null) return usual();
      if (has) {
        edges = [e];
        break;
      }
    }
    if (edges.length === 0)
      for (const e of ["top", "right", "bottom", "left"] as const) {
        if (e === l.tail || e === back) continue;
        const has = hasFloor(l, e);
        if (has === null) return usual();
        if (has) edges.push(e);
      }
    out.set(l.id, edges.length > 0 ? edges : [l.tail]);
  }
  return out;
}
