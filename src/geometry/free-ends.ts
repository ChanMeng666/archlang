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
 * **The storey below.** An end can meet a wall one storey down (RM-D430): a gable written to the eaves wall
 * under it, or one that stops at the knee line on the gable wall that goes on below. So an end whose cap
 * touches an exterior wall of the storey right below keeps the cap too.
 *
 * A wall written twice over is one wall: its copies take no part, and stop where the first one stops.
 *
 * An end with a corner's face (`./corners.ts`) is not free, nor is one of a run an `open between` clause
 * voids, though such a run is still something a cap can touch.
 *
 * Step meter: up to {@link SCAN_SEGMENTS} segments every end reads every segment, a fixed bound that
 * charges nothing. Past it a tree of the segments' boxes answers (`./box-tree.ts`) and is charged with each
 * segment then tested, at `RING_READS_PER_STEP` reads a step, before the reads are made. The storey below
 * is read the same way, under the same bound of its own, and only for an end nothing on its storey meets.
 */

import type { Point } from "../ast.js";
import { chargeSteps } from "../expr.js";
import { segBox, segmentRectangle, segmentsOfWall, type WallSegment } from "../geometry.js";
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
  unionBBox,
  type WallEnds,
  wallBand,
} from "./band.js";
import { type CornerWall, wallCorners } from "./corners.js";
import { costedBoxTree } from "./box-tree.js";
import { boxesMeet, type GridBox } from "./grid-index.js";
import { wallEndsOf } from "../ir/side-tables.js";
import { arcParamSigned, lineCircleParams, perp, sub2, subArc, unit2, type Vec2 } from "./intersect.js";
import { convexMeet, polygonBounds, RING_READS_PER_STEP } from "./polygon.js";

/** The most segments a storey may have for every end to read them all. */
export const SCAN_SEGMENTS = 64;

/** Edge reads one segment's exact test is charged as: two rectangles against the cap, or two arcs. */
const TOUCH_READS = 32;

type Which = "start" | "end";

/** One end of an open wall, its point, and its segment with that segment's place among the wall's own. */
interface End {
  wall: number;
  which: Which;
  at: Point;
  seg: number;
  s: WallSegment;
}

const at = (p: Point, d: Vec2, along: number, n: Vec2, across: number): Point => ({
  x: p.x + d.x * along + n.x * across,
  y: p.y + d.y * along + n.y * across,
});

/** The unit direction leaving a segment at one of its ends. */
function leaving(s: WallSegment, which: Which): Vec2 {
  const p = which === "start" ? s.a : s.b;
  const d = s.arc ? arcTangentAt(s.arc, p) : unit2(sub2(s.b, s.a));
  return which === "end" ? d : { x: -d.x, y: -d.y };
}

/**
 * The square cap of a segment's end as drawn: half the thickness long, from face to face, where a
 * curve's inner face goes no further in than its centre. Grown by `long` along the wall, both ways, and
 * by `wide` across it.
 */
function capOf(s: WallSegment, which: Which, long = 0, wide = 0): Point[] {
  const p = which === "start" ? s.a : s.b;
  const out = leaving(s, which);
  const n = perp(out);
  const half = s.thickness / 2;
  const inner = s.arc ? Math.min(half, s.arc.r) : half;
  // `n` points to the centre of a curve that turns to its own right as it leaves by its end.
  const right = s.arc !== undefined && s.arc.sweep > 0 === (which === "end");
  const plus = (right ? inner : half) + wide;
  const minus = (s.arc && !right ? inner : half) + wide;
  return [
    at(p, out, -long, n, -minus),
    at(p, out, half + long, n, -minus),
    at(p, out, half + long, n, plus),
    at(p, out, -long, n, plus),
  ];
}

const insideConvex = (p: Point, ring: readonly Point[]): boolean => convexMeet([p, p], ring);

/** Does an arc pass through a convex ring? */
function arcMeets(arc: Arc, ring: readonly Point[]): boolean {
  if (insideConvex(arc.a, ring) || insideConvex(arc.b, ring)) return true;
  return ring.some((p, i) => {
    const run = sub2(ring[(i + 1) % ring.length]!, p);
    return lineCircleParams(p, run, arc.center, arc.r).some((s) => {
      if (s < 0 || s > 1) return false;
      const t = arcParamSigned(arc, { x: p.x + run.x * s, y: p.y + run.y * s });
      return t >= 0 && t <= 1;
    });
  });
}

