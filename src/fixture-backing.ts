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
  /** It is drawn across its size: the sides people stand at are its short ones. */
  across: boolean;
  /** It is drawn across its size and only an end of it is at a wall, which does not say how it stands. */
  end: boolean;
  /** The quarter-turn on the plan that puts it right, or `null` where there is a choice. */
  to: 0 | 90 | 180 | 270 | null;
  /** {@link to} serves people through the wall rather than from the room. */
  through: boolean;
  /** It is at a window in an outside wall, so people may be served there as it stands. */
  window: boolean;
}

/** Is a piece people are served at the back of drawn across its size: are its short sides the ones people stand at? */
export function drawnAcross({ w, h }: { w: number; h: number }, rotate: number | undefined): boolean {
  const side = backEdgeForRotate(rotate);
  return w !== h && (side === "top" || side === "bottom") !== w > h;
}

/**
 * What is wrong with the turn of a piece people are served at the back of (`servedAtBack`,
 * `src/fixtures-catalog-facts.ts`), or `null`. Whether its symbol is drawn across its size is asked
 * first: in a corner an end of it is at a wall as well, and a side read off that end is not the side
 * anyone stands at. Drawn across, the long side at the wall gives the turn, and an end alone gives
 * none. Drawn along its size, its staff side at a wall is right, the side people are served at must
 * not be at a wall they are not served through, and an end at a wall is a layout. Read by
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
  const staffAt = (e: RectEdge) => rotateForBackEdge(oppositeSide(e));
  if (!drawnAcross(rect, rotate)) {
    if (backing[oppositeSide(side)] !== null || backing[side] === null) return null;
    const served = servedThrough(rect, side, walls(), tol);
    if (served === "yes") return null;
    return { at: [side], across: false, end: false, to: staffAt(side), through: false, window: served === "maybe" };
  }
  const long: RectEdge[] = rect.w > rect.h ? ["top", "bottom"] : ["left", "right"];
  const walled = backedEdgeList(backing);
  const at = walled.filter((e) => long.includes(e));
  const unsure = { across: true, to: null, through: false, window: false };
  if (at.length === 0) return walled.length === 0 ? null : { ...unsure, at: walled, end: true };
  if (at.length > 1) return { ...unsure, at, end: false };
  const served = servedThrough(rect, at[0]!, walls(), tol);
  const through = served === "yes";
  const to = through ? rotateForBackEdge(at[0]!) : staffAt(at[0]!);
  return { at, across: true, end: false, to, through, window: served === "maybe" };
}
