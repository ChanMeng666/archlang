/**
 * RM9.551: who pays for checking a door statement on every storey it draws on. Each storey pays for the reading of its
 * own doors, whichever storey asks, so a plan whose storeys fit their steps one by one is answered whole; the first
 * storey to ask used to pay for them all, run short, and take the fix from every storey with it. The steps are made
 * few here, so that a small plan shows it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const steps = { each: Number.POSITIVE_INFINITY };
vi.mock("../src/lint/storey-allowance.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/lint/storey-allowance.js")>();
  return {
    ...real,
    pairAllowance: () => {
      let left = steps.each;
      const refused = new Set<"budget">();
      return {
        refused,
        take: (n: number): boolean => {
          if (n > left) refused.add("budget");
          else left -= n;
          return n <= left + n && !refused.has("budget");
        },
      };
    },
  };
});

const { lintWithCoverage } = await import("../src/lint.js");

const DOORS = 8;
/** `flat()` on `storeys` storeys: every door of the loop is blocked on its hinge side on each. */
const tower = (storeys: number): string => `plan "T" {
  units mm
  component flat() {
    wall id=w exterior thickness 200 { (0,0) (${DOORS * 2000},0) (${DOORS * 2000},4000) (0,4000) close }
    room id=r at (0,0) size ${DOORS * 2000}x4000
    for i in 0..${DOORS} { door on w at i*2000+1000 width 900 hinge left swing in }
    for i in 0..${DOORS} { furniture box at (i*2000+590,780) size 40x40 }
  }
${Array.from({ length: storeys }, (_, i) => `  level ${i} { flat() }`).join("\n")}
}`;
const run = (storeys: number, each: number) => {
  steps.each = each;
  const { diagnostics, coverage } = lintWithCoverage(tower(storeys));
  const found = diagnostics.filter((d) => d.code === "W_SWING_OBSTRUCTED");
  const short = JSON.stringify(coverage).includes("hint-budget");
  return { found, fixes: found.flatMap((d) => d.fixes ?? []).length, short };
};

afterEach(() => {
  steps.each = Number.POSITIVE_INFINITY;
});

describe("the steps of a door statement drawn on many storeys", () => {
  /** The fewest steps, to a hundred, that answer `storeys` storeys. */
  const least = (storeys: number): number => {
    let n = 100;
    while (run(storeys, n).short) n += 100;
    return n;
  };

  it("ten storeys are answered with the steps one of them needs, and keep the one fix", () => {
    const enough = least(2);
    // Two storeys share a statement as ten do; reading one more storey costs it nothing.
    expect(enough).toBeGreaterThan(200);
    const ten = run(10, enough);
    expect(ten.found).toHaveLength(10 * DOORS);
    expect(ten.short).toBe(false);
    expect(ten.fixes).toBe(1);
  });

  it("short of them, no storey is told what another was not", () => {
    const { found, fixes, short } = run(4, 100);
    expect(short).toBe(true);
    expect(fixes).toBe(0);
    for (const d of found) expect(d.hints!.join("\n")).not.toContain("this clears it");
  });
});
