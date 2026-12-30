/** Two-corner arc rooms in diagnostic examples and room names. */
import { expect, it } from "vitest";
import { compile, describe, ERROR_CATALOG, explain, lint, resolvePlan } from "../src/index.js";
import { codes } from "./helpers/diag.js";

it("explains how to enclose area with three straight corners or two vertices and an arc", () => {
  const code = "E_ROOM_POLY_DEGENERATE";
  const entry = ERROR_CATALOG[code]!;
  expect(entry.message).toContain("no area");
  expect(entry.fix).toMatch(/straight[^.]*at least three/i);
  expect(entry.fix).toMatch(/arc[^.]*at least two[^.]*nonzero area/i);
  expect(explain(code)).toContain(entry.fix);

  const plan = (body: string) => `plan "P" {\n${body}\n}`;
  const bad = entry.example.split("\n");
  expect(bad).toHaveLength(3);
  expect(bad[1]).toContain("arc (-1000,0) radius 1000 ccw");
  for (const line of bad.slice(0, 2)) expect(codes(plan(line))).toEqual([code]);
  expect(bad[2]).toBe("room at (0,3000) size 3000x3000");
  expect(codes(plan(bad[2]!))).toEqual([]);
  const fixed = entry.fixed!;
  expect(fixed.split("\n")[2]).toBe(bad[2]);
  expect(fixed).toContain("arc (-1000,0) radius 1000 cw");
  for (const [body, area] of [
    [fixed, 3.14],
    [fixed.replaceAll("1000", "1200"), 4.52],
  ] as const) {
    const src = plan(body);
    expect(compile(src).diagnostics).toEqual([]);
    expect(describe(src).rooms.map((r) => r.area_m2)).toEqual([6, area, 9]);
  }
});

const bays = ["(0,0) arc (6000,400) radius 100000 cw", "(0,0) (6000,400) arc (0,0) radius 100000 ccw"];

it.each(bays)("names %s by area beside a rectangle with the same bounds", (path) => {
  const src = `plan "P" {
    room id=a polygon ${path}
    room id=b at (0,0) size 6000x400
  }`;
  expect(resolvePlan(src).ir?.elements[0]).toMatchObject({
    poly: [
      { x: 0, y: 0 },
      { x: 6000, y: 400 },
    ],
  });
  expect(describe(src).rooms.map((r) => r.area_m2)).toEqual([0.18, 2.4]);
  const result = compile(src);
  expect(result.errors).toEqual([]);
  expect(result.diagnostics.find((d) => d.code === "W_ROOM_OVERLAP")?.message).toBe(
    "The 0.18 m² room in the middle of the plan and the 6 × 0.4 m room in the middle of the plan overlap",
  );
  expect(lint(src).find((d) => d.code === "W_ROOM_TOO_SMALL")?.message).toContain("The 0.18 m² room");
});

it("names the kitchen for a partition outside the bay but inside its bounding box", () => {
  const result = compile(`plan "P" {
    room id=bay polygon (0,0) arc (6000,400) radius 100000 cw label "Bay"
    room id=kitchen polygon (0,0) (6000,400) (6000,4000) (0,4000) label "Kitchen"
    wall id=w partition thickness 100 { (1000,250) (2000,250) }
    keep fixed w at 0
  }`);
  expect(result.errors).toEqual([]);
  expect(result.diagnostics.find((d) => d.code === "W_KEEP_VIOLATED")?.message).toContain('partition in "Kitchen"');
});

it.each(bays)("checks a pinned label against %s and includes the chord", (bay) => {
  const pin = (path: string, at: string) => codes(`plan "P" { room polygon ${path} label "Bay" at ${at} }`);
  expect(pin(bay, "(3000,9000)")).toEqual(["W_ROOM_LABEL_OUTSIDE"]);
  expect(pin(bay, "(3000,50)")).toEqual(["W_ROOM_LABEL_OUTSIDE"]);
  expect(pin(bay, "(3000,180)")).toEqual([]);
  expect(pin(bay, "(3000,200)")).toEqual([]);
});

it("includes a point on the curved boundary between two samples", () => {
  const pin = (at: string) =>
    codes(`plan "P" { room polygon (-1000,0) arc (1000,0) radius 1000 cw label "Bay" at ${at} }`);
  expect(pin("(600,-800)")).toEqual([]);
  expect(pin("(600,-801)")).toEqual(["W_ROOM_LABEL_OUTSIDE"]);
});

it.each(bays)("reports the unsolvable radius alone when reducing the radius in %s", (path) => {
  expect(codes(`plan "P" { room polygon ${path.replaceAll("100000", "500")} }`)).toEqual(["E_ROOM_ARC_RADIUS"]);
});
