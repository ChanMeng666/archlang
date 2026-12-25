/**
 * RM9.552: what checking a door statement on every storey it draws on costs, as counts. Each storey is read once in
 * a run whoever asks, so the comparisons grow with the storeys, not with their square; and past the storey's steps
 * the check stops and says so.
 */
import { describe, expect, it, vi } from "vitest";

const calls = { pairs: 0 };
vi.mock("../src/geometry/swing-overlap.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/geometry/swing-overlap.js")>();
  return {
    ...real,
    swingsCollide: (...args: Parameters<typeof real.swingsCollide>) => {
      calls.pairs++;
      return real.swingsCollide(...args);
    },
  };
});

const { lintWithCoverage } = await import("../src/lint.js");

/** `doors` obstructed doors in a component, on `storeys` storeys. */
const tower = (storeys: number, doors = 6): string => `plan "T" {
  units mm
  component flat() {
    wall id=w exterior thickness 200 { (0,0) (${doors * 1000 + 1000},0) (${doors * 1000 + 1000},4000) (0,4000) close }
    room id=r at (0,0) size ${doors * 1000 + 1000}x4000
    for i in 0..${doors} { door on w at (1000 + i * 1000) width 900 hinge left swing in }
    for i in 0..${doors} { column at (550 + i * 1000,650) size 100x100 }
  }
${Array.from({ length: storeys }, (_, i) => `  level ${i} { flat() }`).join("\n")}
}`;

const run = (src: string) => {
  calls.pairs = 0;
  const { diagnostics, coverage } = lintWithCoverage(src);
  const found = diagnostics.filter((d) => d.code === "W_SWING_OBSTRUCTED");
  return { found, pairs: calls.pairs, coverage: JSON.stringify(coverage) };
};

describe("one door statement on many storeys", () => {
  it("reads each storey once, whoever asks", () => {
    const [four, eight] = [run(tower(4)), run(tower(8))];
    expect(four.found.length).toBeGreaterThan(0);
    expect(eight.found).toHaveLength(2 * four.found.length);
    expect(four.pairs).toBeGreaterThan(100);
    expect(eight.pairs).toBeLessThanOrEqual(2 * four.pairs);
    expect(eight.coverage).not.toContain("budget");
  });
});
