/** A roof surface as a height function for roof windows and clear-height measurements. */
import type { Point } from "../ast.js";
import type { RRoofSurface } from "../ir.js";

/** A plane over plan: `z = z0 + gx · (x − o.x) + gy · (y − o.y)`. */
interface Plane {
  o: Point;
  z0: number;
  gx: number;
  gy: number;
}

/**
 * The plane through a face's ring and heights: its first vertex, the vertex farthest from that one, and
 * the vertex farthest from the line through the two. Two passes, so a long `edges` face stays linear.
 */
export function planeOf(s: RRoofSurface): Plane | undefined {
  const p = s.ring[0]!;
  const farthest = (d: (q: Point) => number): number => s.ring.reduce((b, q, i) => (d(q) > d(s.ring[b]!) ? i : b), 0);
  const j = farthest((q) => Math.hypot(q.x - p.x, q.y - p.y));
  const ux = s.ring[j]!.x - p.x;
  const uy = s.ring[j]!.y - p.y;
  const k = farthest((q) => Math.abs(ux * (q.y - p.y) - uy * (q.x - p.x)));
  const vx = s.ring[k]!.x - p.x;
  const vy = s.ring[k]!.y - p.y;
  const det = ux * vy - uy * vx;
  if (det === 0) return undefined;
  const [zp, zq, zt] = [s.z[0]!, s.z[j]!, s.z[k]!];
  return {
    o: p,
    z0: zp,
    gx: ((zq - zp) * vy - (zt - zp) * uy) / det,
    gy: ((zt - zp) * ux - (zq - zp) * vx) / det,
  };
}

export const zAt = (pl: Plane, p: Point): number => pl.z0 + pl.gx * (p.x - pl.o.x) + pl.gy * (p.y - pl.o.y);

/** Whether the rectangular ceiling and storey-strip readers can use these four corners. */
export function axisRectangle(r: readonly Point[]): boolean {
  return r.length === 4 && r.every((p, i) => p.x === r[(i + 1) % 4]!.x || p.y === r[(i + 1) % 4]!.y);
}
