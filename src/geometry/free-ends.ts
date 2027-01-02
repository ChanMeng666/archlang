/**
 * **Free ends**: a wall end that nothing meets stops flush on its end point, square across the wall (on
 * the radius, for a curve), so a wall is as long as it is written (ADR 0027 §1).
 *
 * A square cap half a thickness past the end is what lets two walls written to one point, or a wall
 * written to another's centreline, close on each other. Where nothing is there to close on, it is wall
 * nobody wrote. So the question asked of each end is whether its CAP touches any other wall, as drawn
 * with every such cap on: another wall's faces, its mitred bends and corners, its curves and its own
 * caps, or another part of the same wall. An end whose cap touches one, by so much as `SNAP_MM`, keeps
 * it, and with it everything it closes: a T, a junction of three ends, a curve running on from a wall,
 * a wall stopped on a face, two ends a small gap apart. The cap taken off a free end touched nothing, so
 * taking it off opens no gap, no ring and no slit.
 *
 * **A lining.** A wall written by its `face` often stands against another: a lining, a boxed-out front. Its cap
 * then touches that wall too, but only where the wall's own side already lies against it, and closes nothing.
 * So such a touch does not count (RM9.1106, {@link besideOnly}): the end is free, and marked `leans` for the checks that ask
 * whether an end stands loose. Anything ahead of the end, or beside it that its side does not lie against, still
 * keeps the cap. A wall written by its centreline keeps it as before.
 *
 * Two ends paired at a measured change of thickness already meet flush. Only a transverse
 * axis at the joint can keep the cap. When a mitre cuts the thicker end back, the thinner
 * cap closes the shared face. A flush step is connected, so it is never a free end.
 *
 * **The storey below.** An end can meet a wall one storey down (RM-D430): a gable written to the eaves wall
 * under it, or one that stops at the knee line on the gable wall that goes on below. So an end whose cap
 * overlaps an exterior wall of the storey right below keeps the cap too. That wall is read as it is drawn, its
 * own free ends flush, and only standing over it counts, not contact: a wall written exactly over a free-ended
 * one is as long as the one below.
 *
 * **Standing walls beside a demolished one.** A wall taken down ran into the walls that stay, so its ends look
 * at them too, as they are drawn. A standing wall never looks at a demolished one. But an end that carries on in
 * line from a standing wall's own free end stops on that end ({@link carriesOn}): the dashes begin where it stops.
 * As ADR 0027 § Free ends specifies, the standing end must be free. One that keeps its cap, such as
 * for an exterior wall of the storey below that starts under that cap, is drawn half its thickness into the
 * demolished wall. The demolished end then runs into it as into any other wall, and keeps its own cap.
 *
 * An end that keeps its cap for a wall of another set, below or beside, is marked (`WallEnds.kept`), since the
 * walls it is joined with do not show why: a Scene carries the mark (`SceneWall._capped`) for a later re-join.
 *
 * A wall written twice over is one wall, whichever end each is written from: its copies take no part, and
 * stop where the first one stops. Nor do ends of one thickness close anything on each other where they leave one
 * point the same way, on one line or circle, as those of a wall written whole and again in parts: they share one cap.
 *
 * An end with a corner's face (`./corners.ts`) is not free, nor is one of a run an `open between` clause
 * voids, though such a run is still something a cap can touch.
 *
 * Step meter: up to {@link SCAN_SEGMENTS} segments every end reads every segment, a fixed bound that
 * charges nothing. Past it a tree of the segments' boxes answers (`./box-tree.ts`) and is charged with each
 * segment then tested, at `RING_READS_PER_STEP` reads a step, before the reads are made. The storey below and
 * the standing walls beside are read the same way, and only for an end nothing in its own set meets. Each is
 * read free only where it and the walls that ask are both within the bound, so the ends of a large storey
 * over a small one are charged too.
 */

