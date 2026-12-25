/**
 * Is a point of the floor under a wall that nobody walks through? The one question a reader of
 * "the room beyond this edge" must ask before it names the room on the far side (RM9.567): a
 * stair's foot hard against a solid wall is boarded on its own side of that wall.
 *
 * The test is the wall test of the nav grid's landing probe (`landingProbe`,
 * `src/analyze/nav-grid.ts`), asked of one point: within half the thickness of a wall's centre
 * line (arc length on a curve), unless a door or cased opening hosted on that very segment is cut
 * there, within half its width along the segment. Kept in a leaf module, free of `analyze.ts`, so
 * `vertical.ts` and the resolver can both ask it.
 */

import type { Point } from "./ast.js";
import { hasClosingSegment } from "./geometry.js";
import { arcAngleOffset, distPointToArc } from "./geometry/arc.js";
import { distPointToSegment } from "./geometry/polygon.js";
import type { RDoor, ResolvedPlan, ROpening, RWall } from "./ir.js";

/** A storey's walls and the doors and cased openings cut in them. */
export interface WallBarriers {
  walls: readonly RWall[];
  connectors: ReadonlyArray<Pick<RDoor | ROpening, "at" | "width" | "host">>;
}

/** No wall at all: every point is open floor. For a reader with no storey to ask. */
export const NO_WALLS: WallBarriers = { walls: [], connectors: [] };

/** {@link WallBarriers} of one resolved storey. Its doors and openings are gathered only when a point
 *  is found in a wall's band, so a reader that never meets a wall reads the storey's elements no more
 *  than it did. */
export function barriersOf(ir: ResolvedPlan): WallBarriers {
  let cuts: Array<RDoor | ROpening> | undefined;
  return {
    walls: ir.walls,
    get connectors() {
      cuts ??= ir.elements.filter((e): e is RDoor | ROpening => e.kind === "door" || e.kind === "opening");
      return cuts;
    },
  };
}

/** Does `p` lie in the band of a wall of `around`, where no door or opening is cut through it? */
export function inSolidWall(p: Point, around: WallBarriers): boolean {
  for (const w of around.walls) {
    const half = w.thickness / 2;
    const segs = hasClosingSegment(w) ? w.points.length : w.points.length - 1;
    for (let s = 0; s < segs; s++) {
      const a = w.points[s]!;
      const b = w.points[(s + 1) % w.points.length]!;
      const arc = w.arcs?.[s];
      const d = arc ? distPointToArc(p, arc) : distPointToSegment(p, a, b);
      if (d > half) continue;
      const along = (q: Point): number =>
        arc
          ? arcAngleOffset(arc, q) * arc.r
          : ((q.x - a.x) * (b.x - a.x) + (q.y - a.y) * (b.y - a.y)) / Math.hypot(b.x - a.x, b.y - a.y);
      const cut = around.connectors.some(
        (c) => c.host?.wallId === w.id && c.host.index === s && Math.abs(along(p) - along(c.at)) <= c.width / 2,
      );
      if (!cut) return true;
    }
  }
  return false;
}
