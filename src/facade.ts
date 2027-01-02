/**
 * The facade model behind `dims auto`: which wall line each of the four sides reads,
 * the per-axis outline a witness line terminates on, and — the one question both the
 * renderer and `lint()` ask — which openings a side's openings chain dimensions.
 *
 * It lives apart from `scene-build.ts` so that `W_OPENING_NOT_DIMENSIONED` asks the
 * SAME function the chain synthesis asks instead of re-deriving it: a second copy of
 * "which openings are on this facade" would be a second way for the warning and the
 * drawing to disagree. Pure & deterministic — no I/O, no time.
 */

import { pointAt, distanceBetween, translated, difference, innerProduct } from "./algebra/coordinates.js";
import type { Opening, ResolvedPlan, RRoom, RWall } from "./ir.js";
import type { Bounds, WallSegment } from "./geometry.js";
import { distPointToWallSegment, emptyBounds, extendBounds, segmentFaceExtremes, segmentsOfWall } from "./geometry.js";
import { roomCorners, roomEdges, roomExtent } from "./geometry/room-ring.js";
import {
  type Arc,
  arcContainsRay,
  arcExtremes,
  arcTangentAt,
  arcOffset,
  arcOpeningSpan,
  spanArc,
  jambHalf,
} from "./geometry/arc.js";
import {
  PointInterner,
  wallBand,
  type BandFaces,
  type EdgeLoop,
  edgeStart,
  edgeEnd,
  edgeMid,
  loopWinding,
  loopBBox,
  unionBBox,
  pointKey,
  reverseLoop,
} from "./geometry/band.js";
import { lineCircleParams } from "./geometry/intersect.js";
import { cross3, segmentsProperlyCross } from "./geometry/polygon.js";
import { boxesMeet } from "./geometry/grid-index.js";
import type { Point } from "./ast.js";
import { SIDE_NORMAL } from "./algebra/d4.js";
import { maxOf, minOf } from "./many.js";
import { arcKey, type BayLines, bayLines, baysAmong, baySide } from "./facade-bays.js";

/** The four facades a dimension chain can run along. */
export type Side = "bottom" | "left" | "top" | "right";
export const SIDES: readonly Side[] = ["bottom", "left", "top", "right"];

/** Which axis a side measures along: `h` = along x (bottom/top), `v` = along y. Derived
 *  from the side's outward normal (D4's `SIDE_NORMAL`): a vertical normal means a
 *  horizontal side. */
export const SIDE_AXIS: Record<Side, "h" | "v"> = Object.fromEntries(
  SIDES.map((s) => [s, SIDE_NORMAL[s].y !== 0 ? "h" : "v"]),
) as Record<Side, "h" | "v">;
/** Outward direction along the side's CROSS axis (+1 = increasing coordinate) — the
 *  normal's one non-zero component. */
export const SIDE_OUT: Record<Side, 1 | -1> = Object.fromEntries(
  SIDES.map((s) => [s, SIDE_NORMAL[s].x + SIDE_NORMAL[s].y]),
) as Record<Side, 1 | -1>;

/**
 * Where one facade's chains live: the axis they measure along, the outer-face
 * coordinate they are offset from, the along-axis outer extent (corner to corner),
 * and the endpoint order that makes the dim element's left-normal offset point
 * AWAY from the building.
 */
export interface SideGeom {
  axis: "h" | "v";
  /** Outward direction along the cross axis (`SIDE_OUT[side]`). */
  out: 1 | -1;
  /** This side's axis' facade profile (see {@link facadeAt}). */
  profile: FacadeProfile;
  /** Cross-axis coordinate of this facade's OUTER face (y for h sides, x for v). */
  outer: number;
  /** Centerline coordinate of the hosting exterior wall, or null when there is none. */
  line: number | null;
  /** Half the hosting wall's thickness (0 without one). */
  half: number;
  /** Along-axis outer extent (the two outer corners), always lo < hi. */
  lo: number;
  hi: number;
  /** A curved witness, null for a missing end, undefined for an ordinary straight end. */
  low?: Point | null;
  high?: Point | null;
  /** +1 = emit each span lo→hi; −1 = hi→lo (what puts the offset outside). */
  sign: 1 | -1;
}

/**
 * One straight wall segment reduced to what a facade profile reads on one axis: the
 * centerline as `cross = c0 + m·(along − a0)` over the along-span `[lo,hi]`, plus
 * `faceOff` — how far the OUTER face sits from that centerline **measured on the cross
 * axis**. A line of slope `m` offset perpendicularly by `h` moves by `h·√(1+m²)` on the
 * cross axis, so that factor is exact, not an approximation — for the INFINITE line.
 * The finite wall's faces end where its drawn band ends, which is what `faces` holds.
 */
export interface ProfileSeg {
  wall: RWall;
  /** A straight leg that can take precedence over an arc on this side. */
  shell: boolean;
  lo: number;
  hi: number;
  a0: number;
  c0: number;
  c1: number;
  half: number;
  faceOff: number;
  m: number;
  /** The segment's two DRAWN faces, each `[along, cross]` of one end then the other: the
   *  mitred, bevelled or capped faces its wall's {@link wallBand} draws for it. */
  faces: number[][];
}

/** One direction along an open wall, keyed by the authored start of the run. */
interface Run {
  wall: RWall;
  end: string;
  faces: EdgeLoop;
  /** The same wall the other way. */
  back?: Run;
}

/** The wall joined to the end of this one, where just two ends meet. */
function nextRun(runs: FacadeProfile["runs"], run: Run): Run | undefined {
  const pair = runs.get(run.end);
  return pair?.length === 2 ? pair.find((r) => r.wall !== run.wall) : undefined;
}

/**
 * The two corners a run's far end is drawn with. Curved ends are not mitred to the next wall
 * (`geometry/corners.ts`), so each wall keeps a square cap. `wallBand` has moved a straight face out to
 * its cap already. An arc's face stops at the radius, and its cap runs on by half the wall along the tangent.
 */
function capCorners(run: Run): Point[] {
  return [run.faces, run.back!.faces].map((faces, i) => {
    const e = i ? faces[0]! : faces.at(-1)!;
    const p = i ? edgeStart(e) : edgeEnd(e);
    if (e.t === "line" || !(e.arc.r > 0)) return p;
    // Out of the run: along the travel of this direction, against that of the other.
    const t = arcTangentAt(e.arc, p);
    return translated(p, t, ((i ? -1 : 1) * run.wall.thickness) / 2);
  });
}

/** Walls joined end to end, read as if one statement had drawn them. */
interface Chain {
  edges: EdgeLoop;
  /** The corners drawn where an arc wall's end meets another wall's, each with the way that arc bulges. */
  caps: { at: Point; arc: Arc; bulge: Point }[];
  closed: boolean;
  /** Does a straight face stand in it? Bridges do not count. */
  straight: boolean;
}

/**
 * Every chain holding an arc, once in each direction. An open chain starts at its
 * own end, wherever its arc stands, so the statements it is split into cannot matter.
 * Links the walls of a chain with a straight leg. Each run is visited at most twice.
 */
