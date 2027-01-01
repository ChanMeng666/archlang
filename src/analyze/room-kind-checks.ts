/**
 * The room kinds only `lint()` asks about.
 * Apart because the playground's compiler and describe chunks take whole files (`src/compile-path.ts`, `src/describe-path.ts`), and neither reads this.
 */
import type { UseKind } from "../ast.js";
import type { BBox } from "../geometry/rect.js";
import { rectInsidePolygon } from "../geometry/polygon.js";
import { roomRing, ROOM_CONTAINMENT_SLACK_MM } from "./rooms.js";
import { roomUses } from "./room-uses.js";
import type { RoomBox } from "./rooms.js";
import { openAir } from "./room-kinds.js";
import type { RoomName } from "./room-kinds.js";

/**
 * Is the footprint `fr` on the room's floor, allowing {@link ROOM_CONTAINMENT_SLACK_MM}
 * of overhang on every side? The footprint question behind `W_FIXTURE_WRONG_ROOM` — and
 * the same predicate `repair` uses to decide it has moved a piece home, so what repair
 * clears is exactly what lint flags.
 *
 * Asking about the footprint rather than the centre matters most at a CORNER: crossing
 * both the x and the y edge leaves as little as a quarter of the area inside while the
 * centre stays comfortably in, which is how a bed with three quarters of itself in three
 * other rooms used to lint clean. Furniture rotation is a quarter-turn
 * (`E_FURN_ROTATE`), so the AABB is the true footprint and no oriented-box machinery is
 * needed. A piece smaller than twice the slack shrinks to its own centre, degrading
 * gracefully to the historical point test rather than becoming impossible to place.
 */
export function rectInRoomBox(fr: BBox, b: RoomBox, slack: number = ROOM_CONTAINMENT_SLACK_MM): boolean {
  const m = Math.min(slack, fr.w / 2, fr.h / 2);
  return rectInsidePolygon({ x: fr.x + m, y: fr.y + m, w: fr.w - 2 * m, h: fr.h - 2 * m }, roomRing(b));
}

/** A winter garden can have a roof, so the overlay checks it for a missing lining. */
export const isOpenAirForHeadroom = (room: RoomName): boolean => openAir(room, "headroom");

/** The same outdoor names for a window's outlook and the other side of a glazed door. */
export const isOpenAirForDaylight = (room: RoomName): boolean => openAir(room, "daylight");

/** Does the room read as a garage (or a carport / parking space)? */
export const isGarage = (room: { label?: string; id: string; uses?: UseKind[] }): boolean =>
  roomUses(room).has("garage");

/** Does the room read as circulation (hall) or an entry/foyer? */
export const isCirculation = (room: { label?: string; id: string; uses?: UseKind[] }): boolean => {
  const u = roomUses(room);
  return u.has("hall") || u.has("circulation") || u.has("entry");
};
