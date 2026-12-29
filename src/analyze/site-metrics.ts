/**
 * **Site metrics**: the facts a lot and the buildings on it give, read from their real shapes
 * (RM-D5, RM1.2b item 3, RM9.9; the fact module the drawing-set indicators are to share).
 *
 * Three readings, each a closed form on the lot ring and the joined exterior outline
 * (`exteriorBuildings`, `./exterior-tree.ts`: the outer wall faces, courts taken out), never a bounding
 * box, a centroid or a tessellation:
 *
 * - **Lot edges by side** ({@link classifyLot}): each edge of the lot ring by the way its outward
 *   normal faces against the street direction: `front` within 45° of it, `rear` within 45° of the
 *   opposite way, `side` otherwise. An edge whose normal is exactly 45° off has no side (`null`).
 *   The street direction is a page axis, so the test is two exact products and a comparison.
 * - **Distance** ({@link edgeToLoops}): the least distance between one lot edge and a storey's
 *   outline, line or arc: zero when they meet, else the least over the critical pairs (an end of
 *   one against the other, and for an arc the point its radius meets the edge's perpendicular).
 * - **Covered ground** ({@link unionArea}): the area of the union of the storeys' footprints, by
 *   Green's theorem over the union's boundary: every outline edge is cut where another storey's
 *   outline meets it, and a piece is kept when it lies in no other storey (a piece two storeys share
 *   is kept once when they have it the same way round, and dropped when they stand on its two
 *   sides). A storey that projects past the one below is counted where it projects, and only there.
 *
 * **Bounded.** The module is pure and holds no state. Its callers charge its work before it runs:
 * {@link unionArea} takes a `charge` it calls with each pass's count (edge pairs, then pieces ×
 * edges) before the pass, and stops with `"too-much-work"` past {@link MAX_SITE_METRIC_TESTS};
 * {@link edgeToLoops} is one pass over the outline's edges.
 *
 * Nothing here names a jurisdiction, a zone or a limit, and nothing judges: a caller compares a
 * reading with a number its author wrote.
 */

import type { Point } from "../ast.js";
import { gridCross, measurementTick } from "../measurement-grid.js";
import { arcContainsRay, arcParamAt, arcPointAt, arcTangentAt, distPointToArc } from "../geometry/arc.js";
import { type Edge, type EdgeLoop, edgeEnd, edgeStart, loopArea, loopsContain, ON_LINE_MM } from "../geometry/band.js";
import { circleCircle, lineCircleParams, lineLineParams, subArc } from "../geometry/intersect.js";
import { distPointToSegment, polygonSignedArea2 } from "../geometry/polygon.js";

/** The side of a lot an edge is on, read against the street. */
export type LotSide = "front" | "side" | "rear";

/**
 * How near 45° a lot edge's normal may stand to the street's real direction and still have no
 * side: `||f| − l| ≤ tolerance × (|f| + l)`, about a millionth of a radian (0.00006°).
 */
export const LOT_SIDE_TOLERANCE = 1e-6;

/** Every {@link LotSide}, in the order a `keep site setback` writes them. */
export const LOT_SIDES: readonly LotSide[] = ["front", "side", "rear"];

/** One edge of the lot ring. */
export interface LotEdge {
  /** Its index in the ring (edge `i` runs from vertex `i` to vertex `i + 1`). */
  index: number;
  a: Point;
  b: Point;
  /** Its side, or `null` when its outward normal is exactly 45° off the street direction. */
  side: LotSide | null;
}

/**
 * The lot ring's edges by side. `street` is the page direction the street lies in (a unit axis
 * vector: `(0, -1)` is the top of the page). The outward normal of an edge is its direction turned
 * a quarter away from the ring's inside, by the sign of the ring's own shoelace. Zero-length edges
 * are left out. `street` need not be a page axis: with a real bearing it is a float direction, and
 * `tolerance` ({@link LOT_SIDE_TOLERANCE} there, 0 for an axis) leaves an edge whose normal is that
 * close to 45° off on no side, so float dust never picks one.
 */
export function classifyLot(ring: readonly Point[], street: Point, tolerance = 0): LotEdge[] {
  const turn = polygonSignedArea2(ring) >= 0 ? 1 : -1;
  const out: LotEdge[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (dx === 0 && dy === 0) continue;
    const nx = turn * dy;
    const ny = -turn * dx;
    // Toward the street, and across it.
    const f = nx * street.x + ny * street.y;
    const l = Math.abs(nx * street.y - ny * street.x);
    // On the 45° line, or within `tolerance` of it, the edge is on no side.
    const side: LotSide | null =
      Math.abs(Math.abs(f) - l) <= tolerance * (Math.abs(f) + l) ? null : f > l ? "front" : -f > l ? "rear" : "side";
    out.push({ index: i, a, b, side });
  }
  return out;
}

