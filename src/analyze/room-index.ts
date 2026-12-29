/** Source-ordered candidates for the room and doorway checks. The caller still tests the shape. */
import type { Point } from "../ast.js";
import { boxesMeet, type GridBox, GridIndex } from "../geometry/grid-index.js";
import { alongHost, type AccessConnector, JAMB_PROBE_INSET_MM, openingReach } from "./connectors.js";
import { openingContact } from "./connector-facts.js";
import type { RoomBox } from "./rooms.js";

/**
 * One grid per size, so a long room beside the row neither fills the small rooms' grid nor
 * determines its cell size. At most four cells per box, one grid per power of two from 1 mm
 * to the model extent. As in overlapIndex, a non-finite query leaves every test to the caller.
 */
export function nearby(boxes: GridBox[]): (q: GridBox) => number[] {
  const finite = (b: GridBox) => [b.minX, b.minY, b.maxX, b.maxY].every(Number.isFinite);
  const loose: number[] = [];
  const grids = new Map<number, GridIndex<number>>();
  boxes.forEach((b, i) => {
    if (!finite(b)) {
      loose.push(i);
      return;
    }
    const size = 2 ** Math.ceil(Math.log2(Math.max(1, b.maxX - b.minX, b.maxY - b.minY)));
    let grid = grids.get(size);
    if (!grid) {
      grid = new GridIndex(size);
      grids.set(size, grid);
    }
    grid.insert(b, i);
  });
  return (q) => {
    if (!finite(q)) return boxes.map((_, i) => i);
    const hits = [...loose];
    for (const grid of grids.values()) for (const i of grid.queryBox(q)) if (boxesMeet(boxes[i]!, q)) hits.push(i);
    return hits.sort((a, b) => a - b);
  };
}

export const boundsOfRoom = ({ x, y, w, h }: RoomBox, pad = 0): GridBox => ({
  minX: x - pad,
  minY: y - pad,
  maxX: x + w + pad,
  maxY: y + h + pad,
});

const around = ({ x, y }: Point, d: number): GridBox => ({
  minX: x - d,
  minY: y - d,
  maxX: x + d,
  maxY: y + d,
});

/** Preserve both source order and the box identities used by openingFacePoint. */
function roomCandidates(rooms: Map<string, RoomBox>) {
  const entries = [...rooms];
  const near = nearby(entries.map(([, b]) => boundsOfRoom(b)));
  return (q: GridBox) => {
    const ids = near(q);
    return ids.length === rooms.size ? rooms : new Map(ids.map((i) => entries[i]!));
  };
}

/**
 * A centre can reach a wall face beyond the ordinary edge tolerance. Use the
 * same envelope for the opening search and for both first-floor probes, with
 * one millimetre of slack at closed boundaries. Only openingContact decides.
 */
export function onPerimeter<T extends { el: Pick<AccessConnector, "at" | "host"> }>(
  links: T[],
  rooms: Map<string, RoomBox>,
  tol: number,
) {
  const ranges = links.map(({ el }) => around(el.at, Math.max(0, openingReach(el, tol)) + 1));
  const near = nearby(ranges);
  let floors: ReturnType<typeof roomCandidates> | undefined;
  return (box: RoomBox) => {
    const hits: { link: T; at: Point }[] = [];
    for (const i of near(boundsOfRoom(box))) {
      const link = links[i]!;
      const at = openingContact(link.el, box, rooms, tol, () => (floors ??= roomCandidates(rooms))(ranges[i]!));
      if (at) hits.push({ link, at });
    }
    return hits;
  };
}

/**
 * A door needs the rooms at its centre and on both face paths. Each jamb probe is at
 * most half a width along the wall, then one thickness out, with one more of padding
 * in connectorFaces. On an arc use the actual stations (even for an off-wall centre).
 * A landing also reads the stair foot elsewhere. Keep the whole map for it.
 */
export function roomsByConnector(rooms: Map<string, RoomBox>, tol: number) {
  const near = roomCandidates(rooms);
  return (c: AccessConnector) => {
    if (c._foot || c.openRun) return rooms;
    const h = c.host;
    let span = Math.abs(c.width) / 2;
    if (h?.arc) {
      const half = Math.max(0, span - Math.min(JAMB_PROBE_INSET_MM, c.width / 4));
      for (const s of [-half, half]) {
        const p = alongHost(h, c.at, s);
        span = Math.max(span, Math.abs(p.x - c.at.x), Math.abs(p.y - c.at.y));
      }
    }
    const reach = Math.max(tol, span + 2 * Math.max(h?.thickness ?? 0, 1)) + 1;
    return near(around(c.at, reach));
  };
}
