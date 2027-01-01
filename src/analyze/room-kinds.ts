/**
 * What a room is used for and which rooms touch, for `lint()` and `describe()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import { distanceBetween } from "../algebra/coordinates.js";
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

/** Edges either side of a trace's middle vertex. The longer spans settle the
 * circle when rounded vertices leave two short edges unable to. Counts. */
const TRACE_SPANS = [1, 4, 16];

/** Vertices written in whole millimetres can bend a straight run by this much (mm). */
const ROUNDED_BEND = Math.SQRT2;

/** Do the edges from vertex `i` to `i + 2k` turn about a circle that shares a run with `arc`?
 * The circle is the one through the first, middle and last vertex, so a straight run has none.
 * Every edge must be a tessellation step or less, with its vertices on that circle. */
function tracesArc(arc: Arc, edges: EdgeLoop, i: number, k: number, tol: number, rounding: number): boolean {
  const at = (n: number): Point => edgeStart(edges[(i + n) % edges.length]!);
  const a = at(0);
  const b = at(k);
  const c = at(2 * k);
  const [bx, by, cx, cy] = [b.x - a.x, b.y - a.y, c.x - a.x, c.y - a.y];
  const [ab2, ac2] = [bx * bx + by * by, cx * cx + cy * cy];
  const cross = bx * cy - by * cx;
  // How far the middle vertex leaves the chord. Vertices on the rim itself need no margin for rounding.
  const bend = Math.abs(cross) / Math.sqrt(ac2);
  const onRim = (p: Point): boolean => Math.abs(distanceBetween(p, arc.center) - arc.r) <= VERTEX_EPS;
  if (!(bend > ROUNDED_BEND || (bend > VERTEX_EPS && onRim(a) && onRim(b) && onRim(c)))) return false;
  const dx = (cy * ab2 - by * ac2) / (2 * cross);
  const dy = (bx * ac2 - cx * ab2) / (2 * cross);
  const center = { x: a.x + dx, y: a.y + dy };
  const r = Math.sqrt(dx * dx + dy * dy);
  // Most runs are nowhere near the arc. Settle those before reading any more of them.
  if (distanceBetween(center, arc.center) + Math.abs(r - arc.r) > tol + rounding) return false;
  const half = (chord: number): number => Math.asin(Math.min(1, chord / (2 * r)));
  const sweep = Math.sign(cross) * 2 * (half(Math.sqrt(ab2)) + half(distanceBetween(b, c)));
  const fit = { center, r, a, b: c, start: Math.atan2(-dy, -dx), sweep };
  const slack = r * STEP_SAG + VERTEX_EPS;
  let longest = 0;
  let off = 0;
  for (let n = 0; n < 2 * k; n++) {
    if (edges[(i + n) % edges.length]!.t !== "line") return false;
    longest = Math.max(longest, distanceBetween(at(n), at(n + 1)));
    off = Math.max(off, Math.abs(distanceBetween(at(n), center) - r));
    if (longest > r * STEP_CHORD + slack || off > slack) return false;
  }
  return shareArc(arc, fit, tol - off, rounding, longest ** 2 / (8 * r));
}

/** Does a faceted run of one ring follow an arc of the other? */
function followsArc(edges: EdgeLoop, arcs: EdgeLoop, tol: number, rounding: number): boolean {
  return arcs.some(
    (e) =>
      e.t === "arc" &&
      edges.some((_, i) =>
        TRACE_SPANS.some((k) => 2 * k < edges.length && tracesArc(e.arc, edges, i, k, tol, rounding)),
      ),
  );
}

/** Rooms share a boundary run within a partition thickness. Ignore roundoff at a
 * common endpoint, even when a sloping edge's projection lands just past it. */
export function roomsAdjacent(a: RoomBox, b: RoomBox, tol: number): boolean {
  const scale = Math.max(Math.abs(a.x), Math.abs(a.y), a.w, a.h, Math.abs(b.x), Math.abs(b.y), b.w, b.h);
  const rounding = 8 * Number.EPSILON * scale;
  if (a.poly || b.poly) {
    // The ring pairs charged by describe cover every pair of exact edges.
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
