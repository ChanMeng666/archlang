/** Local clearance at a step in a furniture outline (RM9.960). */
import { expect, it, vi } from "vitest";
import { buildLintContext } from "../src/lint/context.js";
import { exitApproachBlocked } from "../src/lint/rules/doors.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import * as allowance from "../src/lint/storey-allowance.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { sourceConflicts } from "../src/repair.js";
import { outlineSpans } from "../src/outline-reads.js";
import { compile, describe, lint, makeVirtualWorld, repair, resolvePlan } from "../src/index.js";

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
  const points = "(800,100) (1399.5,100) (1400,100) (1400,349) (2700,349) (2700,100) (3100,100) (3100,900) (800,900)";
  const boxes = `${opening}furniture island at (800,100) size 600x800
    furniture island at (1400,349) size 1300x551
    furniture island at (2700,100) size 400x800`;
  for (const body of [boxes, atDoor(points), atDoor(reverse(points))]) {
    expect(passage(plan(body))).toEqual({ clear: 1300, warnings: 0 });
  }
});

it("joins the last half millimetre even before straight vertices are simplified", () => {
  const ring = [
    { x: 800, y: 100 },
    { x: 1399.5, y: 100 },
    { x: 1400, y: 100 },
    { x: 1400, y: 900 },
    { x: 800, y: 900 },
  ];
  expect(outlineSpans(ring, { x: 700, y: -350, w: 2600, h: 700 }, "x", () => true)).toEqual([
    { x: 800, y: 100, w: 600, h: 250 },
  ]);
});

const slope = "(800,100) (1300,100) (1549,349) (3100,349) (3100,900) (800,900)";
const returns = "(700,-900) (3100,-900) (3100,-349) (900,-349) (900,349) (3100,349) (3100,900) (700,900)";

it.each(frames)("stops at the inset on an angled edge, turn $turn mirror $mirror", ({ turn, mirror }) => {
  for (const ring of [slope, reverse(slope)]) {
    const src = placed(atDoor(ring), turn, mirror);
    expect(passage(src)).toEqual({ clear: 1751, warnings: 0 });
    expect(repair(src).unresolved).toEqual([]);
  }
  const blocked = placed(atDoor(lip(348)), turn, mirror);
  expect(repair(blocked).unresolved.map((r) => r.id)).toEqual(["a.i"]);
  expect([...sourceConflicts(blocked)!.conflicts.keys()]).toContainEqual(expect.stringContaining("|doorway|"));
});

it.each(frames)("leaves air between opposite returns, turn $turn mirror $mirror", ({ turn, mirror }) => {
  const boxes = `${opening}furniture island at (700,-900) size 200x1800
    furniture island at (900,-900) size 2200x551
    furniture island at (900,349) size 2200x551`;
  for (const body of [boxes, atDoor(returns), atDoor(reverse(returns))]) {
    const src = placed(body, turn, mirror);
    expect(passage(src)).toEqual({ clear: 2400, warnings: 0 });
    // The crossbar also straddles the wall. Check repair's doorway verdict in isolation.
    const keys = [...sourceConflicts(src)!.conflicts.keys()];
    expect(keys.filter((k) => k.includes("|doorway|"))).toEqual([]);
  }
});

it("cuts a faceted corner between its vertices", () => {
  const corner = "(800,100) (1300,100) (1500,200) (1600,400) (1600,900) (800,900)";
  // At y = 349 the second facet reaches x = 1574.5.
  expect(passage(plan(atDoor(corner)))).toEqual({ clear: 1726, warnings: 0 });
});

const exit = (dy = 0) => `room id=r at (0,0) size 4000x3000
wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
door on w at 2000 width 1000
furniture island id=i polygon (1400,${900 + dy}) (2000,${900 + dy}) (2000,${500 + dy}) (2600,${500 + dy}) (2600,${1500 + dy}) (1400,${1500 + dy})`;

it.each(frames)("moves the closest step clear of the exit, turn $turn mirror $mirror", ({ turn, mirror }) => {
  const check = (dy: number) => {
    const src = placed(exit(dy), turn, mirror);
    expect(compile(src).errors).toEqual([]);
    return lint(src).filter((d) => d.code === "W_EXIT_APPROACH_BLOCKED");
  };
  const warnings = check(0);
  expect(warnings).toHaveLength(1);
  expect(warnings[0]!.message).toContain("stands 400 mm inside");
  expect(warnings[0]!.hints?.[0]).toContain('Move "a.i" 514 mm further');
  expect(check(514)).toEqual([]);
  expect(check(512)).toHaveLength(1);
});

it.each(frames)("moves the island clear with its stools, turn $turn mirror $mirror", ({ turn, mirror }) => {
  // The bench is nearer than the stools and is read between them and their worktop.
  // On its own it leaves a doorway's width clear.
  const check = (dy: number) => {
    const body = `room id=r at (0,0) size 4000x3000
wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
door on w at 2000 width 2400
furniture island id=i at (1400,${850 + dy}) size 1200x900 seating top stools 2 overhang 300
furniture bench id=b polygon (2700,420) (2900,420) (2900,900) (3150,900) (3150,1400) (2700,1400)`;
    const src = placed(body, turn, mirror);
    expect(compile(src).errors).toEqual([]);
    return lint(src).filter((d) => d.code === "W_EXIT_APPROACH_BLOCKED");
  };
  const warnings = check(0);
  expect(warnings).toHaveLength(1);
  expect(warnings[0]!.message).toContain("stands 750 mm inside");
  expect(warnings[0]!.hints?.[0]).toContain('Move island "a.i" and its stools 564 mm further');
  expect(check(164)).toHaveLength(1);
  expect(check(564)).toEqual([]);
});

