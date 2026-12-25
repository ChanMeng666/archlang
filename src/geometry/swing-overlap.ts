/**
 * What a door leaf's swept quarter-disc meets: a rectangle ({@link sectorIntersectsRect}) or another
 * leaf ({@link swingsCollide}, {@link swingsCollideAsIndependent}, {@link isDoubleDoorPair}).
 * `sectorsObstruct` is the exact two-sector test (separating axes, no sampling). The sectors are
 * `doorLeaves`' (`../geometry.ts`).
 *
 * Kept apart from `../geometry.ts`: only the lint rules, `finish` and `repair` ask these questions,
 * and `compile()` and `describe()` reach `../geometry.ts`, so a bundle of the compile path that takes
 * that file whole (the playground's compiler chunk) takes none of this one.
 */

import type { Point } from "../ast.js";
import { add, type DoorSwing, length, mul, normal, type RectXYWH, sub, unit, type Vec } from "../geometry.js";
import { VERTEX_EPS } from "./polygon.js";

/** Vector from p to its nearest point on the closed rectangle. */
function toRect(p: Point, r: RectXYWH): Vec {
  return {
    x: Math.max(r.x, Math.min(p.x, r.x + r.w)) - p.x,
    y: Math.max(r.y, Math.min(p.y, r.y + r.h)) - p.y,
  };
}

/**
 * Minimum gap between a rectangle and the closed sector swept by a leaf, in mm.
 * If the rectangle's point nearest the hinge is in the wedge, the disc's
 * nearest point is in the sector too. Otherwise a closest pair can be taken
 * on a radius: an interior arc normal would point at that same nearest point,
 * and any overlap crosses a radius on the way there inside the rectangle.
 */
export function swingGap(s: DoorSwing, r: RectXYWH): number {
  const near = toRect(s.hinge, r);
  return sectorGap(s, r, near, length(near));
}

/** Reuse the nearest point and its distance when the clearance check already has them. */
function sectorGap(s: DoorSwing, r: RectXYWH, near: Vec, distance: number): number {
  const h = s.hinge;
  if (vecInCone(near, sub(s.farJamb, h), sub(s.leafEnd, h))) return Math.max(0, distance - s.radius);

  // Squared distance to the box is convex along a radius. Its derivative at
  // either end tells us if that end is closest. Otherwise the minimum is the
  // distance to the infinite line, given by the box's projection on its normal.
  const radiusGap = (tip: Point): number => {
    const d = sub(tip, h);
    if (near.x * d.x + near.y * d.y <= 0) return distance;
    const far = toRect(tip, r);
    if (far.x * d.x + far.y * d.y >= 0) return length(far);
    const n = normal(d);
    const mid = (r.x - h.x + r.w / 2) * n.x + (r.y - h.y + r.h / 2) * n.y;
    const half = (r.w * Math.abs(n.x) + r.h * Math.abs(n.y)) / 2;
    return Math.max(0, Math.abs(mid) - half) / s.radius;
  };
  return Math.min(radiusGap(s.leafEnd), radiusGap(s.farJamb));
}

/** Is point `p` inside (or on) the axis-aligned rect, with an optional inflate? */
function pointInRect(p: Point, r: RectXYWH, pad: number): boolean {
  return p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad;
}

/** Is point `p` within the 90° wedge of swing `s` (between the two bounding radii)? */
function pointInWedge(p: Point, s: DoorSwing): boolean {
  return vecInCone(sub(p, s.hinge), sub(s.farJamb, s.hinge), sub(s.leafEnd, s.hinge));
}

/**
 * Is the vector `pv` inside the closed cone spanned by `closed` and `open` (a door's
 * closed- and open-leaf radii, taken from the hinge)? Boundary included.
 */
function vecInCone(pv: Vec, closed: Vec, open: Vec): boolean {
  const cr = (ux: number, uy: number, vx: number, vy: number): number => ux * vy - uy * vx;
  // pv is in the wedge iff it is on the same rotational side of both bounding radii
  // as the wedge interior (the other bounding radius).
  const sideClosed = Math.sign(cr(closed.x, closed.y, open.x, open.y));
  const sideOpen = Math.sign(cr(open.x, open.y, closed.x, closed.y));
  const pc = Math.sign(cr(closed.x, closed.y, pv.x, pv.y));
  const po = Math.sign(cr(open.x, open.y, pv.x, pv.y));
  return (pc === sideClosed || pc === 0) && (po === sideOpen || po === 0);
}

