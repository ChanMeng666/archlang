/**
 * The room schedule as a library caller asks for it.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import { withStepMeter } from "../expr.js";
import type { BandWall } from "../geometry/band.js";
import { type RRoom, checkRoomOverlaps } from "../ir.js";
import {
  type ZoneRef,
  type RoomSchedule,
  measureRoomUnions,
  roomScheduleFromAreas,
  measureRoomAreas,
} from "../sheet-tables.js";

/**
 * Derive the room schedule from the resolved rooms. Pure tallying: area is the room's own
 * area in m² and the net area that shape less what the bands of `walls` (the storey's walls)
 * cover, the same two expressions `describe()` uses, so the table and the semantic summary
 * are one set of numbers.
 *
 * **Without zones** the rows are the rooms in **source order** — unchanged, byte for byte.
 *
 * **With zones** (`zones` given and some room declared inside one) the rows are grouped:
 * one block per innermost zone in the plan's zone-declaration order, then a trailing block
 * of un-zoned rooms. `no` is then the row's position in the TABLE (which is what the
 * number labels), not in the source. A zone that owns no room directly gets no block — a
 * heading with nothing under it would be a lie about the drawing.
 *
 * **Overlapping rooms** count once in the totals, measured under the storey's share of the
 * building's allowance; a cluster past it contributes its rounded rows. Pass `storeys`, the
 * building's storey count (`resolvePlan(source).levels.length`, or 1 for a plan of one storey),
 * for the share the drawn table and `describe()` measure with: without it a storey of a
 * multi-storey plan is measured under the whole allowance, so its total can differ from theirs.
 * The pair tests that find the clusters run under their own allowance, as the resolver runs them
 * before the drawn table measures. The drawn table also charges the storey's other elements, so
 * within that many steps of the allowance's edge this can still measure a cluster it does not.
 */
export function roomSchedule(
  rooms: readonly RRoom[],
  zones?: readonly ZoneRef[],
  // Optional because this is public API that predates net area. Without the walls nothing
  // is known about what stands on the floor, so no row carries `net_area_m2` and there is
  // no net total — omitted, never assumed equal to `area_m2`. Every caller that draws or
  // reports the figures passes the storey's walls; the sheet fit's row count (`planTableRows`)
  // passes none, since no net area changes how many rows the table has.
  walls?: readonly BandWall[],
  storeys?: number,
): RoomSchedule {
  const share = storeys !== undefined && Number.isSafeInteger(storeys) && storeys > 1 ? storeys : 1;
  const tested = withStepMeter(0, () => checkRoomOverlaps(rooms, []));
  const components = "value" in tested ? tested.value : undefined;
  const union = components ? measureRoomUnions(rooms, zones, walls ?? [], share, () => components) : undefined;
  return roomScheduleFromAreas(rooms, zones, measureRoomAreas(rooms, walls), union);
}