import { distanceBetween, midpointOf, pointAt, translated } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import { chargeSteps } from "../expr.js";
import { extendBounds, isOpenBoundary, segBox, segmentRectangle, type WallSegment } from "../geometry.js";
import { MITER_LIMIT } from "../scene.js";
import { type Arc, arcContainsRay, arcOffset, arcTangentAt } from "./arc.js";
import {
  type BandFaces,
  type Face,
  faceEnd,
  faceStart,
  offsetFace,
  PointInterner,
  SNAP_MM,
  type WallEndFace,
  type WallEnds,
  wallBand,
} from "./band.js";
import { collectEnd, type CornerOpening, cornerSegments, type CornerWall, wallCorners } from "./corners.js";
import { costedBoxTree } from "./box-tree.js";
import { boxesMeet, type GridBox } from "./grid-index.js";
import { wallEndsOf } from "../ir/side-tables.js";
import { arcParamSigned, cross2, dot2, lineCircleParams, perp, sub2, subArc, unit2, type Vec2 } from "./intersect.js";
import { convexMeet, polygonBounds, RING_READS_PER_STEP } from "./polygon.js";

/** The most segments a storey may have for every end to read them all. */
export const SCAN_SEGMENTS = 64;

/**
 * Edge reads one straight segment's exact test is charged as, at its most. Each ring is read with the cap's own
 * 4 edges: its faces (4 + 4), the bend's triangle on either side (2 × (3 + 4)), the triangle from the bend's point
 * to each run's end (2 × (3 + 4)), and an end face with a corner's wedge, 4 points (4 + 4). The first segment of a
 * bent wall reads them all: 8 + 14 + 14 + 8. One that both starts and ends its wall has no bend: 8 + 8 + 8.
 */
const TOUCH_READS = 44;
/**
 * The same for a curve, whose faces can also run on past its ends to the tip of a bend. Its two faces, each two
 * points in the cap and the cap's 4 edges across it (2 × (4 + 4 + 4)), the line of either end (2 × (2 + 4)), the
 * tips (4 × (3 + 4)), the bend's triangles (14), the next run's (7) and its cap (8): 93.
 */
const CURVE_TOUCH_READS = 96;

type Which = "start" | "end";

/** One end of an open wall, its point, and its segment with that segment's place among the wall's own. */
interface End {
  wall: number;
  which: Which;
  at: Point;
  seg: number;
  s: WallSegment;
  step?: boolean;
  joint?: number;
}

/** The unit direction leaving a segment at one of its ends. */
function leaving(s: WallSegment, which: Which): Vec2 {
  const p = which === "start" ? s.a : s.b;
  const d = s.arc ? arcTangentAt(s.arc, p) : unit2(sub2(s.b, s.a));
  return which === "end" ? d : pointAt(-d.x, -d.y);
}

/**
 * The square cap of a segment's end as drawn: half the thickness long, from face to face, where a
 * curve's inner face goes no further in than its centre. Grown by `back` into the wall, by `on` past the
 * cap's own face and by `wide` across it.
 */
function capOf(s: WallSegment, which: Which, back = 0, on = back, wide = on): Point[] {
  const p = which === "start" ? s.a : s.b;
  const out = leaving(s, which);
  const n = perp(out);
  const half = s.thickness / 2;
  const inner = s.arc ? Math.min(half, s.arc.r) : half;
  // `n` points to the centre of a curve that turns to its own right as it leaves by its end.
  const right = s.arc !== undefined && s.arc.sweep > 0 === (which === "end");
  const plus = (right ? inner : half) + wide;
  const minus = (s.arc && !right ? inner : half) + wide;
  const base = translated(p, out, -back);
  const tip = translated(p, out, half + on);
  return [translated(base, n, -minus), translated(tip, n, -minus), translated(tip, n, plus), translated(base, n, plus)];
}

/** The parts of a measured wall's cap, and of the wall just behind it, that {@link besideOnly} tells apart. */
interface Flank {
  /** The cap without a sliver along either side: what meets it stands ahead of the end. */
  core: readonly Point[];
  /** For either side, the sliver of the cap along it, the one of the wall just behind the end, and the wall's whole side. */
  sides: ReadonlyArray<{ cap: readonly Point[]; body: readonly Point[]; whole: readonly Point[] }>;
}

/** How far inside its side line a wall still only lies against what touches it (mm): a gap or an overlap of 0.01 does. */
const BESIDE_MM = 2 * SNAP_MM;

/** The shortest length (mm) of one wall's side along another's that is more than a touch at a corner. */
const LIES_MM = 4 * BESIDE_MM;

