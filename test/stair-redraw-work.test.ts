/**
 * RM9.553: what reading a stair again as redrawn costs, as counts. The walls' bodies (every segment against every
 * cased opening) are made once a storey, however many redrawings are read, and what stands on the storey is read
 * no oftener than the reading paid for.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RStair } from "../src/ir.js";

const calls = { walls: 0 };
vi.mock("../src/geometry/wall-intrusion.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/geometry/wall-intrusion.js")>();
  return {
    ...real,
    wallIntrusionDepth: (...args: Parameters<typeof real.wallIntrusionDepth>) => {
      calls.walls++;
      return real.wallIntrusionDepth(...args);
    },
  };
});

const { resolvePlan } = await import("../src/resolve-full.js");
const { buildLintContext } = await import("../src/lint/context.js");
const { DEFAULT_RULESET } = await import("../src/lint/ruleset.js");
const { LINT_RULES } = await import("../src/lint/rules/index.js");
const { redrawReader } = await import("../src/lint/stair-redraw.js");

const COLS = 12;
/** A stair in a hall, and beside it a row of small rooms with a cased opening each. */
const src = `plan "W" {
  units mm
  level 0 height 2700 {
    room id=h at (0,0) size ${COLS * 1500}x6000 uses hall
    walls from rooms exterior 200 partition 100
${Array.from({ length: COLS }, (_, i) => `    wall partition thickness 100 { (${i * 1500 + 700},5200) (${i * 1500 + 1400},5200) }\n    opening on partition_${i + 1} at center width 300`).join("\n")}
    stair id=st at (1000,1100) size 900x2900 dir up
  }
}`;

/** What \`reads\` readings of the stair, each a little longer than the last, ask of the storey. */
function work(reads: number): { hosts: number; walls: number; segs: number; openings: number } {
  const { ir, levels, diagnostics } = resolvePlan(src);
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const ctx = buildLintContext((levels[0]?.ir ?? ir)!, DEFAULT_RULESET, LINT_RULES);
  let hosts = 0;
  for (const o of ctx.openings) {
    const { host } = o;
    Object.defineProperty(o, "host", {
      get: () => {
        hosts++;
        return host;
      },
    });
  }
  const v = ctx.verticals.find((x): x is RStair => x.kind === "stair")!;
  const reader = redrawReader(ctx, [{ v, ctx }]);
  calls.walls = 0;
  for (let i = 1; i <= reads; i++) {
    const to = { at: v.at, size: { w: 900, h: 2900 + 10 * i } };
    expect(reader.read([[{ from: { at: v.at, size: v.size }, to }]], false)).not.toBe("unread");
  }
  return { hosts, walls: calls.walls, segs: ctx.wallSegs.length, openings: ctx.openings.length };
}

afterEach(() => {
  calls.walls = 0;
});

describe("reading a redrawn stair", () => {
  it("makes the walls' bodies once, not once a reading", () => {
    const one = work(1);
    const many = work(21);
    expect(one.openings).toBe(COLS);
    expect(one.hosts).toBeGreaterThanOrEqual(one.segs * one.openings);
    // The rules may still pass over the openings themselves, once each or so, never once a segment.
    expect((many.hosts - one.hosts) / 20).toBeLessThanOrEqual(2 * one.openings);
    expect(one.segs).toBeGreaterThan(10);
  });

  it("reads each wall at most seven times a move, as it pays for", () => {
    const { walls, segs } = work(10);
    expect(walls).toBeGreaterThan(0);
    expect(walls).toBeLessThanOrEqual(10 * 7 * segs);
  });
});
