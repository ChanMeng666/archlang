/**
 * Do two rooms overlap? The one answer that `W_ROOM_OVERLAP` (`src/ir/checks.ts`) and
 * `E_ROOM_FLOOR_OFFSET_OVERLAP` (`src/floor-offset.ts`) give. Charges the step meter for the rings it compares.
 */

import { elementSite } from "../expr.js";
import { polygonsOverlap } from "../geometry/polygon.js";
import { rectsOverlap } from "../geometry/rect.js";
import { roomRing, roomRingSag } from "../geometry/room-ring.js";
import type { RRoom } from "./types.js";

export function roomsOverlap(r1: RRoom, r2: RRoom): boolean {
  const b1 = { x: r1.at.x, y: r1.at.y, w: r1.size.w, h: r1.size.h };
  const b2 = { x: r2.at.x, y: r2.at.y, w: r2.size.w, h: r2.size.h };
  // A polygon room is tested EXACTLY (its own ring against the other's), never by
  // its bounding box — an L and the room tucked into its notch have overlapping
  // boxes and disjoint floors, and a bbox answer there would be a plain lie.
  if (!(r1.poly || r2.poly)) return rectsOverlap(b1, b2);
  if (!rectsOverlap(b1, b2)) return false;
  // A budget crossed here is reported at this pair, never at whichever room came last.
  elementSite(r2);
  // An arc-edged room (card ARC2) is a discretised ring within its chords' sagitta of the curve
  // (`roomRingSag`, at most `ROOM_ARC_MAX_SAG_MM`): two rooms sharing a curve, each cutting it at
  // its own vertices, overlap by up to that much along it, and their common vertices agree to
  // ~1e-12 mm, not always bit for bit. So the pair is held to that sagitta (1 mm at the least;
  // a room with no `edges` has no sagitta, so a plain pair is held to 1 mm). A ring refused as
  // self-intersecting has no winding to read a shared run by (SR.26).
  return polygonsOverlap(
    roomRing(r1),
    roomRing(r2),
    Math.max(1, roomRingSag(r1), roomRingSag(r2)),
    !!(r1.edges || r2.edges),
    !r1._ringRefused && !r2._ringRefused,
  );
}