/** The {@link Flank} of a straight end whose cap is grown by `back` into the wall; none for a wall too thin to have one. */
function flankOf(s: WallSegment, which: Which, back = SNAP_MM): Flank | undefined {
  const half = s.thickness / 2;
  if (s.arc || half <= 2 * BESIDE_MM) return undefined;
  const p = which === "start" ? s.a : s.b;
  const out = leaving(s, which);
  const sliver = (k: 1 | -1, from: number, to: number): Point[] => {
    const n = perp(out);
    const near = k * (half - BESIDE_MM);
    const far = k * (half + SNAP_MM);
    const [a, b] = [translated(p, out, from), translated(p, out, to)];
    return [translated(a, n, near), translated(b, n, near), translated(b, n, far), translated(a, n, far)];
  };
  return {
    core: capOf(s, which, back, SNAP_MM, -BESIDE_MM),
    sides: ([1, -1] as const).map((k) => ({
      cap: sliver(k, -back, half + SNAP_MM),
      body: sliver(k, -LIES_MM, -BESIDE_MM),
      whole: sliver(k, -distanceBetween(s.a, s.b), 0),
    })),
  };
}

const insideConvex = (p: Point, ring: readonly Point[]): boolean => convexMeet([p, p], ring);

/** Does an arc pass through a convex ring? */
function arcMeets(arc: Arc, ring: readonly Point[]): boolean {
  if (insideConvex(arc.a, ring) || insideConvex(arc.b, ring)) return true;
  return ring.some((p, i) => {
    const run = sub2(ring[(i + 1) % ring.length]!, p);
    return lineCircleParams(p, run, arc.center, arc.r).some((s) => {
      if (s < 0 || s > 1) return false;
      const t = arcParamSigned(arc, translated(p, run, s));
      return t >= 0 && t <= 1;
    });
  });
}

/** Does `cap`, standing at `end`, meet the band of a curve between the two faces given? */
function meetsCurve(cap: readonly Point[], end: Point, arc: Arc, half: number, faces: readonly Arc[]): boolean {
  if (faces.some((f) => arcMeets(f, cap))) return true;
  // Wholly inside the band, it crosses neither face.
  const r = distanceBetween(end, arc.center);
  return Math.abs(r - arc.r) <= half && arcContainsRay(arc, end);
}

/**
 * Does `cap`, whose middle is `middle`, meet the part of a curve's band past the radius its centreline ends
 * on? A bend or a corner carries a face on past that radius to its tip, and {@link meetsCurve}, which reads
 * the sweep, leaves out a cap wholly inside there. Asked of a cap that crosses neither face: it meets the
 * triangle under the face's chord and stands on the wall's side of the face, or lies between the two.
 */
function inCurveTip(cap: readonly Point[], middle: Point, arc: Arc, half: number, plus: Arc, minus: Arc): boolean {
  const c = arc.center;
  const out = distanceBetween(middle, c);
  return [plus, minus].some((face) => {
    const outer = face.r > arc.r;
    const square = arcOffset(arc, outer ? half : -half);
    if (outer ? out > face.r : out < face.r) return false;
    return (["a", "b"] as const).some((end) => {
      const [tip, foot, at] = [face[end], square[end], arc[end]];
      if (distanceBetween(tip, foot) <= SNAP_MM || arcContainsRay(arc, tip)) return false;
      if (convexMeet(cap, [at, foot, tip])) return true;
      // Between the face and its chord: from the radius round to the line of the bend, and no further out than the tip.
      const edge = sub2(tip, at);
      const beside = (d: Vec2, q: Point): boolean => cross2(d, sub2(middle, at)) * cross2(d, sub2(q, at)) >= 0;
      return (
        Math.abs(out - arc.r) <= half &&
        beside(edge, foot) &&
        beside(sub2(foot, at), tip) &&
        distanceBetween(middle, at) <= Math.hypot(edge.x, edge.y)
      );
    });
  });
}

/** Coordinates this near (mm) are one written coordinate, computed from the wall's two ends in turn. */
const SAME_MM = 1e-6;

/** The first wall written with a wall's line, curves and thickness, and whether it runs the other way. */
interface First {
  wall: number;
  back: boolean;
}

/**
 * For each wall, the first one written over the same line from either end: itself, unless a copy. A wall taken
 * down is no copy of one that stands in its place: they are walls of two sets, each with its own ends.
 */