/**
 * A positive clearance is the minimum gap to the swept sector. At the
 * boundary the gap suffices, within the usual vertex tolerance. At zero
 * keep the original contact test, including a piece that grazes the leaf, and
 * add any piece that shares area with it, however the leaf is turned.
 */
export function sectorIntersectsRect(s: DoorSwing, r: RectXYWH, clearance: number): boolean {
  if (clearance > 0) {
    // The sector lies inside the full disc. Most pieces clear even that disc.
    const near = toRect(s.hinge, r);
    const distance = length(near);
    if (distance - s.radius >= clearance) return false;
    const gap = sectorGap(s, r, near, distance);
    return gap === 0 || gap + VERTEX_EPS < clearance;
  }
  const R = s.radius + clearance;
  if (pointInRect(s.hinge, r, clearance)) return true;
  // Nearest point of the rect to the hinge — if it is beyond the radius, no overlap.
  const nx = Math.max(r.x, Math.min(s.hinge.x, r.x + r.w));
  const ny = Math.max(r.y, Math.min(s.hinge.y, r.y + r.h));
  if (Math.hypot(nx - s.hinge.x, ny - s.hinge.y) > R) return false;
  // The nearest point is within radius; accept if it (or any corner) is in the wedge.
  const pad = clearance;
  const corners: Point[] = [
    { x: nx, y: ny },
    { x: r.x - pad, y: r.y - pad },
    { x: r.x + r.w + pad, y: r.y - pad },
    { x: r.x + r.w + pad, y: r.y + r.h + pad },
    { x: r.x - pad, y: r.y + r.h + pad },
  ];
  for (const c of corners) {
    if (Math.hypot(c.x - s.hinge.x, c.y - s.hinge.y) <= R && pointInWedge(c, s)) return true;
  }
  // Wedge interior points (leaf tip, mid-swing) landing inside the rect.
  const mid = add(s.hinge, mul(unit(add(sub(s.leafEnd, s.hinge), sub(s.farJamb, s.hinge))), s.radius));
  for (const p of [s.leafEnd, mid]) {
    if (pointInRect(p, r, clearance)) return true;
  }
  // A slanted leaf can cross the piece with none of those points inside it: ask for shared area, so that a
  // piece the leaf only touches is still clear (RM9.503).
  const e = VERTEX_EPS;
  return r.w > 2 * e && r.h > 2 * e && swingGap(s, { x: r.x + e, y: r.y + e, w: r.w - 2 * e, h: r.h - 2 * e }) === 0;
}

/**
 * Do two door swings' quarter-discs obstruct each other (within `clearance`)?
 *
 * Decided exactly, with no sampling, by {@link sectorsObstruct}: a separating-axis test on the
 * two closed sectors. (A nine-point arc sampler used to gate it and missed any overlap whose
 * shared region held none of its points: backlog 6.12, a ~90,000 mm² overlap read as clear.)
 * Contact in exactly ONE POINT is clear: the textbook double door (two leaves hinged on the
 * outer jambs, meeting at the shared closed jamb, discs tangent there) and a row of leaves
 * where one's far jamb is the next one's hinge. Anything more collides: an overlap of area,
 * or contact along a segment, longer than {@link VERTEX_EPS} (1e-6 mm, the tolerance an
 * oblique wall's floating-point jambs need) — two openings overlapping along the wall with
 * opposite swings, two leaves hung back to back on one post: leaves are solid, so a shared
 * line is a clash.
 *
 * `clearance` grows the OTHER swing's radius about its hinge ({@link inflateSwing}), and both
 * pairings are asked — each leaf against the other's grown disc — since one can overlap while
 * the other only touches. So with `clearance > 0` single-point contact at exactly
 * `radius + clearance` is clear, the same rule as at `clearance = 0`. The clearance keeps
 * INDEPENDENT doors apart; the two leaves of one double door ({@link isDoubleDoorPair}) are
 * one assembly and are clear at any clearance.
 */
export function swingsCollide(a: DoorSwing, b: DoorSwing, clearance: number): boolean {
  return swingsCollideAs(a, b, clearance, true);
}

/**
 * {@link swingsCollide} for two doors taken as INDEPENDENT: no double-door exemption, so the
 * clearance applies even between leaves that share a latch jamb. It is a pure function of the
 * two shapes, so a leaf nested inside a clear one is clear too — the monotonicity the
 * narrowing hint's bisection needs (`widestClearingWidth`, `src/lint/rules/doors.ts`), which
 * the exemption breaks: a narrowed leaf can share a latch with a THIRD door at one isolated
 * width, clear there while every width around it collides. At `clearance = 0` the two
 * predicates agree (the exemption only lifts a clearance).
 */
