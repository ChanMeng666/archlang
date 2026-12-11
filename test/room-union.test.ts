/** RM9.67 stage A: a total measures covered floor once on its own basis. */
import { expect, it } from "vitest";
import { compile, describe, planToJson, roomSchedule } from "../src/index.js";
import { resolvePlan } from "../src/analyze.js";
import type { RRoom } from "../src/ir/types.js";

const shell = "wall exterior thickness 200 { (0,0) (12000,0) (12000,8000) (0,8000) close }";
const west = 'room id=a at (0,0) size 7000x8000 label "West"';
const east = 'room id=b at (6000,0) size 6000x8000 label "East"';
const plan = (body: string) => `plan "Union" {\n${body}\n}`;
const two = [shell, west, east].join("\n");

it("measures the shell on centrelines and between its inner faces, keeping each room's own readings", () => {
  const source = plan(`schedule rooms\n${two}`);
  const s = describe(source, { facts: ["quantities"], wastePct: 10 });
  expect(s.ok).toBe(true);
  expect(s.totals).toMatchObject({ floor_area_m2: 96, net_floor_area_m2: 92.04 });
  expect(s.caption).toContain("96 m²");
  expect(s.rooms.map((r) => [r.area_m2, r.net_area_m2])).toEqual([
    [56, 53.82],
    [48, 46.02],
  ]);
  expect(s.quantities).toMatchObject({ floor_area_net_m2: 92.04, floor_area_with_waste_m2: 101.24 });
  expect(planToJson(source).json?.total_area).toBe(96);
  const ir = resolvePlan(source).ir!;
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  expect(roomSchedule(rooms, ir.zones, ir.walls)).toMatchObject({ total_m2: 96, net_total_m2: 92.04 });
  expect(compile(source).diagnostics).toContainEqual(
    expect.objectContaining({ code: "W_ROOM_OVERLAP", severity: "warning" }),
  );
});

it("keeps a shared edge disjoint and sums the corrected storeys of a building", () => {
  const adjacent = two.replace("7000x8000", "6000x8000");
  const a = describe(plan(adjacent));
  expect(a.totals).toMatchObject({ floor_area_m2: 96, net_floor_area_m2: 92.04 });
  expect(a.diagnostics.map((d) => d.code)).not.toContain("W_ROOM_OVERLAP");
  const s = describe(plan(`level 1 {\n${two}\n}\nlevel 2 {\n${adjacent}\n}`));
  expect(s.totals.floor_area_all_levels_m2).toBe(192);
  expect(s.caption).toContain("192 m²");
});

it("measures overlaps across zones once for the storey and once within each zone", () => {
  const s = describe(plan(`zone wing {\n${west}\nzone inner {\n${east}\nroom id=c at (6000,0) size 1000x8000\n}\n}`));
  expect(s.zones?.map((z) => [z.path, z.floor_area_m2])).toEqual([
    ["wing", 96],
    ["wing.inner", 48],
  ]);
  expect(s.totals.floor_area_m2).toBe(96);
});

it("uses polygon intersections and true circles and arcs, including a triple overlap", () => {
  // The diagonal cuts the 4x4 square in half. The smaller third floor lies in both.
  const triangle = "room id=t polygon (0,0) (8000,0) (0,8000)";
  const square = "room id=s at (2000,2000) size 4000x4000";
  expect(
    describe(plan([triangle, square, "room id=u at (2000,2000) size 1000x1000"].join("\n"))).totals.floor_area_m2,
  ).toBe(40);
  // A half-disc extends out of a rectangle covering the other half: 8 + 2π m².
  const disk = "room id=c circle at (0,0) radius 2000";
  const half = "room id=h at (0,-2000) size 2000x4000";
  expect(describe(plan([disk, half].join("\n"))).totals.floor_area_m2).toBe(14.28);
  // A half-disc inside the full circle shares its arc boundary.
  const semi = "polygon (-2000,0) arc (2000,0) radius 2000 cw (0,0)";
  const arcs = describe(plan([disk, `room id=d ${semi}`].join("\n")));
  expect(arcs.ok).toBe(true);
  expect(arcs.totals.floor_area_m2).toBe(12.57);
  // Only a quarter of this arc-edged room extends beyond the rectangle.
  expect(describe(plan([half, `room id=d ${semi}`].join("\n"))).totals.floor_area_m2).toBe(11.14);
});

it("measures the lens of two circles in either order", () => {
  const circles = ["room id=a circle at (0,0) radius 2000", "room id=b circle at (2000,0) radius 2000"];
  const lens = 8 * Math.acos(0.5) - 2 * Math.sqrt(3);
  const union = Math.round((8 * Math.PI - lens) * 100) / 100;
  for (const floors of [circles, [...circles].reverse()]) {
    const s = describe(plan(floors.join("\n")));
    expect(s.totals).toMatchObject({ floor_area_m2: union, net_floor_area_m2: union });
  }
});

it("keeps the row sum for a 1 mm overlap below the pair checker’s tolerance", () => {
  const s = describe(plan("room id=a at (0,0) size 5000x10000\nroom id=b at (4999,0) size 5000x10000"));
  expect(s.diagnostics.map((d) => d.code)).not.toContain("W_ROOM_OVERLAP");
  expect(s.totals).toMatchObject({ floor_area_m2: 100, net_floor_area_m2: 100 });
});

it("keeps both rounded rows when the overlap check rejects a sub-tolerance polygon pair", () => {
  const strip = (x: number) => `polygon (${x},0) (${x + 20_000_000},0) (${x + 20_000_000},0.001) (${x},0.001)`;
  const s = describe(plan(`room id=a ${strip(0)}\nroom id=b ${strip(10_000_000)}`));
  expect(s.ok).toBe(true);
  expect(s.diagnostics.map((d) => d.code)).not.toContain("W_ROOM_OVERLAP");
  expect(s.totals).toMatchObject({ floor_area_m2: 0.04, net_floor_area_m2: 0.04 });
});

it("bounds dense distinct overlaps and measures coincident rooms once", () => {
  const pile = (diagonal: boolean) =>
    plan(
      Array.from({ length: 650 }, (_, i) => {
        const offset = diagonal ? i : 0;
        return `room id=r${i} at (${offset},${offset}) size 4000x3000`;
      }).join("\n"),
    );
  const same = describe(pile(false));
  expect(same.ok).toBe(true);
  expect(same.totals.floor_area_m2).toBe(12);
  const distinct = compile(pile(true));
  expect(distinct.svg).not.toBe("");
  expect(distinct.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  expect(distinct.diagnostics.map((d) => d.code)).toContain("W_ROOM_OVERLAP");
  expect(describe(pile(true)).totals).toMatchObject({ floor_area_m2: 7800, net_floor_area_m2: 7800 });
});
