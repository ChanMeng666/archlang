/**
 * The floor a door, a window or an `opening` measures its heights from, where a room writes `floor_offset`
 * (RM-D475, RM9.975): the higher floor of the rooms on its two faces, at the point where it stands; with one
 * room, that room's. Its `sill` and `head` stay as written on the element, and {@link headAboveStorey} adds the
 * floor for every reader that compares them with a wall, a roof, a stair or the storey.
 *
 * A door on a stair landing stands on the landing. An `opening` with no `head` ends at the top of its wall, which
 * no room moves. Charges the step meter, for the rooms and walls read per opening, only on a storey where a room
 * wrote the clause.
 */

import { firstFloor, isOnHost } from "./analyze/connectors.js";
import { DEFAULT_TOL, type RoomBox, roomBox, wallReach } from "./analyze/rooms.js";
import { atMicron, DOOR_HEAD, hostWallHeight, isDrawableHeight, lowerHeadFix, WINDOW_HEAD } from "./datum.js";
import type { Diagnostic } from "./diagnostics.js";
import { chargeSteps } from "./expr.js";
import { floorOffsetOf, storeyHasFloorOffsets } from "./floor-offset.js";
import { mul, normal, segmentDirAt } from "./geometry.js";
import { costedOverlapIndex } from "./geometry/grid-index.js";
import { VERTEX_EPS } from "./geometry/polygon.js";
import { carryPrefix, thawed } from "./ir/side-tables.js";
import type { RDoor, ResolvedElement, ROpening, RRoom, RWall, RWindow } from "./ir/types.js";
import { fmtMessage } from "./num-format.js";

type Opening = RDoor | RWindow | ROpening;

const isOpening = (e: ResolvedElement): e is Opening =>
  e.kind === "door" || e.kind === "window" || e.kind === "opening";

/** Does it end at the top of its wall, whatever floor it stands on? */
const endsAtWallTop = (o: Opening): boolean => o.kind === "opening" && o._head === undefined;

/** A height of `o` from its own floor, as one above the storey's floor, in mm. */
const fromStorey = (o: Opening, z: number): number => (o._floor ? atMicron(z + o._floor) : z);

/** The top of an opening above its storey's floor, in mm. */
export const headAboveStorey = (o: Opening): number => (endsAtWallTop(o) ? o.head : fromStorey(o, o.head));

/** The sill of a window above its storey's floor, in mm. */
export const sillAboveStorey = (o: RWindow): number => fromStorey(o, o.sill);

/**
 * The bottom and top of the hole `o` makes in `wall`, as `--view` and the 3D package draw it: both stand a room on
 * the storey floor, so the heights are as written. One of a sunken room can be written above the top of the wall. It
 * then moves down until it ends there, its own height kept, so that a window still has glass.
 */
export function cutHeights(o: Opening, wall: { height: number } | undefined): { sill: number; head: number } {
  const sill = o.kind === "opening" ? 0 : (o.sill ?? 0);
  const past = wall && (o._floor ?? 0) < 0 ? o.head - wall.height : 0;
  if (!wall || past <= 0) return { sill, head: o.head };
  return { sill: Math.max(0, atMicron(sill - past)), head: wall.height };
}

/** How far past the centreline a face is first read, mm: clear of a room that ends on the line itself. */
const PAST_LINE_MM = 1;

/** Settles {@link RDoor._floor} on every opening of a storey and reports the ones that do not fit their wall.
 *  `deferred`: a head above its wall was left for here (`ctx.floorsVary`), so they are read whatever rooms stand. */
export function settleOpeningFloors(
  elements: ResolvedElement[],
  walls: readonly RWall[],
  storeyHeight: number,
  copied: (from: ResolvedElement, to: ResolvedElement) => void,
  report: (el: ResolvedElement, d: Diagnostic) => void,
  deferred = false,
): void {
  const all = elements.filter((e): e is RRoom => e.kind === "room");
  if (!deferred && !storeyHasFloorOffsets(all)) return;
  const rooms = all.filter((r) => !r._unplaced);
  const boxes = rooms.map(roomBox);
  const near = costedOverlapIndex(
    boxes.map((b) => ({ minX: b.x, minY: b.y, maxX: b.x + b.w, maxY: b.y + b.h })),
    chargeSteps,
  );
  for (const [i, e] of elements.entries()) {
    if (!isOpening(e) || (e.kind === "door" && e.sill !== undefined)) continue;
    const floor = floorAt(e, rooms, boxes, near);
    let el = e;
    if (floor !== 0) {
      el = carryPrefix(e, thawed(e));
      el._floor = floor;
      if (el !== e) {
        elements[i] = el;
        copied(e, el);
      }
    }
    chargeSteps(walls.length);
    const d = aboveWall(el, floor, hostWallHeight(el.host, walls, storeyHeight));
    if (d) report(el, d);
  }
}

