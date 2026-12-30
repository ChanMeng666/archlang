/** Two-corner arc rooms in diagnostic examples and room names. */
import { expect, it } from "vitest";
import { compile, describe, ERROR_CATALOG, explain } from "../src/index.js";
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
  expect(bad).toHaveLength(2);
  expect(bad[1]).toContain("arc (-1000,0) radius 1000 ccw");
  for (const line of bad) expect(codes(plan(line))).toEqual([code]);
  const fixed = entry.fixed!;
  expect(fixed).toContain("arc (-1000,0) radius 1000 cw");
  for (const [body, area] of [
    [fixed, 3.14],
    [fixed.replaceAll("1000", "1200"), 4.52],
  ] as const) {
    const src = plan(body);
    expect(compile(src).diagnostics).toEqual([]);
    expect(describe(src).rooms.map((r) => r.area_m2)).toEqual([6, area]);
  }
});
