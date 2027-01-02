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

it("charges following facets along a curve, for every span, run and arc, before it starts", () => {
  const facets = (n: number, x: number) =>
    `room polygon ${Array.from({ length: n }, (_, i) => {
      const angle = (2 * Math.PI * i) / n;
      return `(${(x + 3000 * Math.cos(angle)).toFixed(6)},${(3000 * Math.sin(angle)).toFixed(6)})`;
    }).join(" ")}`;
  // One circle drawn as `n` short arcs, which the chordal ring reads as few edges.
  const arcs = (n: number) => {
    const at = (i: number) => {
      const angle = (2 * Math.PI * i) / n;
      return `(${(3000 * Math.cos(angle)).toFixed(6)},${(3000 * Math.sin(angle)).toFixed(6)})`;
    };
    return `room polygon ${at(0)} ${Array.from({ length: n }, (_, i) => `arc ${at((i + 1) % n)} radius 3000 cw`).join(" ")}`;
  };
  const ringOf = (body: string) =>
    roomBox(resolvePlan(`plan "P" { ${body} }`).ir!.elements.find((e) => e.kind === "room")!);
  for (const [lines, curves] of [
    [96, 96],
    [192, 96],
    [96, 192],
  ] as const) {
    const [a, b] = [facets(lines, 400), arcs(curves)];
    const pairs = ringOf(a).poly!.length * ringOf(b).poly!.length;
    // Both rooms ask: 42 vertices walked and three circles for each facet, then, for each arc, two reads a span and eight for the runs.
    const follow = lines * (42 + 3 * 4) + lines * curves * (2 * 3 + 8);
    const { steps } = measure(`${a}\n${b}`);
    expect(steps).toBeGreaterThanOrEqual((2 * (pairs + follow)) / 4);
    expect(steps).toBeLessThan((2 * (pairs + 1.1 * follow)) / 4 + 20);
    expect(measure(`${a}\n${b}`, { left: steps - 1 })).toMatchObject({ rows: [[]], stop: "plan-budget" });
  }
});
