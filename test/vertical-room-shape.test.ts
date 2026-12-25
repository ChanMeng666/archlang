/**
 * **A stair, lift or escalator belongs to a room only where that room's FLOOR is, never its bounding box.**
 *
 * `roomOfVertical` (what `describe().verticals[].room` and the shaft graph's per-storey
 * `stops[].room` report) used to test its point against each room's RECTANGLE, its
 * bounding box, which for a concave `polygon` room includes the notch. A stair standing in
 * the notch of an L, on nobody's floor, was reported as inside the L. It now asks the
 * room's shape (`pointInPolygon` on the ring, else `pointInRect`: the containment
 * `pointInRoomBox` computes, spelled out to keep `vertical.ts` off the analyze import
 * cycle); a rectangle is its own shape, so a rectangular plan answers exactly as before,
 * closed bounds included.
 *
 * Which point: a lift's or an escalator's footprint centre; a stair's, the floor beyond the edge it
 * is stepped onto, then its own side of that edge, then its centre (RM9.567,
 * `test/stair-room-at-edge.test.ts`). Every stair here has all three on one floor, or on none.
 */

import { describe as suite, expect, it } from "vitest";
import { describe as describePlan, lint } from "../src/index.js";

/** An L: 8000×8000 with the south-east 4000×4000 quadrant cut out (the notch). */
const L_ROOM = `room id=ell polygon (0,0) (8000,0) (8000,4000) (4000,4000) (4000,8000) (0,8000) label "L"`;

const plan = (rooms: string, stair: string): string => `plan "t" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
  ${rooms}
  ${stair}
}`;

/** The one vertical's reported room. */
function roomOf(src: string): string | null {
  const s = describePlan(src);
  expect(s.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  expect(s.verticals).toHaveLength(1);
  return s.verticals![0]!.room;
}

suite("roomOfVertical asks the room's shape, not its bounding box", () => {
  it("a stair in the notch of an L-shaped polygon room is NOT that room's", () => {
    // Footprint centre (5950, 6000): inside the L's bounding box, outside its floor.
    expect(roomOf(plan(L_ROOM, `stair id=st at (5500,5000) size 900x2000 dir up`))).toBeNull();
  });

  it("a stair inside the L IS that room's", () => {
    // Footprint centre (1450, 6000): in the L's west leg.
    expect(roomOf(plan(L_ROOM, `stair id=st at (1000,5000) size 900x2000 dir up`))).toBe("ell");
  });

  it("the notch stair is claimed by the room that actually fills the notch", () => {
    const rooms = `${L_ROOM}\n  room id=nook at (4000,4000) size 4000x4000 label "Nook"`;
    expect(roomOf(plan(rooms, `stair id=st at (5500,5000) size 900x2000 dir up`))).toBe("nook");
  });

  it("a circle room: a lift in its bounding-box corner is not on its floor", () => {
    const circle = `room id=drum circle at (4000,4000) radius 4000 label "Drum"`;
    // Centre (600, 600): inside the 0..8000 box, ~4808 mm from the circle's centre.
    expect(roomOf(plan(circle, `elevator id=lift at (100,100) size 1000x1000`))).toBeNull();
    expect(roomOf(plan(circle, `elevator id=lift at (3500,3500) size 1000x1000`))).toBe("drum");
  });

  it("control: a rectangle room keeps the closed-bounds answer, edge included", () => {
    const rect = `room id=hall at (0,0) size 8000x8000 label "Hall"`;
    // The notch position is floor for a rectangle of the same extent.
    expect(roomOf(plan(rect, `stair id=st at (5500,5000) size 900x2000 dir up`))).toBe("hall");
    // Centre exactly on the east edge (x = 8000): closed bounds count it inside.
    expect(roomOf(plan(rect, `stair id=st at (7550,3000) size 900x2000 dir up`))).toBe("hall");
    // Just past it: outside.
    expect(roomOf(plan(rect, `stair id=st at (7600,3000) size 900x2000 dir up`))).toBeNull();
  });
});

/**
 * **Consequence, pinned because it reads as a false alarm: a storey reached only by a shaft
 * that lands in a notch no room covers gets `W_NO_ENTRANCE`.**
 *
 * The upper storey's stair stands in the notch of the L, so its stop has `room: null` (the
 * rule above). `verticalReach` still counts the storey reachable — `describe` lists it in
 * `vertical.reachable_levels` — but it records an arrival room only for a non-null stop, and
 * `no-entrance` stands down only when the storey has an arrival room. Nothing at the landing
 * is floor, so nothing can be arrived in, and the storey is flagged as having no way in
 * although the shaft reaches it. That is the current rule working as written, not a bug in
 * it; the message is what misleads (see `docs/backlog.md`). Before the shape-aware
 * `roomOfVertical` the L's bounding box claimed the landing and the warning was silent.
 */
suite("a shaft landing in an unroomed notch leaves its storey with no arrival room", () => {
  const twoStorey = (upperRooms: string): string => `plan "t" {
  units mm
  level 1 "Ground" {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
    room id=hall at (0,0) size 8000x8000 label "Hall"
    door id=front on shell at 2000 width 1000 swing into hall
    stair id=st at (5500,5000) size 900x2000 dir up
  }
  level 2 "Upper" {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
    ${upperRooms}
    stair id=st at (5500,5000) size 900x2000 dir up
  }
}`;
  const noEntranceLevels = (src: string): (number | undefined)[] =>
    lint(src)
      .filter((d) => d.code === "W_NO_ENTRANCE")
      .map((d) => d.level);
  const stopRooms = (src: string): (string | null)[][] | undefined =>
    describePlan(src).vertical?.connections.map((c) => c.stops.map((st) => st.room));

  it("the notch landing: reachable by the shaft, yet W_NO_ENTRANCE on that storey", () => {
    const src = twoStorey(L_ROOM);
    const s = describePlan(src);
    expect(s.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(s.vertical?.reachable_levels).toEqual([1, 2]);
    expect(stopRooms(src)).toEqual([["hall", null]]);
    expect(noEntranceLevels(src)).toEqual([2]);
  });

  it("control: a room filling the notch is the arrival room, and the warning stands down", () => {
    const src = twoStorey(`${L_ROOM}\n    room id=nook at (4000,4000) size 4000x4000 label "Nook"`);
    expect(stopRooms(src)).toEqual([["hall", "nook"]]);
    expect(noEntranceLevels(src)).toEqual([]);
  });
});