/** The lot's area in mm², the ring's exact shoelace. */
export const lotArea = (ring: readonly Point[]): number => Math.abs(polygonSignedArea2(ring)) / 2;

/** The edges of some outlines, the count the passes here are charged by. */
export const edgeCount = (loops: readonly EdgeLoop[]): number => loops.reduce((n, l) => n + l.length, 0);

/** Alongside the ordinary area for display, a keep compares twice the area
 * in square ticks. Use one origin for all pieces, including holes and cuts
 * between storeys. Circular segments still need the floating-point integral. */
export class SiteArea {
  private origin?: Point;
  twice = 0n;
  curved = false;

  line(a: Point, b: Point): void {
    this.origin ??= a;
    this.twice += gridCross(this.origin, a, b);
  }
}

/** The area inside some outlines in mm²: outer faces add, courts take away
 * (loopArea's signs). The caller prepays the additional pass for a keep. */
export function outlineArea(loops: readonly EdgeLoop[], grid?: SiteArea): number {
  if (grid) {
    for (const loop of loops)
      for (const edge of loop) {
        if (edge.t === "line") grid.line(edge.a, edge.b);
        else grid.curved = true;
      }
  }
  return loops.reduce((s, l) => s + loopArea(l), 0);
}

/** Axis-normal projections have an integer distance on the decision grid.
 * A diagonal to an endpoint or a sloping edge still uses Euclidean distance. */
function setbackDistance(p: Point, a: Point, b: Point, raw: number): number {
  const ax = measurementTick(a.x),
    ay = measurementTick(a.y);
  const bx = measurementTick(b.x),
    by = measurementTick(b.y);
  if (ax === bx || ay === by) {
    const x = measurementTick(p.x),
      y = measurementTick(p.y);
    const dx = Math.max(0, Math.min(ax, bx) - x, x - Math.max(ax, bx));
    const dy = Math.max(0, Math.min(ay, by) - y, y - Math.max(ay, by));
    if (!dx || !dy) return (dx + dy) / 1e6;
  }
  return raw;
}

const within01 = (t: number): boolean => t >= 0 && t <= 1;

/** The least distance between the segment `a`-`b` and one outline edge (0 when they meet). */
function segmentToEdge(a: Point, b: Point, e: Edge, distance: typeof distPointToSegment): number {
  const d = { x: b.x - a.x, y: b.y - a.y };
  if (e.t === "line") {
    const hit = lineLineParams(a, d, e.a, { x: e.b.x - e.a.x, y: e.b.y - e.a.y });
    if (hit && within01(hit.s) && within01(hit.u)) return 0;
    return Math.min(distance(a, e.a, e.b), distance(b, e.a, e.b), distance(e.a, a, b), distance(e.b, a, b));
  }
  const arc = e.arc;
  for (const s of lineCircleParams(a, d, arc.center, arc.r)) {
    if (within01(s) && arcContainsRay(arc, { x: a.x + s * d.x, y: a.y + s * d.y })) return 0;
  }
  let best = Math.min(
    distPointToArc(a, arc),
    distPointToArc(b, arc),
    distPointToSegment(arc.a, a, b),
    distPointToSegment(arc.b, a, b),
  );
  // The point of the circle nearest the edge's line is on the radius square to it.
  const len2 = d.x * d.x + d.y * d.y;
  const t = ((arc.center.x - a.x) * d.x + (arc.center.y - a.y) * d.y) / len2;
  if (within01(t)) {
    const foot = { x: a.x + t * d.x, y: a.y + t * d.y };
    const off = Math.hypot(foot.x - arc.center.x, foot.y - arc.center.y);
    if (off > 0 && arcContainsRay(arc, foot)) best = Math.min(best, Math.abs(off - arc.r));
  }
  return best;
}

/** The least distance in mm for display (Infinity for no edges). A setback
 * also accumulates the decision distance over the same prepaid pairs.
 * Preserve the raw projection for messages, even below a coordinate tick. */
