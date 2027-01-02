/**
 * Which rooms have a side left open to the outside: a porch or a gallery drawn as a `room`, with no wall along
 * part of its edge. Whether a room reads as open air by its NAME is `openAir`'s question (`./room-kinds.ts`).
 * This one reads the walls.
 *
 * Open is what `W_ROOM_NOT_ENCLOSED` calls it: more than `maxUnenclosedMm` of one edge has no wall
 * ({@link largestPerimeterGapEdges}). An edge another indoor room stands against is not open to the outside, and a
 * wall lower than a door's head does not close one, as it does not face a glazed door (`./daylight.ts`).
 * Nor is a stretch inside a closed exterior ring ({@link buildingOutlines}, over the same walls): floor there that no
 * room is drawn on is still indoors, unless a room read as open air is what stands there. In a plan that marks no wall `exterior`, every wall can make the ring.
 *
 * Pure; charges the active step meter, each read before it is made. One room reads the walls and rooms near it, and,
 * only when it has a gap, its edges against the rings' (whose joining has caps of its own: past them no ring is known
 * and the side counts as open, so the room is left unjudged).
 */
import { difference, innerProduct, translated } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import { DOOR_HEAD } from "../datum.js";
import { segBox, segmentsOfWall, type WallSegment } from "../geometry.js";
import { arcAngleOffset, arcPointAt } from "../geometry/arc.js";
import { type Edge, type EdgeLoop, edgeMid, loopBBox, loopWinding } from "../geometry/band.js";
import { boxesMeet, costedOverlapIndex, type GridBox } from "../geometry/grid-index.js";
import { crossPoints } from "../geometry/joinery.js";
import { roomCurveCount, roomEdges } from "../geometry/room-ring.js";
import type { ResolvedPlan, RRoom } from "../ir.js";
import { pushAll } from "../many.js";
import { DEFAULT_RULESET } from "../lint/ruleset.js";
import { buildingOutlines } from "./building-outlines.js";
import { onFace } from "./connectors.js";
import { largestPerimeterGapEdges } from "./edge-cover.js";
import { charge } from "./ring-charge.js";
import { floorEdges, type RoomBox, roomBox } from "./rooms.js";

type Cover = Pick<WallSegment, "a" | "b" | "thickness" | "arc">;

/** The stretches of `e` that lie inside one of the rings, each as something that closes the edge there. Not where a
 *  room read as open air (`sky`), such as a terrace with walls round it, stands against the edge. */
function within(e: Edge, rings: readonly EdgeLoop[], sky: readonly RoomBox[]): Cover[] {
  const loops = [...rings, ...sky.map(floorEdges)];
  const sizes = loops.reduce((n, l) => n + l.length, 0);
  charge(sizes);
  const at = (p: Point): number => {
    if (e.t === "arc") return arcAngleOffset(e.arc, p) / Math.abs(e.arc.sweep);
    const d = difference(e.b, e.a);
    return innerProduct(difference(p, e.a), d) / (innerProduct(d, d) || 1);
  };
  const cuts = [0, 1, ...loops.flatMap((l) => l.flatMap((f) => crossPoints(e, f))).map(at)].filter(
    (t) => t >= 0 && t <= 1,
  );
  cuts.sort((p, q) => p - q);
  charge(cuts.length * sizes);
  return cuts.slice(1).flatMap((to, i) => {
    const from = cuts[i]!;
    if (to === from) return [];
    const part: Edge =
      e.t === "line"
        ? { t: "line", a: lerp(e.a, e.b, from), b: lerp(e.a, e.b, to) }
        : {
            t: "arc",
            arc: {
              ...e.arc,
              a: arcPointAt(e.arc, from),
              b: arcPointAt(e.arc, to),
              start: e.arc.start + e.arc.sweep * from,
              sweep: e.arc.sweep * (to - from),
            },
          };
    const mid = edgeMid(part);
    const indoors = rings.some((l) => loopWinding(l, mid) !== 0) && !sky.some((b) => onFace(mid, b));
    return indoors ? [asCover(part)] : [];
  });
}

const lerp = (a: Point, b: Point, t: number): Point => translated(a, difference(b, a), t);
const asCover = (e: Edge): Cover =>
  e.t === "line" ? { a: e.a, b: e.b, thickness: 0 } : { a: e.arc.a, b: e.arc.b, arc: e.arc, thickness: 0 };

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
  const standing = () => {
    charge(ir.walls.length);
    const closes = ir.walls.filter(
      (w) => !(w.status === "demolish" || w._derived?.open?.whole || w.height < Math.min(DOOR_HEAD, ir.storeyHeight)),
    );
    // The same array where nothing is left out: its rings are read once for every reader.
    return closes.length === ir.walls.length ? ir.walls : closes;
  };
  let shells: { loop: EdgeLoop; box: GridBox }[] | undefined;
  const rings = () => {
    const walls = standing();
    const marked = ir.walls.some((w) => w.category === "exterior");
    const loops = buildingOutlines(marked ? walls : walls.map((w) => ({ ...w, category: "exterior" as const })));
    return loops === "too-much-work" ? [] : loops.map((loop) => ({ loop, box: loopBBox(loop) }));
  };
  const index = () => {
    const segs = standing().flatMap((w) => {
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
    const edges = roomEdges(floor(r));
    const cover: Cover[] = near.walls(box);
    const sky: RoomBox[] = [];
    for (const other of near.rooms(box)) {
      if (other.id === r.id) continue;
      if (outdoors(other.id)) {
        sky.push(roomBox(other));
        continue;
      }
      charge(roomCurveCount(floor(other)));
      for (const e of roomEdges(floor(other))) cover.push(asCover(e));
    }
    const gapped = () =>
      largestPerimeterGapEdges(edges, cover as WallSegment[], tol, "wall", charge) > DEFAULT_RULESET.maxUnenclosedMm;
    if (!gapped()) return false;
    shells ??= rings();
    const round = shells.filter((s) => boxesMeet(s.box, box)).map((s) => s.loop);
    if (!round.length) return true;
    for (const e of edges) pushAll(cover, within(e, round, sky));
    return gapped();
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
