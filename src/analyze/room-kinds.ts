/**
 * What a room is used for and which rooms touch, for `lint()` and `describe()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import { distanceBetween, midpointOf } from "../algebra/coordinates.js";
import type { Point, UseKind } from "../ast.js";
import { overlap1d } from "../geometry/rect.js";
import { ARC_STEP_DEG, type Arc } from "../geometry/arc.js";
import { type EdgeLoop, edgeStart } from "../geometry/band.js";
import { collinearOverlapLength, VERTEX_EPS } from "../geometry/polygon.js";
import { namesOpenAir, type OpenAirContext } from "../vocabulary-match.js";
import { floorEdges, type RoomBox } from "./rooms.js";
import { nameOrId } from "../element-name.js";

export type RoomName = { label?: string; id: string; uses?: UseKind[] };

/** As `roomUses` reads: an authored `uses` wins, else its label, else its id. */
export const openAir = (room: RoomName, context?: OpenAirContext): boolean =>
  !(room.uses && room.uses.length > 0) && namesOpenAir(nameOrId(room), context);

/** Does the room read as open to the sky (a terrace, a yard)? */
export const isOpenAir = (room: RoomName): boolean => openAir(room);

/** Two arcs share a run where the circles stay within the partition tolerance all the
 * way round: the centre offset and the radius difference spend it together. A tangent
 * point is no exception on such circles, and no run by itself on any others. At the
 * limit, internal tangency has nothing to spare and does not count. Where `b` is traced
 * by facets, they reach `sag` inside it. */
function shareArc(a: Arc, b: Arc, tol: number, rounding: number, sag = 0): boolean {
  const offset = distanceBetween(a.center, b.center);
  const gap = Math.abs(a.r - b.r);
  const spent = Math.max(b.r - a.r, a.r - b.r + sag) + (offset <= rounding ? 0 : offset);
  if (spent > tol || offset >= a.r + b.r - rounding) return false;
  if (offset > rounding && Math.abs(offset - gap) <= rounding && spent >= tol - rounding) return false;
  // A full circle has no endpoint, so any sweep runs along it.
  const turn = 2 * Math.PI;
  if (Math.max(Math.abs(a.sweep), Math.abs(b.sweep)) >= turn) return true;
  // Compare sweep midpoints around the seam. Allow for both centre solves and
  // the precision of the original coordinates when two endpoints coincide.
  const distance = Math.abs((a.start + a.sweep / 2 - (b.start + b.sweep / 2)) % turn);
  const reach = (Math.abs(a.sweep) + Math.abs(b.sweep)) / 2;
  // Bound the angle at a common endpoint using the centre offset as a chord.
  const rMin = Math.min(a.r, b.r);
  const angle = 2 * Math.asin(Math.min(1, offset / (2 * rMin)));
  return reach - Math.min(distance, turn - distance) > angle + 16 * Number.EPSILON + rounding / rMin;
}

/** The chord and the sagitta of one tessellation step, for a radius of 1. */
const STEP_CHORD = 2 * Math.sin((ARC_STEP_DEG * Math.PI) / 360);
const STEP_SAG = 1 - Math.cos((ARC_STEP_DEG * Math.PI) / 360);

/** Edges either side of a trace's middle vertex, where its run goes on past it. Counts. */
const TRACE_SPANS = [1, 4, 16];

/** Vertices written in whole millimetres can bend a straight run by this much (mm). */
const ROUNDED_BEND = Math.SQRT2;

/** A run ends at a corner sharper than this: the cosine of 30°. */
const CORNER_COS = Math.cos(Math.PI / 6);

/**
 * Edge-pair reads {@link roomsAdjacent} spends following `lines` straight edges of one ring along
 * `arcs` curved edges of the other, at most. Each span's circle is worked out once (four reads) and
 * its vertices walked once. Each arc then asks every span (two reads), finds the runs (four) and
 * walks each from both middles (two each).
 */
export function traceReads(lines: number, arcs: number): number {
  if (lines === 0 || arcs === 0) return 0;
  const spans = TRACE_SPANS.filter((k) => 2 * k < lines + arcs);
  const once = spans.reduce((reads, k) => reads + 4 + 2 * k, 2);
  return lines * (once + arcs * (2 * spans.length + 8));
}

/** What a walk over a trace's vertices finds. */
interface Walk {
  /** How far the vertices stray from the circle. */
  off: number;
  /** How far inside the circle the longest edge reaches. */
  sag: number;
}

/** A span of edges, from vertex `i` to `i + 2k`, read as an arc. */
interface Span {
  arc: Arc;
  /** Its middle vertex. */
  mid: Point;
  i: number;
  k: number;
  /** Could whole-millimetre vertices have bent a straight run this far? */
  faint: boolean;
  /** Kept from the first arc that needs it. Null where the edges do not keep to the circle. */
  walk?: Walk | null;
}

