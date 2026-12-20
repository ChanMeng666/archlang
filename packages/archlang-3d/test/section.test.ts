import { describe, expect, it } from "vitest";
import { prism, rect } from "../src/mesh/extrude.js";
import { kept, sectionFaces, type Section } from "../src/replay/section.js";

describe("inspection sections in world mm", () => {
  const shell = prism(
    { ...rect(0, 0, 4000000, 5000000), holes: [rect(1000000, 1000000, 3000000, 4000000).outer] },
    0,
    3000000,
  )!;
  function area(cut: Section) {
    const points: number[] = [];
    sectionFaces(shell, cut, points);
    const u = (cut.axis + 1) % 3,
      v = (cut.axis + 2) % 3;
    let sum = 0;
    for (let i = 0; i < points.length; i += 9) {
      expect(points[i + cut.axis]).toBe(cut.at);
      const det =
        (points[i + 3 + u]! - points[i + u]!) * (points[i + 6 + v]! - points[i + v]!) -
        (points[i + 3 + v]! - points[i + v]!) * (points[i + 6 + u]! - points[i + u]!);
      sum += Math.abs(det) / 2;
    }
    return sum;
  }
  it("leaves an atrium open in both horizontal and vertical cuts", () => {
    for (const reverse of [false, true]) {
      expect(area({ axis: 1, at: 1400, reverse })).toBeCloseTo(14e6);
      expect(area({ axis: 0, at: 2000, reverse })).toBeCloseTo(6e6);
      expect(area({ axis: 2, at: 2500, reverse })).toBeCloseTo(6e6);
      expect(area({ axis: 0, at: 500, reverse })).toBeCloseTo(15e6);
      expect(area({ axis: 1, at: -1, reverse })).toBe(0);
    }
  });
  it("picks only the displayed half-space, including the cut itself", () => {
    const cut: Section = { axis: 2, at: -150, reverse: false };
    expect(kept(cut, [0, 10, -149])).toBe(false);
    expect(kept(cut, [0, 10, -150])).toBe(true);
    expect(kept({ ...cut, reverse: true }, [0, 10, -151])).toBe(false);
    expect(kept(undefined, [0, 10, -151])).toBe(true);
  });
});