function firstOfEach(walls: readonly EndWall[]): First[] {
  const seen = new Map<string, First>();
  const r = (v: number): number => Math.round(v / SAME_MM);
  const keyOf = (p: Point) => `${r(p.x)},${r(p.y)}`;
  return walls.map((w, wall) => {
    const n = w.points.length;
    const points = w.points.map(keyOf);
    const curve = (k: number, way: 1 | -1): string => {
      const a = w.arcs?.[k];
      return a ? `${keyOf(a.center)},${r(a.sweep * way)}` : "-";
    };
    const ahead = points.map((p, k) => `${p} ${curve(k, 1)}`).join(" ");
    // Backwards, the segment that leaves a point is the one that arrived at it; the last one stays the last.
    const behind = points.map((_, k) => `${points[n - 1 - k]} ${curve(k === n - 1 ? k : n - 2 - k, -1)}`).join(" ");
    const back = behind < ahead;
    const key = `${w.thickness}|${w.closed}|${w._derived?.open !== undefined}|${w.status === "demolish"}|${back ? behind : ahead}`;
    const first = seen.get(key);
    if (first) return { wall: first.wall, back: back !== first.back };
    seen.set(key, { wall, back });
    return { wall, back: false };
  });
}

/** A wall's ends as the same wall written from its other end names them. */
function reversedEnds({ start, end, kept }: WallEnds): WallEnds {
  const turned = (f?: WallEndFace) => f && { ...f, plus: f.minus, minus: f.plus, via: f.via?.slice().reverse() };
  return {
    start: turned(end),
    end: turned(start),
    kept: kept && { start: kept.end, end: kept.start },
  };
}

/** Each wall's segments as its band is built from them: none for a copy of an earlier wall. */
function bandSegments(walls: readonly CornerWall[], first: readonly First[]): WallSegment[][] {
  return walls.map((w, i) => (w.thickness > 0 && first[i]!.wall === i ? cornerSegments(w) : []));
}

/** The ends that share one cap, by their wall, and the one asked for them all. */
interface Cap {
  e: End;
  ends: ReadonlyMap<number, End>;
}

/** Do two ends on one point have the same cap: of one thickness, on one line or circle, leaving the same way? */
function sameCap(p: End, q: End): boolean {
  if (p.s.thickness !== q.s.thickness) return false;
  const [a, b] = [p.s.arc, q.s.arc];
  if (a && b ? distanceBetween(a.center, b.center) > SAME_MM : a || b) return false;
  const [u, v] = [leaving(p.s, p.which), leaving(q.s, q.which)];
  return dot2(u, v) > 0 && Math.abs(cross2(u, v)) < SAME_WAY;
}

/** Does the end `e` carry on in line from a free end of the wall `w`: from the same point, the opposite way? */
function carriesOn(e: End, w: EndWall, segs: readonly WallSegment[]): boolean {
  if (!segs.length) return false;
  const ends = wallEndsOf(w);
  const u = leaving(e.s, e.which);
  const meets = (s: WallSegment, which: Which) => {
    const p = which === "start" ? s.a : s.b;
    if (!ends?.[which]?.free || distanceBetween(p, e.at) > SNAP_MM) return false;
    const v = leaving(s, which);
    return dot2(u, v) < 0 && Math.abs(cross2(u, v)) < SAME_WAY;
  };
  return meets(segs[0]!, "start") || meets(segs[segs.length - 1]!, "end");
}

/** What a cap touches: nothing, a wall it closes on, or only walls its own wall already lies against. */
type Touch = false | "met" | "beside";

/** |sin| under which two ends leave a point the same way, as two ends run in line (`./corners.ts`). */
const SAME_WAY = 1e-9;

/**
 * Asks of one cap after another whether it touches a wall of `walls`. `own`: the ends asked about are these
 * walls' own, and the walls are read as drawn with every cap on but where `endsOf` gives a face. Without it
 * they are another set, whose ends are settled, and each is read as it is drawn; `asking` is then how many
 * segments the walls that ask have, and `skips` tells a wall an end does not look at. An end that gives its
 * {@link Flank} is told apart from one that only lies against what it touches.
 */