/** The higher floor of the rooms first met on the two sides of `o`'s wall, 0 where none stands beside it. */
function floorAt(
  o: Opening,
  rooms: readonly RRoom[],
  boxes: readonly RoomBox[],
  near: ReturnType<typeof costedOverlapIndex>,
): number {
  const { at, host } = o;
  if (!host || !isOnHost(o)) return 0;
  const reach = wallReach(host.thickness, DEFAULT_TOL);
  const found = near({ minX: at.x - reach, minY: at.y - reach, maxX: at.x + reach, maxY: at.y + reach });
  const n = normal(segmentDirAt(host, at));
  let floor: number | undefined;
  for (const dir of [n, mul(n, -1)]) {
    let first = Infinity;
    let side: number | undefined;
    for (const k of found) {
      const { distance } = firstFloor(at, dir, new Map([["", boxes[k]!]]), PAST_LINE_MM, reach, undefined, chargeSteps);
      if (distance === Infinity || distance > first + VERTEX_EPS) continue;
      const own = floorOffsetOf(rooms[k]!);
      // Two rooms that meet here are both on this side.
      side = distance < first - VERTEX_EPS || side === undefined ? own : Math.max(side, own);
      first = Math.min(first, distance);
    }
    if (side !== undefined) floor = floor === undefined ? side : Math.max(floor, side);
  }
  return floor ?? 0;
}

const NAME = { door: "Door", window: "Window", opening: "Opening" } as const;

/** `E_OPENING_ABOVE_WALL` for a head the written number alone does not show to be above the wall. One that it does
 *  show is reported where it is read (`resolveOpeningHeights`, `src/datum.ts`), which lowers {@link RDoor.head}. */
function aboveWall(o: Opening, floor: number, wallHeight: number): Diagnostic | undefined {
  const open = endsAtWallTop(o);
  const asked = o._head ?? (o.kind === "door" ? DOOR_HEAD : o.kind === "window" ? WINDOW_HEAD : o.head);
  if (asked > o.head || (open ? floor < wallHeight : atMicron(asked + floor) <= wallHeight)) return undefined;
  const room = atMicron(wallHeight - floor);
  const sill = o.kind === "window" ? o.sill : 0;
  const fits = !open && room > sill;
  const top = fmtMessage(atMicron(asked + floor));
  const wall = `its host wall is only ${fmtMessage(wallHeight)} mm tall`;
  const from = `its room's floor at ${fmtMessage(floor)} mm`;
  return {
    severity: "error",
    code: "E_OPENING_ABOVE_WALL",
    message: open
      ? `${NAME[o.kind]} "${o.id}" stands on ${from} but ${wall} — no wall is left above that floor to open`
      : `${NAME[o.kind]} "${o.id}" has a \`head\` of ${fmtMessage(asked)} mm${floor === 0 ? "" : ` from ${from}, which is ${top} mm above the storey floor,`} but ${wall} — ` +
        `the opening would run out through the top of the wall`,
    ...(o.span ? { span: o.span } : {}),
    hints: [
      fits
        ? `Write a \`head\` of ${fmtMessage(room)} mm or less, or raise the wall's \`height\`: a wall's height is measured from the storey floor.`
        : "Raise the wall's `height`, which is measured from the storey floor, or lower the room's `floor_offset`.",
    ],
    ...(fits && o._headSpan && isDrawableHeight(room)
      ? {
          fixes: [
            lowerHeadFix(o._headSpan, room, `${fmtMessage(room)} mm, the top of the wall from the floor it stands on`),
          ],
        }
      : {}),
  };
}
