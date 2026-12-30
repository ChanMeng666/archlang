/**
 * `room … floor_offset <mm>` (#2693): parse, resolve, describe, Plan JSON, fmt, drawing, overlay.
 * Expected numbers are worked by hand from the plan beside them.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe, format, lint, planFromJson, planToJson } from "../src/index.js";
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
    expect(kitchen.clear_height).toBe(2900);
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

  it("keeps lint of a plan without the clause unchanged in spirit: no new codes", () => {
    const src = plan(`  room id=a at (0,0) size 4000x3000\n  walls from rooms exterior 200 partition 100`);
    expect(lint(src).filter((d) => d.code?.includes("FLOOR_OFFSET"))).toEqual([]);
  });
});

suite("`floor_offset` drawing and overlay", () => {
  it("draws a change-of-level line and prints no number by default", () => {
    const withOff = compile(HOUSE, { noCache: true });
    expect(withOff.errors).toEqual([]);
    expect(withOff.svg).not.toMatch(/\+0\.30|±0\.00/);
    const plain = compile(HOUSE.replace(/ floor_offset -?\d+/g, ""), { noCache: true });
    expect(withOff.svg).not.toBe(plain.svg);
  });

  it("prints level tags only under --overlay floor-levels", () => {
    const tagged = compile(HOUSE, { noCache: true, overlays: ["floor-levels"] });
    expect(tagged.svg).toContain("+0.30");
    expect(tagged.svg).toContain("+0.28");
    expect(tagged.svg).toContain("±0.00");
    const untagged = compile(HOUSE, { noCache: true });
    expect(untagged.svg).not.toContain("+0.30");
  });

  it("leaves a plan without the clause byte-identical with the overlay on or off", () => {
    const src = plan(`  room id=a at (0,0) size 4000x3000\n  walls from rooms exterior 200 partition 100`);
    const a = compile(src, { noCache: true }).svg;
    const b = compile(src, { noCache: true, overlays: ["floor-levels"] }).svg;
    expect(b).toBe(a);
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
