/**
 * What a room is used for and which rooms touch, for `lint()` and `describe()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import { distanceBetween } from "../algebra/coordinates.js";
import type { UseKind } from "../ast.js";
import { overlap1d } from "../geometry/rect.js";
import type { Arc } from "../geometry/arc.js";
import { collinearOverlapLength, VERTEX_EPS } from "../geometry/polygon.js";
import { ringsAdjacent } from "../geometry/rings-adjacent.js";
import { namesOpenAir } from "../vocabulary-match.js";
import { floorEdges, type RoomBox } from "./rooms.js";
import { nameOrId } from "../element-name.js";

export type RoomName = { label?: string; id: string; uses?: UseKind[] };

/** As `roomUses` reads: an authored `uses` wins, else its label, else its id. */
export const openAir = (room: RoomName, context?: "headroom"): boolean =>
  !(room.uses && room.uses.length > 0) && namesOpenAir(nameOrId(room), context);

/** Does the room read as open to the sky (a terrace, a yard)? */
export const isOpenAir = (room: RoomName): boolean => openAir(room);

/** Parallel curves are concentric. The partition tolerance applies across their radii.
 * The sweeps overlap when their midpoints are closer around the circle than the sum
 * of their half widths. This works across the angle seam and in either direction. */
function shareArc(a: Arc, b: Arc, tol: number): boolean {
  const offset = distanceBetween(a.center, b.center);
  if (Math.abs(a.r - b.r) > tol || offset > VERTEX_EPS) return false;
  const turn = 2 * Math.PI;
  const distance = Math.abs((a.start + a.sweep / 2 - (b.start + b.sweep / 2)) % turn);
  const reach = (Math.abs(a.sweep) + Math.abs(b.sweep)) / 2;
  // Allow for rounding of the angles and the two independent centre solves.
  return reach - Math.min(distance, turn - distance) > 16 * Number.EPSILON + offset / Math.min(a.r, b.r);
}

/** Only a circular room has a single edge, its full turn. */
function circleOf(box: RoomBox): Arc | undefined {
  const edge = box.edges?.length === 1 ? box.edges[0] : undefined;
  return edge?.t === "arc" ? edge.arc : undefined;
}

/** Rooms share a boundary run within a partition thickness. Ignore roundoff at a
 * common endpoint, even when a sloping edge's projection lands just past it. */
export function roomsAdjacent(a: RoomBox, b: RoomBox, tol: number): boolean {
  const scale = Math.max(Math.abs(a.x), Math.abs(a.y), a.w, a.h, Math.abs(b.x), Math.abs(b.y), b.w, b.h);
  const rounding = 8 * Number.EPSILON * scale;
  if (a.poly || b.poly) {
    const p = circleOf(a);
    const q = circleOf(b);
    if (p && q && a.poly && b.poly) {
      const d = distanceBetween(p.center, q.center);
      const gap = Math.abs(p.r - q.r);
      if (d === 0) return gap <= tol;
      // Crossing circles have overlapping floors. Preserve their existing test for
      // parallel runs within the partition tolerance. Neither tangency crosses.
      return d > gap + rounding && d < p.r + q.r - rounding && ringsAdjacent(a.poly, b.poly, tol);
    }
    // A chord can run parallel to a tangent, or miss a shared subarc entirely.
    // The ring pairs charged by describe cover every pair of exact edges.
    const edgesB = floorEdges(b);
    for (const x of floorEdges(a)) {
      for (const y of edgesB) {
        if (x.t === "line" && y.t === "line") {
          if (collinearOverlapLength(x.a, x.b, y.a, y.b, tol) > rounding) return true;
        } else if (x.t === "arc" && y.t === "arc" && shareArc(x.arc, y.arc, tol)) return true;
      }
    }
    return false;
  }
  const vTouch = Math.abs(a.x + a.w - b.x) <= tol || Math.abs(b.x + b.w - a.x) <= tol;
  if (vTouch && overlap1d(a.y, a.y + a.h, b.y, b.y + b.h) > rounding) return true;
  const hTouch = Math.abs(a.y + a.h - b.y) <= tol || Math.abs(b.y + b.h - a.y) <= tol;
  if (hTouch && overlap1d(a.x, a.x + a.w, b.x, b.x + b.w) > rounding) return true;
  return false;
}
