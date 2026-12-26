/**
 * The per-storey FIXTURE SCHEDULE. Read the three furniture facts that describe() reports,
 * before drawing or measuring the sheet. No spatial search or clearance measurements.
 * The step meter charges one scan, the expanded key lengths and each distinct row before insertion.
 */
import type { FurnitureSummary } from "./describe/types.js";
import { FAMILY_OF } from "./elements/fixtures-glyphs.js";
import { chargeSteps } from "./expr.js";
import type { ResolvedElement, RFurniture } from "./ir/types.js";

export interface FixtureScheduleRow {
  room?: string;
  family: string;
  label?: string;
  count: number;
}

export interface FixtureSchedule {
  rows: FixtureScheduleRow[];
  total: number;
}

/** First occurrence order within each room, including one group for pieces without a room. */
export function fixtureSchedule(elements: readonly ResolvedElement[]): FixtureSchedule {
  chargeSteps(elements.length);
  const rooms = new Map<string | undefined, Map<string, FixtureScheduleRow>>();
  let total = 0;
  for (const el of elements) {
    if (el.kind !== "furniture") continue;
    const { category, room, label }: Pick<FurnitureSummary, "category" | "room" | "label"> = el as RFurniture;
    // Pay for hashing and copying the full strings even when the drawing clips the cells.
    chargeSteps(1 + category.length + (room?.length ?? 0) + (label?.length ?? 0));
    const family = FAMILY_OF.get(category) ?? category;
    if (family === "floor_lamp") continue;
    total++;
    // Family names are identifiers, so the first NUL separates any label (including empty)
    // unambiguously. No separator means the author wrote no label at all.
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
  const rows: FixtureScheduleRow[] = [];
  for (const group of rooms.values()) for (const row of group.values()) rows.push(row);
  return { rows, total };
}