export function edgeToLoops(a: Point, b: Point, loops: readonly EdgeLoop[], grid?: { mm: number }): number {
  const distance = (p: Point, u: Point, v: Point): number => {
    const raw = distPointToSegment(p, u, v);
    if (grid) grid.mm = Math.min(grid.mm, setbackDistance(p, u, v, raw));
    return raw;
  };
  let best = Infinity;
  for (const l of loops)
    for (const e of l) {
      const raw = segmentToEdge(a, b, e, distance);
      // Intersections and arcs do not visit the line projection callback.
      if (grid && (raw === 0 || e.t === "arc")) grid.mm = Math.min(grid.mm, raw);
      best = Math.min(best, raw);
    }
  return best;
}

// ---- the union of the storeys' footprints ----------------------------------------------------

/** The most tests (edge pairs, then pieces × edges) one union may cost. */
export const MAX_SITE_METRIC_TESTS = 4_000_000;

const pointAt = (e: Edge, t: number): Point =>
  e.t === "line" ? { x: e.a.x + t * (e.b.x - e.a.x), y: e.a.y + t * (e.b.y - e.a.y) } : arcPointAt(e.arc, t);

const distToEdge = (p: Point, e: Edge): number =>
  e.t === "line" ? distPointToSegment(p, e.a, e.b) : distPointToArc(p, e.arc);

/** Where `p` (a point on `e`, or within the snap of it) stands along `e`, 0 to 1. */
function paramOn(e: Edge, p: Point): number {
  if (e.t === "arc") return arcParamAt(e.arc, p);
  const dx = e.b.x - e.a.x;
  const dy = e.b.y - e.a.y;
  return ((p.x - e.a.x) * dx + (p.y - e.a.y) * dy) / (dx * dx + dy * dy);
}

/** The direction of travel along `e` at `p`. */
const tangentAt = (e: Edge, p: Point): Point =>
  e.t === "line" ? { x: e.b.x - e.a.x, y: e.b.y - e.a.y } : arcTangentAt(e.arc, p);

/** The parameters on `e` where `o` crosses it, or where an end of `o` stands on it. */
function cuts(e: Edge, o: Edge, out: number[]): void {
  for (const p of [edgeStart(o), edgeEnd(o)]) if (distToEdge(p, e) <= ON_LINE_MM) out.push(paramOn(e, p));
  if (e.t === "line" && o.t === "line") {
    const hit = lineLineParams(e.a, { x: e.b.x - e.a.x, y: e.b.y - e.a.y }, o.a, {
      x: o.b.x - o.a.x,
      y: o.b.y - o.a.y,
    });
    if (hit && within01(hit.s) && within01(hit.u)) out.push(hit.s);
    return;
  }
  if (e.t === "arc" && o.t === "arc") {
    for (const p of circleCircle(e.arc.center, e.arc.r, o.arc.center, o.arc.r))
      if (arcContainsRay(e.arc, p) && arcContainsRay(o.arc, p)) out.push(arcParamAt(e.arc, p));
    return;
  }
  const line = e.t === "line" ? e : (o as Extract<Edge, { t: "line" }>);
  const arc = e.t === "arc" ? e.arc : (o as Extract<Edge, { t: "arc" }>).arc;
  const d = { x: line.b.x - line.a.x, y: line.b.y - line.a.y };
  for (const s of lineCircleParams(line.a, d, arc.center, arc.r)) {
    if (!within01(s)) continue;
    const p = { x: line.a.x + s * d.x, y: line.a.y + s * d.y };
    if (arcContainsRay(arc, p)) out.push(e.t === "line" ? s : arcParamAt(arc, p));
  }
}

/** Green's integral of the piece of `e` between `t0` and `t1`: its share of a region's area. */
function pieceArea(e: Edge, t0: number, t1: number, grid?: SiteArea): number {
  if (e.t === "line") {
    const p = pointAt(e, t0);
    const q = pointAt(e, t1);
    grid?.line(p, q);
    return (p.x * q.y - q.x * p.y) / 2;
  }
  if (grid) grid.curved = true;
  const a = subArc(e.arc, t0, t1);
  return (a.a.x * a.b.y - a.b.x * a.a.y) / 2 + (a.r * a.r * (a.sweep - Math.sin(a.sweep))) / 2;
}

/**
 * Whether any part of the outlines' boundary lies outside the lot ring. Every outline edge is cut
 * where a lot edge meets it, and each piece is read at its middle, so a notch of the lot narrower
 * than a wall face is seen though both of the face's ends stand inside. A point on the lot line is
 * inside. `charge` is called with each pass's count before it runs (edges × lot edges, then pieces
 * × lot edges); `"too-much-work"` past `cap`.
 */
