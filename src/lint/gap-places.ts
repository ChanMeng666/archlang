/**
 * Which two free ends of an open shell a gap runs between, where nearness alone picks the wrong pair (card RM9.594,
 * `W_EXTERIOR_RING_OPEN`'s `gapsBetween`).
 *
 * An L-shaped attic closed by its notch wall on one side and by a short corner piece on the other has two gaps,
 * each along one outer edge of the room. The corner piece's own two ends stand nearer each other than either stands
 * to the wall it should meet, so the nearest pair was those two, across the floor. A gap is therefore placed first
 * ({@link gapPlaces}), and nearness decides between gaps placed alike:
 *
 *  1. a hole in a wall: each end's wall runs on, straight, to the other end ({@link GAP_IN_LINE});
 *  2. along the outside of a room left open ({@link GAP_ALONG}): the rooms' edges back it for its whole length, but
 *     for each end's own half thickness and {@link WALL_BODY_SLACK_MM}, with rooms on one side of it only (an edge two open rooms share
 *     is inside the building);
 *  3. anything else, which cuts across the floor or a corner ({@link GAP_ACROSS}).
 *
 * Bounded: charged to the caller's step meter before it is read, each end against each edge of the rooms once, and
 * every edge again for a pair of ends that stand beside edges running from one to the other.
 */

import type { Point } from "../ast.js";
import { charge } from "../analyze/ring-charge.js";
import { endsOfWall, type ShellEnd, WALL_BODY_SLACK_MM } from "../analyze/open-shell.js";
import { mergedLength } from "../geometry/rect.js";

/** Float dust on whole-millimetre geometry (mm). */
const EPS = 1e-6;

/** Where a gap stands, the likelier first: see the module header. */
export type GapPlace = 0 | 1 | 2;
export const GAP_IN_LINE = 0;
export const GAP_ALONG = 1;
export const GAP_ACROSS = 2;

/** One edge of a room's outline, run so that the room's floor lies on its left (y up, or its right with y down). */
interface OutlineEdge {
  a: Point;
  b: Point;
}

/** How far off a room's edge a wall's end may stand and still be on it. */
const reachOf = (e: ShellEnd): number => e.wall.thickness / 2 + WALL_BODY_SLACK_MM + EPS;

/** Every ring's edges, all rings run the same way round. */
function edgesOf(rings: readonly (readonly Point[])[]): OutlineEdge[] {
  const out: OutlineEdge[] = [];
  for (const ring of rings) {
    charge(ring.length);
    let twice = 0;
    // From the ring's first point, so a room far from the origin loses no digits.
    const o = ring[0];
    for (let i = 0; i < ring.length; i++) {
      const [p, q] = [ring[i]!, ring[(i + 1) % ring.length]!];
      twice += (p.x - o!.x) * (q.y - o!.y) - (q.x - o!.x) * (p.y - o!.y);
    }
    for (let i = 0; i < ring.length; i++) {
      const [p, q] = [ring[i]!, ring[(i + 1) % ring.length]!];
      if (p.x !== q.x || p.y !== q.y) out.push(twice < 0 ? { a: q, b: p } : { a: p, b: q });
    }
  }
  return out;
}

/** The stretch of the line from `p` to `q` (`len` apart) that `e` runs beside, no more than `reach` off it, and whether
 *  it runs the same way; `null` for none. */
function beside(
  p: Point,
  q: Point,
  len: number,
  { a, b }: OutlineEdge,
  reach: number,
): { span: [number, number]; same: boolean } | null {
  const [ux, uy] = [(q.x - p.x) / len, (q.y - p.y) / len];
  const at = (v: Point) => ({
    t: (v.x - p.x) * ux + (v.y - p.y) * uy,
    off: (v.y - p.y) * ux - (v.x - p.x) * uy,
  });
  const [s, e] = [at(a), at(b)];
  const [from, to] = s.t <= e.t ? [s, e] : [e, s];
  const [lo, hi] = [Math.max(0, from.t), Math.min(len, to.t)];
  if (hi - lo <= EPS) return null;
  const offAt = (t: number): number => from.off + ((to.off - from.off) * (t - from.t)) / (to.t - from.t);
  if (Math.abs(offAt(lo)) > reach || Math.abs(offAt(hi)) > reach) return null;
  return { span: [lo, hi], same: s.t <= e.t };
}

/** Which way each end's wall runs as it reaches the end; `null` for a curve. */
function headingOf({ wall, which }: ShellEnd): Point | null {
  const end = endsOfWall(wall)[which]!;
  if (wall.arcs?.[end.seg]) return null;
  const len = Math.hypot(end.e.x - end.from.x, end.e.y - end.from.y);
  return len > EPS ? { x: (end.e.x - end.from.x) / len, y: (end.e.y - end.from.y) / len } : null;
}

/**
 * Where the gap between two of `ends` stands, by the ends' places in the list. `rings`: the outlines of the rooms
 * left open. Charged as it is asked (see the module header).
 */
export function gapPlaces(
  ends: readonly ShellEnd[],
  rings: readonly (readonly Point[])[],
): (a: number, b: number) => GapPlace {
  const edges = edgesOf(rings);
  const headings = ends.map(headingOf);
  // The edges each end stands on: a gap along the rooms leaves both of its ends beside one of them.
  charge(ends.length * edges.length);
  const under = ends.map((e) => {
    const reach = reachOf(e);
    return edges.filter(({ a, b }) => {
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const t = ((e.at.x - a.x) * (b.x - a.x) + (e.at.y - a.y) * (b.y - a.y)) / len;
      const off = Math.abs((e.at.y - a.y) * (b.x - a.x) - (e.at.x - a.x) * (b.y - a.y)) / len;
      return off <= reach && t >= -reach && t <= len + reach;
    });
  });
  /** Does the wall of end `k`, carried straight on, reach `to` within its own body? */
  const runsTo = (k: number, to: Point): boolean => {
    const [d, from] = [headings[k], ends[k]!.at];
    if (!d) return false;
    const [x, y] = [to.x - from.x, to.y - from.y];
    return x * d.x + y * d.y > EPS && Math.abs(x * d.y - y * d.x) <= ends[k]!.wall.thickness / 2 + EPS;
  };
  return (i, j) => {
    const [p, q] = [ends[i]!, ends[j]!];
    const len = Math.hypot(q.at.x - p.at.x, q.at.y - p.at.y);
    if (len <= EPS) return GAP_ACROSS;
    if (runsTo(i, q.at) && runsTo(j, p.at)) return GAP_IN_LINE;
    const slack = reachOf(p) + reachOf(q);
    const reach = Math.max(reachOf(p), reachOf(q));
    const on = (k: number): boolean => {
      charge(under[k]!.length);
      return under[k]!.some((e) => beside(p.at, q.at, len, e, reach) !== null);
    };
    if (!on(i) || !on(j)) return GAP_ACROSS;
    charge(edges.length);
    const same: Array<[number, number]> = [];
    const other: Array<[number, number]> = [];
    for (const e of edges) {
      const run = beside(p.at, q.at, len, e, reach);
      if (run) (run.same ? same : other).push(run.span);
    }
    const [one, two] = [mergedLength(same), mergedLength(other)];
    const backed = Math.max(one, two) >= len - slack && Math.min(one, two) <= Math.min(slack, len / 2);
    return backed ? GAP_ALONG : GAP_ACROSS;
  };
}
