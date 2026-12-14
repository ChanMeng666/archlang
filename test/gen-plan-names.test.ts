/**
 * `gen:plan-names` (card RM9.120): the Worker's closed list of bundled plan names, which
 * `example_open` may carry (`playground/worker/event-core.ts`), is every `EXAMPLE_ROWS` row and every
 * sample, written by the generator and committed as it writes it; a repeated name or the reserved
 * `share` stops the generator.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SAMPLES } from "../playground/src/samples.js";
import { PLAN_NAMES } from "../playground/worker/plan-names.js";
import { bundledPlanNames, closedPlanNames, PLAN_NAMES_TS, renderPlanNames } from "../scripts/gen-plan-names.js";

// @ts-expect-error — the root typecheck has no allowJs, so it has no declarations for it.
const { readExampleRows } = (await import("../playground/scripts/example-rows.mjs")) as {
  readExampleRows(repo: string): { name: string }[];
};

describe("gen:plan-names", () => {
  it("lists every example row and every sample, in that order, and the committed file is its output", () => {
    const names = [...readExampleRows(".").map((r) => r.name), ...SAMPLES.map((s) => s.name)];
    expect(names.length).toBeGreaterThan(SAMPLES.length);
    expect(bundledPlanNames(".")).toEqual(names);
    expect([...PLAN_NAMES]).toEqual(names);
    expect(readFileSync(PLAN_NAMES_TS, "utf8").replace(/\r\n/g, "\n")).toBe(renderPlanNames(names));
    for (const name of names) expect(renderPlanNames(names)).toContain(`  ${JSON.stringify(name)},\n`);
  });

  it("refuses a repeated name and the reserved `share`", () => {
    expect(() => closedPlanNames(["studio", "share"])).toThrow(/reserved/);
    expect(() => closedPlanNames(["studio", "one-room", "studio"])).toThrow(/two bundled plans/);
    expect(closedPlanNames(["studio", "one-room"])).toEqual(["studio", "one-room"]);
  });
});
