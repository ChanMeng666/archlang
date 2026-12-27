// `rectRing` and every alias (`rectPoly`, `rectCorners`, `boxRing`, `rectPolygon`) equal a hand-written TL→TR→BR→BL ring over a grid of sizes.
import { describe, expect, it } from "vitest";
import { countOverlappingRectPairs, rectOverlapAmounts, rectsOverlap } from "../src/geometry/rect.js";
import { polygonArea, polygonCentroid, rectRing } from "../src/geometry/polygon.js";
import { rectCorners } from "../src/geometry.js";
import { rectPoly as glyphRectPoly } from "../src/elements/glyph-lib.js";
import { rectPoly as relationRectPoly } from "../src/furniture-relation.js";
import { boxRing } from "../src/analyze/symmetry.js";
import { rectPolygon } from "../src/plan-json/to-json.js";

/** `rectRing` is the one rectangle ring: clockwise from the top-left (TL, TR, BR, BL). The
 *  deprecated `rectPoly` aliases and the helpers that now delegate to it must equal a HAND-WRITTEN
 *  ring exactly, not a re-run of the same formula. */
const VALUES = [-1234.5, -10, -0.25, 0, 0.1, 3, 17.75, 4000];

describe("rectRing and every helper that delegates to it", () => {
  it("equals the hand-written four-corner ring over a grid incl. negative and zero sizes", () => {
    let n = 0;
    for (const x of VALUES)
      for (const y of VALUES)
        for (const w of VALUES)
          for (const h of VALUES) {
            const want = [
              { x, y },
              { x: x + w, y },
              { x: x + w, y: y + h },
              { x, y: y + h },
            ];
            expect(rectRing({ x, y, w, h })).toEqual(want);
            expect(glyphRectPoly({ x, y, w, h })).toEqual(want);
            expect(relationRectPoly({ x, y, w, h })).toEqual(want);
            expect(rectCorners(x, y, w, h)).toEqual(want);
            expect(boxRing({ x, y }, { w, h })).toEqual(want);
            expect(rectPolygon(x, y, w, h)).toEqual(want);
            n++;
          }
    expect(n).toBe(VALUES.length ** 4);
  });
});

describe("RM9.634: translated geometry", () => {
  it("decides both axes and the fast count in microns without rounding finer inputs onto the grid", () => {
    for (const shift of [-33_000_000, 0, 33_000_000]) {
      for (const vertical of [false, true]) {
        const box = (start: number, size: number) =>
          vertical ? { x: 0, y: start, w: 12000, h: size } : { x: start, y: 0, w: size, h: 12000 };
        const a = box(shift + 0.3, 4000.3);
        for (const depth of [999, 1000, 1001]) {
          const b = box(shift + (4000600 - depth) / 1000, 4000);
          const amounts = rectOverlapAmounts(a, b);
          expect(vertical ? amounts.oy : amounts.ox).toBe(depth / 1000);
          expect(rectsOverlap(a, b)).toBe(depth > 1000);
          expect(rectsOverlap(b, a)).toBe(depth > 1000);
          expect(countOverlappingRectPairs([a, b])).toBe(depth > 1000 ? 1 : 0);
        }
        expect(rectsOverlap(a, box(shift + 3999.5999, 4000))).toBe(true);
        const placed = (x: number) => box(x + (shift + 0.1), 4000);
        const pair = [placed(0.2), placed(3999.2)];
        expect(countOverlappingRectPairs(pair)).toBe(0);
        expect(countOverlappingRectPairs([placed(0.2), placed(3999.199)])).toBe(1);
      }
    }
  });

  it("preserves both windings, the centroid and the side of a rounding tie near either model limit", () => {
    for (const t of [0, -33_000_000, 33_000_000]) {
      for (const width of [1045001, 1045002]) {
        const x = t + width / 1000;
        const y = t + 999.999;
        const pts = [
          { x: t, y: t },
          { x, y: t },
          { x, y },
          { x: t, y },
        ];
        for (const ring of [pts, [...pts].reverse()]) {
          expect(polygonArea(ring)).toBeCloseTo((width * 999999) / 1_000_000, 4);
          const centre = polygonCentroid(ring);
          expect(centre.x).toBeCloseTo(t + width / 2000, 6);
          expect(centre.y).toBeCloseTo(t + 999.999 / 2, 6);
        }
      }
    }
  });
});
