/** Local clearance at a step in a furniture outline (RM9.960). */
import { expect, it } from "vitest";
import { compile, describe, lint, repair } from "../src/index.js";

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
