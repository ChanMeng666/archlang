/**
 * The room filter over a `describe()` summary: which rows of a finished {@link SceneSummary} belong to
 * the named rooms. It computes no fact; every row it keeps is the summary's own.
 */
import { outsideConnectors } from "../../site-shared/outside-connectors.js";
import type { FreedomElement, FreedomReport, SceneSummary } from "./types.js";

/** Tally a {@link FreedomReport} bucket without fighting the placement unions. */
const bump = (bucket: object, key: string): void => {
  const b = bucket as Record<string, number>;
  b.total = (b.total ?? 0) + 1;
  b[key] = (b[key] ?? 0) + 1;
};

/** Re-tally a {@link FreedomReport} over just the surviving elements, so a narrowed
 *  summary's counts describe what it actually lists (never the whole plan). */
function recountFreedom(elements: FreedomElement[], walls: FreedomReport["walls"]): FreedomReport {
  const f: FreedomReport = {
    rooms: { total: 0, absolute: 0, relational: 0, strip: 0 },
    openings: { total: 0, attached: 0, absolute: 0 },
    furniture: { total: 0, anchored: 0, againstWall: 0, absolute: 0 },
    elements,
    // No row lists a wall, so the storey's count stays as it is: absent, it would say no wall is derived.
    ...(walls ? { walls } : {}),
  };
  for (const el of elements) {
    if (el.kind === "room") bump(f.rooms, el.placement);
    else if (el.kind === "furniture") bump(f.furniture, el.placement === "against-wall" ? "againstWall" : el.placement);
    else bump(f.openings, el.placement);
  }
  return f;
}

/**
 * `describe --room a,b` — keep only the named rooms and the elements that TOUCH them
 * (a door/opening whose `between` names a kept room, a window/furniture whose host room
 * is kept, or a window whose room was not read: `room_omitted`), plus the access/circulation/freedom rows for those elements.
 *
 * Deliberately NOT narrowed: `bbox`/`bbox_outer`, `totals`, `caption` and each room's `adjacent`
 * list. Those are facts about the whole plan, and an agent reading one room still needs
 * to know the plan is 8 rooms wide and what its neighbours are called — silently
 * rewriting them to the selection would make a narrowed read lie about the building.
 * `levels` and the opt-in facts are not narrowed either; for a room on another storey, narrow with
 * `describeLevel` first. `ok` and `diagnostics` stay the whole plan's: a display filter never
 * changes a verdict. An id the summary does not list keeps nothing: the caller refuses it first.
 *
 * Behind `archlang describe --room` and the MCP `describe` tool's `room`, so the two cannot disagree.
 */
export function describeRooms(s: SceneSummary, ids: readonly string[]): SceneSummary {
  const keep = new Set(ids);
  const outside = keep.has("exterior") ? outsideConnectors(s.access.edges) : undefined;
  const touches = (spaces: readonly string[], out = false): boolean =>
    spaces.some((x, i) => !(out && i === 0) && keep.has(x));

  const rooms = s.rooms.filter((r) => keep.has(r.id));
  const doors = s.doors.filter((d) => touches(d.between, outside?.has(d.id)));
  const windows = s.windows.filter((w) => w.room_omitted || (w.room !== null && keep.has(w.room)));
  const openings = s.openings.filter((o) => touches(o.between, outside?.has(o.id)));
  // Furniture is attributed by its declared `in <room>` clause — describe() carries no
  // position for it, so a fixture with no owning room cannot be tied to a kept room.
  const furniture = s.furniture.filter((f) => f.room !== undefined && keep.has(f.room));

  // A freedom row survives iff its element did (kind+id — ids are unique per kind).
  const kept = new Set<string>([
    ...rooms.map((r) => `room:${r.id}`),
    ...doors.map((d) => `door:${d.id}`),
    ...windows.map((w) => `window:${w.id}`),
    ...openings.map((o) => `opening:${o.id}`),
    ...furniture.map((f) => `furniture:${f.id}`),
  ]);
  const connectorIds = new Set<string>([...doors.map((d) => d.id), ...openings.map((o) => o.id)]);

  return {
    ...s,
    rooms,
    doors,
    windows,
    openings,
    furniture,
    ...(s.schedule_fixtures
      ? { schedule_fixtures: s.schedule_fixtures.filter((r) => r.room !== undefined && keep.has(r.room)) }
      : {}),
    access: {
      ...s.access,
      entrances: s.access.entrances.filter((id) => connectorIds.has(id)),
      edges: s.access.edges.filter((e) => touches(e.between, e.exterior)),
      rooms: s.access.rooms.filter((r) => keep.has(r.id)),
    },
    circulation:
      s.circulation === null
        ? null
        : {
            ...s.circulation,
            rooms: s.circulation.rooms.filter((r) => keep.has(r.roomId)),
            routes: s.circulation.routes.filter((r) => keep.has(r.fromRoomId) || keep.has(r.toRoomId)),
          },
    input_graph: Object.fromEntries(Object.entries(s.input_graph).filter(([id]) => keep.has(id))),
    freedom: recountFreedom(
      s.freedom.elements.filter((el) => kept.has(`${el.kind}:${el.id}`)),
      s.freedom.walls,
    ),
  };
}
