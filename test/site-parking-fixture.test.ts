/**
 * gerontec's site parking plan (issues #1382 and #1383, card RM9.114), kept as a test fixture with
 * the author's permission: `test/site-fixtures/parking-1383.arch`. The figures pinned here are the
 * ones the author checked against their own parking schedule when `schedule outdoor` (RM9.80)
 * landed: the zone subtotals, the TOTAL of 829.38 m² and the utility trench's 9.73 m. They are read
 * through `describe()`, the data `archlang describe --json` prints, and the drawn table is checked
 * to print the same figures. If one of them moves, the change is a finding: never edit the fixture
 * or the figures to green this test.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, describe } from "../src/index.js";
import { REPO_ROOT } from "./helpers/corpus.js";

const SRC = readFileSync(join(REPO_ROOT, "test/site-fixtures/parking-1383.arch"), "utf8");

/** The author's figures (#1383): each zone's subtotal in m², in table order, and the TOTAL. */
const SUBTOTALS: readonly [zone: string, m2: number][] = [
  ["nr6b", 100.0],
  ["nr8", 100.0],
  ["nr9", 115.25],
  ["nr10", 112.5],
  ["nr11", 9.0],
  ["ge", 392.63],
];
const TOTAL_M2 = 829.38;
const TRENCH_MM = 9730;

/** Two-decimal rounding of a sum of two-decimal areas, as the drawn table rounds its subtotals. */
const r2 = (n: number): number => Math.round(n * 100) / 100;

suite("gerontec's site parking plan (#1383)", () => {
  it("compiles with no diagnostic", () => {
    const out = compile(SRC, { noCache: true });
    expect(out.errors).toEqual([]);
    expect(out.diagnostics).toEqual([]);
  });

  it("describes the author's outdoor schedule: zone subtotals and the total", () => {
    const d = describe(SRC);
    expect(d.ok).toBe(true);
    const rows = d.schedule_outdoor ?? [];
    expect(rows).toHaveLength(36);
    const zones = [...new Set(rows.map((r) => r.zone))];
    expect(zones).toEqual(SUBTOTALS.map(([z]) => z));
    for (const [zone, m2] of SUBTOTALS) {
      expect(r2(rows.filter((r) => r.zone === zone).reduce((s, r) => s + r.area_m2, 0)), zone).toBe(m2);
    }
    expect(r2(rows.reduce((s, r) => s + r.area_m2, 0))).toBe(TOTAL_M2);
    expect(d.totals.outdoor_area_m2).toBe(TOTAL_M2);
    // The one irregular bay and the aisle, by name, as the author's table lists them.
    expect(rows.find((r) => r.id === "s1")).toMatchObject({ name: "S1 with rim", kind: "paving", area_m2: 15.25 });
    expect(rows.find((r) => r.id === "fahrgasse")).toMatchObject({ name: "Aisle", kind: "driveway", area_m2: 392.63 });
  });

  it("draws the same subtotals and total in the OUTDOOR SCHEDULE", () => {
    const texts = [...compile(SRC, { noCache: true }).svg.matchAll(/<text\b[^>]*>([^<]*)</g)].map((m) => m[1]!);
    const from = texts.indexOf("OUTDOOR SCHEDULE");
    expect(from).toBeGreaterThanOrEqual(0);
    const table = texts.slice(from);
    const after = (word: string): string[] =>
      table.flatMap((t, i) => (t === word && table[i + 1] !== undefined ? [table[i + 1]!] : []));
    expect(after("SUBTOTAL")).toEqual(SUBTOTALS.map(([, m2]) => m2.toFixed(2)));
    expect(after("TOTAL")).toEqual([TOTAL_M2.toFixed(2)]);
  });

  it("measures the utility trench at 9.73 m", () => {
    const routes = describe(SRC).routes ?? [];
    expect(routes.map((r) => [r.id, r.kind, r.length_mm])).toEqual([["trench", "service", TRENCH_MM]]);
  });
});
