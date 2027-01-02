/** Local clearance at a step in a furniture outline (RM9.960). */
import { expect, it } from "vitest";
import { compile, describe, lint, makeVirtualWorld, repair } from "../src/index.js";

const plan = (body: string) => `plan "Kitchen" {\n${body}\n}`;
const placed = (body: string, turn: number, mirror: boolean) =>
  plan(`component kit() {
    ${body}
  }
  place kit() as a at (5000,5000) rotate ${turn}${mirror ? " mirror x" : ""}`);
const frames = [0, 90, 180, 270].flatMap((turn) => [false, true].map((mirror) => ({ turn, mirror })));

function facts(src: string) {
  expect(compile(src).errors).toEqual([]);
  const result = describe(src, { facts: ["clearances"] });
  expect(result.ok).toBe(true);
  return result.clearances!;
}

const opening = `wall id=w interior thickness 100 { (0,0) (4000,0) }
opening on w at 2000 width 2600
`;
const lip = (y: number) => `(800,100) (1400,100) (1400,${y}) (3100,${y}) (3100,900) (800,900)`;
const atDoor = (points: string) => `${opening}furniture island id=i polygon ${points}`;
const splitDoor = (y: number) => `${opening}furniture island id=i at (800,100) size 600x800
furniture island id=j at (1400,${y}) size 1700x${900 - y}`;
const reverse = (points: string) => points.split(" ").reverse().join(" ");

function passage(src: string) {
  const stretch = facts(src).doorways[0]!.stretch!;
  const warnings = lint(src).filter((d) => d.code === "W_DOORWAY_BLOCKED");
  return { clear: stretch.clear_mm, warnings: warnings.length };
}

it.each(frames)("measures each step at a wide opening, turn $turn mirror $mirror", ({ turn, mirror }) => {
  // The approach ends at 350. Only the short arm reaches far enough, leaving 1400 to 3300.
  const expected = { clear: 1900, warnings: 0 };
  for (const body of [splitDoor(349), atDoor(lip(349)), atDoor(reverse(lip(349)))]) {
    expect(passage(placed(body, turn, mirror))).toEqual(expected);
  }
});

it.each([348, 348.999, 349, 349.001, 350])("tests the approach tolerance at y = %s", (y) => {
  const expected = y < 349 ? { clear: 200, warnings: 1 } : { clear: 1900, warnings: 0 };
  expect(passage(plan(splitDoor(y)))).toEqual(expected);
  expect(passage(plan(atDoor(lip(y))))).toEqual(expected);
});

it("keeps the opening clear in repair and counts the remaining blocker only once", () => {
  const src = plan(atDoor(lip(349)));
  expect(repair(src).unresolved).toEqual([]);
  expect(facts(src).doorways[0]!.stretch?.pieces).toEqual(["i"]);
  expect(repair(plan(atDoor(lip(348)))).unresolved.map((r) => r.id)).toEqual(["i"]);
});

it("leaves the gap between two deep ends, even with an extra point along the lip", () => {
  const points = "(800,100) (1400,100) (1400,349) (1400.5,349) (2700,349) (2700,100) (3100,100) (3100,900) (800,900)";
  const boxes = `${opening}furniture island at (800,100) size 600x800
    furniture island at (1400,349) size 1300x551
    furniture island at (2700,100) size 400x800`;
  for (const body of [boxes, atDoor(points), atDoor(reverse(points))]) {
    expect(passage(plan(body))).toEqual({ clear: 1300, warnings: 0 });
  }
});

const glass = `wall id=w exterior thickness 200 { (0,0) (4000,0) }
window on w at 2500 width 1000 sill 0
`;
const step = (end: number, y: number) => `(0,100) (${end},100) (${end},${y}) (3500,${y}) (3500,800) (0,800)`;
const atGlass = (points: string, kind = "island") => `${glass}furniture ${kind} polygon ${points}`;
const splitGlass = (end: number, y: number) => `${glass}furniture island at (0,100) size ${end}x700
furniture island at (${end},${y}) size ${3500 - end}x${800 - y}`;

