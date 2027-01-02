/**
 * `room … floor_offset <mm>` (#2693): parse, resolve, describe, Plan JSON, fmt, drawing, overlay.
 * Expected numbers are worked by hand from the plan beside them.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe, format, planFromJson, planToJson } from "../src/index.js";
import { resolvePlan } from "../src/index.js";
import type { RRoom } from "../src/ir.js";

const plan = (body: string, head = ""): string => `plan "F" {\n  units mm\n${head}${body}\n}\n`;

const HOUSE = plan(
  `  height 3200
  room id=living at (0,0) size 4000x4500 label "Living" uses living
  room id=kitchen right-of living gap 0 size 3000x4500 label "Kitchen" uses kitchen floor_offset 300
  room id=bath below kitchen gap 0 size 3000x2000 label "Bath" uses bath floor_offset 280
  walls from rooms exterior 150 partition 100
  opening id=pass between living and kitchen at center width 1600
  door id=bathdoor between kitchen and bath at center width 800 swing into bath`,
);

suite("`floor_offset` on every room form", () => {
  it.each([
    ["rectangle", `room id=k at (0,0) size 3000x3000 floor_offset 300`],
    ["relational", `room id=a at (0,0) size 3000x3000\n  room id=k right-of a size 3000x3000 floor_offset 300`],
    ["polygon", `room id=k polygon (0,0) (3000,0) (3000,3000) (0,3000) floor_offset 300`],
    ["circle", `room id=k circle at (1500,1500) radius 1500 floor_offset 300`],
    ["strip", `strip right at (0,0) gap 0 height 3000 {\n    room id=k size 3000 floor_offset 300\n  }`],
  ] as const)("%s", (_name, body) => {
    const src = plan(`  ${body}`);
    const r = compile(src, { noCache: true });
    expect(r.errors).toEqual([]);
    const rooms = resolvePlan(src).ir!.elements.filter((e): e is RRoom => e.kind === "room");
    expect(rooms.find((x) => x.id === "k")!.floorOffset).toBe(300);
  });

  it("accepts a negative offset and an expression", () => {
    const src = plan(`  let d = 150\n  room id=k at (0,0) size 3000x3000 floor_offset -d`);
    expect(compile(src, { noCache: true }).errors).toEqual([]);
    const room = resolvePlan(src).ir!.elements.find((e): e is RRoom => e.kind === "room")!;
    expect(room.floorOffset).toBe(-150);
  });

  it("is not grid-snapped", () => {
    const src = plan(`  grid 100\n  room id=k at (0,0) size 3000x3000 floor_offset 305`);
    const room = resolvePlan(src).ir!.elements.find((e): e is RRoom => e.kind === "room")!;
    expect(room.floorOffset).toBe(305);
  });
});

suite("`floor_offset` refusals", () => {
  it("refuses a magnitude at least the storey height", () => {
    const src = plan(`  height 3000\n  room id=k at (0,0) size 3000x3000 floor_offset 3000`);
    expect(compile(src, { noCache: true }).diagnostics.map((d) => d.code)).toContain("E_ROOM_FLOOR_OFFSET");
  });

  it("refuses overlapping rooms at different offsets", () => {
    const src = plan(`  room id=a at (0,0) size 3000x3000\n  room id=b at (1000,0) size 3000x3000 floor_offset 300`);
    expect(compile(src, { noCache: true }).diagnostics.map((d) => d.code)).toContain("E_ROOM_FLOOR_OFFSET_OVERLAP");
  });
});

suite("`floor_offset` facts, print and Plan JSON", () => {
  it("opens heights.rooms with offset, elevation and clear height", () => {
    const d = describe(HOUSE);
    expect(d.heights).toBeDefined();
    const kitchen = d.heights!.rooms!.find((r) => r.id === "kitchen")!;
    expect(kitchen.floor_offset).toBe(300);
    expect(kitchen.elevation).toBe(300);
    // The storey reports no clear height of its own, so the room is given none.
    expect(kitchen.clear_height).toBeUndefined();
    const living = d.heights!.rooms!.find((r) => r.id === "living")!;
    expect(living.floor_offset).toBe(0);
    expect(living.elevation).toBe(0);
  });

  it("does not open heights on a plan that writes no floor_offset", () => {
    const src = plan(`  room id=a at (0,0) size 3000x3000`);
    expect(describe(src).heights).toBeUndefined();
  });

  it("round-trips through fmt and Plan JSON", () => {
    const src = plan(`  room id=k at (0,0) size 3000x3000 floor_offset -150`);
    expect(format(src)).toContain("floor_offset -150");
    const json = planToJson(src);
    expect(json.json!.rooms![0]!.floor_offset).toBe(-150);
    const back = planFromJson(json.json!);
    expect(back.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(compile(back.source!, { noCache: true }).svg).toBe(compile(src, { noCache: true }).svg);
  });

  it("round-trips an opening that writes no `head`, which ends at the top of its wall", () => {
    const sunken = plan(
      `  height 3000
  room id=a at (0,0) size 4000x4000 floor_offset -400
  room id=b at (4000,0) size 4000x4000 floor_offset -400
  walls from rooms exterior 200 partition 100
  opening id=pass between a and b at center width 1600`,
    );
    for (const src of [HOUSE, sunken]) {
      const json = planToJson(src).json!;
      expect(json.openings!.find((o) => o.id === "pass")).not.toHaveProperty("head");
      const back = planFromJson(json);
      const again = compile(back.source!, { noCache: true });
      expect(again.errors).toEqual([]);
      expect(again.svg).toBe(compile(src, { noCache: true }).svg);
      expect(describe(back.source!).openings).toEqual(describe(src).openings);
      expect(describe(back.source!).heights).toEqual(describe(src).heights);
      expect(planToJson(back.source!).json).toEqual(json);
    }
  });

  it("reports nothing of its own on a plan without the clause", () => {
    const codes = (src: string) => compile(src, { noCache: true }).diagnostics.map((d) => d.code);
    // Two rooms 1 m into each other: the one warning that was always theirs. With the clause there is one more.
    const overlap = plan(`  room id=a at (0,0) size 3000x3000\n  room id=b at (2000,0) size 3000x3000`);
    expect(codes(overlap)).toEqual(["W_ROOM_OVERLAP"]);
    expect(codes(overlap.replace(/\n}\n$/, " floor_offset 300\n}\n"))).toEqual([
      "W_ROOM_OVERLAP",
      "E_ROOM_FLOOR_OFFSET_OVERLAP",
    ]);
    // A head above its wall keeps the sentence and the fix it had.
    const tall = plan(
      `  height 3000\n  room id=a at (0,0) size 3000x3000\n  walls from rooms exterior 200 partition 100\n  window id=w on a.top at center width 1000 head 3200`,
    );
    const [d, ...rest] = compile(tall, { noCache: true }).diagnostics.filter((x) => x.severity === "error");
    expect(rest).toEqual([]);
    expect(d!.message).toBe(
      'Window "w" has a `head` of 3200 mm but its host wall is only 3000 mm tall — the opening would run out through the top of the wall',
    );
    expect(d!.fixes!.map((f) => f.title)).toEqual(["lower the head to the wall's own height (3000 mm)"]);
  });
});

suite("`floor_offset` draws nothing new", () => {
  it("leaves the plan byte-identical to the same rooms without the clause", () => {
    const withOff = compile(HOUSE, { noCache: true });
    expect(withOff.errors).toEqual([]);
    const plain = compile(HOUSE.replace(/ floor_offset -?\d+/g, ""), { noCache: true });
    expect(withOff.svg).toBe(plain.svg);
  });
});

suite("`floor_offset` stays a name", () => {
  it("parses room id=floor_offset", () => {
    const src = plan(`  room id=floor_offset at (0,0) size 3000x3000`);
    expect(compile(src, { noCache: true }).errors).toEqual([]);
  });

  it("parses a binding named floor_offset", () => {
    const src = plan(
      `  let floor_offset = 2\n  room id=a at (0,0) size 3000x3000\n  column at (100,100) size floor_offset x 200`,
    );
    expect(compile(src, { noCache: true }).errors).toEqual([]);
  });
});
