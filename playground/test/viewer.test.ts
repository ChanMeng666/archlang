import { describe, expect, it } from "vitest";
import { STAGE_MAX_SIDE, stageBox } from "../src/stage-size.js";
import { DEFAULT_STAGE_SIZE, sizeFromViewBox } from "../src/viewer.js";

describe("sizeFromViewBox", () => {
  it("reads width/height from a space-separated viewBox", () => {
    expect(sizeFromViewBox("0 0 3400 2600")).toEqual({ w: 3400, h: 2600 });
  });

  it("ignores the min-x/min-y origin — only the extents size the stage", () => {
    expect(sizeFromViewBox("-200 -150 3400 2600")).toEqual({ w: 3400, h: 2600 });
  });

  it("accepts comma and mixed separators", () => {
    expect(sizeFromViewBox("0,0,800,600")).toEqual({ w: 800, h: 600 });
    expect(sizeFromViewBox("0, 0, 800, 600")).toEqual({ w: 800, h: 600 });
  });

  it("accepts fractional extents", () => {
    expect(sizeFromViewBox("0 0 123.5 78.25")).toEqual({ w: 123.5, h: 78.25 });
  });

  it("falls back to the default when the attribute is missing", () => {
    expect(sizeFromViewBox(null)).toEqual({ w: 800, h: 600 });
    expect(sizeFromViewBox(undefined)).toEqual({ w: 800, h: 600 });
    expect(sizeFromViewBox("")).toEqual({ w: 800, h: 600 });
    expect(sizeFromViewBox(null)).toEqual({ w: DEFAULT_STAGE_SIZE.w, h: DEFAULT_STAGE_SIZE.h });
  });

  it("falls back when the viewBox is not four numbers", () => {
    expect(sizeFromViewBox("0 0 800")).toEqual({ w: 800, h: 600 }); // three
    expect(sizeFromViewBox("0 0 800 600 1")).toEqual({ w: 800, h: 600 }); // five
    expect(sizeFromViewBox("0 0 wide tall")).toEqual({ w: 800, h: 600 }); // NaN
  });

  it("falls back on a non-positive extent rather than propagating it", () => {
    // A zero or negative size would send the pan/zoom controller a degenerate
    // content box; the fallback keeps the stage measurable.
    expect(sizeFromViewBox("0 0 0 600")).toEqual({ w: 800, h: 600 });
    expect(sizeFromViewBox("0 0 800 0")).toEqual({ w: 800, h: 600 });
    expect(sizeFromViewBox("0 0 -800 -600")).toEqual({ w: 800, h: 600 });
  });

  it("returns finite positive numbers for every realistic input", () => {
    for (const vb of [null, "", "x", "0 0 0 0", "0 0 -1 -1", "0 0 800", "0 0 5400 4200", "0,0,1,1"]) {
      const { w, h } = sizeFromViewBox(vb);
      expect(Number.isFinite(w) && w > 0).toBe(true);
      expect(Number.isFinite(h) && h > 0).toBe(true);
    }
  });

  it("falls back on an `Infinity` extent, which the cap would scale into NaN", () => {
    // Not reachable from a compiled plan (the SVG backend routes every number through `fmt()`),
    // but the cap below divides by the longer side: an infinite side would be scaled by zero
    // (card SR4c), so a non-finite extent falls back like the other bad inputs.
    expect(sizeFromViewBox("0 0 Infinity 5")).toEqual({ w: 800, h: 600 });
    expect(sizeFromViewBox("0 0 5 Infinity")).toEqual({ w: 800, h: 600 });
  });

  // Card SR4c: a sheet's viewBox is in millimetres (an A3 sheet is 29,700 × 42,000). Laid out one
  // unit per px, it asked the engine for buffers of that size; the box keeps the shape, capped.
  it("caps the longer side at STAGE_MAX_SIDE and keeps the shape", () => {
    const a3 = sizeFromViewBox("-7650 -10390 29700 42000");
    expect(a3.h).toBe(STAGE_MAX_SIDE);
    expect(a3.w / a3.h).toBeCloseTo(29700 / 42000, 12);
    const a0 = sizeFromViewBox("0 0 168200 118800");
    expect(a0.w).toBe(STAGE_MAX_SIDE);
    expect(a0.w / a0.h).toBeCloseTo(168200 / 118800, 12);
    // At the cap exactly, and under it, one unit per px as before.
    expect(sizeFromViewBox(`0 0 ${STAGE_MAX_SIDE} 100`)).toEqual({ w: STAGE_MAX_SIDE, h: 100 });
    expect(sizeFromViewBox("0 0 4000 4095")).toEqual({ w: 4000, h: 4095 });
  });

  it("is stageBox, the rule gen-static.mjs sizes the built-in drawing by", () => {
    expect(sizeFromViewBox("0 0 29700 42000")).toEqual(stageBox(29700, 42000));
    expect(stageBox(800, 600)).toEqual({ w: 800, h: 600 });
  });
});
