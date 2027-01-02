/**
 * `describe --facts walls` ({@link WallFact}): every wall as drawn, one row a wall, with its
 * centreline, thickness and category, and on a wall `walls from rooms` derived, the derivation it
 * came from.
 *
 * The rows are the walls of `drawnView(ir).walls`, in that order, which is the set and the order of
 * `heights.walls[]` and of `wall_status`: an authored wall, each piece a `walls from rooms`
 * statement derived, and a `status demolish` wall with its status. A row is read off the resolved
 * wall and nothing is recomputed: `points` are the wall's own (the derived piece's own polyline, so
 * the union of the derived rows is the derived wall core the drawing draws), an arc is the solved
 * arc as Plan JSON writes it, and no number is rounded here.
 *
 * A derived piece is named by the derivation (`exterior`, `A|B`, `A|B~2` for the rest of a run an
 * authored wall split); `spec` is the row of the default `derived_walls[]` it is a piece of, so a
 * reader never parses the name. A spec an authored wall covered whole has no piece, so no row here;
 * a `status demolish` statement's pieces are rows, though `derived_walls[]` leaves the statement out.
 *
 * A row is a wall the storey draws, not a statement that something is built along it: a run an
 * `open between` clause voids over its whole clear span is a row too (`open: { whole: true }`).
 *
 * Cost: one pass over the storey's walls and their points, and one over its `walls from rooms`
 * statements' rows. Linear in what the resolver already built; no geometry, no search.
 *
 * Pure, synchronous, deterministic.
 */

import type { ResolvedPlan, RWall, RWallsFromRooms } from "../ir.js";
import { drawnView } from "../ir.js";
import { arcJson } from "../plan-json/arc-json.js";
import { DEFAULT_MATERIAL } from "../hatches.js";
import { instanceOf } from "./shared-rows.js";
import type { WallFact } from "./types.js";

/** A piece split off a derived run is `<run>~<n>` (`src/room-tiling.ts`); the run is its spec. */
const PIECE_SUFFIX = /~\d+$/;

/** The walls of one storey as {@link WallFact} rows. */
export function wallFacts(ir: ResolvedPlan): WallFact[] {
  // The plan's height gate, the one boolean `heights.walls[].height` and Plan JSON read.
  const heights = ir._heightsAuthored === true;
  const drawn = drawnView(ir);
  // Every spec a statement of this storey derived, by its name (namespaced inside a `place`).
  const specs = new Set<string>();
  for (const e of drawn.elements)
    if (e.kind === "walls") for (const r of (e as RWallsFromRooms)._derivedRows) specs.add(r.name);
  return drawn.walls.map((w: RWall): WallFact => {
    const d = w._derived;
    const rel = w._relation;
    return {
      id: w.id,
      source: d ? "rooms" : rel ? ("between" in rel ? "between" : "around") : "authored",
      category: w.category,
      thickness: w.thickness,
      // `arcs[k]` is the edge from point k to point k+1: the point it arrives at carries it.
      points: w.points.map((p, i) => {
        const arc = i > 0 ? w.arcs?.[i - 1] : undefined;
        return arc ? { x: p.x, y: p.y, arc: arcJson(arc) } : { x: p.x, y: p.y };
      }),
      closed: w.closed,
      ...(w.status !== undefined ? { status: w.status } : {}),
      ...(w.loadBearing ? { load_bearing: true as const } : {}),
      ...(heights ? { height: w.height } : {}),
      ...(w.material !== DEFAULT_MATERIAL ? { material: w.material } : {}),
      ...(d ? { spec: specs.has(w.id) ? w.id : w.id.replace(PIECE_SUFFIX, "") } : {}),
      ...(d?.ring ? { ring: d.ring } : {}),
      ...(d?.between ? { between: [d.between[0], d.between[1]] } : {}),
      ...(!d && rel && "between" in rel ? { between: [rel.between[0], rel.between[1]] } : {}),
      ...(!d && rel && "around" in rel ? { around: [...rel.around] } : {}),
      ...(d?.open ? { open: d.open.whole ? { whole: true } : {} } : {}),
      ...instanceOf(w),
    };
  });
}