export function swingsCollideAsIndependent(a: DoorSwing, b: DoorSwing, clearance: number): boolean {
  return swingsCollideAs(a, b, clearance, false);
}

function swingsCollideAs(a: DoorSwing, b: DoorSwing, clearance: number, pairsExempt: boolean): boolean {
  // Quick reject: if the hinges are farther apart than the sum of radii + clearance
  // the discs cannot meet.
  const hingeGap = Math.hypot(a.hinge.x - b.hinge.x, a.hinge.y - b.hinge.y);
  if (hingeGap > a.radius + b.radius + clearance) return false;
  // Two leaves of one double door: a clearance between them would be a clearance between a
  // door and itself. (At clearance 0 the pair is clear on its own, by single-point contact.)
  if (pairsExempt && clearance !== 0 && isDoubleDoorPair(a, b)) return false;
  return sectorsObstruct(a, inflateSwing(b, clearance)) || sectorsObstruct(b, inflateSwing(a, clearance));
}

/**
 * Are `a` and `b` the two leaves of ONE double door? True when their far (latch) jambs are the
 * same point, their closed leaves run away from it in opposite directions along one line (the
 * wall they close), and at clearance 0 their quarter-discs meet in that one point only. Read
 * within {@link VERTEX_EPS}, the vertex-coincidence tolerance. A pair with any gap at the
 * jamb, however small, is two independent doors.
 *
 * Accepted shapes, each deliberately: EQUAL leaves (the textbook pair); UNEQUAL leaves (a
 * leaf-and-a-half door, e.g. 1000 + 500), since nothing about sharing a latch depends on the
 * widths; and leaves that open to OPPOSITE faces of the wall from the shared latch (one in,
 * one out), whose discs lie on either side of the wall line and still meet only at the latch.
 * What makes all three one assembly is the shared latch jamb itself: the two leaves close
 * onto each other, so no clearance can separate them without separating the door from
 * itself. The clearance exists to keep INDEPENDENT doors' swings apart, and it still applies
 * the moment the jambs part.
 */
export function isDoubleDoorPair(a: DoorSwing, b: DoorSwing): boolean {
  if (Math.hypot(a.farJamb.x - b.farJamb.x, a.farJamb.y - b.farJamb.y) > VERTEX_EPS) return false;
  const ua = sub(a.hinge, a.farJamb);
  const ub = sub(b.hinge, b.farJamb);
  if (ua.x * ub.x + ua.y * ub.y >= 0) return false; // hinges on opposite sides of the jamb
  // b's hinge off the line of a's closed leaf, in mm.
  if (Math.abs(ua.x * ub.y - ua.y * ub.x) / length(ua) > VERTEX_EPS) return false;
  return !swingsCollide(a, b, 0);
}

/** `s` with its radius grown by `by` about the hinge (`s` itself when `by` is 0, exactly). */
export function inflateSwing(s: DoorSwing, by: number): DoorSwing {
  if (by === 0) return s;
  const k = (s.radius + by) / s.radius;
  return {
    ...s,
    farJamb: add(s.hinge, mul(sub(s.farJamb, s.hinge), k)),
    leafEnd: add(s.hinge, mul(sub(s.leafEnd, s.hinge), k)),
    radius: s.radius + by,
  };
}

/** Support function of a swing's closed quarter-disc: max of `p · d` over the sector. */
function sectorSupport(s: DoorSwing, d: Vec): number {
  const dot = (p: Point): number => p.x * d.x + p.y * d.y;
  const h = dot(s.hinge);
  // The polygon hull (hinge, both jambs), plus the arc's farthest point when `d` points
  // into the wedge; outside it the arc's maximum is one of its endpoints, already counted.
  const hull = Math.max(h, dot(s.farJamb), dot(s.leafEnd));
  return vecInCone(d, sub(s.farJamb, s.hinge), sub(s.leafEnd, s.hinge)) ? Math.max(hull, h + s.radius) : hull;
}