function capReader(
  walls: readonly CornerWall[],
  segs: readonly WallSegment[][],
  endsOf: (wall: number) => WallEnds | null | undefined,
  intern: PointInterner,
  own: boolean,
  asking = 0,
  skips?: (e: End, wall: number) => boolean,
): (c: Cap, cap: readonly Point[], flank?: Flank) => Touch {
  const all = segs.flatMap((of, wall) => of.map((s, seg) => ({ wall, seg, s })));
  // A segment's band and its caps lie within √2 of half its thickness of its line, and a bend's mitre
  // within the mitre limit. A corner with a thicker wall can reach further: its face says how far.
  const boxes = all.map(({ wall, s }): GridBox => {
    const b = segBox(s);
    const reach = ((segs[wall]!.length > 1 ? MITER_LIMIT : 1.5) * s.thickness) / 2;
    const band = { minX: b.minX - reach, minY: b.minY - reach, maxX: b.maxX + reach, maxY: b.maxY + reach };
    const ends = endsOf(wall);
    for (const face of [ends?.start, ends?.end]) {
      if (!face) continue;
      extendBounds(band, face.plus.x, face.plus.y);
      extendBounds(band, face.minus.x, face.minus.y);
    }
    return band;
  });
  const indexed = Math.max(all.length, asking) > SCAN_SEGMENTS;
  const pay = (reads: number): void => chargeSteps(Math.ceil(reads / RING_READS_PER_STEP));
  const near: (box: GridBox, hit: (i: number) => boolean) => boolean = indexed
    ? costedBoxTree(boxes, pay)
    : (box, hit) => boxes.some((b, i) => boxesMeet(b, box) && hit(i));

  // Each wall's faces as drawn with its caps on, worked out when an end first comes near it.
  const drawn = new Map<number, BandFaces>();
  const facesOf = (wall: number, seg: number): [Face, Face] => {
    let f = drawn.get(wall);
    if (!f) {
      f = {};
      wallBand(walls[wall]!, intern, f, endsOf(wall) ?? null);
      drawn.set(wall, f);
    }
    return [f.plus![seg]!, f.minus![seg]!];
  };

  /** Does `cap` stand on a segment's own part of a wall as drawn: between its faces, in its bend or on its cap? */
  const onDrawn = (cap: readonly Point[], i: number): boolean => {
    const { wall, seg, s } = all[i]!;
    const [plus, minus] = facesOf(wall, seg);
    const run = segs[wall]!;
    const ends = endsOf(wall);
    if (plus.t === "line" && minus.t === "line") {
      if (convexMeet(cap, [plus.a, plus.b, minus.b, minus.a])) return true;
    } else if (s.arc && plus.t === "arc" && minus.t === "arc") {
      const middle = midpointOf(cap[0]!, cap[2]!);
      if (meetsCurve(cap, middle, s.arc, s.thickness / 2, [plus.arc, minus.arc])) return true;
      if (convexMeet(cap, [plus.arc.a, minus.arc.a]) || convexMeet(cap, [plus.arc.b, minus.arc.b])) return true;
      if (inCurveTip(cap, middle, s.arc, s.thickness / 2, plus.arc, minus.arc)) return true;
    }
    const cyclic = run.length > 1 && distanceBetween(run[0]!.a, run.at(-1)!.b) <= SNAP_MM;
    const next = seg + 1 < run.length ? seg + 1 : cyclic ? 0 : -1;
    // A bend past the mitre limit is a triangle on the outside of the two runs' faces.
    if (next >= 0) {
      const [p, m] = facesOf(wall, next);
      if (convexMeet(cap, [s.b, faceEnd(plus), faceStart(p)]) || convexMeet(cap, [s.b, faceEnd(minus), faceStart(m)]))
        return true;
      // Past the mitre limit, or beside a curve, the line across a straight run's two faces stops short of the bend's point.
      if (!s.arc && convexMeet(cap, [s.b, faceEnd(plus), faceEnd(minus)])) return true;
      if (!run[next]!.arc && convexMeet(cap, [s.b, faceStart(p), faceStart(m)])) return true;
    }
    if (cyclic) return false;
    const tail = (which: Which): boolean => {
      const f = ends?.[which];
      if (f) return f.via !== undefined && convexMeet(cap, [f.plus, ...f.via, f.minus]);
      // A straight run's faces already reach its cap's corners.
      return s.arc !== undefined && convexMeet(cap, capOf(s, which));
    };
    return (seg === 0 && tail("start")) || (seg === run.length - 1 && tail("end"));
  };

  const touches = ({ e, ends }: Cap, cap: readonly Point[], i: number): boolean => {
    const { wall, seg, s } = all[i]!;
    if (indexed) pay(s.arc ? CURVE_TOUCH_READS : TOUCH_READS);
    if (!own) return !skips?.(e, wall) && onDrawn(cap, i);
    const half = s.thickness / 2;
    // At a measured step only the transverse axis on the joint can keep the cap.
    // A nearby return can overlap the cap even when its axis is past the station.
    if (e.step) {
      if (isOpenBoundary(walls[wall]!)) return false;
      if (s.arc) return arcMeets(s.arc, cap);
      const across = e.s.a.x === e.s.b.x ? "x" : "y";
      return s.a[across] !== s.b[across] && convexMeet(cap, [s.a, s.b]);
    }
    const mate = ends.get(wall);
    if (mate?.seg === seg) {
      // Its own segment, or one the cap is shared with: only a curve comes back to its own end, by its other end or its far half.
      if (!s.arc) return false;
      // Not by the point the two caps of a curve tighter than half its wall share, its centre.
      const mine = capOf(s, mate.which, SNAP_MM, SNAP_MM, -SNAP_MM);
      if (convexMeet(mine, capOf(s, mate.which === "start" ? "end" : "start"))) return true;
      if (Math.abs(s.arc.sweep) <= Math.PI) return false;
      const far = mate.which === "start" ? subArc(s.arc, 0.5, 1) : subArc(s.arc, 0, 0.5);
      return meetsCurve(cap, e.at, far, half, [arcOffset(far, half), arcOffset(far, -half)]);
    }
    // One straight run between square caps is the rectangle it is drawn as. Any other is read as it is drawn:
    // at a bend or a corner its own square cap has tips that the mitre leaves out.
    if (!s.arc && segs[wall]!.length === 1 && !endsOf(wall))
      return convexMeet(cap, segmentRectangle(s.a, s.b, s.thickness));
    return onDrawn(cap, i);
  };

  const meeting = (cap: readonly Point[], hit: (i: number) => boolean): boolean => {
    const b = polygonBounds(cap);
    return near({ minX: b.x, minY: b.y, maxX: b.x + b.w, maxY: b.y + b.h }, hit);
  };
  const convex = (a: readonly Point[], b: readonly Point[]): boolean => {
    if (indexed) pay(8);
    return convexMeet(a, b);
  };

  /** The first two walls found ahead of a square end: who stands there, whichever wall asks. */
  const aheadOf = new Map<string, readonly number[]>();
  const ahead = (i: number, which: Which): readonly number[] => {
    const key = `${i}|${which}`;
    let found = aheadOf.get(key);
    if (found) return found;
    const { wall, seg, s } = all[i]!;
    const e: End = { wall, which, at: which === "start" ? s.a : s.b, seg, s };
    const on = new Set<number>();
    const core = flankOf(s, which)?.core;
    if (core)
      meeting(core, (j) => touches({ e, ends: new Map([[wall, e]]) }, core, j) && on.add(all[j]!.wall).size > 1);
    found = [...on];
    aheadOf.set(key, found);
    return found;
  };
  /** How far two straight runs on parallel lines stand side by side, without their caps (mm). */
  const sideBySide = (a: WallSegment, b: WallSegment): number => {
    const d = unit2(sub2(a.b, a.a));
    if (Math.abs(cross2(d, unit2(sub2(b.b, b.a)))) >= SAME_WAY) return 0;
    const [p, q] = [dot2(sub2(b.a, a.a), d), dot2(sub2(b.b, a.a), d)];
    return Math.min(distanceBetween(a.a, a.b), Math.max(p, q)) - Math.max(0, Math.min(p, q));
  };
  /**
   * Does segment `i` lie against a wall's side just behind its end, with its own body? A square cap of its own
   * counts as body only where it closes on some other wall: two caps never hold each other up. But a run that
   * stops a little short, so that only its cap reaches the end, lies there all the same if its body lies along
   * the side further back.
   */
  const liesOn = (c: Cap, { body, whole }: Flank["sides"][number], i: number): boolean => {
    const { wall, seg, s } = all[i]!;
    if (!touches(c, body, i)) return false;
    if (!own || s.arc) return true;
    const run = segs[wall]!;
    const reach = (which: Which): number => {
      const outer = seg === (which === "start" ? 0 : run.length - 1);
      const held = !outer || endsOf(wall)?.[which] || ahead(i, which).some((w) => !c.ends.has(w));
      // No bend or corner is drawn further out than the mitre limit allows: `touches` has read where it stops.
      return held ? MITER_LIMIT * s.thickness : 0;
    };
    if (convex(body, segmentRectangle(s.a, s.b, s.thickness, [reach("start"), reach("end")]))) return true;
    return sideBySide(c.e.s, s) > LIES_MM && convex(whole, segmentRectangle(s.a, s.b, s.thickness, [0, 0]));
  };
  /** Does one segment carry on from the other: from a shared end, or with its body against the other's? */
  const carries = (i: number, j: number): boolean => {
    const [a, b] = [all[i]!.s, all[j]!.s];
    if ([a.a, a.b].some((p) => distanceBetween(p, b.a) <= SNAP_MM || distanceBetween(p, b.b) <= SNAP_MM)) return true;
    const body = (s: WallSegment) => segmentRectangle(s.a, s.b, s.thickness, [SNAP_MM, SNAP_MM]);
    return !a.arc && !b.arc && convex(body(a), body(b));
  };
  /**
   * Of the segments `on` that touch a cap along its sides alone: does the wall lie against every one of them
   * there already, or against one that it carries on from?
   */
  const besideOnly = (c: Cap, flank: Flank, on: readonly number[]): boolean =>
    flank.sides.every((side) => {
      const here = on.filter((i) => touches(c, side.cap, i));
      const met = here.filter((i) => liesOn(c, side, i));
      let rest = here.filter((i) => !met.includes(i));
      for (let k = 0; k < met.length && rest.length > 0; k++)
        rest = rest.filter((i) => {
          const on = carries(met[k]!, i);
          if (on) met.push(i);
          return !on;
        });
      return rest.length === 0;
    });

  return (c, cap, flank) => {
    const beside: number[] = [];
    const met = meeting(cap, (i) => {
      if (!touches(c, cap, i)) return false;
      if (!flank || touches(c, flank.core, i)) return true;
      beside.push(i);
      return false;
    });
    if (met) return "met";
    if (beside.length === 0) return false;
    return flank && besideOnly(c, flank, beside) ? "beside" : "met";
  };
}

