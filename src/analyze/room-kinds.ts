/**
 * What a room is used for and which rooms touch, for `lint()` and `describe()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import type { UseKind } from "../ast.js";
import { overlap1d } from "../geometry/rect.js";
import { ringsAdjacent } from "../geometry/rings-adjacent.js";
import { namesOpenAir, type OpenAirContext } from "../vocabulary-match.js";
import { roomRing } from "./rooms.js";
import type { RoomBox } from "./rooms.js";
import { nameOrId } from "../element-name.js";

export type RoomName = { label?: string; id: string; uses?: UseKind[] };

/** As `roomUses` reads: an authored `uses` wins, else its label, else its id. */
export const openAir = (room: RoomName, context?: OpenAirContext): boolean =>
  !(room.uses && room.uses.length > 0) && namesOpenAir(nameOrId(room), context);

/** Does the room read as open to the sky (a terrace, a yard)? */
export const isOpenAir = (room: RoomName): boolean => openAir(room);

/** Do two room rectangles share an edge (touch) within tolerance? A shared corner
 *  alone does not count — the perpendicular overlap must be positive.
 *
 *  With a polygon room on either side the same question is asked of the two RINGS
 *  ({@link ringsAdjacent}): a shared boundary run of positive length, with the two
 *  edges no more than `tol` apart (a partition thickness). Two rectangles keep the
 *  closed-form test below, exactly as before. */
export function roomsAdjacent(a: RoomBox, b: RoomBox, tol: number): boolean {
  if (a.poly || b.poly) return ringsAdjacent(roomRing(a), roomRing(b), tol);
  const vTouch = Math.abs(a.x + a.w - b.x) <= tol || Math.abs(b.x + b.w - a.x) <= tol;
  if (vTouch && overlap1d(a.y, a.y + a.h, b.y, b.y + b.h) > 0) return true;
  const hTouch = Math.abs(a.y + a.h - b.y) <= tol || Math.abs(b.y + b.h - a.y) <= tol;
  if (hTouch && overlap1d(a.x, a.x + a.w, b.x, b.x + b.w) > 0) return true;
  return false;
}