it("keeps source order when another piece stands closer to the exit", () => {
  const src = plan(`${exit()}\nfurniture bench id=j at (1700,420) size 200x60`);
  expect(compile(src).errors).toEqual([]);
  const warning = lint(src).find((d) => d.code === "W_EXIT_APPROACH_BLOCKED");
  expect(warning?.hints?.[0]).toContain('Move "i" 514 mm further');
});

const boundary = `room id=a at (0,0) size 4000x3000
room id=b at (0,3000) size 4000x3000`;
function missingWall(body: string) {
  const src = plan(body);
  expect(compile(src).errors).toEqual([]);
  return lint(src).filter((d) => d.code === "W_BOUNDARY_NO_WALL");
}

it("counts only the part of a counter that crosses the shared room edge", () => {
  const step = "(0,2400) (4000,2400) (4000,3000) (600,3000) (600,3100) (0,3100)";
  const boxes = "furniture counter at (0,2400) size 600x700\nfurniture counter at (600,2400) size 3400x600";
  for (const body of [boxes, `furniture counter polygon ${step}`, `furniture counter polygon ${reverse(step)}`]) {
    expect(missingWall(`${boundary}\n${body}`)).toHaveLength(1);
  }
  expect(missingWall(`${boundary}\nfurniture counter at (0,2400) size 4000x700`)).toEqual([]);
});

it("distinguishes touching a diagonal shared edge from crossing it", () => {
  // The shared edge runs along (7,24). Its unit normal has no exact binary representation.
  const rooms = `room id=a polygon (0,0) (1120,3840) (-1760,4680) (-2880,840)
room id=b polygon (-2880,840) (-1760,4680) (-4640,5520) (-5760,1680)
furniture counter polygon (-2304,672) (-1184,4512)`;
  expect(missingWall(`${rooms} (-1760,4680) (-2880,840)`)).toHaveLength(1);
  expect(missingWall(`${rooms} (-1856,4708) (-2976,868)`)).toEqual([]);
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

it("does not report a contact that rounds to zero millimetres", () => {
  const diamond = "(2500,129.9) (2900,529.9) (2500,929.9) (2100,529.9)";
  cover(plan(atGlass(diamond)), 0);
  const hob = plan(atGlass(diamond, "hob"));
  expect(facts(hob).hobs[0]!.windows[0]!.under).toBe(false);
  expect(lint(hob).filter((d) => d.code === "W_HOB_UNDER_WINDOW")).toEqual([]);
  cover(plan(`${glass}furniture bench at (1400.2,100) size 600x500`), 0);
  cover(plan(`${glass}furniture bench at (1400.5,100) size 600x500`), 1);
  cover(plan(atGlass(diamond.replace("129.9", "129.5"))), 1, 171);
});

it("flags an unread opening and keeps the pieces it did measure", () => {
  const src = plan(`${atDoor(slope)}\nfurniture bench id=j at (2200,100) size 1100x600`);
  expect(facts(src).doorways[0]!.stretch).toMatchObject({ clear_mm: 651, pieces: ["i", "j"] });
  const real = allowance.pairAllowance;
  const limited = vi.spyOn(allowance, "pairAllowance").mockImplementation(() => real({ left: 0 }, 54));
  try {
    const partial = facts(src);
    expect(partial.outlines_unread).toBe(true);
    expect(partial.doorways[0]!.stretch).toMatchObject({ clear_mm: 1500, pieces: ["j"] });
  } finally {
    limited.mockRestore();
  }
});

it("reports an unread outline instead of asserting a hob stands clear", () => {
  const src = plan(atGlass(step(2400, 250), "hob"));
  expect(facts(src).hobs[0]!.windows[0]!.under).toBe(true);
  const real = allowance.pairAllowance;
  const limited = vi.spyOn(allowance, "pairAllowance").mockImplementation(() => real({ left: 0 }, 80));
  try {
    const partial = facts(src);
    expect(partial.outlines_unread).toBe(true);
    expect(partial.hobs[0]!.windows).toEqual([]);
  } finally {
    limited.mockRestore();
  }
});

it("files the missed exit read without naming a doorway blocker twice", () => {
  const { ir, levels } = resolvePlan(plan(exit(-150)));
  const [storey] = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm);
  const skipped: string[] = [];
  const ctx = buildLintContext(storey!.ir, DEFAULT_RULESET, [], storey!.building, (reason) => skipped.push(reason));
  const real = allowance.pairAllowance;
  const limited = vi.spyOn(allowance, "pairAllowance").mockImplementation(() => real({ left: 0 }, 80));
  try {
    expect(exitApproachBlocked.check(ctx)).toEqual([]);
    expect(skipped).toContain("plan-budget");
  } finally {
    limited.mockRestore();
  }
});
