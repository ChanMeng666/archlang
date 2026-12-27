/** RM9.67 stage A: a total measures covered floor once on its own basis. */
import { resolvePlan } from "../src/resolve-full.js";
import { expect, it } from "vitest";
import { compile, describe, planToJson, roomSchedule } from "../src/index.js";
import { withStepMeter } from "../src/expr.js";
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

const roomsOf = (ir: { elements: readonly { kind: string }[] }) =>
  ir.elements.filter((e): e is RRoom => e.kind === "room");
/** The drawn ROOM SCHEDULE's TOTAL cell (the first number after the TOTAL row's label). */
const drawnTotal = (svg: string): number => {
  const at = svg.indexOf(">TOTAL<");
  expect(at).toBeGreaterThan(-1);
  return Number(/>([0-9.]+)</.exec(svg.slice(at + 7))![1]);
};

it("gives roomSchedule the storey's share of the allowance, so it totals what the drawn table does", () => {
  // RM9.99 (review of #1458): 250 stacked rooms measure as one union under the whole allowance
  // (13.74 m²), but each storey of a two-storey plan has half, where the drawn table and
  // describe() keep the row sums (3000 m²); the public wrapper measured 13.74 there.
  const stack = Array.from({ length: 250 }, (_, i) => `room id=r${i} at (${i},${i}) size 4000x3000`).join("\n");
  const source = plan(`schedule rooms\nlevel 1 {\n${stack}\n}\nlevel 2 {\nroom id=t at (0,0) size 1000x1000\n}`);
  const drawn = compile(source, { noCache: true }).pages!.map((p) => drawnTotal(p.svg));
  expect(drawn).toEqual([3000, 1]);
  expect(describe(source).levels!.map((l) => l.totals.floor_area_m2)).toEqual(drawn);
  const { levels } = resolvePlan(source);
  const scheduled = levels.map(({ ir }) => roomSchedule(roomsOf(ir), ir.zones, ir.walls, levels.length).total_m2);
  expect(scheduled).toEqual(drawn);
  // Without the count a storey is measured under the whole allowance, as a one-storey plan is.
  const ground = levels[0]!.ir;
  expect(roomSchedule(roomsOf(ground), ground.zones, ground.walls).total_m2).toBe(13.74);
  expect(describe(plan(stack)).totals.floor_area_m2).toBe(13.74);
  // A count that is no storey count is read as one storey.
  for (const odd of [0, -2, 1.5, Number.NaN, Number.POSITIVE_INFINITY])
    expect(roomSchedule(roomsOf(ground), ground.zones, ground.walls, odd).total_m2).toBe(13.74);
});

/** `n` slanted rooms, each 1 mm up and right of the last: their pair tests are exact polygon tests. */
const slanted = (n: number) =>
  Array.from(
    { length: n },
    (_, i) =>
      `room id=r${i} polygon (${i},${i}) (${4000 + i},${i}) (${5000 + i},${3000 + i}) (${1000 + i},${3000 + i})`,
  ).join("\n");

it("runs roomSchedule's pair tests under their own allowance, as the resolver runs them before the table", () => {
  // The exact polygon pair tests spent the storey's allowance inside the wrapper, so it kept the
  // row sums where describe() measured the union.
  const source = plan(slanted(250));
  expect(describe(source).totals.floor_area_m2).toBe(13.49);
  const ir = resolvePlan(source).ir!;
  expect(roomSchedule(roomsOf(ir), ir.zones, ir.walls, 1).total_m2).toBe(13.49);
});