function arcChains({ runs, linked }: FacadeProfile): Chain[] {
  const chains: Chain[] = [];
  const seen = new Set<Run>();
  for (const starts of runs.values())
    for (const start of starts) {
      if (!start.wall.arcs || seen.has(start)) continue;
      let tail = start.back!;
      let more = nextRun(runs, tail);
      while (more && more !== start.back) {
        tail = more;
        more = nextRun(runs, tail);
      }
      const first = more ? start : tail.back!;
      const edges: EdgeLoop = [];
      const caps: Chain["caps"] = [];
      const walls: RWall[] = [];
      let straight = false;
      let run: Run | undefined = first;
      while (run && !seen.has(run)) {
        seen.add(run);
        walls.push(run.wall);
        for (const e of run.faces) {
          if (edges.length) edges.push({ t: "line", a: edgeEnd(edges.at(-1)!), b: edgeStart(e) });
          edges.push(e);
          straight ||= e.t === "line";
        }
        const next = nextRun(runs, run);
        for (const e of next ? [run.faces.at(-1)!, next.faces[0]!] : []) {
          if (e.t === "line") continue;
          const mid = e.arc.start + e.arc.sweep / 2;
          const bulge = pointAt(Math.cos(mid), Math.sin(mid));
          for (const r of [run, next!.back!]) for (const at of capCorners(r)) caps.push({ at, arc: e.arc, bulge });
        }
        run = next;
      }
      if (straight) for (const w of walls) linked.add(w);
      chains.push({ edges, caps, closed: run === first, straight });
    }
  return chains;
}

/**
 * One axis' facade profile: the straight segments that can state a cross coordinate,
 * plus the along-spans the plan's CURVED edges occupy.
 */
export interface FacadeProfile {
  segs: ProfileSeg[];
  /** Along-spans (`[lo,hi]`, full wall band incl. the bulge) covered by an `arc` edge. */
  curves: ProfileCurve[];
  /** The horizontal pass collects exterior bands for both axes. */
  rings: EdgeLoop[];
  /** Uncapped faces of open exterior runs, including separate returns. */
  runs: Map<string, Run[]>;
  /** Walls that stand in one ring or chain with an arc. */
  linked: Set<RWall>;
}

/**
 * One `arc` edge as a facade profile reads it: the along-span its band covers (`[lo,hi]`, the
 * bulge included) and the band itself (card SR7.1n): the arc, half its wall's thickness, and the
 * axis, so {@link curveReachAt} can say how far out the band stands at a given along coordinate.
 */
export interface ProfileCurve {
  wall: RWall;
  lo: number;
  hi: number;
  arc: Arc;
  half: number;
  axis: "h" | "v";
}

/**
 * Reduce the plan's wall segments to one axis' facade profile.
 *
 * A straight segment PERPENDICULAR to the axis spans no along range and states no
 * cross coordinate, so it is dropped.
 *
 * An `arc` edge is **not** reduced to a line — a chord would be wrong by the sagitta,
 * and solving the circle for the face coordinate at `v` needs the arc's angular range
 * and its inward sense. Its along-span is recorded in `curves` instead, so
 * {@link facadeAt} can DECLINE there rather than hand back some straight wall further
 * in. Only a known extremal contact can end a witness on an arc.
 */
export function facadeProfile(walls: readonly RWall[], axis: "h" | "v"): FacadeProfile {
  const alongOf = (p: Point): number => (axis === "h" ? p.x : p.y);
  const crossOf = (p: Point): number => (axis === "h" ? p.y : p.x);
  const profile: FacadeProfile = { segs: [], curves: [], rings: [], runs: new Map(), linked: new Set() };
  const marked = walls.some((w) => w.category === "exterior");
  const curves = axis === "h" && walls.some((w) => w.arcs);
  for (const w of walls) {
    // The segments that have a band, each with its own two faces, index for index. A wall with
    // no band (no positive thickness) is a resolve error and never reaches a drawing.
    const f: BandFaces = {};
    const [outer, hole] = wallBand(w, new PointInterner(), f);
    // Open walls can supply a curved end or the straight return of a
    // neighbouring arc. Keep both directions, as in the drawn band.
    const shell = w.category === "exterior";
    if (curves && outer && (!marked || shell)) {
      if (hole) {
        if (w.arcs) {
          profile.rings.push(outer);
          profile.linked.add(w);
        }
      } else {
        const a = pointKey(f.segs![0]!.a);
        const b = pointKey(f.segs!.at(-1)!.b);
        const add = (start: string, run: Run): Run => {
          const list = profile.runs.get(start) ?? [];
          list.push(run);
          profile.runs.set(start, list);
          return run;
        };
        const there = add(a, { wall: w, end: b, faces: [...f.plus!] });
        there.back = add(b, { wall: w, end: a, faces: reverseLoop([...f.minus!]), back: there });
      }
    }
    f.segs?.forEach((s, i) => {
      if (s.arc) {
        // Closed-form band extremes (endpoints + any axis extreme inside the sweep),
        // so the bulge is inside the declined span, not just the chord.
        const pts = [s.a, s.b, ...segmentFaceExtremes(s, s.thickness)].map(alongOf);
        profile.curves.push({ wall: w, lo: minOf(pts), hi: maxOf(pts), arc: s.arc, half: s.thickness / 2, axis });
        return;
      }
      const a0 = alongOf(s.a);
      const a1 = alongOf(s.b);
      const dAl = a1 - a0;
      if (dAl === 0) return; // perpendicular to this axis: no cross value at a given `along`
      const m = (crossOf(s.b) - crossOf(s.a)) / dAl;
      profile.segs.push({
        wall: w,
        // In an unmarked plan a separate inner ring can reach the chord.
        // Only a straight leg of a curved wall can then identify a bay.
        shell: marked ? shell : !!w.arcs,
        // The written ends: a0 + dAl can round short of a corner it should reach.
        lo: Math.min(a0, a1),
        hi: Math.max(a0, a1),
        a0,
        c0: crossOf(s.a),
        c1: crossOf(s.b),
        half: s.thickness / 2,
        faceOff: (s.thickness / 2) * Math.sqrt(1 + m * m),
        m,
        // A straight segment's faces are lines.
        faces: [f.plus![i]!, f.minus![i]!].map((x) => {
          const { a, b } = x as { a: Point; b: Point };
          return [alongOf(a), crossOf(a), alongOf(b), crossOf(b)];
        }),
      });
    });
  }
  return profile;
}

/** Distance from `v` to a span; 0 when the span covers it. */
const spanGap = (s: { lo: number; hi: number }, v: number): number => Math.max(0, s.lo - v, v - s.hi);

/**
 * How far out a curve's band stands on the line `along = v` (card SR7.1n): the largest signed
 * cross coordinate (`out ×` it, so "further out" is "larger", as {@link facadeAt} reads) at which
 * that line meets the band's boundary, or `-Infinity` when it misses the band. Exact, from the
 * shape: the band is bounded by the arc's two face circles, within its sweep, and by its two end
 * faces, the radial segments from the inner face to the outer at each end; where the line meets
 * the band, the outermost point of what it crosses lies on one of those. Closed form, a fixed
 * number of tests: no tessellation, no iteration.
 */