/**
 * A {@link capReader} of another set of walls, whose ends are settled, built when an end first asks it.
 * `inLine`: a wall the end carries on from does not count ({@link carriesOn}).
 */
function readerOf(others: readonly EndWall[], asking: number, inLine = false): ReturnType<typeof capReader> {
  let reader: ReturnType<typeof capReader> | undefined;
  let segs: WallSegment[][] = [];
  return (c, cap, flank) => {
    if (others.length === 0) return false;
    if (!reader) segs = bandSegments(others, firstOfEach(others));
    reader ??= capReader(
      others,
      segs,
      (i) => wallEndsOf(others[i]!),
      new PointInterner(),
      false,
      asking,
      inLine ? (e, i) => carriesOn(e, others[i]!, segs[i]!) : undefined,
    );
    return reader(c, cap, flank);
  };
}

/** The walls of other sets that an end can meet, resolved: each has the ends it is drawn with. */
export interface OtherWalls {
  /** The exterior walls of the storey right below. */
  below?: readonly EndWall[];
  /** The standing walls of its own storey, for a set of demolished ones. */
  beside?: readonly EndWall[];
  /** The doors, windows and openings of its own storey, while its walls do not hold them yet. */
  openings?: readonly CornerOpening[];
}

/** A wall as {@link wallEndFaces} reads it: `_capped` names the ends an earlier reading kept for another set. */
export type EndWall = CornerWall & {
  _capped?: WallEnds["kept"];
};