it("charges roomSchedule's pair tests to a step meter of its own, never to the caller's", { timeout: 60_000 }, () => {
  // A work count, not a time. 650 slanted rooms' exact pair tests charge 422,499 steps. The wrapper
  // runs them under a meter of their own, capped at MAX_EVAL_STEPS, so a caller's meter sees none
  // of them. Without it they land on whatever meter is active: here the caller's (422,499), and
  // outside any resolution on none at all, so n² exact tests would run unbounded.
  const ir = resolvePlan(plan(slanted(650))).ir!;
  const caller = withStepMeter(0, () => roomSchedule(roomsOf(ir), ir.zones, ir.walls, 1));
  expect(caller).toMatchObject({ used: 0, value: { total_m2: 7800 } });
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
  // The public wrapper's union sweep stops at the same allowance and keeps the row sums. These are
  // rectangles, whose pair tests charge no step: the pair-test meter is pinned by the test above.
  const ir = resolvePlan(pile(true)).ir!;
  expect(roomSchedule(roomsOf(ir), ir.zones, ir.walls, 1)).toMatchObject({ total_m2: 7800, net_total_m2: 7800 });
});

it("keeps printed totals at exactly one millimetre and counts every pair past the warning limit", () => {
  for (const [start, overlap] of [
    [3999.601, false],
    [3999.6, false],
    [3999.599, true],
  ] as const) {
    const a = "room id=a at (0.3,0) size 4000.3x12000";
    const b = `room id=b at (${start},0) size 4000x12000`;
    const s = describe(plan(`schedule rooms\n${a}\n${b}`));
    expect(s.ok).toBe(true);
    expect(s.diagnostics.some((d) => d.code === "W_ROOM_OVERLAP")).toBe(overlap);
    const total = overlap ? 95.99 : 96;
    expect(s.totals).toMatchObject({ floor_area_m2: total, net_floor_area_m2: total });

    // 21 coincident rooms give 210 pairs. The last room adds either zero or 21.
    const pile = Array.from({ length: 21 }, (_, i) => a.replace("id=a", `id=a${i}`));
    const many = describe(plan([...pile, b].join("\n")));
    expect(many.ok).toBe(true);
    const warnings = many.diagnostics.filter((d) => d.code === "W_ROOM_OVERLAP");
    expect(warnings).toHaveLength(201);
    expect(warnings[200]!.message).toContain(`and ${overlap ? 31 : 10} more room pairs overlap`);
    expect(many.totals).toMatchObject({ floor_area_m2: total, net_floor_area_m2: total });
  }
});

it("prints the same area on either side of the origin with an extra collinear vertex", () => {
  for (const t of [0, 33_000_000, -33_000_000]) {
    const x = t + 1045.001,
      y = t + 999.999;
    const points = [`(${t},${t})`, `(${t + 500},${t})`, `(${x},${t})`, `(${x},${y})`, `(${t},${y})`];
    for (const pts of [points, [...points].reverse()]) {
      const s = describe(plan(`schedule rooms\nroom id=a polygon ${pts.join(" ")}`));
      expect(s.ok).toBe(true);
      expect(s.rooms).toMatchObject([{ area_m2: 1.04, net_area_m2: 1.04 }]);
      expect(s.schedule).toMatchObject([{ area_m2: 1.04, net_area_m2: 1.04 }]);
      expect(s.totals).toMatchObject({ floor_area_m2: 1.04, net_floor_area_m2: 1.04 });
    }
  }
});

it("preserves the strict millimetre threshold when placing, turning and reflecting a room pair", () => {
  for (const [x, overlap] of [
    [3999.201, false],
    [3999.2, false],
    [3999.199, true],
  ] as const) {
    const pair = `room id=a at (0.2,0) size 4000x12000
      room id=b at (${x},0) size 4000x12000`;
    const check = (body: string) => {
      const s = describe(plan(`schedule rooms\n${body}`));
      expect(s.ok).toBe(true);
      expect(s.diagnostics.some((d) => d.code === "W_ROOM_OVERLAP")).toBe(overlap);
      const total = overlap ? 95.99 : 96;
      expect(s.totals).toMatchObject({ floor_area_m2: total, net_floor_area_m2: total });
    };
    check(pair);
    for (const t of [0, 10_000_000, 33_000_000, -33_000_000]) {
      for (const angle of [0, 90, 180, 270]) {
        for (const mirror of ["", " mirror x"]) {
          check(`component u() { ${pair} }
            place u() as g at (${t + 0.1},${t}) rotate ${angle}${mirror}`);
        }
      }
    }
  }
});