/**
 * Do two swings' closed quarter-discs meet in MORE than one point — an overlap of positive
 * area, or a contact along a segment of positive length?
 *
 * Two convex sets have disjoint interiors iff a line weakly separates them: some unit
 * direction `d` with `support(a, d) + support(b, −d) <= 0`. That sum is the support
 * function of the Minkowski difference `a ⊕ −b`, and its minimum over `d` is attained at
 * the normal of the difference's boundary point nearest the origin. The boundary is built
 * from edges and arcs of the two sectors, so that normal is one of a finite set: an
 * edge normal or an arc-end radial of either sector, or the axis from one arc's centre
 * (a hinge) to a vertex of the other (arc + vertex, arc + arc). Checking all of them, in
 * both signs, decides the question without sampling. The sum's sign along a separating
 * direction says which case it is:
 *
 * - **below 0 — a gap.** The line strictly separates the sectors: they are disjoint, clear.
 *   (Any axis with a gap answers; a separating gap anywhere rules out contact everywhere.)
 * - **0 — contact.** The line touches both: whatever the two share lies on it, inside each
 *   sector's FACE there (see {@link contactLength}), and it is an obstruction only if those
 *   faces overlap along a segment. A shared segment pins the separating line to itself, so
 *   the first touching line found answers for all of them.
 * - **no separating direction** — the interiors overlap: an obstruction.
 *
 * On an axis-aligned wall with whole-millimetre positions every candidate is exact in
 * floating point, so a shared closed jamb evaluates to exactly 0 and a zero-length contact
 * to exactly 0. On an oblique wall the jambs agree only to ~1e-13 mm, so the sum and the
 * contact length are read within {@link VERTEX_EPS} — the repository's own rule for when two
 * vertices are the same vertex — rather than as a fresh epsilon.
 */
function sectorsObstruct(a: DoorSwing, b: DoorSwing): boolean {
  const axes: Vec[] = [];
  for (const s of [a, b]) {
    for (const v of [sub(s.farJamb, s.hinge), sub(s.leafEnd, s.hinge)]) axes.push(v, normal(v));
  }
  for (const v of [b.hinge, b.farJamb, b.leafEnd]) axes.push(sub(v, a.hinge));
  for (const v of [a.farJamb, a.leafEnd]) axes.push(sub(b.hinge, v));
  /** The first direction whose separating line touches both sectors (sum within VERTEX_EPS of 0). */
  let touching: { d: Vec; ha: number; hb: number } | null = null;
  for (const v of axes) {
    const u = unit(v);
    if (u.x === 0 && u.y === 0) continue;
    for (const d of [u, mul(u, -1)]) {
      const ha = sectorSupport(a, d);
      const hb = sectorSupport(b, mul(d, -1));
      if (ha + hb < -VERTEX_EPS) return false; // a gap: disjoint
      if (touching === null && ha + hb <= VERTEX_EPS) touching = { d, ha, hb };
    }
  }
  if (touching === null) return true; // no separating line: the interiors overlap
  return contactLength(a, touching.d, touching.ha, b, mul(touching.d, -1), touching.hb) > VERTEX_EPS;
}

/**
 * Length of the overlap of `a`'s face in direction `d` (its points at support level `ha`)
 * with `b`'s face in direction `nd = −d`, measured along the separating line. A sector's face
 * is a vertex, the arc's one farthest point, or a straight edge (when `d` is that edge's
 * outward normal), so the overlap is a segment only when two straight edges lie on the line.
 *
 * The two faces lie on the lines `p · d = ha` and `p · d = −hb`, which are the SAME line only
 * when `ha + hb` is 0 (within {@link VERTEX_EPS}). Faces on two parallel lines with a gap
 * between them share no point however far their projections overlap, so they measure 0 —
 * reading those projections as contact made two leaves opening away from each other, 1.5 m
 * apart, "collide".
 */
function contactLength(a: DoorSwing, d: Vec, ha: number, b: DoorSwing, nd: Vec, hb: number): number {
  if (Math.abs(ha + hb) > VERTEX_EPS) return 0; // not collinear: parallel faces with a gap
  const t = normal(d); // along the separating line
  const face = (s: DoorSwing, dir: Vec, level: number): [number, number] => {
    const pts: Point[] = [s.hinge, s.farJamb, s.leafEnd];
    if (vecInCone(dir, sub(s.farJamb, s.hinge), sub(s.leafEnd, s.hinge))) pts.push(add(s.hinge, mul(dir, s.radius)));
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    for (const p of pts) {
      if (p.x * dir.x + p.y * dir.y < level - VERTEX_EPS) continue;
      const q = p.x * t.x + p.y * t.y;
      if (q < lo) lo = q;
      if (q > hi) hi = q;
    }
    return [lo, hi];
  };
  const [alo, ahi] = face(a, d, ha);
  const [blo, bhi] = face(b, nd, hb);
  return Math.min(ahi, bhi) - Math.max(alo, blo);
}