/** A ring's edges with what every arc asks of them. */
interface Facets {
  edges: EdgeLoop;
  /** Each straight edge's length, and infinity for an arc. */
  lengths: number[];
  /** Does the ring turn a corner where edge `n` starts? */
  corners: boolean[];
  spans: Span[];
}

const vertexAt = (edges: EdgeLoop, n: number): Point => edgeStart(edges[n % edges.length]!);

/** The arc about `center` from `a` to `b` by way of `mid`, turning as `cross` does. */
function arcThrough(center: Point, a: Point, mid: Point, b: Point, cross: number): Arc {
  const r = distanceBetween(center, a);
  const half = (p: Point, q: Point): number => Math.asin(Math.min(1, distanceBetween(p, q) / (2 * r)));
  const sweep = Math.sign(cross) * 2 * (half(a, mid) + half(mid, b));
  return { center, r, a, b, start: Math.atan2(a.y - center.y, a.x - center.x), sweep };
}

/** The circle through a span's first, middle and last vertex. A straight run has none. */
function spanAt(edges: EdgeLoop, i: number, k: number): Span | undefined {
  const a = vertexAt(edges, i);
  const mid = vertexAt(edges, i + k);
  const b = vertexAt(edges, i + 2 * k);
  const [mx, my, bx, by] = [mid.x - a.x, mid.y - a.y, b.x - a.x, b.y - a.y];
  const [m2, b2] = [mx * mx + my * my, bx * bx + by * by];
  const cross = mx * by - my * bx;
  // How far the middle vertex leaves the chord.
  const bend = Math.abs(cross) / Math.sqrt(b2);
  if (!(bend > VERTEX_EPS)) return undefined;
  const center = { x: a.x + (by * m2 - my * b2) / (2 * cross), y: a.y + (mx * b2 - bx * m2) / (2 * cross) };
  return { arc: arcThrough(center, a, mid, b, cross), mid, i, k, faint: bend <= ROUNDED_BEND };
}

/** Walk `count` edges from vertex `i`. Each must be a tessellation step or less, and
 * each vertex must keep to the circle as closely as facets and rounding allow. */
function walkTrace(f: Facets, { center, r }: Arc, i: number, count: number): Walk | null {
  const slack = Math.max(r * STEP_SAG, ROUNDED_BEND) + VERTEX_EPS;
  let longest = 0;
  let off = 0;
  for (let n = i; n < i + count; n++) {
    longest = Math.max(longest, f.lengths[n % f.lengths.length]!);
    off = Math.max(off, Math.abs(distanceBetween(vertexAt(f.edges, n), center) - r));
    if (longest > r * STEP_CHORD + slack || off > slack) return null;
  }
  return { off, sag: longest ** 2 / (8 * r) };
}

/** Does a span share a run with the arc? A faint bend counts only with its vertices on the rim itself. */
function spanFollows(arc: Arc, f: Facets, span: Span, tol: number, rounding: number): boolean {
  if (span.walk === null) return false;
  const { center, r, a, b } = span.arc;
  // Most spans are nowhere near the arc.
  const gap = Math.abs(r - arc.r);
  if (gap > tol || gap + distanceBetween(center, arc.center) > tol + rounding) return false;
  const onRim = (p: Point): boolean => Math.abs(distanceBetween(p, arc.center) - arc.r) <= VERTEX_EPS;
  if (span.faint && !(onRim(a) && onRim(span.mid) && onRim(b))) return false;
  if (span.walk === undefined) span.walk = walkTrace(f, span.arc, span.i, 2 * span.k);
  return span.walk !== null && shareArc(arc, span.arc, tol - span.walk.off, rounding, span.walk.sag);
}

/** Does a whole run of `count` edges from vertex `i` share a run with the arc? Rounding moves the circle
 * through three vertices of a short run a long way, and no longer span settles it. So take the circle
 * nearest the arc's own among those its first and last vertex allow, with the middle one (vertex `m` of
 * the run) moved by no more than rounding can. */
