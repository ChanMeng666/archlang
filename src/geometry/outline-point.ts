/**
 * The one point a furniture outline is known by: the room that holds it is the piece's room, and the
 * piece's label stands there. It is the SHAPE's point: turning or mirroring the outline by any of the
 * eight symmetries of the square (`algebra/d4.ts`), or listing its corners from another start or in
 * the other direction, carries the point along.
 *
 * `polygonLabelPoint` alone does not do that. Where the centroid is off the outline it samples a
 * lattice and keeps the first of equally deep points, and "first" is page order. A room's label keeps
 * that rule (it is where every drawn label stands); a piece is read here.
 */

import { type Mat2, MATRICES } from "../algebra/d4.js";
import type { Point } from "../ast.js";
import { pointInPolygon, polygonBounds, polygonCentroid, polygonLabelPoint, polygonSignedArea2 } from "./polygon.js";

/** Comparisons are made on whole millionths of a millimetre, so float noise never picks a frame. */
const PER_MM = 1e6;
/** Half rounds away from zero, so a mirrored value rounds to its mirror image; never `-0`. */
const whole = (v: number): number => Math.sign(v) * Math.round(Math.abs(v)) + 0;
export const tidy = (p: Point): Point => ({ x: whole(p.x * PER_MM) / PER_MM, y: whole(p.y * PER_MM) / PER_MM });

/** The reads each vertex costs (card RM9.184): the centroid's test and the extent, before anything else;
 *  one turned list, compared; and one mirror line tried. */
const OUTLINE_RING_READS = 18;
const OUTLINE_LIST_READS = 12;
const OUTLINE_MIRROR_READS = 16;

/** `ring` under `m`, listed clockwise from its first corner by x then y: one list per shape. */
function listed(ring: readonly Point[], [a, b, c, d]: Mat2): Point[] {
  const out = ring.map((p) => ({ x: a * p.x + b * p.y + 0, y: c * p.x + d * p.y + 0 }));
  if (polygonSignedArea2(out) < 0) out.reverse();
  let first = 0;
  for (let i = 1; i < out.length; i++) {
    const p = out[i]!;
    const q = out[first]!;
    if (p.x < q.x || (p.x === q.x && p.y < q.y)) first = i;
  }
  return [...out.slice(first), ...out.slice(0, first)];
}

/** Order of two lists of the same length: the sign of their first difference, `0` when equal. */
function order(a: readonly Point[], b: readonly Point[]): number {
  for (let i = 0; i < a.length; i++) {
    const d = a[i]!.x - b[i]!.x || a[i]!.y - b[i]!.y;
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * Where a mirror-symmetric ring crosses its own mirror line, halfway between the two crossings;
 * `null` for a ring with no mirror. A simple closed curve meets its mirror line exactly twice, at a
 * corner that is its own image or halfway along an edge that is, so the stretch between is floor.
 */
function onMirrorLine(ring: readonly Point[], pay?: (reads: number) => void): Point | null {
  // The four reflections of D4 (`MATRICES` is indexed `4·f + k`).
  for (const m of MATRICES.slice(4)) {
    pay?.(OUTLINE_MIRROR_READS * ring.length);
    if (order(listed(ring, m), ring) !== 0) continue;
    const [a, b, c, d] = m;
    const met: Point[] = [];
    ring.forEach((p, i) => {
      const image = { x: a * p.x + b * p.y, y: c * p.x + d * p.y };
      for (const q of [p, ring[(i + 1) % ring.length]!])
        if (image.x === q.x && image.y === q.y) met.push({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
    });
    if (met.length === 2) return { x: (met[0]!.x + met[1]!.x) / 2, y: (met[0]!.y + met[1]!.y) / 2 };
  }
  return null;
}

/**
 * The point of a simple outline, with no straight-through corner in it (`effectiveVertices`):
 *
 *  1. its centroid, when that is on the outline;
 *  2. else, for a mirror-symmetric outline, the middle of its mirror line's stretch on it: the corner
 *     of an even L, the middle of the base of a U. Neither arm could be preferred by the shape;
 *  3. else `polygonLabelPoint`'s deepest sample, taken in the outline's own frame: of its eight
 *     turned and mirrored lists of corners, the one that sorts first.
 *
 * `pay`, when given, is told the reads each step costs before it is taken, as `polygonLabelPoint`'s is.
 */
export function outlinePoint(poly: readonly Point[], pay?: (reads: number) => void): Point {
  pay?.(OUTLINE_RING_READS * poly.length);
  const centroid = polygonCentroid(poly);
  if (pointInPolygon(centroid.x, centroid.y, poly)) return tidy(centroid);
  const box = polygonBounds(poly);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  pay?.(OUTLINE_LIST_READS * poly.length);
  const centred = poly.map((p) => ({ x: whole((p.x - cx) * PER_MM), y: whole((p.y - cy) * PER_MM) }));
  let own = listed(centred, MATRICES[0]!);
  let frame = MATRICES[0]!;
  for (const m of MATRICES.slice(1)) {
    pay?.(OUTLINE_LIST_READS * poly.length);
    const ring = listed(centred, m);
    if (order(ring, own) < 0) {
      own = ring;
      frame = m;
    }
  }
  const at = onMirrorLine(own, pay) ?? polygonLabelPoint(own, pay);
  // The inverse of a signed permutation is its transpose.
  const [a, b, c, d] = frame;
  return tidy({ x: cx + (a * at.x + c * at.y) / PER_MM, y: cy + (b * at.x + d * at.y) / PER_MM });
}
