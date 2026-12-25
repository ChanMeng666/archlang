/**
 * Which edges of a piece a wall backs, for `lint()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import type { WallLike, WallSegment } from "./geometry.js";
import { segmentsOfWall } from "./geometry.js";
import type { BBox } from "./geometry/rect.js";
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