function cover(src: string, mm: number, across = 200) {
  const units = facts(src).low_units ?? [];
  const warnings = lint(src).filter((d) => d.code === "W_FURNITURE_OVER_WINDOW");
  expect(units.flatMap((u) => u.windows)).toEqual(
    mm ? [{ window: expect.any(String), window_width_mm: 1000, covered_mm: mm, across_mm: across }] : [],
  );
  expect(warnings).toHaveLength(mm ? 1 : 0);
  if (mm) expect(warnings[0]!.message).toContain(`stands against ${mm} mm`);
}

it.each(frames)("measures contact under the glass, turn $turn mirror $mirror", ({ turn, mirror }) => {
  for (const end of [500, 2400]) {
    const points = step(end, 250);
    for (const body of [splitGlass(end, 250), atGlass(points), atGlass(reverse(points))]) {
      cover(placed(body, turn, mirror), end === 500 ? 0 : 400);
    }
  }
});

it.each([129.999, 130, 130.001])("checks the wall allowance at y = %s with contact ending at the jamb", (y) => {
  for (const body of [splitGlass(2000, y), atGlass(step(2000, y))]) {
    cover(plan(body), y <= 130 ? 1000 : 0, 170);
  }
});

it("counts two separate contacts once each and leaves the middle of the window clear", () => {
  const points = "(0,100) (2100,100) (2100,250) (2800,250) (2800,100) (3500,100) (3500,800) (0,800)";
  cover(plan(atGlass(points)), 300);
  cover(plan(atGlass(reverse(points))), 300);
});

it("keeps tall storage in the full band and reads a cooking surface at the window", () => {
  const points = step(500, 250);
  const tall = plan(atGlass(points, "wardrobe"));
  expect(facts(tall).tall_units[0]!.windows[0]).toMatchObject({ covered_mm: 1000, across_mm: 50 });
  expect(lint(tall).filter((d) => d.code === "W_FURNITURE_OVER_WINDOW")).toHaveLength(1);
  const stove = plan(atGlass(points, "hob"));
  expect(facts(stove).hobs[0]!.windows[0]).toMatchObject({ covered_mm: 1000, off_face_mm: 150, under: false });
  expect(lint(stove).filter((d) => d.code === "W_HOB_UNDER_WINDOW")).toEqual([]);
});

it("stops where a sloping edge leaves the wall allowance", () => {
  const points = "(2000,100) (3000,200) (3000,800) (2000,800)";
  for (const ring of [points, reverse(points)]) {
    cover(plan(atGlass(ring)), 300);
    const hob = plan(atGlass(ring, "hob"));
    expect(facts(hob).hobs[0]!.windows[0]).toMatchObject({ covered_mm: 300, off_face_mm: 0, under: true });
    expect(lint(hob).find((d) => d.code === "W_HOB_UNDER_WINDOW")?.message).toContain("stands under 300 mm");
  }
});

it("does not count air between two returns on opposite sides of the wall", () => {
  const ring = "(0,-800) (3500,-800) (3500,-250) (500,-250) (500,250) (3500,250) (3500,800) (0,800)";
  cover(plan(atGlass(ring)), 0);
  const hob = plan(atGlass(ring, "hob"));
  expect(facts(hob).hobs[0]!.windows[0]).toMatchObject({ off_face_mm: 150, under: false });
  expect(lint(hob).filter((d) => d.code === "W_HOB_UNDER_WINDOW")).toEqual([]);
});

it("uses the local span on each floor and each imported placement", () => {
  const world = makeVirtualWorld({
    "kit.arch": plan(`component kit() {
      ${atGlass(step(2400, 250))} label "台面"
    }`),
  });
  const src = plan(`import "kit.arch": kit
    level 0 "Ground" {
      ${atGlass(step(500, 250))} label ""
    }
    level 1 "Upstairs" {
      place kit() as a at (5000,5000)
      place kit() as b at (15000,5000) rotate 90 mirror x
    }`);
  expect(compile(src, { world }).errors).toEqual([]);
  const levels = describe(src, { world, facts: ["clearances"] }).levels!;
  expect(levels[0]!.clearances!.low_units).toBeUndefined();
  expect(levels[1]!.clearances!.low_units!.map((u) => u.windows[0]!.covered_mm)).toEqual([400, 400]);
  const warnings = lint(src, { world }).filter((d) => d.code === "W_FURNITURE_OVER_WINDOW");
  expect(warnings.map((d) => d.level)).toEqual([1, 1]);
});
