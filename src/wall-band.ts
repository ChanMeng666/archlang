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
 *
 * **Counted, and asked once.** A storey's barriers ({@link barriersOf}) are made once and shared by
 * every reader of that storey: each point asked is answered once and remembered, and each new point
 * is charged the storey's wall segments before any is read ({@link WallBarriers.meter}). The most a
 * storey can be asked is known before the first point: four edges of every stair flight and landing,
 * each against every segment. Past {@link MAX_WALL_BAND_STEPS} the storey reads no wall at all, so
 * every stair there is read beyond its edge, as it was before walls were asked. The cap is a count,
 * decided from the plan alone, so it does not depend on who asks first.
 */

import type { Point } from "./ast.js";
import { hasClosingSegment } from "./geometry.js";
import { arcAngleOffset, distPointToArc } from "./geometry/arc.js";
import { distPointToSegment } from "./geometry/polygon.js";
import type { RDoor, ResolvedElement, ROpening, RStair, RWall } from "./ir.js";

/** The most wall segments read for one storey's stair edges (`MAX_LIFT_STEPS`, `src/lift-sides.ts`). */
export const MAX_WALL_BAND_STEPS = 4_000_000;

/** A storey's walls and the doors and cased openings cut in them. */
export interface WallBarriers {
  walls: readonly RWall[];
  connectors: ReadonlyArray<Pick<RDoor | ROpening, "at" | "width" | "host">>;
  /** Answers already given, by point. Absent on a hand-made value, which is read afresh each time. */
  seen?: Map<string, boolean>;
  /** The wall segments charged so far: every segment of the storey, once a new point. */
  meter?: { read: number };
}

/** No wall at all: every point is open floor. For a reader with no storey to ask. */
export const NO_WALLS: WallBarriers = { walls: [], connectors: [] };

const segmentsOf = (w: RWall): number => (hasClosingSegment(w) ? w.points.length : w.points.length - 1);

/** What {@link barriersOf} reads of a storey: its standing walls and its elements. */
type Storey = { walls: readonly RWall[]; elements: readonly ResolvedElement[] };

/**
 * {@link WallBarriers} of one storey, made afresh: its walls, unless asking every edge of every stair
 * about every wall segment would pass `max` ({@link MAX_WALL_BAND_STEPS}), when it has none. Its doors
 * and openings are gathered only when a point is found in a wall's band, so a reader that never meets
 * a wall reads the storey's elements once, for the count.
 */
export function wallBarriers(ir: Storey, max = MAX_WALL_BAND_STEPS): WallBarriers {
  let segments = 0;
  for (const w of ir.walls) segments += segmentsOf(w);
  let pieces = 0;
  for (const e of ir.elements) {
    if (e.kind !== "stair") continue;
    const s = e as RStair;
    pieces += Math.max(1, (s.flights?.length ?? 0) + (s.landings?.length ?? 0));
  }
  const within = segments * pieces * 4 <= max;
  let cuts: Array<RDoor | ROpening> | undefined;
  return {
    walls: within ? ir.walls : [],
    get connectors() {
      cuts ??= ir.elements.filter((e): e is RDoor | ROpening => e.kind === "door" || e.kind === "opening");
      return cuts;
    },
    seen: new Map(),
    meter: { read: 0 },
  };
}

const made = new WeakMap<Storey, WallBarriers>();

/** The one {@link wallBarriers} of a resolved storey, shared by every reader of it. */
export function barriersOf(ir: Storey): WallBarriers {
  let b = made.get(ir);
  if (!b) {
    b = wallBarriers(ir);
    made.set(ir, b);
  }
  return b;
}

/** Does `p` lie in the band of a wall of `around`, where no door or opening is cut through it? */
export function inSolidWall(p: Point, around: WallBarriers): boolean {
  if (around.walls.length === 0) return false;
  const key = around.seen ? `${p.x},${p.y}` : "";
  const known = around.seen?.get(key);
  if (known !== undefined) return known;
  if (around.meter) for (const w of around.walls) around.meter.read += segmentsOf(w);
  const answer = solidAt(p, around);
  around.seen?.set(key, answer);
  return answer;
}

function solidAt(p: Point, around: WallBarriers): boolean {
  for (const w of around.walls) {
    const half = w.thickness / 2;
    const segs = segmentsOf(w);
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