/** Does `cap`, standing at `end`, meet the band of a curve between the two faces given? */
function meetsCurve(cap: readonly Point[], end: Point, arc: Arc, half: number, faces: readonly Arc[]): boolean {
  if (faces.some((f) => arcMeets(f, cap))) return true;
  // Wholly inside the band, it crosses neither face.
  const r = Math.hypot(end.x - arc.center.x, end.y - arc.center.y);
  return Math.abs(r - arc.r) <= half && arcContainsRay(arc, end);
}

/** For each wall, the first one written with the same line, curves and thickness: itself, unless a copy. */
function firstOfEach(walls: readonly CornerWall[]): number[] {
  const seen = new Map<string, number>();
  return walls.map((w, i) => {
    const line = w.points.map((p, k) => {
      const a = w.arcs?.[k];
      return a ? `${p.x},${p.y},${a.center.x},${a.center.y},${a.sweep}` : `${p.x},${p.y}`;
    });
    const key = `${w.thickness}|${w.closed}|${w._derived?.open !== undefined}|${line.join(" ")}`;
    const k = seen.get(key) ?? i;
    seen.set(key, k);
    return k;
  });
}

/** Each wall's segments as its band is built from them: none for a copy of an earlier wall. */
function bandSegments(walls: readonly CornerWall[], first: readonly number[]): WallSegment[][] {
  return walls.map((w, i) =>
    w.thickness > 0 && first[i] === i
      ? segmentsOfWall({ ...w, id: "", category: "", points: [...w.points] }).filter((s) =>
          s.arc ? s.arc.sweep !== 0 && s.arc.r > 0 : s.a.x !== s.b.x || s.a.y !== s.b.y,
        )
      : [],
  );
}

/**
 * Asks of one end after another whether its cap touches a wall of `walls`, as drawn with every cap on
 * but where `endsOf` gives a face. `own`: the ends asked about are these walls' own; without it they
 * stand on the storey above.
 */
function capReader(
  walls: readonly CornerWall[],
  segs: readonly WallSegment[][],
  endsOf: (wall: number) => WallEnds | null | undefined,
  intern: PointInterner,
  own: boolean,
): (e: End, cap: readonly Point[]) => boolean {
  const all = segs.flatMap((of, wall) => of.map((s, seg) => ({ wall, seg, s })));
  // A segment's band and its caps lie within √2 of half its thickness of its line, and a bend's mitre
  // within the mitre limit. A corner with a thicker wall can reach further: its face says how far.
  const boxes = all.map(({ wall, s }): GridBox => {
    const b = segBox(s);
    const reach = ((segs[wall]!.length > 1 ? MITER_LIMIT : 1.5) * s.thickness) / 2;
    const band = { minX: b.minX - reach, minY: b.minY - reach, maxX: b.maxX + reach, maxY: b.maxY + reach };
    const tips = [endsOf(wall)?.start, endsOf(wall)?.end].flatMap((f) => (f ? [f.plus, f.minus] : []));
    return unionBBox([band, ...tips.map((p) => ({ minX: p.x, minY: p.y, maxX: p.x, maxY: p.y }))]);
  });
  let near: (box: GridBox, hit: (i: number) => boolean) => boolean;
  let payTouch = (): void => {};
  if (all.length <= SCAN_SEGMENTS) {
    near = (box, hit) => boxes.some((b, i) => boxesMeet(b, box) && hit(i));
  } else {
    const pay = (reads: number): void => chargeSteps(Math.ceil(reads / RING_READS_PER_STEP));
    near = costedBoxTree(boxes, pay);
    payTouch = () => pay(TOUCH_READS);
  }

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

  const touches = (e: End, cap: readonly Point[], i: number): boolean => {
    payTouch();
    const { wall, seg, s } = all[i]!;
    const half = s.thickness / 2;
    if (own && wall === e.wall && seg === e.seg) {
      // Its own segment: only a curve comes back to its own end, by its other end or its far half.
      if (!s.arc) return false;
      // Not by the point the two caps of a curve tighter than half its wall share, its centre.
      const mine = capOf(s, e.which, SNAP_MM, -SNAP_MM);
      if (convexMeet(mine, capOf(s, e.which === "start" ? "end" : "start"))) return true;
      if (Math.abs(s.arc.sweep) <= Math.PI) return false;
      const far = e.which === "start" ? subArc(s.arc, 0.5, 1) : subArc(s.arc, 0, 0.5);
      return meetsCurve(cap, e.at, far, half, [arcOffset(far, half), arcOffset(far, -half)]);
    }
    if (s.arc) {
      const [plus, minus] = facesOf(wall, seg);
      if (convexMeet(cap, capOf(s, "start")) || convexMeet(cap, capOf(s, "end"))) return true;
      const arcs = [plus, minus].flatMap((f) => (f.t === "arc" ? [f.arc] : []));
      return meetsCurve(cap, e.at, s.arc, half, arcs);
    }
    if (convexMeet(cap, segmentRectangle(s.a, s.b, s.thickness))) return true;
    // Only a bend or a corner takes a straight run's faces past its square caps.
    if (segs[wall]!.length === 1 && !endsOf(wall)) return false;
    const [plus, minus] = facesOf(wall, seg);
    return plus.t === "line" && minus.t === "line" && convexMeet(cap, [plus.a, plus.b, minus.b, minus.a]);
  };

  return (e, cap) => {
    const b = polygonBounds(cap);
    return near({ minX: b.x, minY: b.y, maxX: b.x + b.w, maxY: b.y + b.h }, (i) => touches(e, cap, i));
  };
}

