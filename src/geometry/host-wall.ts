/**
 * The two halves of `hostInfoForWalls` (`src/geometry.ts`), each asked alone.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads these.
 */
import type { Point } from "../ast.js";
import {
  type WallSegment,
  type WallLike,
  hostInfoForWalls,
  segmentsOfWall,
  distPointToWallSegment,
  onWallReach,
} from "../geometry.js";

/** The wall segment hosting an opening point (nearest), filtered by ref if given. */
export function hostSegmentForWalls(walls: WallLike[], at: Point, ref?: string): WallSegment | null {
  return hostInfoForWalls(walls, at, ref).host;
}

/** Whether a point lies within tolerance of the wall nearest to it (filtered by ref if given). */
export function isOnSomeWall(walls: WallLike[], at: Point, ref?: string): boolean {
  const candidates = ref ? walls.filter((w) => w.id === ref || w.category === ref) : walls;
  let nearest = Infinity;
  let reach = 0;
  for (const w of candidates) {
    for (const s of segmentsOfWall(w)) {
      const d = distPointToWallSegment(at, s);
      if (d >= nearest) continue;
      nearest = d;
      reach = onWallReach(w.thickness);
    }
  }
  return nearest <= reach;
}