function runFollows(arc: Arc, f: Facets, i: number, count: number, m: number, tol: number, rounding: number): boolean {
  const a = vertexAt(f.edges, i);
  const mid = vertexAt(f.edges, i + m);
  const b = vertexAt(f.edges, i + count);
  const h = distanceBetween(a, b) / 2;
  const cross = (mid.x - a.x) * (b.y - a.y) - (mid.y - a.y) * (b.x - a.x);
  const bend = Math.abs(cross) / (2 * h);
  if (!(bend > ROUNDED_BEND)) return false;
  // Measure from the chord's midpoint, along it and towards the circle's centre.
  const c = midpointOf(a, b);
  const [ux, uy] = [(b.x - a.x) / (2 * h), (b.y - a.y) / (2 * h)];
  const [nx, ny] = cross > 0 ? [-uy, ux] : [uy, -ux];
  const along = (mid.x - c.x) * ux + (mid.y - c.y) * uy;
  const centreFor = (rise: number): number => (h * h - along * along - rise * rise) / (2 * rise);
  const wanted = (arc.center.x - c.x) * nx + (arc.center.y - c.y) * ny;
  const t = Math.min(Math.max(wanted, centreFor(bend + ROUNDED_BEND)), centreFor(bend - ROUNDED_BEND));
  const fit = arcThrough({ x: c.x + nx * t, y: c.y + ny * t }, a, mid, b, cross);
  if (!shareArc(arc, fit, tol, rounding)) return false;
  const walk = walkTrace(f, fit, i, count);
  return walk !== null && shareArc(arc, fit, tol - walk.off, rounding, walk.sag);
}

/** Does some whole run of short edges follow the arc? A run ends at a longer edge or a corner. */
function someRunFollows(arc: Arc, f: Facets, tol: number, rounding: number): boolean {
  const size = f.edges.length;
  const most = (arc.r + tol) * (STEP_CHORD + STEP_SAG) + ROUNDED_BEND;
  const short = (n: number): boolean => f.lengths[n % size]! <= most;
  const ends = (n: number): boolean => f.corners[n % size]! || !short(n) || !short(n + size - 1);
  // A ring with no end anywhere is left to its spans.
  let from = 0;
  while (from < size && !ends(from)) from++;
  if (from === size) return false;
  for (let i = from; i < from + size; ) {
    let count = 1;
    while (!ends(i + count)) count++;
    if (count > 1)
      for (const m of new Set([Math.floor(count / 2), Math.ceil(count / 2)]))
        if (runFollows(arc, f, i, count, m, tol, rounding)) return true;
    i += count;
  }
  return false;
}

/** Does a faceted run of one ring follow an arc of the other? */
function followsArc(edges: EdgeLoop, others: EdgeLoop, tol: number, rounding: number): boolean {
  const arcs = others.flatMap((e) => (e.t === "arc" ? [e.arc] : []));
  if (arcs.length === 0 || edges.every((e) => e.t === "arc")) return false;
  const lengths = edges.map((e) => (e.t === "line" ? distanceBetween(e.a, e.b) : Number.POSITIVE_INFINITY));
  const corners = edges.map((_, n) => {
    const [p, q, s] = [vertexAt(edges, n + edges.length - 1), vertexAt(edges, n), vertexAt(edges, n + 1)];
    const dot = (q.x - p.x) * (s.x - q.x) + (q.y - p.y) * (s.y - q.y);
    return !(dot >= CORNER_COS * distanceBetween(p, q) * distanceBetween(q, s));
  });
  const spans = edges.flatMap((e, i) =>
    e.t === "line" ? TRACE_SPANS.flatMap((k) => (2 * k < edges.length ? (spanAt(edges, i, k) ?? []) : [])) : [],
  );
  const f: Facets = { edges, lengths, corners, spans };
  return arcs.some(
    (arc) => spans.some((span) => spanFollows(arc, f, span, tol, rounding)) || someRunFollows(arc, f, tol, rounding),
  );
}

/** Rooms share a boundary run within a partition thickness. Ignore roundoff at a
 * common endpoint, even when a sloping edge's projection lands just past it. */
export function roomsAdjacent(a: RoomBox, b: RoomBox, tol: number): boolean {
  const scale = Math.max(Math.abs(a.x), Math.abs(a.y), a.w, a.h, Math.abs(b.x), Math.abs(b.y), b.w, b.h);
  const rounding = 8 * Number.EPSILON * scale;
  if (a.poly || b.poly) {
    // Describe charges every pair of exact edges, and `traceReads` for the facets followed below.
    const edgesA = floorEdges(a);
    const edgesB = floorEdges(b);
    for (const x of edgesA) {
      for (const y of edgesB) {
        if (x.t === "arc") {
          if (y.t === "arc" && shareArc(x.arc, y.arc, tol, rounding)) return true;
        } else if (y.t === "line" && collinearOverlapLength(x.a, x.b, y.a, y.b, tol) > rounding) return true;
      }
    }
    return followsArc(edgesA, edgesB, tol, rounding) || followsArc(edgesB, edgesA, tol, rounding);
  }
  const vTouch = Math.abs(a.x + a.w - b.x) <= tol || Math.abs(b.x + b.w - a.x) <= tol;
  if (vTouch && overlap1d(a.y, a.y + a.h, b.y, b.y + b.h) > rounding) return true;
  const hTouch = Math.abs(a.y + a.h - b.y) <= tol || Math.abs(b.y + b.h - a.y) <= tol;
  if (hTouch && overlap1d(a.x, a.x + a.w, b.x, b.x + b.w) > rounding) return true;
  return false;
}