/**
 * Each wall's end faces, by index into `walls`: the corner another wall's end makes with it
 * ({@link wallCorners}), or its own end point where it is free, and which ends keep their cap for a wall of
 * `others` alone. `undefined` for a wall that keeps both square caps of itself, `null` when every wall does.
 * The set is the walls that stand together.
 */
export function wallEndFaces(
  walls: readonly EndWall[],
  { below = [], beside = [], openings }: OtherWalls = {},
): Array<WallEnds | undefined> | null {
  const first = firstOfEach(walls);
  // A copy would be a third end on a corner's point: only the first of each wall makes corners.
  const segs = bandSegments(walls, first);
  const corners = wallCorners(walls, segs, openings);
  // A wall measured on a face in one statement and written by its centreline in another keeps the centreline's ends.
  const centred = new Set<number>();
  walls.forEach((w, i) => {
    if (!w._measured) centred.add(first[i]!.wall);
  });
  // Ends on one point stand in each other's caps: a corner, or a junction that keeps them. Unless they are one cap.
  const intern = new PointInterner();
  const on = new Map<Point, End[]>();
  const mitres = new Map<number, number>();
  const take = (e: End): void => {
    // Two stepped axes can be closer than the joinery snap. Keep their caps distinct.
    const step = walls[e.wall]!._step;
    e.step = step?.[e.which];
    e.joint = step?.joints?.[e.which];
    // A thick mitre needs the thinner cap to fill the back of the joint.
    // A mitre at the thin end alone must still stop on the written face.
    const face = corners?.[e.wall]?.[e.which];
    if (e.joint && e.joint > 0 && face) {
      const d = leaving(e.s, e.which);
      const a = dot2(sub2(e.at, face.plus), d);
      const b = dot2(sub2(e.at, face.minus), d);
      if (a !== b || face.via) mitres.set(e.joint, Math.max(a, b));
    }
    collectEnd(on, e.step ? e.at : intern.get(e.at), e);
  };
  walls.forEach((w, wall) => {
    const own = segs[wall]!;
    if (!own.length || w._derived?.open) return;
    const head = own[0]!;
    const last = own[own.length - 1]!;
    // A run that closes on itself has no end.
    if (own.length > 1 && distanceBetween(head.a, last.b) <= SNAP_MM) return;
    take({ wall, which: "start", at: head.a, seg: 0, s: head });
    take({ wall, which: "end", at: last.b, seg: own.length - 1, s: last });
  });
  // Closed walls and copies never ask for a cap reader.
  let meets: ReturnType<typeof capReader> | undefined;
  const asking = segs.reduce((n, of) => n + of.length, 0);
  const meetsBelow = readerOf(below, asking);
  const meetsBeside = readerOf(beside, asking, true);
  let out = corners && [...corners];
  for (const group of on.values()) {
    const firstEnd = group[0]!;
    if (group.some((e) => e !== firstEnd && !sameCap(firstEnd, e))) continue;
    meets ??= capReader(walls, segs, (i) => corners?.[i], intern, true);
    const c: Cap = { e: firstEnd, ends: new Map(group.map((e) => [e.wall, e])) };
    // At a step test the full end face, with only coordinate tolerance along the run.
    // Grow an ordinary cap by the joinery snap so touching a face counts.
    const { s, which, step, joint } = firstEnd;
    if (joint && mitres.has(joint)) continue;
    const cap = step ? capOf(s, which, SAME_MM, SAME_MM - s.thickness / 2, SNAP_MM) : capOf(s, which, SNAP_MM);
    // Even a cap touching a transverse axis must reach the recessed tip of the thick mitre.
    const fill = joint && mitres.get(-joint);
    if (fill !== undefined && fill <= s.thickness / 2) continue;
    const measured = !step && [...c.ends.keys()].every((i) => !centred.has(i));
    const touch = !fill && meets(c, cap, measured ? flankOf(s, which) : undefined);
    if (touch === "met") continue;
    // Shrunk by it, or by what a thin wall can spare: the storey below has to pass under the cap.
    const less = Math.min(SNAP_MM, s.thickness / 8);
    const ends = [...c.ends.values()];
    // Not by a wall that stops on the same line, as a new wall in a demolished one's place does.
    const beside = (): Touch =>
      meetsBeside(c, capOf(s, which, -less, SNAP_MM), measured ? flankOf(s, which, -less) : undefined);
    let leans = touch === "beside";
    let kept =
      !step && (ends.some((e) => walls[e.wall]!._capped?.[e.which]) || !!meetsBelow(c, capOf(s, which, -less)));
    if (!step && !kept) {
      const at = beside();
      kept = at === "met";
      leans ||= at === "beside";
    }
    out ??= walls.map(() => undefined);
    for (const e of ends) {
      const side = (k: 1 | -1): Point => {
        const f = offsetFace(e.s, k, e.s.thickness / 2);
        const tip = e.which === "start" ? faceStart(f) : faceEnd(f);
        return fill ? translated(tip, leaving(e.s, e.which), fill) : tip;
      };
      const faces = { ...out[e.wall] };
      if (kept) {
        faces.kept ??= {};
        faces.kept[e.which] = true;
      } else
        faces[e.which] = {
          plus: side(1),
          minus: side(-1),
          free: fill ? undefined : !step,
          ...(leans && { leans }),
        };
      out[e.wall] = faces;
    }
  }
  if (!out) return null;
  first.forEach(({ wall, back }, i) => {
    const ends = out[wall];
    if (wall !== i && ends) out[i] = back ? reversedEnds(ends) : ends;
  });
  return out;
}