function curveReachAt(c: ProfileCurve, out: 1 | -1, v: number): number {
  const along = (p: Point): number => (c.axis === "h" ? p.x : p.y);
  const cross = (p: Point): number => (c.axis === "h" ? p.y : p.x);
  let best = Number.NEGATIVE_INFINITY;
  const take = (cr: number): void => {
    best = Math.max(best, out * cr);
  };
  const inner = arcOffset(c.arc, -c.half);
  const outer = arcOffset(c.arc, c.half);
  // Each face circle, where the line crosses it within the sweep.
  for (const face of [inner, outer]) {
    if (!(face.r > 0)) continue;
    const d = v - along(face.center);
    if (Math.abs(d) > face.r) continue;
    const h = Math.sqrt(face.r * face.r - d * d);
    for (const cr of [cross(face.center) - h, cross(face.center) + h]) {
      const p = c.axis === "h" ? pointAt(v, cr) : pointAt(cr, v);
      if (arcContainsRay(face, p)) take(cr);
    }
  }
  // Each end face: the radial segment from the inner face's end to the outer face's.
  for (const [p, q] of [
    [inner.a, outer.a],
    [inner.b, outer.b],
  ] as const) {
    const ap = along(p);
    const aq = along(q);
    if (v < Math.min(ap, aq) || v > Math.max(ap, aq)) continue;
    if (ap === aq) {
      take(cross(p));
      take(cross(q));
    } else take(cross(p) + ((cross(q) - cross(p)) * (v - ap)) / (aq - ap));
  }
  return best;
}

/**
 * The outermost straight wall at along coordinate `v`, read as {@link facadeAt} reads it, among the
 * segments within `within` of `v` (0: those spanning it): its signed centreline (`out ×` the cross
 * coordinate, so "further out" is "larger"), the signed outer face it states (the innermost face of
 * a tie, see {@link facadeAt}) and the tied segments themselves. Null when no segment is that near.
 */
interface Outermost {
  cr: number;
  face: number;
  segs: ProfileSeg[];
}
function outermostStraight(profile: FacadeProfile, out: 1 | -1, v: number, within: number): Outermost | null {
  let bestCr = Number.NEGATIVE_INFINITY;
  let bestFace = 0;
  for (const s of profile.segs) {
    if (spanGap(s, v) > within) continue;
    const cr = out * (s.c0 + s.m * (v - s.a0));
    const face = cr + s.faceOff;
    if (cr > bestCr + TICK_TOL) {
      bestCr = cr;
      bestFace = face;
    } else if (cr > bestCr - TICK_TOL) {
      bestCr = Math.max(bestCr, cr);
      bestFace = Math.min(bestFace, face);
    }
  }
  if (!Number.isFinite(bestCr)) return null;
  const segs = profile.segs.filter(
    (s) => spanGap(s, v) <= within && out * (s.c0 + s.m * (v - s.a0)) > bestCr - TICK_TOL,
  );
  return { cr: bestCr, face: bestFace, segs };
}

/** Does segment `p`–`q` meet the circle of `face` at a point within its sweep? Closed form. */
function segmentMeetsArc(p: Point, q: Point, face: Arc): boolean {
  if (!(face.r > 0)) return false;
  const d = difference(q, p);
  return lineCircleParams(p, d, face.center, face.r).some(
    (t) => t >= 0 && t <= 1 && arcContainsRay(face, translated(p, d, t)),
  );
}

/** At a radial end a shared vertex or a collinear overlap counts too. */
function segmentsMeet(a: Point, b: Point, c: Point, d: Point): boolean {
  const on = (p: Point, q: Point, r: Point) =>
    cross3(q, r, p) === 0 && innerProduct(difference(p, q), difference(p, r)) <= 0;
  return segmentsProperlyCross(a, b, c, d) || on(a, c, d) || on(b, c, d) || on(c, a, b) || on(d, a, b);
}

/**
 * Does a curve's band meet a straight segment's drawn band edges (card SR7.1n)? The band's boundary
 * is its two face arcs, within the sweep, and its two end faces; the segment's drawn edges are the
 * two long faces its wall's {@link wallBand} draws ({@link ProfileSeg.faces}). Where they meet, the
 * curve runs into or across that wall: the wall's band there is no facade standing in front of the
 * curve, only a wall the curve meets, or a stub that runs on past the curve's end (the shell arc and
 * the concourse wall that overshoots it at `aquarium`'s south-east corner). A fixed number of
 * closed-form tests: two edges, each against two arcs and two end faces.
 */
function curveMeetsSegment(c: ProfileCurve, s: ProfileSeg): boolean {
  const pt = (along: number, cross: number): Point => (c.axis === "h" ? pointAt(along, cross) : pointAt(cross, along));
  const inner = arcOffset(c.arc, -c.half);
  const outer = arcOffset(c.arc, c.half);
  for (const f of s.faces) {
    const p = pt(f[0]!, f[1]!);
    const q = pt(f[2]!, f[3]!);
    if (segmentMeetsArc(p, q, inner) || segmentMeetsArc(p, q, outer)) return true;
    if (segmentsMeet(p, q, inner.a, outer.a) || segmentsMeet(p, q, inner.b, outer.b)) return true;
  }
  return false;
}

/**
 * A curve spanning `v` that stands behind the straight facade there (card SR7.1n): on the line
 * `along = v`, its band reaches no further out than the outer face the outermost straight wall
 * states at `v` (`best`, {@link outermostStraight}, the face the caller hands back), and the curve's
 * band meets none of that wall's drawn edges ({@link curveMeetsSegment}). Then the outline at `v` is
 * that wall's face and the curve (an inner drum, a bay on the opposite facade) says nothing about
 * it. The second clause keeps a wall that only runs past the curve's end from counting as the
 * facade in front of it. Read from the band's shape, never from its along-span alone: a curve whose
 * span covers `v` may stand anywhere across. A position costs one pass over the straight segments
 * and a fixed number of tests per curve and tied segment.
 */
function curveBehind(c: ProfileCurve, out: 1 | -1, v: number, best: Outermost): boolean {
  return (
    spanGap(c, v) === 0 &&
    curveReachAt(c, out, v) <= best.face + TICK_TOL &&
    !best.segs.some((s) => curveMeetsSegment(c, s))
  );
}

/**
 * The facade's OUTER-face cross coordinate at along coordinate `v` — the point a
 * witness line for a tick at `v` must terminate on. Null when the profile cannot say
 * (no walls, or a curve is what stands there), which leaves the caller on the flat
 * `SideGeom.outer` fallback.
 *
 * Closed form, one pass, no iteration:
 *
 * - Segments **spanning** `v` describe the facade there; the OUTERMOST of them wins,
 *   which is what makes an L-shaped or angled building read its own silhouette
 *   instead of its bounding box.
 * - When none spans `v` — the overall chain's ticks sit half a wall THROUGH the last
 *   corner, on the outer-face plane — the nearest segments' lines are EXTENDED to `v`,
 *   which lands exactly on the mitred outer corner.
 * - Where two facades meet, their centerlines tie and the drawn outline is the mitre
 *   between their faces. Taking the INNERMOST face of the tied set puts the terminus
 *   inside the poché rather than a hair off the wall — the safe side of the join, and
 *   the one that reproduces an orthogonal plan's existing bytes exactly (both faces
 *   are `half` away when `m = 0`).
 * - A curved edge standing at least as close to `v` as the nearest straight one wins
 *   nothing and blocks everything: returning some partition 20 m inside the building
 *   would be a different wrong answer, not a smaller one. Except a curve that stands
 *   BEHIND the facade (card SR7.1n): where a straight segment spans `v`, the curve's band,
 *   on the line `along = v`, reaches no further out than the face this returns, and it meets
 *   none of the drawn edges of the outermost wall there ({@link curveBehind}, read from the
 *   band's shape), the outline there is the straight face, and an inner drum or a bay on the
 *   opposite facade blocks nothing.
 */