/**
 * Each wall's end faces, by index into `walls`: the corner another wall's end makes with it
 * ({@link wallCorners}), or its own end point where it is free. `undefined` for a wall that keeps both
 * square caps, `null` when every wall does. The set is the walls that stand together, and `below` the
 * exterior walls of the storey they stand on, resolved.
 */
export function wallEndFaces(
  walls: readonly CornerWall[],
  below: readonly CornerWall[] = [],
): Array<WallEnds | undefined> | null {
  const corners = wallCorners(walls);
  const first = firstOfEach(walls);
  const segs = bandSegments(walls, first);
  const ends: End[] = [];
  walls.forEach((w, wall) => {
    const own = segs[wall]!;
    const head = own[0];
    const last = own[own.length - 1];
    if (!head || !last || w._derived?.open) return;
    // A run that closes on itself has no end.
    if (own.length > 1 && Math.hypot(head.a.x - last.b.x, head.a.y - last.b.y) <= SNAP_MM) return;
    ends.push({ wall, which: "start", at: head.a, seg: 0, s: head });
    ends.push({ wall, which: "end", at: last.b, seg: own.length - 1, s: last });
  });
  // Ends on one point stand in each other's caps: a corner, or a junction that keeps them.
  const intern = new PointInterner();
  const on = new Map<Point, number>();
  for (const e of ends) on.set(intern.get(e.at), (on.get(intern.get(e.at)) ?? 0) + 1);
  const alone = ends.filter((e) => on.get(intern.get(e.at)) === 1);
  if (alone.length === 0) return corners;

  const meets = capReader(walls, segs, (i) => corners?.[i], intern, true);
  let reader: ReturnType<typeof capReader> | undefined;
  const meetsBelow = (e: End, cap: readonly Point[]): boolean => {
    if (below.length === 0) return false;
    reader ??= capReader(
      below,
      bandSegments(below, firstOfEach(below)),
      (i) => wallEndsOf(below[i]!),
      new PointInterner(),
      false,
    );
    return reader(e, cap);
  };

  const out: Array<WallEnds | undefined> = corners ? [...corners] : walls.map(() => undefined);
  let any = corners !== null;
  for (const e of alone) {
    // Grown by the joinery's own snap, so a cap that only meets a face counts as touching it.
    const cap = capOf(e.s, e.which, SNAP_MM, SNAP_MM);
    if (meets(e, cap) || meetsBelow(e, cap)) continue;
    const side = (k: 1 | -1): Point => {
      const f = offsetFace(e.s, k, e.s.thickness / 2);
      return e.which === "start" ? faceStart(f) : faceEnd(f);
    };
    out[e.wall] = { ...out[e.wall], [e.which]: { plus: side(1), minus: side(-1), free: true } };
    any = true;
  }
  first.forEach((k, i) => {
    if (k !== i && out[k]) out[i] = out[k];
  });
  return any ? out : null;
}
