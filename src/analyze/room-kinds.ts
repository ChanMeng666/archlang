/**
 * What a room is used for and which rooms touch, for `lint()` and `describe()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import { distanceBetween, midpointOf } from "../algebra/coordinates.js";
import type { UseKind } from "../ast.js";
import { overlap1d } from "../geometry/rect.js";
import { ARC_STEP_DEG, type Arc, arcContainsRay, distPointToArc } from "../geometry/arc.js";
import type { Edge, EdgeLoop } from "../geometry/band.js";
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

/** A centre offset and a radius difference spend the same partition tolerance.
 * Count a full circle as one sweep, with no special case for crossing floors. */
function shareArc(a: Arc, b: Arc, tol: number, rounding: number): boolean {
  const offset = distanceBetween(a.center, b.center);
  const gap = Math.abs(a.r - b.r);
  if (gap + (offset <= rounding ? 0 : offset) > tol) return false;
  // External separation and either kind of tangency cannot supply a run.
  if (offset >= a.r + b.r - rounding || (offset > rounding && Math.abs(offset - gap) <= rounding)) return false;
  // Compare sweep midpoints around the seam. Allow for both centre solves and
  // the precision of the original coordinates when two endpoints coincide.
  const turn = 2 * Math.PI;
  const distance = Math.abs((a.start + a.sweep / 2 - (b.start + b.sweep / 2)) % turn);
  const reach = (Math.abs(a.sweep) + Math.abs(b.sweep)) / 2;
  // Bound the angle at a common endpoint using the centre offset as a chord.
  const rMin = Math.min(a.r, b.r);
  const angle = 2 * Math.asin(Math.min(1, offset / (2 * rMin)));
  return reach - Math.min(distance, turn - distance) > angle + 16 * Number.EPSILON + rounding / rMin;
}

const chordRatio = 2 * Math.sin((ARC_STEP_DEG * Math.PI) / 360);

/** Both endpoints lie on the rim. The midpoint must fall inside it by a
 * measurable amount, even when a tangent has been split into short edges. */
function inscribed(arc: Arc, edge: Edge, tol: number): boolean {
  if (edge.t !== "line") return false;
  const { a, b } = edge;
  if (distanceBetween(a, b) > arc.r * chordRatio + VERTEX_EPS) return false;
  const mid = midpointOf(a, b);
  const sag = arc.r - distanceBetween(mid, arc.center);
  return (
    sag > VERTEX_EPS &&
    sag <= tol &&
    arcContainsRay(arc, mid) &&
    distPointToArc(a, arc) <= VERTEX_EPS &&
    distPointToArc(b, arc) <= VERTEX_EPS
  );
}

/** A faceted trace follows the rim through successive inscribed chords.
 * A single straight edge, even one parallel to a chord, cannot establish that. */
function tracesArc(arc: Arc, edges: EdgeLoop, i: number, tol: number): boolean {
  return inscribed(arc, edges[i]!, tol) && inscribed(arc, edges[(i + 1) % edges.length]!, tol);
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
    for (let i = 0; i < edgesA.length; i++) {
      const x = edgesA[i]!;
      for (let j = 0; j < edgesB.length; j++) {
        const y = edgesB[j]!;
        if (x.t === "arc") {
          if (y.t === "arc" ? shareArc(x.arc, y.arc, tol, rounding) : tracesArc(x.arc, edgesB, j, tol)) return true;
        } else if (y.t === "arc") {
          if (tracesArc(y.arc, edgesA, i, tol)) return true;
        } else if (collinearOverlapLength(x.a, x.b, y.a, y.b, tol) > rounding) return true;
      }
    }
    return false;
  }
  // Any side of one against a parallel side of the other, as the rings above are read: two rooms
  // that overlap and share the line of one wall have a length of boundary in common.
  const near = (p: number, q: number): boolean => Math.abs(p - q) <= tol;
  const vTouch = near(a.x + a.w, b.x) || near(b.x + b.w, a.x) || near(a.x, b.x) || near(a.x + a.w, b.x + b.w);
  if (vTouch && overlap1d(a.y, a.y + a.h, b.y, b.y + b.h) > rounding) return true;
  const hTouch = near(a.y + a.h, b.y) || near(b.y + b.h, a.y) || near(a.y, b.y) || near(a.y + a.h, b.y + b.h);
  if (hTouch && overlap1d(a.x, a.x + a.w, b.x, b.x + b.w) > rounding) return true;
  return false;
}
