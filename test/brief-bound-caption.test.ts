/**
 * PS4.4: the gross internal area is never computed inside `compile()`; RM9.195: nor is room adjacency.
 *
 * `compile(src, { accessible: true })` builds the SVG `<desc>` from `describe()`'s caption
 * (`captionForPlan`, `src/scene-build.ts`; `levelCaptions` on two or more storeys), which runs the
 * storey summary. The caption reads only the plan name, the rooms' names and areas, the centreline
 * total and the entrances, so the summary skips the gross internal area and room adjacency there:
 * `compile()` does none of that work and notes no adjacency steps. Each one's own module is wrapped
 * here to count its calls.
 */

import { describe as suite, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ n: 0 }));
vi.mock("../src/analyze/gross-area.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/analyze/gross-area.js")>();
  return {
    ...real,
    grossInternalArea: (...args: Parameters<typeof real.grossInternalArea>) => {
      calls.n++;
      return real.grossInternalArea(...args);
    },
  };
});

const adjacencyCalls = vi.hoisted(() => ({ n: 0 }));
vi.mock("../src/describe/adjacency.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/describe/adjacency.js")>();
  return {
    ...real,
    meteredAdjacency: (...args: Parameters<typeof real.meteredAdjacency>) => {
      adjacencyCalls.n++;
      return real.meteredAdjacency(...args);
    },
  };
});

import { compile, describe } from "../src/index.js";
import { countAnalysisSteps } from "../src/analysis-steps.js";

const SRC = `plan "p" {
  units mm
  wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  room id=a at (0,0) size 8000x6000 label "A"
  door on s at 1000 width 900
}`;

suite("PS4.4 — the caption path does not compute the gross internal area", () => {
  it("compile(…, { accessible: true }) draws the caption and calls the rule zero times", () => {
    calls.n = 0;
    const r = compile(SRC, { accessible: true });
    expect(r.errors).toEqual([]);
    expect(r.svg).toContain("<desc");
    expect(calls.n).toBe(0);
  });

  it("describe() does call it (the wrapper is live)", () => {
    calls.n = 0;
    expect(describe(SRC).totals.gross_internal_area_m2).toBe(45.24);
    expect(calls.n).toBeGreaterThan(0);
  });
});

/** Overlapping round rooms (48-gons): their adjacency is quadratic in rooms and in edges. */
const CIRCLES = `plan "A" {\n  units mm\n  for i in 0..20 { room circle at (i*10,0) radius 3000 }\n}\n`;

const LEVELS = `plan "L" {
  units mm
  level 1 "Ground" {
    wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=a at (0,0) size 4000x6000 label "A"
    room id=b at (4000,0) size 4000x6000 label "B"
    door on s at 1000 width 900
  }
  level 2 {
    wall id=t exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=c at (0,0) size 4000x6000 label "C"
    room id=d at (4000,0) size 4000x6000 label "D"
  }
}`;

suite("RM9.195 — the caption path does not measure room adjacency", () => {
  it("compile(…, { accessible: true }) draws the caption and measures no adjacency, on one storey or two", () => {
    adjacencyCalls.n = 0;
    const one = compile(SRC, { accessible: true, noCache: true });
    expect(one.errors).toEqual([]);
    expect(one.svg).toContain("<desc");
    const two = compile(LEVELS, { accessible: true, noCache: true });
    expect(two.errors).toEqual([]);
    expect(two.pages).toHaveLength(2);
    for (const p of two.pages!) expect(p.svg).toContain("<desc");
    expect(adjacencyCalls.n).toBe(0);
  });

  it("describe() does measure it (the wrapper is live)", () => {
    adjacencyCalls.n = 0;
    expect(describe(SRC).rooms[0]!.adjacent).toEqual([]);
    expect(adjacencyCalls.n).toBeGreaterThan(0);
  });

  it("an accessible compile notes the analysis steps a plain one does, and describe() pays the adjacency", () => {
    const plain = countAnalysisSteps(() => compile(CIRCLES, { noCache: true })).steps;
    const accessible = countAnalysisSteps(() => compile(CIRCLES, { accessible: true, noCache: true }));
    expect(accessible.value.svg).toContain("<desc");
    // 59,918 each when measured; before RM9.195 the accessible compile noted 278,918, the caption's
    // unread adjacency (219,000) on top.
    expect(accessible.steps).toBe(plain);
    expect(countAnalysisSteps(() => describe(CIRCLES)).steps).toBeGreaterThan(0);
  });
});