export function facadeAt(profile: FacadeProfile, out: 1 | -1, v: number): number | null {
  let nearest = Number.POSITIVE_INFINITY;
  for (const s of profile.segs) nearest = Math.min(nearest, spanGap(s, v));
  if (!Number.isFinite(nearest)) return null;
  // Signed so that "outermost" is always "largest", whichever way the side faces.
  const best = outermostStraight(profile, out, v, nearest + TICK_TOL)!;
  for (const c of profile.curves)
    if (spanGap(c, v) <= nearest + TICK_TOL && !(nearest === 0 && curveBehind(c, out, v, best))) return null;
  return out * best.face;
}

/** Ticks closer than this (mm) are the same tick — a corner and an opening edge
 *  landing together must not emit a zero-length span. */
export const TICK_TOL = 0.5;

const roomsOf = (ir: ResolvedPlan) => ir.elements.filter((r): r is RRoom => r.kind === "room");

function wallCorners(ir: ResolvedPlan): Bounds {
  const b = emptyBounds();
  for (const w of ir.walls) for (const p of w.points) extendBounds(b, p.x, p.y);
  return b;
}

/** How many readings of rooms against walls one plan's outline may take, shared by its storeys. */
const READ_LIMIT = 1_000_000;

/** `unread`: too many curves to tell a bay from the end of the building, so no overall span is known. */
export type Extent = Bounds & { unread?: true };

/** The measurement coordinate space: room rectangles when there are rooms (the
 *  coordinate space room boundaries live in), else the wall centerlines. Null when
 *  there is nothing to measure.
 *
 *  An arc-edged room (card ARC2) is measured side by side ({@link arcRoomSides}). */
export function measureExtent(ir: ResolvedPlan): Extent | null {
  const rooms = roomsOf(ir);
  const b = rooms.length ? emptyBounds() : wallCorners(ir);
  const bays = bayLines(ir, rooms, READ_LIMIT / (ir._storeyCount ?? 1));
  for (const r of rooms) {
    const s = arcRoomSides(r, bays ?? new Map());
    extendBounds(b, s.minX, s.minY);
    extendBounds(b, s.maxX, s.maxY);
  }
  if (!rooms.length)
    for (const w of ir.walls)
      if (w.arcs)
        for (const s of segmentsOfWall(w)) if (s.arc) for (const p of arcExtremes(s.arc)) extendBounds(b, p.x, p.y);
  return Number.isFinite(b.minX) ? (bays ? b : { ...b, unread: true }) : null;
}

/**
 * Where an arc-edged room (card ARC2c) bounds the measured extent, one side at a time.
 *
 * A side takes the room's written-vertex extreme only when a straight edge of the room, of
 * non-zero length, lies along it: that extreme is where a straight wall face can stand, so the
 * side's probe finds the outer face and a bulge past it (a bay) never ends the chain as a room
 * line. Every other side takes the room's true extent, bulge included (its `at`/`size`, the box
 * every plan measured before): there the curve IS the building's edge (an apse, a stadium's ends,
 * a half disc), and a vertex there would understate it. An axis whose written vertices are
 * collinear on it (a half disc on its diameter, a lens) has no corner box and takes the true
 * extent on both sides.
 *
 * A curve that is a bay on a straight facade ({@link bayLines}) ends its room at that facade,
 * so the house reads the same with the bay a room of its own and without one.
 */
function arcRoomSides(r: RRoom, bays: BayLines): Bounds {
  const { at, size, edges } = r;
  const s = roomExtent({ at, size });
  if (!edges) return s;
  if (bays.size)
    for (const [side, far] of [
      ["minX", minOf],
      ["minY", minOf],
      ["maxX", maxOf],
      ["maxY", maxOf],
    ] as const)
      if (edges.some((e) => e.t === "arc" && bays.get(arcKey(e.arc))?.[side] !== undefined))
        s[side] = far(
          edges.flatMap((e) =>
            e.t === "arc"
              ? arcExtremes(e.arc).map((p) => baySide(p, side, bays.get(arcKey(e.arc))))
              : [e.a, e.b].map((p) => baySide(p, side, bays.get(pointKey(p)))),
          ),
        );
  const c = emptyBounds();
  for (const p of roomCorners(r)) extendBounds(c, p.x, p.y);
  // A straight edge along the line axis = v must have length across it.
  for (const [axis, across, lo, hi] of [
    ["x", "y", "minX", "maxX"],
    ["y", "x", "minY", "maxY"],
  ] as const) {
    if (c[lo] >= c[hi]) continue;
    for (const key of [lo, hi]) {
      const v = c[key];
      if (edges.some((e) => e.t === "line" && e.a[axis] === v && e.b[axis] === v && e.a[across] !== e.b[across]))
        s[key] = v;
    }
  }
  return s;
}

const sideLines = (b: Bounds) => ({ bottom: b.maxY, top: b.minY, left: b.minX, right: b.maxX });
/** The bound of a box that each side reads, as {@link sideLines} does. */
const SIDE_BOUND = { bottom: "maxY", top: "minY", left: "minX", right: "maxX" } as const;
const sideSpan = (b: Bounds, axis: "h" | "v"): [number, number] => (axis === "h" ? [b.minX, b.maxX] : [b.minY, b.maxY]);
const crossKey = (s: Side) => (SIDE_AXIS[s] === "h" ? "y" : "x");

/**
 * The reference wall for openings on one facade: the nearest wall segment PARALLEL to that
 * facade at the matching edge of the measured extent. For a parallel run the
 * distance uses its along-span gap and cross-axis offset. Returns its centerline coordinate
 * and half thickness, or null when that side has no wall (then the caller falls back
 * to the extent itself — never a crash).
 *
 * Equidistant segments (`d === bestDist`, the same exact comparison that finds the
 * nearest) are decided by the OUTERMOST face, then the thicker wall — never by
 * `walls` order, which a `place` changes. The face is signed along the side's outward
 * normal and thickness is frame-free, so the pick commutes with every D4 frame and
 * translation. Two segments still tied share face and thickness, hence line and half:
 * the same answer, whichever is kept. The chain limits also take in short runs away
 * from the midpoint (see {@link sideGeoms}).
 */
export function probeSide(
  walls: RWall[],
  ext: Bounds,
  side: Side,
  profile = facadeProfile(walls, SIDE_AXIS[side]),
): { line: number; half: number } | null {
  const best = probedWall(ext, side, profile);
  return best && { line: best.c0, half: best.half };
}

/** The wall {@link probeSide} reads on one side. */
function probedWall(ext: Bounds, side: Side, profile: FacadeProfile): ProfileSeg | null {
  const [lo, hi] = sideSpan(ext, SIDE_AXIS[side]);
  const cross = sideLines(ext)[side];
  const mid = (lo + hi) / 2;
  const face = (s: ProfileSeg) => SIDE_OUT[side] * s.c0 + s.half;
  let best: ProfileSeg | undefined;
  let bestDist = Infinity;
  for (const s of profile.segs) {
    if (s.m !== 0) continue;
    const d = Math.hypot(spanGap(s, mid), s.c0 - cross);
    if (
      !best ||
      d < bestDist ||
      (d === bestDist && (face(s) > face(best) || (face(s) === face(best) && s.half > best.half)))
    ) {
      bestDist = d;
      best = s;
    }
  }
  return !best || bestDist > Math.max(best.half * 2, 1) ? null : best;
}

