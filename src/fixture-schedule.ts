/**
 * The per-storey FIXTURE SCHEDULE. Read the three furniture facts that describe() reports,
 * before drawing or measuring the sheet. No spatial search or clearance measurements.
 * The step meter charges both scans, the expanded key lengths and each distinct row before insertion.
 */
import type { FurnitureSummary } from "./describe/types.js";
import { nameOrId, writtenLabel } from "./element-name.js";
import { FAMILY_OF } from "./elements/fixtures-glyphs.js";
import { chargeSteps } from "./expr.js";
import type { ResolvedElement, RFurniture, RRoom } from "./ir/types.js";

export interface FixtureScheduleRow {
  room?: string;
  family: string;
  label?: string;
  count: number;
}

interface RoomName {
  name: string;
  shared: boolean;
}

export interface FixtureSchedule {
  rows: FixtureScheduleRow[];
  roomNames: ReadonlyMap<string, RoomName>;
  total: number;
}

/** First occurrence order within each room, including one group for pieces without a room. */
export function fixtureSchedule(elements: readonly ResolvedElement[]): FixtureSchedule {
  chargeSteps(2 * elements.length);
  const rooms = new Map<string | undefined, Map<string, FixtureScheduleRow>>();
  let total = 0;
  for (const el of elements) {
    if (el.kind !== "furniture") continue;
    const piece: Pick<FurnitureSummary, "category" | "room" | "label"> = el as RFurniture;
    const { category, room } = piece;
    const label = writtenLabel(piece);
    // Pay for hashing and copying the full strings even when the drawing clips the cells.
    chargeSteps(1 + category.length + (room?.length ?? 0) + (label?.length ?? 0));
    const family = FAMILY_OF.get(category) ?? category;
    if (family === "floor_lamp") continue;
    total++;
    // Family names are identifiers. Only a non-empty name needs a separator.
    const key = label === undefined ? family : `${family}\u0000${label}`;
    let group = rooms.get(room);
    const existing = group?.get(key);
    if (existing) {
      existing.count++;
      continue;
    }
    // Before insertion, reserve the group, row, flattening, four cells for fit and drawing,
    // the summary copy and five drawn primitives. The drawing budget counts those too.
    chargeSteps(18);
    if (!group) {
      group = new Map();
      rooms.set(room, group);
    }
    group.set(key, {
      ...(room !== undefined ? { room } : {}),
      family,
      ...(label !== undefined ? { label } : {}),
      count: 1,
    });
  }

  // Only rooms represented in this table can make a name ambiguous. Share one entry
  // per name so the second occurrence disambiguates the first, too, without a row search.
  const roomNames = new Map<string, RoomName>();
  const byName = new Map<string, RoomName>();
  for (const el of elements) {
    if (el.kind !== "room") continue;
    chargeSteps(1 + el.id.length);
    if (!rooms.has(el.id)) continue;
    const name = nameOrId(el as RRoom);
    // Reserve the name and ID indexes and one printed cell each for fit and drawing.
    chargeSteps(4 + name.length);
    const other = byName.get(name);
    const entry = other ?? { name, shared: false };
    if (other) entry.shared = true;
    else byName.set(name, entry);
    roomNames.set(el.id, entry);
  }
  const rows: FixtureScheduleRow[] = [];
  for (const group of rooms.values()) for (const row of group.values()) rows.push(row);
  return { rows, roomNames, total };
}
