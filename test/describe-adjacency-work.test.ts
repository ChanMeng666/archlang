/** A plan's adjacency step budget across storeys (RM9.456). */
import { resolvePlan } from "../src/resolve-full.js";
import { expect, it } from "vitest";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import { DEFAULT_TOL, roomBox } from "../src/analyze.js";
import { MAX_ADJACENCY_PLAN_STEPS, meteredAdjacency } from "../src/describe/adjacency.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { describe, describeLevel } from "../src/index.js";
import type { RRoom } from "../src/ir.js";

// Coincident circles charge the full 48 × 48 edge pairs, but find a shared edge immediately.
// This also makes a finished row (90 neighbours) distinct from a missing row.
function tower(n: number): string {
  const levels = Array.from(
    { length: n },
    (_, k) => `  level ${n - k} { for i in 0..91 { room circle at (0,0) radius 3000 } }`,
  );
  return `plan "Tower" {\n  units mm\n${levels.join("\n")}\n}\n`;
}

it("doubling a near-full plan keeps the finished prefix and stops within one plan total", () => {
  const four = countAnalysisSteps(() => describe(tower(4)));
  const eight = countAnalysisSteps(() => describe(tower(8)));
  expect(four.value.ok && eight.value.ok).toBe(true);
  expect(four.steps).toBe(4 * 4_720_170);
  expect(MAX_ADJACENCY_PLAN_STEPS).toBe(4 * MAX_EVAL_STEPS);
  expect(eight.steps).toBeGreaterThan(four.steps);
  expect(eight.steps).toBeLessThanOrEqual(MAX_ADJACENCY_PLAN_STEPS);
  expect(eight.steps).toBeLessThan(1.1 * four.steps);
  const levels = eight.value.levels!;
  expect(levels).toHaveLength(8);
  expect(eight.value.rooms).toEqual(levels[0]!.rooms);
  for (const level of levels.slice(0, 4)) {
    expect(level.rooms.every((r) => r.adjacent.length === 90 && !r.adjacent_omitted)).toBe(true);
  }
  const fifth = describeLevel(eight.value, 5).rooms;
  const cut = fifth.findIndex((r) => r.adjacent_omitted);
  expect(cut).toBeGreaterThan(0);
  expect(cut).toBeLessThan(91);
  expect(fifth.slice(0, cut).every((r) => r.adjacent.length === 90)).toBe(true);
  const missed = [...fifth.slice(cut), ...levels.slice(5).flatMap((l) => l.rooms)];
  expect(missed.every((r) => r.adjacent.length === 0 && r.adjacent_omitted === "plan-budget")).toBe(true);
}, 30_000);

function measure(body: string, plan?: { left: number }) {
  const { ir } = resolvePlan(`plan "Pair" { units mm\n${body}\n}`);
  const rooms = ir!.elements.filter((r): r is RRoom => r.kind === "room");
  return meteredAdjacency(rooms, new Map(rooms.map((r) => [r.id, roomBox(r)])), DEFAULT_TOL, plan);
}

it("accepts the exact remaining steps and leaves a refused charge for a cheaper storey", () => {
  const pair = "room id=a at (0,0) size 3000x2000\nroom id=b at (3000,0) size 3000x2000";
  const full = measure(pair);
  expect(full.rows).toEqual([["b"], ["a"]]);
  const plan = { left: full.steps + 1 };
  const costly = measure("for i in 0..2 { room circle at (i*10,0) radius 3000 }", plan);
  expect(costly).toMatchObject({ rows: [], steps: 1, stop: "plan-budget" });
  expect(plan.left).toBe(full.steps);
  expect(measure(pair, plan)).toEqual(full);
  expect(plan.left).toBe(0);
  expect(measure(pair, { left: full.steps - 1 })).toMatchObject({ rows: [["b"]], stop: "plan-budget" });
  expect(measure(pair, plan)).toMatchObject({ rows: [], steps: 0, stop: "plan-budget" });
  expect(measure(pair)).toEqual(full);
});