/**
 * Does a straight leg on the outer face `o` stand beside the curves it is joined to, as it
 * does at a bay? A run behind such an arc is its chord, and the arc is the end of the
 * building there. Sorted once, so the work grows with the legs and the arcs, not their product.
 */
function besideArcs(profile: FacadeProfile, linked: Set<RWall>, side: Side, mid: number, o: number): boolean {
  const out = SIDE_OUT[side];
  const cross = crossKey(side);
  const along = cross === "x" ? "y" : "x";
  const legs = profile.segs.filter(
    (s) =>
      (s.shell || linked.has(s.wall)) &&
      !s.m &&
      out * (s.c0 - mid) > 0 &&
      Math.abs(s.c0 + out * s.half - o) <= CONTACT_EPS,
  );
  if (legs.some((s) => !linked.has(s.wall))) return true;
  const lines = new Set(legs.map((s) => Math.round(s.c0 * 1e3)));
  const chords = profile.curves.flatMap(({ wall, arc }) => {
    const { a, b } = arc;
    const at = a[cross];
    return linked.has(wall) &&
      Math.abs(b[cross] - at) <= CONTACT_EPS &&
      lines.has(Math.round(at * 1e3)) &&
      arcExtremes(arc).some((p) => out * (p[cross] - at) > CONTACT_EPS)
      ? [{ lo: Math.min(a[along], b[along]), hi: Math.max(a[along], b[along]) }]
      : [];
  });
  const byStart = (p: { lo: number }, q: { lo: number }) => p.lo - q.lo;
  chords.sort(byStart);
  let i = 0;
  return legs.sort(byStart).some((s) => {
    while (i < chords.length && chords[i]!.hi <= s.lo + CONTACT_EPS) i++;
    return i === chords.length || chords[i]!.lo >= s.hi - CONTACT_EPS;
  });
}

/** The circle an arc runs on. A wall's arc and its two faces share the centre. */
const circleKey = ({ center, r }: Pick<Arc, "center" | "r">): string => `${pointKey(center)};${Math.round(r * 1e3)}`;

/** The bays of one side: the straight facade beside each, by the circles of its arcs and of their faces. */
type Bays = Map<string, { line: number; half: number }>;

/**
 * The bays the walls themselves draw on one side (RM-D93), for a room that shows no leg of the facade. `lines` says
 * which arcs are bays and the line they spring from, as it does for a room's arcs ({@link baysAmong}). The facade's
 * face is that of the thickest wall on the line. Two passes, over the straight walls and the arcs.
 */
function baysOf(profile: FacadeProfile, side: Side, lines: BayLines): Bays {
  const bays: Bays = new Map();
  const halves = new Map<number, number>();
  const at = (line: number) => Math.round(line * 1e3);
  for (const s of profile.segs)
    if (!s.m && (s.shell || profile.linked.has(s.wall)))
      halves.set(at(s.c0), Math.max(s.half, halves.get(at(s.c0)) ?? 0));
  for (const { arc, half } of profile.curves) {
    const line = lines.get(arcKey(arc))?.[SIDE_BOUND[side]];
    const thickest = line === undefined ? undefined : halves.get(at(line));
    if (line === undefined || thickest === undefined) continue;
    const facade = { line, half: thickest };
    for (const by of [-half, 0, half]) bays.set(circleKey({ center: arc.center, r: arc.r + by }), facade);
  }
  return bays;
}

/** How far an edge reaches on a side, at its extremes; a bay counts as the facade beside it. */
function edgeReach(e: EdgeLoop[number], side: Side, bays: Bays): number[] {
  const bay = e.t === "arc" && bays.get(circleKey(e.arc));
  if (bay) return [bay.line + SIDE_OUT[side] * bay.half];
  return (e.t === "arc" ? arcExtremes(e.arc) : [e.a, e.b]).map((p) => p[crossKey(side)]);
}

/**
 * Is the room drawn to this slope's inner face? Then that face lies within the edge, or
 * the centreline lies between those of the `hosts` at the edge's two ends. The wall and
 * the room can each snap to the grid, so they may overlap by two steps of `snap`. A gap
 * gets one. Beside a parallel host the face also has to end at the room's line, or rise
 * past it by up to half the wall. It can rise only when the room stops at the inner face of
 * the host whose line is `onFace`: a garden wall can start at a room's centreline.
 */
function facesRoom(
  s: ProfileSeg,
  out: 1 | -1,
  base: number,
  [lo, hi]: [number, number],
  hosts: [number, number],
  snap: number,
  hosted: boolean,
  onFace: number | null,
): boolean {
  if (s.m === 0) return false;
  const [p, q] = s.faces as [number[], number[]];
  const [a1, c1, a2] = (out * (p[1]! + p[3]! - q[1]! - q[3]!) < 0 ? p : q) as [number, number, number];
  const on = 2 * snap;
  if (
    (Math.min(a1, a2) < lo - on || Math.max(a1, a2) > hi + on) &&
    (s.lo < hosts[0] - CONTACT_EPS || s.hi > hosts[1] + CONTACT_EPS)
  )
    return false;
  if (!hosted) return true;
  const at = (v: number) => out * (c1 + s.m * (Math.max(lo, Math.min(hi, v)) - a1) - base);
  const from = at(a1);
  const to = at(a2);
  const near = Math.min(from, to);
  const far = Math.max(from, to);
  if (near > snap || far > s.half + snap) return false;
  // Read from the host's centreline, this is the limit a room drawn to that line gets.
  const end = Math.max(out * s.c0, out * s.c1);
  return Math.abs(far) <= on || (onFace !== null && Math.abs(end - out * onFace) <= s.half + snap);
}

/**
 * The midpoint probe locates openings. Measure the shell on its own faces.
 * In a wall-only plan even the cap of a perpendicular run can set the end.
 * At a room, a parallel wall has to overlap the edge and reach it, allowing
 * for snapping an inner face within the host half-width or the drawing
 * tolerance. A slope can meet the edge at a single vertex. Take its
 * actual mitre, including the part past that vertex.
 *
 * Without a host, keep clipping runs that extend beyond the rooms to the
 * measured span. A garden wall can continue far beyond the building.
 */