export function outsideLot(
  ring: readonly Point[],
  loops: readonly EdgeLoop[],
  charge: (n: number) => void,
  cap = MAX_SITE_METRIC_TESTS,
): boolean | "too-much-work" {
  const lot: EdgeLoop = ring.map((p, i) => ({ t: "line", a: p, b: ring[(i + 1) % ring.length]! }));
  const out = (p: Point): boolean => !loopsContain([lot], p) && lot.every((e) => distToEdge(p, e) > ON_LINE_MM);
  const edges = edgeCount(loops);
  if (edges * lot.length > cap) return "too-much-work";
  charge(edges * lot.length);
  const mids: Point[] = [];
  for (const l of loops)
    for (const e of l) {
      const ts = [0, 1];
      for (const o of lot) cuts(e, o, ts);
      ts.sort((x, y) => x - y);
      let t0 = 0;
      for (const t of ts) {
        const t1 = Math.min(1, Math.max(0, t));
        if (t1 > t0) mids.push(pointAt(e, (t0 + t1) / 2));
        t0 = Math.max(t0, t1);
      }
    }
  // Each middle against the ring twice: the winding, then the distance to the lot line.
  if (2 * mids.length * lot.length > cap) return "too-much-work";
  charge(2 * mids.length * lot.length);
  return mids.some(out);
}

/**
 * The area in mm² of the union of some regions, each a set of outlines under the nonzero rule
 * (see the module header). `charge` is called with each pass's count before the pass runs; the
 * result is `"too-much-work"` when a pass would cross `cap` ({@link MAX_SITE_METRIC_TESTS} unless given). One region is
 * its own area. Only a keep requests a second reading on the decision grid.
 */
export function unionArea(
  regions: readonly (readonly EdgeLoop[])[],
  charge: (n: number) => void,
  cap = MAX_SITE_METRIC_TESTS,
  grid?: SiteArea,
): number | "too-much-work" {
  if (regions.length === 0) return 0;
  if (regions.length === 1) {
    if (grid) charge(edgeCount(regions[0]!));
    return outlineArea(regions[0]!, grid);
  }
  const flat: { e: Edge; region: number }[] = [];
  regions.forEach((loops, region) => {
    for (const l of loops) for (const e of l) flat.push({ e, region });
  });
  const pairs = flat.length * flat.length;
  if (pairs > cap) return "too-much-work";
  charge(pairs);
  const pieces: { e: Edge; region: number; t0: number; t1: number }[] = [];
  for (const x of flat) {
    const ts = [0, 1];
    for (const y of flat) if (y.region !== x.region) cuts(x.e, y.e, ts);
    ts.sort((a, b) => a - b);
    let t0 = 0;
    for (const t of ts) {
      const t1 = Math.min(1, Math.max(0, t));
      if (t1 > t0) pieces.push({ e: x.e, region: x.region, t0, t1 });
      t0 = Math.max(t0, t1);
    }
  }
  const tests = pieces.length * flat.length;
  if (tests > cap) return "too-much-work";
  charge(tests);
  let area = 0;
  for (const p of pieces) {
    const mid = pointAt(p.e, (p.t0 + p.t1) / 2);
    // A piece shorter than the snap is no boundary of anything.
    if (
      Math.hypot(pointAt(p.e, p.t1).x - pointAt(p.e, p.t0).x, pointAt(p.e, p.t1).y - pointAt(p.e, p.t0).y) <=
        ON_LINE_MM &&
      p.e.t === "line"
    )
      continue;
    const tan = tangentAt(p.e, mid);
    let keep = true;
    for (let j = 0; j < regions.length && keep; j++) {
      if (j === p.region) continue;
      // On region j's own boundary: shared the same way round, the lower region keeps it; the
      // other way round, the two regions stand on its two sides and it bounds nothing.
      let shared: Edge | undefined;
      for (const l of regions[j]!) {
        shared = l.find((o) => distToEdge(mid, o) <= ON_LINE_MM);
        if (shared) break;
      }
      if (shared) {
        const other = tangentAt(shared, mid);
        keep = tan.x * other.x + tan.y * other.y > 0 && p.region < j;
      } else if (loopsContain(regions[j]!, mid)) keep = false;
    }
    if (keep) area += pieceArea(p.e, p.t0, p.t1, grid);
  }
  return area;
}
