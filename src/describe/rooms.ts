/**
 * The `rooms` list of a `describe()` summary: {@link roomSummaries}, one {@link RoomSummary} per
 * room (area, net area, bbox, floor polygon, adjacency), in element order. Moved out of `summarize`.
 *
 * Pure; charges nothing to the step meter.
 */

import type { RRoom } from "../ir.js";
import { roomCorners } from "../geometry/room-ring.js";
import type { NetAreaBand } from "../analyze/net-area.js";
import type { RoomBox } from "../analyze.js";
import { roomUses } from "../analyze/room-uses.js";
import { roomTypeForUses } from "../plan-json/room-types.js";
import type { EdgeLoop } from "../geometry/band.js";
import type { FloorArcSummary, RoomSummary } from "./types.js";
import type { Adjacency } from "./adjacency.js";
import { roomAreaFigures } from "./caption.js";
import { instanceOf } from "./shared-rows.js";

/** An arc-edged ring's curved edges as `floor_arcs` (card ARC2), in ring order. */
function floorArcs(edges: EdgeLoop): FloorArcSummary[] {
  return edges.flatMap((e) =>
    e.t === "arc"
      ? [
          {
            from: { x: e.arc.a.x, y: e.arc.a.y },
            to: { x: e.arc.b.x, y: e.arc.b.y },
            center: { x: e.arc.center.x, y: e.arc.center.y },
            r: e.arc.r,
            sweep: e.arc.sweep,
          },
        ]
      : [],
  );
}

// A four-vertex polygon can have the same coordinates as a size room's
// computed corners. Keep its provenance without changing the public summary.
const authoredRings = new WeakSet<RoomSummary["floor_polygon"]>();

export const hasAuthoredRing = (room: RoomSummary): boolean => authoredRings.has(room.floor_polygon);

/** One summary per room, in element order. A room past either budget reports why it has no list. */
export function roomSummaries(
  roomEls: readonly RRoom[],
  roomRects: Map<string, RoomBox>,
  adjacency: Adjacency,
  bands: readonly NetAreaBand[],
): RoomSummary[] {
  return roomEls.map((r, i) => {
    const rect = roomRects.get(r.id)!;
    const adjacent = adjacency.rows[i];
    const uses = roomUses(r);
    const floor = roomCorners(r).map((p) => ({ x: p.x, y: p.y }));
    if (r.poly) authoredRings.add(floor);
    return {
      id: r.id,
      ...(r.label !== undefined ? { label: r.label } : {}),
      uses: [...uses],
      room_type: roomTypeForUses(uses),
      ...roomAreaFigures(r, bands),
      // `bbox` stays a plain {x,y,w,h} — never the RoomBox, whose `poly` would leak a
      // fifth key into the JSON. A polygon room's true floor is `floor_polygon`.
      bbox: { x: rect.x, y: rect.y, w: rect.w, h: rect.h },
      // A CIRCULAR room reports its exact centre + radius (append-only) INSTEAD of a
      // 48-vertex ring: the tessellation is an implementation detail of the grid layer,
      // and dumping it would bloat an agent's context with numbers that are not the
      // truth about the floor. `area_m2` above is πR², exact.
      ...(r.circle
        ? {
            floor_circle: { cx: r.circle.c.x, cy: r.circle.c.y, r: r.circle.r },
          }
        : {}),
      floor_polygon: floor,
      // An arc-edged ring's curves (card ARC2), beside its authored vertices: only when present.
      ...(r.edges ? { floor_arcs: floorArcs(r.edges) } : {}),
      adjacent: adjacent ? [...adjacent] : [],
      ...(adjacent ? {} : { adjacent_omitted: adjacency.stop }),
      ...instanceOf(r),
    };
  });
}