function outlineOuter(
  profile: FacadeProfile,
  side: Side,
  ext: Bounds,
  probe: ReturnType<typeof probeSide>,
  grid: number,
  hasRooms: boolean,
  hosts: [number, number],
  onFace: number | null,
  drawnInside: boolean,
): number {
  const out = SIDE_OUT[side];
  const base = sideLines(ext)[side];
  const [lo, hi] = sideSpan(ext, SIDE_AXIS[side]);
  let best = probe && hasRooms ? out * probe.line + probe.half : out * base;
  for (const s of profile.segs) {
    const snap = Math.max(1, Math.min(grid / 2, s.half, probe?.half ?? s.half)) + CONTACT_EPS;
    const inside = drawnInside && facesRoom(s, out, base, [lo, hi], hosts, snap, !!probe, onFace);
    if (probe && hasRooms) {
      if (Math.min(hi, s.hi) - Math.max(lo, s.lo) <= CONTACT_EPS) continue;
      const end = Math.max(out * s.c0, out * s.c1);
      if (!inside && Math.abs(end - out * base) > s.half + snap) continue;
      if (s.m === 0) {
        best = Math.max(best, end + s.faceOff);
        continue;
      }
    }
    const whole = inside || !hasRooms || (s.lo >= lo - CONTACT_EPS && s.hi <= hi + CONTACT_EPS);
    if (probe && !whole) continue;
    for (const [a1, c1, a2, c2] of s.faces) {
      if (whole) {
        best = Math.max(best, out * c1!, out * c2!);
        continue;
      }
      const u = Math.max(lo, Math.min(a1!, a2!));
      const w = Math.min(hi, Math.max(a1!, a2!));
      if (u <= w)
        for (const v of [u, w]) best = Math.max(best, out * (c1! + ((c2! - c1!) * (v - a1!)) / (a2! - a1! || 1)));
    }
  }
  return out * best;
}

/** The four facades' chain geometry, derived once. */
export function sideGeoms(ir: ResolvedPlan, ext: Extent): Record<Side, SideGeom> {
  const probes = {} as Record<Side, ReturnType<typeof probeSide>>;
  // One profile per AXIS (not per side) — the two facades facing each other read the
  // same segments from opposite directions.
  const h = facadeProfile(ir.walls, "h");
  const v = facadeProfile(ir.walls, "v");
  const profiles = { h, v };
  const base = sideLines(ext);
  const o = { ...base };
  const contact: Partial<Record<Side, Point | null>> = {};
  const rooms = roomsOf(ir);
  const hasRooms = rooms.length > 0;
  // Probe across the full sweep, but compare straight facades at the
  // written corners first. A partition at the chord cannot stand in for a bay.
  const mixed = h.curves.length && (h.segs.length || v.segs.length);
  const straight = !hasRooms && mixed ? wallCorners(ir) : ext;
  // The legs of a bay can be statements of their own.
  const chains = mixed ? arcChains(h) : [];
  for (const s of SIDES) probes[s] = probeSide(ir.walls, ext, s, profiles[SIDE_AXIS[s]]);
  const at = (s: Side) => probes[s]?.line ?? base[s];
  // Does the room stop nearer to this host's inner face than to its centreline?
  const onFace = (s: Side) => {
    const p = probes[s];
    return hasRooms && !!p && SIDE_OUT[s] * (p.line - base[s]) > p.half / 2;
  };
  // `segs`: the walls to read, and `probe` the one the side is hosted by.
  const outline = (s: Side, segs = profiles[SIDE_AXIS[s]].segs, probe = probes[s]): number => {
    const profile = profiles[SIDE_AXIS[s]];
    const ends: [Side, Side] = profile === h ? ["left", "right"] : ["top", "bottom"];
    // A building with no square side has no host to tell by.
    const drawnInside =
      onFace(s) || ends.some(onFace) || (hasRooms && !probes[s] && !probes[ends[0]] && !probes[ends[1]]);
    return outlineOuter(
      { ...profile, segs },
      s,
      straight,
      probe,
      ir.grid,
      hasRooms,
      [at(ends[0]), at(ends[1])],
      onFace(s) ? at(s) : null,
      drawnInside,
    );
  };
  const missed = SIDES.filter((s) => {
    const profile = profiles[SIDE_AXIS[s]];
    o[s] = outline(s);
    // The cap of a perpendicular run can project past the written end.
    const across = profile === h ? v : h;
    const sign = SIDE_OUT[s];
    if (!hasRooms && ir.autoDims !== "walls") {
      for (const seg of across.segs)
        if (!seg.m) for (const [a, , b] of seg.faces) o[s] = sign * Math.max(sign * o[s], sign * a!, sign * b!);
    }
    // A probe can miss both straight legs of a bay. A shallow arc can
    // also put its opposite return within probe distance. Only a straight
    // run on this side can take precedence over the curve (RM-D93).
    const [lo, hi] = sideSpan(ext, profile === h ? "v" : "h");
    return mixed && !besideArcs(profile, h.linked, s, (lo + hi) / 2, o[s]);
  });
  const limit = READ_LIMIT / (ir._storeyCount ?? 1);
  // A room no wider than a bay lies beside neither leg of the facade. Its probe finds no wall there, or one that
  // closes the bay off (a partition on the chord), so the arcs are asked for the facade they spring from.
  const arcs = hasRooms && missed.length ? h.curves.flatMap((c) => (h.linked.has(c.wall) ? [c.arc] : [])) : [];
  const walled = baysAmong(ir, arcs, limit);
  const lines = missed.length ? bayLines(ir, rooms, limit) : null;
  if (!walled || !lines) for (const s of missed) contact[s] = null;
  else if (missed.length) {
    const bays = Object.fromEntries(missed.map((s) => [s, baysOf(profiles[SIDE_AXIS[s]], s, walled)])) as Record<
      Side,
      Bays
    >;
    // A partition on the chord of a bay is no facade, however thick: the facade beside the bay is read below. Every
    // other wall keeps its place in the outline, such as a partition round an extension on the same side.
    for (const s of missed) {
      if (!bays[s].size) continue;
      const profile = profiles[SIDE_AXIS[s]];
      const facades = [...new Map([...bays[s].values()].map((b) => [`${b.line};${b.half}`, b])).values()];
      if (facades.length * profile.segs.length > limit) {
        contact[s] = null;
        continue;
      }
      const onChord = (g: ProfileSeg) =>
        !g.m && !g.shell && !h.linked.has(g.wall) && facades.some((b) => Math.abs(g.c0 - b.line) <= g.half + b.half);
      const found = probedWall(ext, s, profile);
      if (!found || onChord(found)) {
        const segs = profile.segs.filter((g) => !onChord(g));
        if (segs.length < profile.segs.length) o[s] = outline(s, segs, null);
      }
    }
    // Only rooms on an unresolved boundary can supply it. Reserve the
    // ring/room comparisons and winding reads before doing the work.
    let cost = 0;
    const boundary = rooms.flatMap((r) => {
      const b = roomExtent(r);
      const ends = sideLines(b);
      // A room that is the bay itself is measured to the line the bay springs from.
      const flat = sideLines(arcRoomSides(r, lines));
      const sides = missed.filter(
        (s) => Math.abs(ends[s] - base[s]) <= 1e-9 || (bays[s].size && Math.abs(flat[s] - base[s]) <= 1e-9),
      );
      if (!sides.length) return [];
      const edges = roomEdges(r);
      cost += 2 * edges.length;
      return [{ b, sides, edges }];
    });
    let left = limit;
    // Bridges close the winding test only. Only actual arcs supply witnesses.
    const open: EdgeLoop[] = [];
    const caps = new Map<EdgeLoop, Chain["caps"]>();
    for (const { edges, caps: corners, closed, straight } of chains) {
      caps.set(edges, corners);
      if (!closed) {
        if (hasRooms && !boxesMeet(loopBBox(edges), ext)) continue;
        open.push([...edges]);
        // A lone open arc cannot establish a ring on its own.
        if (!straight) continue;
      }
      edges.push({ t: "line", a: edgeEnd(edges.at(-1)!), b: edgeStart(edges[0]!) });
      h.rings.push(edges);
    }
    for (const edges of h.rings) {
      left -= boundary.length + edges.length * cost;
      if (left < 0) {
        for (const s of missed) contact[s] = null;
        break;
      }
      const sides = new Set(hasRooms ? [] : missed);
      if (hasRooms) {
        const box = loopBBox(edges);
        for (const r of boundary)
          if (
            boxesMeet(r.b, box) &&
            r.edges.some((e) => loopWinding(edges, edgeStart(e)) || loopWinding(edges, edgeMid(e)))
          )
            for (const s of r.sides) sides.add(s);
        if (!sides.size) continue;
      }
      const reach = (s: Side, p: Point) => {
        const at = p[crossKey(s)];
        if (SIDE_OUT[s] * (at - o[s]) <= 1e-9) return;
        o[s] = at;
        contact[s] = p;
      };
      for (const e of edges)
        if (e.t === "arc")
          for (const s of sides) {
            const bay = bays[s].get(circleKey(e.arc));
            if (!bay) for (const p of arcExtremes(e.arc)) reach(s, p);
            else if (SIDE_OUT[s] * (bay.line - o[s]) + bay.half > 1e-9) {
              // Beside a bay the straight facade ends the chain, with an ordinary witness (RM-D93).
              o[s] = bay.line + SIDE_OUT[s] * bay.half;
              delete contact[s];
            }
          }
      // Where the outline curves in from this side, the corners at the arc's ends are what stands furthest out.
      for (const { at, arc, bulge } of caps.get(edges) ?? [])
        for (const s of sides)
          if (SIDE_OUT[s] * bulge[crossKey(s)] < -1e-9 && !bays[s].has(circleKey(arc))) reach(s, at);
    }
    // An open run matters only on sides where it could extend the outline.
    if (open.length) {
      const reach = sideLines(unionBBox(open.map(loopBBox)));
      for (const s of missed) {
        const past = (v: number) => SIDE_OUT[s] * (v - o[s]) > CONTACT_EPS;
        // A bay reaches past its straight legs, and that does not extend the outline.
        const own = bays[s];
        if (own.size ? open.some((edges) => edges.some((e) => edgeReach(e, s, own).some(past))) : past(reach[s]))
          contact[s] = null;
      }
    }
    // A window redraws the outside face. A door or a cased opening
    // removes it, so omit a span whose actual witness is in that cut.
    for (const el of ir.elements) {
      if ((el.kind !== "door" && el.kind !== "opening") || !el.host?.arc) continue;
      const arc = el.host.arc;
      for (const s of missed) {
        const p = contact[s];
        if (!p) continue;
        const r = distanceBetween(p, arc.center);
        if (
          Math.abs(r - arc.r) <= el.host.thickness / 2 + CONTACT_EPS &&
          arcContainsRay(spanArc(arcOpeningSpan(arc, el.at, el.width, jambHalf(arc, el.width, el.jambs, r)), r), p)
        )
          contact[s] = null;
      }
    }
  }
  if (ext.unread) for (const s of SIDES) contact[s] = null;
  const mk = (side: Side, lo: Side, hi: Side, sign: 1 | -1): SideGeom => ({
    axis: SIDE_AXIS[side],
    out: SIDE_OUT[side],
    profile: profiles[SIDE_AXIS[side]],
    low: contact[lo],
    high: contact[hi],
    outer: o[side],
    line: probes[side]?.line ?? null,
    half: probes[side]?.half ?? 0,
    lo: o[lo],
    hi: o[hi],
    sign,
  });
  return {
    bottom: mk("bottom", "left", "right", 1),
    left: mk("left", "top", "bottom", 1),
    top: mk("top", "left", "right", -1),
    right: mk("right", "top", "bottom", -1),
  };
}

