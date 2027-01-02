/**
 * Which rooms have a side left open to the outside: a porch or a gallery drawn as a `room`, with no wall along
 * part of its edge. Whether a room reads as open air by its NAME is `openAir`'s question (`./room-kinds.ts`).
 * This one reads the walls.
 *
 * Open is what `W_ROOM_NOT_ENCLOSED` calls it: more than `maxUnenclosedMm` of one edge has no wall
 * ({@link largestPerimeterGapEdges}). An edge another indoor room stands against is not open to the outside, and a
 * wall lower than a door's head does not close one, as it does not face a glazed door (`./daylight.ts`).
 *
 * Pure; charges the active step meter, each read before it is made. One room reads the walls and rooms near it.
 */
import { DOOR_HEAD } from "../datum.js";
import { segBox, segmentsOfWall, type WallSegment } from "../geometry.js";
import { costedOverlapIndex, type GridBox } from "../geometry/grid-index.js";
import { roomCurveCount, roomEdges } from "../geometry/room-ring.js";
import type { ResolvedPlan, RRoom } from "../ir.js";
import { DEFAULT_RULESET } from "../lint/ruleset.js";
import { largestPerimeterGapEdges } from "./edge-cover.js";
import { charge } from "./ring-charge.js";

/** The reader of one storey, asked by room id. `outdoors` says which rooms read as open air by name. */
export function openPorches(
  ir: ResolvedPlan,
  rooms: readonly RRoom[],
  tol: number,
  outdoors: (id: string) => boolean,
): (id: string) => boolean {
  let near: { walls: (q: GridBox) => WallSegment[]; rooms: (q: GridBox) => RRoom[] } | undefined;
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const floor = (r: RRoom) => r._contact ?? r;
  const boxOf = (r: RRoom, by: number): GridBox => {
    const { at, size } = floor(r);
    return { minX: at.x - by, minY: at.y - by, maxX: at.x + size.w + by, maxY: at.y + size.h + by };
  };
  const index = () => {
    const segs = ir.walls.flatMap((w) => {
      if (w.status === "demolish" || w._derived?.open?.whole || w.height < Math.min(DOOR_HEAD, ir.storeyHeight))
        return [];
      charge(w.points.length);
      return segmentsOfWall(w);
    });
    // A wall backs an edge from as far off as its own thickness or the tolerance.
    const reach = segs.reduce((t, s) => Math.max(t, s.thickness), tol);
    const walls = costedOverlapIndex(segs.map(segBox), charge);
    const beside = costedOverlapIndex(
      rooms.map((r) => boxOf(r, tol)),
      charge,
    );
    return {
      walls: ({ minX, minY, maxX, maxY }: GridBox) =>
        walls({ minX: minX - reach, minY: minY - reach, maxX: maxX + reach, maxY: maxY + reach }).map((i) => segs[i]!),
      rooms: (q: GridBox) => beside(q).map((i) => rooms[i]!),
    };
  };
  const read = (r: RRoom): boolean => {
    near ??= index();
    const box = boxOf(r, 0);
    const cover: Pick<WallSegment, "a" | "b" | "thickness" | "arc">[] = near.walls(box);
    for (const other of near.rooms(box)) {
      if (other.id === r.id || outdoors(other.id)) continue;
      charge(roomCurveCount(floor(other)));
      for (const e of roomEdges(floor(other)))
        cover.push(e.t === "line" ? { ...e, thickness: 0 } : { a: e.arc.a, b: e.arc.b, arc: e.arc, thickness: 0 });
    }
    return (
      largestPerimeterGapEdges(roomEdges(floor(r)), cover as WallSegment[], tol, "wall", charge) >
      DEFAULT_RULESET.maxUnenclosedMm
    );
  };
  const known = new Map<string, boolean>();
  return (id) => {
    let open = known.get(id);
    if (open === undefined) {
      const room = byId.get(id);
      open = room !== undefined && !outdoors(id) && read(room);
      known.set(id, open);
    }
    return open;
  };
}
