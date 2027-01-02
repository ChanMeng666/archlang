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
import type { ResolvedElement, ROpening, RWall, RWindow } from "./ir.js";
import {
  RECT_EDGES,
  FIXTURE_WALL_TOL_MM,
  backEdgeForRotate,
  backingWallForRoomEdge,
  rotateForBackEdge,
} from "./fixture-orientation.js";
import { oppositeSide } from "./algebra/d4.js";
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

/** The highest wall or sill, mm, a person is served over: ArchLang's own figure, a standing counter's ledge. */
export const SERVED_OVER_MM = 1200;

/** What lies in the way of serving people through a storey's walls, read once: the openings, and the
 *  segments of the walls too high to serve over. */
export interface ServingWalls {
  hatches: readonly (RWindow | ROpening)[];
  tall: readonly WallSegment[];
}

/** {@link ServingWalls} of a storey. A window with a sill above {@link SERVED_OVER_MM} is left out. */
export function servingWalls(elements: readonly ResolvedElement[], walls: readonly RWall[]): ServingWalls {
  return {
    hatches: elements.filter(
      (e): e is RWindow | ROpening => e.kind === "opening" || (e.kind === "window" && e.sill <= SERVED_OVER_MM),
    ),
    tall: walls.filter((w) => w.height > SERVED_OVER_MM).flatMap((w) => segmentsOfWall(w)),
  };
}

/**
 * Are people served through the wall at `edge` of `rect`? `"yes"` over a low wall, or through a cased
 * opening or a window of an inside wall (a ticket window); `"maybe"` at a window in an outside wall,
 * which is a kiosk's or plain daylight; `"no"` at any other, a door included. An opening serves the
 * piece when half of it, or half of the piece's edge, is in front of the other. The reach is
 * {@link wallBackedEdges}'s. A curved host backs no edge, so it is not read.
 */
function servedThrough(
  rect: BBox,
  edge: RectEdge,
  { hatches, tall }: ServingWalls,
  tol: number,
): "yes" | "maybe" | "no" {
  if (backingWallForRoomEdge(rect, edge, [], tol, tall) === null) return "yes";
  const flat = edge === "top" || edge === "bottom";
  const [along, across] = flat ? (["x", "y"] as const) : (["y", "x"] as const);
  const run = flat ? rect.w : rect.h;
  const lo = rect[along];
  const line =
    edge === "top" ? rect.y : edge === "bottom" ? rect.y + rect.h : edge === "left" ? rect.x : rect.x + rect.w;
  let found: "maybe" | "no" = "no";
  for (const e of hatches) {
    const { at, width, host } = e;
    if (!host || host.arc || Math.abs(host.a[across] - host.b[across]) >= VERTEX_EPS) continue;
    if (Math.abs(host.a[across] - line) > wallReach(host.thickness, tol)) continue;
    const shared = overlap1d(at[along] - width / 2, at[along] + width / 2, lo, lo + run);
    if (shared < Math.min(width, run) / 2) continue;
    if (e.kind === "opening" || host.category !== "exterior") return "yes";
    found = "maybe";
  }
  return found;
}

/** How a piece people are served at the back of stands wrong at a wall ({@link servedFault}). */
export interface ServedFault {
  /** The sides of it that are at a wall. */
  at: readonly RectEdge[];
  /** It is drawn across its size: a long side is at the wall, and neither side people stand at. */
  across: boolean;
  /** The quarter-turn on the plan that puts it right, or `null` where there is a choice. */
  to: 0 | 90 | 180 | 270 | null;
  /** {@link to} serves people through the wall rather than from the room. */
  through: boolean;
  /** It is at a window in an outside wall, so people may be served there as it stands. */
  window: boolean;
}

/**
 * What is wrong with the turn of a piece people are served at the back of (`servedAtBack`,
 * `src/fixtures-catalog-facts.ts`), or `null`. Its staff side at a wall is right. With none there,
 * the side people are served at must not be at a wall they are not served through, and a long side at
 * a wall means the symbol is drawn across the size. An end alone at a wall is a layout. Read by
 * `W_FIXTURE_BACK_TO_ROOM` and by `repair`, so the two agree.
 */
export function servedFault(
  rect: BBox,
  rotate: number | undefined,
  backing: EdgeBacking,
  walls: () => ServingWalls,
  tol: number = FIXTURE_WALL_TOL_MM,
): ServedFault | null {
  const side = backEdgeForRotate(rotate);
  if (backing[oppositeSide(side)] !== null) return null;
  const staffAt = (e: RectEdge) => rotateForBackEdge(oppositeSide(e));
  if (backing[side] !== null) {
    const served = servedThrough(rect, side, walls(), tol);
    return served === "yes"
      ? null
      : { at: [side], across: false, to: staffAt(side), through: false, window: served === "maybe" };
  }
  if (rect.w === rect.h) return null;
  const long: RectEdge[] = rect.w > rect.h ? ["top", "bottom"] : ["left", "right"];
  const at = long.filter((e) => backing[e] !== null);
  if (at.length === 0) return null;
  if (at.length > 1) return { at, across: true, to: null, through: false, window: false };
  const served = servedThrough(rect, at[0]!, walls(), tol);
  const through = served === "yes";
  const to = through ? rotateForBackEdge(at[0]!) : staffAt(at[0]!);
  return { at, across: true, to, through, window: served === "maybe" };
}
