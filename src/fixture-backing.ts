/**
 * Which edges of a piece a wall backs, for `lint()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import type { WallLike, WallSegment } from "./geometry.js";
import { segmentsOfWall } from "./geometry.js";
import type { BBox } from "./geometry/rect.js";
import { wallReach } from "./analyze/rooms.js";
import { VERTEX_EPS } from "./geometry/polygon.js";
import { overlap1d } from "./geometry/rect.js";
import type { ResolvedElement, ROpening, RWindow } from "./ir.js";
import { RECT_EDGES, FIXTURE_WALL_TOL_MM, backingWallForRoomEdge } from "./fixture-orientation.js";
import type { RectEdge, EdgeBacking } from "./fixture-orientation.js";

/** {@link backingWallForRoomEdge} for all four edges of `rect` at once. */
export function wallBackedEdges(
  rect: BBox,
  walls: WallLike[],
  tol: number = FIXTURE_WALL_TOL_MM,
  segs: readonly WallSegment[] = walls.flatMap((w) => segmentsOfWall(w)),
): EdgeBacking {
  return {
    top: backingWallForRoomEdge(rect, "top", walls, tol, segs),
    bottom: backingWallForRoomEdge(rect, "bottom", walls, tol, segs),
    left: backingWallForRoomEdge(rect, "left", walls, tol, segs),
    right: backingWallForRoomEdge(rect, "right", walls, tol, segs),
  };
}

/** The edges of `rect` that have a wall behind them, in {@link RECT_EDGES} order. */
export function backedEdgeList(backing: EdgeBacking): RectEdge[] {
  return RECT_EDGES.filter((e) => backing[e] !== null);
}

/** An opening a person can be served through: a cased opening in any wall, or a window in an inside
 *  wall (a ticket window). A window in an outside wall is daylight, and a doorway is walked through. */
export function isServingHatch(e: ResolvedElement): e is RWindow | ROpening {
  return e.kind === "opening" || (e.kind === "window" && e.host?.category !== "exterior");
}

/**
 * Is a piece served through the wall at its `edge`: does one of `hatches` ({@link isServingHatch})
 * lie in that wall and cover at least half of the piece's edge, or have half of itself covered by it?
 * The reach is {@link wallBackedEdges}'s. A curved host backs no edge, so it is not read.
 */
export function servedThroughWall(
  rect: BBox,
  edge: RectEdge,
  hatches: readonly (RWindow | ROpening)[],
  tol: number = FIXTURE_WALL_TOL_MM,
): boolean {
  const flat = edge === "top" || edge === "bottom";
  const [along, across] = flat ? (["x", "y"] as const) : (["y", "x"] as const);
  const run = flat ? rect.w : rect.h;
  const lo = rect[along];
  const line =
    edge === "top" ? rect.y : edge === "bottom" ? rect.y + rect.h : edge === "left" ? rect.x : rect.x + rect.w;
  return hatches.some(({ at, width, host }) => {
    if (!host || host.arc || Math.abs(host.a[across] - host.b[across]) >= VERTEX_EPS) return false;
    if (Math.abs(host.a[across] - line) > wallReach(host.thickness, tol)) return false;
    return overlap1d(at[along] - width / 2, at[along] + width / 2, lo, lo + run) >= Math.min(width, run) / 2;
  });
}
