/** Whole-plan extents and totals after a 0.1 mm translation, including the storeys of a building. */
import { expect, it, vi } from "vitest";
import { describe, type SceneSummary } from "../src/index.js";
import {
  ELIGIBLE_EXAMPLES,
  EXAMPLE_FILES,
  EXAMPLES_WORLD,
  SHIPPED_EXAMPLES,
  storeyWrapper,
  wrapperSource,
} from "./helpers/d4-oracle.js";

// Routes do not contribute to dimensions or totals. Leave the walking grid
// to the circulation suite so every example fits in this translation check.
vi.mock("../src/analyze/circulation.js", async (load) => ({
  ...(await load<typeof import("../src/analyze/circulation.js")>()),
  computeCirculation: () => null,
}));

it("reports centreline, outside and lot dimensions to hundredths without moving the coordinates", () => {
  const plan = (w: string) => `plan "P" {
    grid 0
    site { street south boundary (0.1,0.1) (1024.1,0.1) (1024.1,2048.105) (0.1,2048.105) }
    room at (0.1,0.1) size ${w}x2048.005
  }`;
  const d = describe(plan("1024"));
  expect(d.ok).toBe(true);
  expect(d.bbox).toEqual({ w: 1024, h: 2048.01 });
  expect(d.bbox_outer).toEqual({ w: 1024, h: 2048.01 });
  expect(d.site?.lot_bbox).toEqual({ x: 0.1, y: 0.1, w: 1024, h: 2048.01 });
  expect(d.rooms[0]?.bbox).toEqual({ x: 0.1, y: 0.1, w: 1024, h: 2048.005 });
  expect(describe(plan("1024.004998")).bbox.w).toBe(1024);
  expect(describe(plan("1024.0049995")).bbox.w).toBe(1024.01);
});

const readings = (d: SceneSummary) =>
  [d, ...(d.levels ?? [])].map(({ bbox, bbox_outer, totals }) => ({
    bbox,
    bbox_outer,
    totals,
  }));

it.each(SHIPPED_EXAMPLES)("keeps the whole-plan readings when moving %s by 0.1 mm", (name) => {
  // Use matching wrappers so both sides see the same imports, ids and grid.
  const source = ELIGIBLE_EXAMPLES.includes(name)
    ? wrapperSource(name, null)
    : storeyWrapper(EXAMPLE_FILES[name]!, null).src;
  const original = source.replace(/^(\s*)grid [\d.]+/m, "$1grid 0");
  const shifted = original.replaceAll("as g at (0, 0)", "as g at (0.1, 0.1)");
  const a = describe(original, { world: EXAMPLES_WORLD });
  const b = describe(shifted, { world: EXAMPLES_WORLD });
  expect(a.ok && b.ok).toBe(true);
  expect(b.rooms[0]!.bbox.x - a.rooms[0]!.bbox.x).toBeCloseTo(0.1, 8);
  expect(readings(b)).toEqual(readings(a));
});
