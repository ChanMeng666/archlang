/**
 * Do two rings' interiors share a region of positive area? An oracle for `polygonsOverlap`
 * (`src/geometry/polygon.ts`) that shares none of its cases (backlog SR.26): it asks points, not
 * edges, and it decides by area, not by a tolerance.
 *
 * The edges of both rings cut the plane into faces, and a face lies wholly inside or outside each
 * ring. Every x where a face can begin or end is an end of an edge or a point where two edges
 * meet; between two such x no edge ends or meets another, so each edge crossing the vertical line
 * at the middle x keeps its place in the order, and the gap between two consecutive crossings
 * there lies in one face. Every face of positive area spans some such middle x, so testing the
 * middle of every gap tests every face. Each point is tested by its own even-odd ray cast, so the
 * answer reads a non-simple ring as that rule fills it.
 *
 * The points are computed in floating point. On a lattice of binary64-exact coordinates (every
 * use here) a gap's middle is far from every edge, so rounding cannot move it across one.
 */

import type { Point } from "../../src/ast.js";

/** Even-odd: does a horizontal ray from `p` cross the ring an odd number of times? */
function insideEvenOdd(p: Point, ring: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < a.x + ((p.y - a.y) * (b.x - a.x)) / (b.y - a.y)) inside = !inside;
  }
  return inside;
}

const edgesOf = (ring: readonly Point[]): Array<readonly [Point, Point]> =>
  ring.map((p, i) => [p, ring[(i + 1) % ring.length]!] as const);

/** The x of the point where segments p–q and r–s meet, when they meet at one point. */
function meetX(p: Point, q: Point, r: Point, s: Point): number | undefined {
  const d = (q.x - p.x) * (s.y - r.y) - (q.y - p.y) * (s.x - r.x);
  if (d === 0) return undefined;
  const t = ((r.x - p.x) * (s.y - r.y) - (r.y - p.y) * (s.x - r.x)) / d;
  const u = ((r.x - p.x) * (q.y - p.y) - (r.y - p.y) * (q.x - p.x)) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? p.x + t * (q.x - p.x) : undefined;
}

/** Does some point lie strictly inside both rings? */
export function interiorsMeet(a: readonly Point[], b: readonly Point[]): boolean {
  const edges = [...edgesOf(a), ...edgesOf(b)];
  const xs: number[] = edges.map(([p]) => p.x);
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const x = meetX(edges[i]![0], edges[i]![1], edges[j]![0], edges[j]![1]);
      if (x !== undefined) xs.push(x);
    }
  }
  const sorted = [...new Set(xs)].sort((m, n) => m - n);
  for (let k = 0; k + 1 < sorted.length; k++) {
    const x = (sorted[k]! + sorted[k + 1]!) / 2;
    const ys = edges
      .filter(([p, q]) => Math.min(p.x, q.x) < x && Math.max(p.x, q.x) > x)
      .map(([p, q]) => p.y + ((x - p.x) * (q.y - p.y)) / (q.x - p.x))
      .sort((m, n) => m - n);
    for (let i = 0; i + 1 < ys.length; i++) {
      if (!(ys[i + 1]! > ys[i]!)) continue;
      const p = { x, y: (ys[i]! + ys[i + 1]!) / 2 };
      if (insideEvenOdd(p, a) && insideEvenOdd(p, b)) return true;
    }
  }
  return false;
}