/** One opening, reduced to the facade line it sits on and its along-axis centre. */
export interface FacadeOpening {
  axis: "h" | "v";
  /** Centerline coordinate of the hosting segment (y for a horizontal wall). */
  line: number;
  /** Centre of the opening along the wall. */
  along: number;
  width: number;
  /** Id of the door/window/opening this is (every IR {@link Opening} carries it). */
  ownerId?: string;
}

/** The segment of `w` an opening sits on: the nearest one to its centre. */
export function hostSegment(w: RWall, op: Opening): WallSegment | null {
  let seg: WallSegment | null = null;
  let best = Infinity;
  for (const s of segmentsOfWall(w)) {
    const d = distPointToWallSegment(op.at, s);
    if (d < best) {
      best = d;
      seg = s;
    }
  }
  return seg;
}

/** Every door/window/cased opening, projected onto its hosting wall's line +
 *  along-axis centre. Angled hosts are skipped (no facade to chain them on). */
export function facadeOpenings(ir: ResolvedPlan): FacadeOpening[] {
  const out: FacadeOpening[] = [];
  for (const w of ir.walls) {
    for (const op of w.openings) {
      const seg = hostSegment(w, op);
      // An opening on a CURVE has no facade line to be chained on — its position along
      // the wall is an angle, not a coordinate — so it contributes no tick. GB/T
      // dimensions a curved wall by radius, which `synthCurveDims` emits.
      if (!seg || seg.arc) continue;
      if (seg.a.y === seg.b.y && seg.a.x !== seg.b.x)
        out.push({ axis: "h", line: seg.a.y, along: op.at.x, width: op.width, ownerId: op.ownerId });
      else if (seg.a.x === seg.b.x && seg.a.y !== seg.b.y)
        out.push({ axis: "v", line: seg.a.x, along: op.at.y, width: op.width, ownerId: op.ownerId });
    }
  }
  return out;
}

/**
 * The OUTERMOST straight wall line standing at along coordinate `v` on one side: the
 * centerline cross coordinate of whichever segment spanning `v` sits furthest out. Null
 * when no straight segment spans `v`, or when a curve spans it that does not stand behind
 * the straight facade there ({@link curveBehind}, card SR7.1n). A curve's face is not a
 * line, and {@link facadeAt} declines there for the same reason.
 */
function outlineLineAt(profile: FacadeProfile, out: 1 | -1, v: number): number | null {
  const outermost = outermostStraight(profile, out, v, 0);
  for (const c of profile.curves)
    if (spanGap(c, v) === 0 && !(outermost && curveBehind(c, out, v, outermost))) return null;
  return outermost && out * outermost.cr;
}

/** Round-off at a shared face, in mm. TICK_TOL would close real gaps. */
const CONTACT_EPS = 1e-6;

/** Does the wall end, across [lo,hi] at cross coordinate `end`, touch this segment's drawn
 *  band? Slice the two finite faces and their ends. Extending a steep face to the wall's
 *  centreline could put it metres beyond the segment. A coincident edge contributes both
 *  its vertices through the two adjoining edges. */
