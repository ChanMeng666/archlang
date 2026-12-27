/**
 * The offline dishwasher door experiment (RM9.88) measures closed and open envelopes against
 * furniture, swinging leaves and route lines, with travel supplied only by the caller.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { lint } from "../src/index.js";
// @ts-expect-error Plain Node recipe outside the TypeScript program.
import { dishwasherDoor, main } from "../tools/dishwasher-door/check.mjs";

const file = fileURLToPath(new URL("../tools/dishwasher-door/example.arch", import.meta.url));
const example = readFileSync(file, "utf8");
const contents = example.slice(example.indexOf("furniture"), example.lastIndexOf("}"));
const plan = (body: string) => `plan "Trial" { units mm\n grid 1\n ${body}\n}`;
const device = 'furniture dishwasher id=dw at (0,0) size 450x600 label ""';
const kitchen = (body: string) => plan(`${device}\n ${body}`);
const hits = (state: { hits: { kind: string; id: string }[] }) => state.hits.map((h) => `${h.kind} ${h.id}`);
const allThree = (prefix = "") => [`furniture ${prefix}opposite`, `door ${prefix}entry`, `route ${prefix}walk`];

it("holds the same front at y=600 against a counter, leaf tip and route at y=1100", () => {
  expect(lint(example)).toEqual([]);
  const exact = main([file, "1", "dw", "500", "Synthetic A"]);
  expect(exact).toMatchObject({
    ok: true,
    level: 1,
    id: "dw",
    travel_mm: 500,
    travel_source: "Synthetic A",
    closed: { status: "clear", bounds_mm: { left: 0, top: 0, right: 450, bottom: 600 }, hits: [] },
    open: { status: "clear", bounds_mm: { left: 0, top: 0, right: 450, bottom: 1100 }, hits: [] },
  });
  const short = main([file, "1", "dw", "501"]);
  expect(short.closed.count).toBe(0);
  expect(short.open).toMatchObject({ status: "overlap", new_count: 3, bounds_mm: { bottom: 1101 } });
  expect(hits(short.open)).toEqual(allThree());
  expect(main([file, "1", "dw"])).toMatchObject({
    travel_mm: null,
    travel_source: null,
    closed: { status: "clear" },
    open: { status: "unknown", reason: "missing-travel" },
  });
});

it("neither a catalogue footprint nor a declared front clearance supplies travel", () => {
  const src = plan('furniture dishwasher id=dw at (0,0) label "Model 600" clear front 700');
  const r = dishwasherDoor(src, 1, "dw");
  expect(r.closed.bounds_mm).toEqual({ left: 0, top: 0, right: 600, bottom: 600 });
  expect(r.open).toEqual({ status: "unknown", reason: "missing-travel" });
  expect(dishwasherDoor(src, 1, "dw", 701).open.status).toBe("clear");
});

it.each([
  ["rotate 90", 90, 3899, 5000, 5000, 5450],
  ["rotate 180", 180, 4550, 3899, 5000, 5000],
  ["rotate 270", 270, 5000, 4550, 6101, 5000],
  ["mirror x", 0, 4550, 5000, 5000, 6101],
  ["mirror y", 180, 5000, 3899, 5450, 5000],
  ["rotate 90 mirror x", 90, 3899, 4550, 5000, 5000],
  ["rotate 90 mirror y", 270, 5000, 5000, 6101, 5450],
])("carries a non-square appliance and its three neighbours through %s", (frame, rotate, left, top, right, bottom) => {
  const src = plan(`component unit() { ${contents} }
    place unit() as a at (0,0)
    place unit() as b at (5000,5000) ${frame}`);
  expect(dishwasherDoor(src, 1, "b.dw", 500).open.count).toBe(0);
  const r = dishwasherDoor(src, 1, "b.dw", 501);
  expect(r.rotate).toBe(rotate);
  expect(r.open.bounds_mm).toEqual({ left, top, right, bottom });
  expect(hits(r.open)).toEqual(allThree("b."));
});

it("extends the actual front only, even with a 1 mm lateral overlap", () => {
  const src = plan(`room id=court polygon (-900,-500) (400,-500) (1200,-500) (1200,2100) (-900,2100) label "庭院"
    wall exterior id=shell thickness 100 { (-900,-500) (1200,-500) (1200,2100) (-900,2100) close }
    furniture dishwasher id=dw at (0,0) size 600x450 rotate 90
    furniture counter id=side at (-200,450) size 200x200
    furniture counter id=behind at (600,0) size 300x450
    furniture counter id=across at (-700,449) size 200x200`);
  expect(dishwasherDoor(src, 1, "dw", 500).open.count).toBe(0);
  expect(hits(dishwasherDoor(src, 1, "dw", 501).open)).toEqual(["furniture across"]);
});

it("reads each floor independently, including loop instances with the same label", () => {
  const src = plan(`level 1 { ${device}
    route id=a ped (-1,900) (800,900) }
  level 2 { ${device}
    for i in 0..2 { furniture counter at (i*200,1100) size 200x300 label "同名" }
  }`);
  expect(hits(dishwasherDoor(src, 1, "dw", 501).open)).toEqual(["route a"]);
  expect(hits(dishwasherDoor(src, 2, "dw", 501).open)).toEqual(["furniture counter_2", "furniture counter_3"]);
  expect(() => dishwasherDoor(src, 3, "dw", 501)).toThrow(/Level/);
});

it("checks the arc itself, even when its bounding box overlaps and both radii miss", () => {
  // Relative to the hinge (-480,1740), the nearest corner at (0,1100) is 480 east and 640 north.
  const src = kitchen(`wall interior id=w thickness 100 { (-1000,1740) (2000,1740) }
    door id=d on w at 920 width 800 hinge left swing out`);
  expect(dishwasherDoor(src, 1, "dw", 500).open.count).toBe(0);
  expect(hits(dishwasherDoor(src, 1, "dw", 501).open)).toEqual(["door d"]);
  expect(dishwasherDoor(src.replaceAll("swing out", "swing in"), 1, "dw", 501).open.count).toBe(0);
});

it("finds the slanted radius from (-20,1260) to (460,620) crossing x=450 at y=633 and a third", () => {
  const src = kitchen(`wall interior id=w thickness 100 { (-500,900) (1100,2100) }
    door id=d on w at 1000 width 800 hinge left swing out`);
  expect(dishwasherDoor(src, 1, "dw", 33).open.count).toBe(0);
  expect(hits(dishwasherDoor(src, 1, "dw", 34).open)).toEqual(["door d"]);
});

it("finds the second leaf of a double and discloses a pocket door with no swing", () => {
  const src = kitchen(`wall interior id=w thickness 100 { (-2000,1900) (2000,1900) }
    door id=d double on w at 1500 width 1600 swing out`);
  expect(dishwasherDoor(src, 1, "dw", 500).open.count).toBe(0);
  expect(hits(dishwasherDoor(src, 1, "dw", 501).open)).toEqual(["door d"]);
  const pocket = src.replaceAll("double", "pocket").replaceAll("swing out", "slide left");
  expect(dishwasherDoor(pocket, 1, "dw", 501).open).toMatchObject({ count: 0, doors_without_swing: 1 });
});

it("counts a crossing once even on a loop and distinguishes prior hits, corner contact and a repeated point", () => {
  const src = kitchen(`route id=diag ped (-50,1150) (550,550)
    route id=tangent ped (-150,950) (250,1350)
    route id=along ped (450,1000) (450,500)
    route id=back ped (1,1) (449,200)
    route id=point ped (200,900) (200,900)
    route id=loop ped (-200,900) (500,900) (500,1200) (-200,1200) (-200,900)`);
  const r = dishwasherDoor(src, 1, "dw", 500);
  expect(hits(r.closed)).toEqual(["route back"]);
  expect(hits(r.open)).toEqual(["route diag", "route back", "route loop"]);
  expect(r.open.new_count).toBe(2);
  expect(dishwasherDoor(src, 1, "dw", 501).open.new_count).toBe(3);
});

it("limits details before copying ids and keeps the total", () => {
  const src = kitchen(`furniture counter id=${"a".repeat(150)} at (0,1099) size 200x200
    for i in 0..20 { furniture counter at (i*10,1100) size 10x300 }`);
  const r = dishwasherDoor(src, 1, "dw", 501);
  expect(r.open).toMatchObject({ count: 21, new_count: 21, omitted: 5 });
  expect(r.open.hits).toHaveLength(16);
  expect(r.open.hits[0]).toEqual({ kind: "furniture", id: null, index: 1 });
});

it("refuses an incomplete route scan even where the first segment intersects", () => {
  const src = kitchen(`route id=path ped (-1,800) ${"(500,800) (-1,800) ".repeat(10_000)} (500,800)`);
  expect(() => dishwasherDoor(src, 1, "dw", 501)).toThrow(/segments/);
});

it("never reports clear for a bad plan, wrong target, invalid travel or unused argument", () => {
  expect(dishwasherDoor("broken plan", 1, "dw", 500)).toEqual({ ok: false, error: "E_PARSE" });
  expect(() => dishwasherDoor(example, 1, "opposite", 500)).toThrow(/dishwasher/);
  for (const n of [0, -1, Number.NaN, Infinity, 2 ** 25]) {
    expect(() => dishwasherDoor(example, 1, "dw", n)).toThrow(/range/);
  }
  expect(() => main([file, "1", "dw", "500mm"])).toThrow(/Usage/);
  expect(() => main([file, "1", "dw", "501", "trial", "--width"])).toThrow(/Usage/);
  expect(() => main([file, "1", "dw", "501", "x".repeat(60_000)])).toThrow(/source/);
});
