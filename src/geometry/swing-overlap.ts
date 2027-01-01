/**
 * Door swings against rectangles, for lint, furnishing and repair.
 * Leaf pairs are also used by compiler fixes, so they live in swing-pair.
 */
import { determinant } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import { add, type DoorSwing, length, mul, normal, type RectXYWH, sub, unit, type Vec } from "../geometry.js";
import { VERTEX_EPS } from "./polygon.js";
import { vecInCone } from "./swing-pair.js";
export { isDoubleDoorPair, swingsCollide, swingsCollideAsIndependent, inflateSwing } from "./swing-pair.js";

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

/** Is point `p` within the 90° wedge of swing `s` (between the two bounding radii), or on one of
 *  them? On means within {@link VERTEX_EPS} of its line, so a graze reads the same wherever the plan stands. */
function pointInWedge(p: Point, s: DoorSwing): boolean {
  const v = sub(p, s.hinge);
  const shut = sub(s.farJamb, s.hinge);
  const open = sub(s.leafEnd, s.hinge);
  const side = Math.sign(determinant(shut, open));
  return (
    side * determinant(shut, v) >= -VERTEX_EPS * length(shut) &&
    side * determinant(v, open) >= -VERTEX_EPS * length(open)
  );
}

/**
 * A positive clearance is the minimum gap to the swept sector. At the
 * boundary the gap suffices, within the usual vertex tolerance. At zero a
 * piece exactly a leaf's radius from the hinge is clear, by the same tolerance.
 * A piece that lies along the leaf obstructs it, and so does any piece that
 * shares area with the swing, however the leaf is turned.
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
  const e = VERTEX_EPS;
  const R = s.radius + clearance;
  if (pointInRect(s.hinge, r, clearance + e)) return true;
  // Nearest point of the rect to the hinge — if it is at the radius or beyond, no overlap.
  const nx = Math.max(r.x, Math.min(s.hinge.x, r.x + r.w));
  const ny = Math.max(r.y, Math.min(s.hinge.y, r.y + r.h));
  if (Math.hypot(nx - s.hinge.x, ny - s.hinge.y) >= R - e) return false;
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
    if (Math.hypot(c.x - s.hinge.x, c.y - s.hinge.y) <= R + e && pointInWedge(c, s)) return true;
  }
  // Wedge interior points (leaf tip, mid-swing) landing inside the rect.
  const mid = add(s.hinge, mul(unit(add(sub(s.leafEnd, s.hinge), sub(s.farJamb, s.hinge))), s.radius));
  for (const p of [s.leafEnd, mid]) {
    if (pointInRect(p, r, clearance + e)) return true;
  }
  // A slanted leaf can cross the piece with none of those points inside it: ask for shared area, so that a
  // piece the leaf only touches is still clear (RM9.503).
  return r.w > 2 * e && r.h > 2 * e && swingGap(s, { x: r.x + e, y: r.y + e, w: r.w - 2 * e, h: r.h - 2 * e }) === 0;
}