function touchesBand(s: ProfileSeg, lo: number, hi: number, end: number): boolean {
  let left = Infinity;
  let right = -Infinity;
  const cut = (a: number, c: number, b: number, d: number): void => {
    const at = Math.max(Math.min(c, d), Math.min(end, Math.max(c, d)));
    if (c === d || Math.abs(at - end) > CONTACT_EPS) return;
    const x = a + ((b - a) * (at - c)) / (d - c);
    left = Math.min(left, x);
    right = Math.max(right, x);
  };
  const p = s.faces[0]!;
  const q = s.faces[1]!;
  cut(p[0]!, p[1]!, p[2]!, p[3]!);
  cut(q[0]!, q[1]!, q[2]!, q[3]!);
  cut(p[0]!, p[1]!, q[0]!, q[1]!);
  cut(p[2]!, p[3]!, q[2]!, q[3]!);
  return left <= hi + CONTACT_EPS && right >= lo - CONTACT_EPS;
}

/** A partition or the opposite wall may span v when the facade ends just short.
 *  Only a run farther out can supersede that line. Rank runs at their near endpoints,
 *  excluding any reach due solely to a projecting cap. */
function meetsAcrossWidth(g: SideGeom, v: number, half: number, end: number, line: number | null): boolean {
  let best = Number.NEGATIVE_INFINITY;
  let meets = false;
  for (const s of g.profile.segs) {
    const gap = spanGap(s, v);
    if (gap === 0) {
      if (line === null) return false; // a curve vetoed a straight run at v
      continue;
    }
    if (gap > half + CONTACT_EPS) continue;
    const near = v < s.lo ? s.lo : s.hi;
    const cr = g.out * (s.c0 + s.m * (near - s.a0));
    if (cr < best || (line !== null && cr <= g.out * line)) continue;
    meets = (cr === best && meets) || touchesBand(s, Math.max(v - half, s.lo), Math.min(v + half, s.hi), end);
    best = cr;
  }
  return meets;
}

/** Append the available outer ticks, keeping any intermediate ticks on this chain. */
export function chainEnds(g: SideGeom, ticks: number[] = []): number[] {
  if (g.low !== null) ticks.push(g.lo);
  if (g.high !== null) ticks.push(g.hi);
  return ticks;
}

/**
 * The ticks of one facade's WALLS chain (`dims auto walls`): the two outer corners, and both
 * faces of every straight wall that meets this facade from inside, so the chain reads each
 * wall's thickness and the clear run between two walls (`300 · 3200 · 100 · 4700 · 300`).
 *
 * A wall meets the facade when it stands perpendicular to it and its end nearer the facade lies
 * within the facade wall's own band at that point: the outermost wall line standing there
 * ({@link outlineLineAt}), give or take the distance from that line to its outer face
 * ({@link facadeAt}). If that test misses, the wall's end can still touch a more exposed
 * run across its width ({@link meetsAcrossWidth}). Both reads use the facade OUTLINE,
 * never off a bounding box, so on an L-shaped or stepped building a partition meeting the
 * recessed leg is on that side's chain and one meeting a courtyard wall is on none. The end
 * walls meet it too, which is what puts the two corner thicknesses on the chain. A curve
 * that IS the facade at a wall's position declines (no line, no face there), as everywhere in
 * this model; one standing behind the facade there (an inner drum) does not (card SR7.1n).
 *
 * Null when no wall meets the facade (a plan of rooms with no walls), which leaves the side
 * undimensioned.
 */
export function wallChainTicks(walls: readonly RWall[], g: SideGeom): number[] | null {
  const met = wallsMeetingFacade(walls, g);
  if (met.length === 0) return null;
  const ticks = chainEnds(g);
  for (const { v, thickness } of met) {
    const h = thickness / 2;
    ticks.push(v - h, v + h);
  }
  return cleanTicks(ticks, g.lo, g.hi);
}

/** A straight wall segment that meets a facade from inside ({@link wallsMeetingFacade}). */
export interface FacadeWall {
  /** Its centreline's coordinate along the facade. */
  v: number;
  /** Its thickness. */
  thickness: number;
}

/**
 * The straight wall segments that meet facade `g` from inside, in wall and segment order: the
 * walls whose two faces {@link wallChainTicks} ticks (see there for when a wall meets a facade).
 */
export function wallsMeetingFacade(walls: readonly RWall[], g: SideGeom): FacadeWall[] {
  const horiz = g.axis === "h";
  const out: FacadeWall[] = [];
  for (const w of walls) {
    for (const s of segmentsOfWall(w)) {
      if (s.arc) continue;
      const v = horiz ? s.a.x : s.a.y;
      if ((horiz ? s.b.x : s.b.y) !== v) continue; // not perpendicular to this facade
      const c0 = horiz ? s.a.y : s.a.x;
      const c1 = horiz ? s.b.y : s.b.x;
      if (c0 === c1) continue; // degenerate
      const face = facadeAt(g.profile, g.out, v);
      if (face === null) continue;
      const line = outlineLineAt(g.profile, g.out, v);
      // The wall's end on the facade's side: the outermost of its two.
      const end = g.out * c0 > g.out * c1 ? c0 : c1;
      const meetsLine = line !== null && Math.abs(end - line) <= Math.abs(face - line) + TICK_TOL;
      if (meetsLine || meetsAcrossWidth(g, v, s.thickness / 2, end, line)) out.push({ v, thickness: s.thickness });
    }
  }
  return out;
}

/**
 * Which openings each side's openings chain dimensions.
 *
 * An opening belongs to a side when it sits on that side's probed wall line (the
 * historical rule), **or** when its own wall is the outermost wall standing at its
 * position on that side. The second test reads the facade OUTLINE, not one line probed
 * at the middle of the bounding box.
 *
 * The second clause is for a stepped facade. A stepped facade has two parallel legs, and the
 * bounding-box probe can find at most one of them. On a facade whose legs straddle the
 * probe point it finds neither, because the nearest leg is further away than a wall
 * thickness. Without this rule, every opening on that side, on both legs, would be
 * dropped with no diagnostic. A chain measures ALONG the side, so openings on two legs chain together
 * exactly as openings on one leg do; the witness lines already reach back to each leg
 * through {@link facadeAt}. Both clauses are needed: the first keeps every plan whose
 * probe succeeds byte-identical, and the second adds only what the probe missed.
 */
export function openingsBySide(
  openings: readonly FacadeOpening[],
  geoms: Record<Side, SideGeom>,
): Record<Side, FacadeOpening[]> {
  const by = {} as Record<Side, FacadeOpening[]>;
  for (const side of SIDES) {
    const g = geoms[side];
    by[side] = openings.filter((op) => {
      if (op.axis !== g.axis) return false;
      if (g.line !== null && Math.abs(op.line - g.line) <= Math.max(g.half, 1)) return true;
      const outline = outlineLineAt(g.profile, g.out, op.along);
      return outline !== null && Math.abs(op.line - outline) <= TICK_TOL;
    });
  }
  return by;
}

/** Sorted ticks with near-duplicates and out-of-range values removed. */
export function cleanTicks(values: readonly number[], lo: number, hi: number): number[] {
  const inRange = values.filter((v) => v >= lo - TICK_TOL && v <= hi + TICK_TOL).sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of inRange) {
    const prev = out[out.length - 1];
    if (prev === undefined || v - prev > TICK_TOL) out.push(v);
  }
  return out;
}

/** Why `dims auto all` could not put an exterior opening on a chain. */
export type UnchainedReason = "curve" | "angled" | "inner";

/** An opening on an `exterior` wall that no openings chain dimensions. */
export interface UnchainedOpening {
  ownerId: string;
  wallId: string;
  reason: UnchainedReason;
}
