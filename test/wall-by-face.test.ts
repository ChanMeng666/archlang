/** Pure wall-face conversion under the eight plane isometries, including inside turns and stepped thicknesses. */
import { expect, it } from "vitest";
import type { Point } from "../src/ast.js";
import { type MeasuredRun, wallAxes } from "../src/geometry/wall-by-face.js";
import { MODEL_RANGE_MM as limit } from "../src/num-format.js";

const p = (x: number, y: number) => ({ x, y });
const top: MeasuredRun = { points: [p(0, 0), p(7520, 0)], thickness: 720, side: "left" };
const right: MeasuredRun = { points: [p(7520, 0), p(7520, 8000)], thickness: 660, side: "left" };
const flip = (r: MeasuredRun): MeasuredRun => ({ ...r, side: r.side === "left" ? "right" : "left" });
const reverse = (r: MeasuredRun) => ({ ...flip(r), points: [...r.points].reverse() });
function axes(runs: MeasuredRun[], grid = 0) {
  const result = wallAxes(runs, grid);
  if ("error" in result) throw new Error(result.error);
  return result.axes.map((a) => a.points);
}

it("holds the surveyed outer corner through all eight isometries, with either traversal", () => {
  for (const swap of [false, true])
    for (const x of [1, -1])
      for (const y of [1, -1]) {
        const map = (q: Point) => p(20 + x * (swap ? q.y : q.x), 33 + y * (swap ? q.x : q.y));
        const transform = (r: MeasuredRun) => ({
          ...(x * y * (swap ? -1 : 1) < 0 ? flip(r) : r),
          points: r.points.map(map),
        });
        for (const a of [top, reverse(top)])
          for (const b of [right, reverse(right)]) {
            const out = axes([transform(a), transform(b)]);
            const joint = map(p(7190, 360));
            const h = [map(p(0, 360)), joint];
            const v = [joint, map(p(7190, 8000))];
            expect(out).toEqual([a === top ? h : h.reverse(), b === right ? v : v.reverse()]);
            expect(out[0]![a === top ? 1 : 0]).toBe(out[1]![b === right ? 0 : 1]);
          }
      }
});

it("lengthens two inside faces and leaves a T and a separate demolition alone", () => {
  expect(
    axes([
      { ...flip(top), points: [p(0, 720), p(6860, 720)] },
      { ...flip(right), points: [p(6860, 720), p(6860, 8000)] },
    ]),
  ).toEqual([
    [p(0, 360), p(7190, 360)],
    [p(7190, 360), p(7190, 8000)],
  ]);
  expect(axes([top, { ...right, points: [p(500, 0), p(500, 2000)] }, { ...right, demolished: true }])).toEqual([
    [p(0, 360), p(7520, 360)],
    [p(170, 0), p(170, 2000)],
    [p(7190, 0), p(7190, 8000)],
  ]);
});

it("keeps a step on the far side and rejects reversals, crossed sides and a third end", () => {
  const thin = { ...top, thickness: 600, points: [p(7520, 0), p(8500, 0)] };
  expect(axes([top, reverse(thin)])[1]).toEqual([p(8500, 300), p(7520, 300)]);
  expect(wallAxes([top, flip(thin)])).toMatchObject({ error: "side" });
  expect(wallAxes([top, reverse(top)])).toMatchObject({ error: "reversal" });
  expect(wallAxes([top, right, thin])).toMatchObject({ error: "third" });
  expect(wallAxes([top, flip(right)])).toMatchObject({ error: "side" });
  for (const x of [7190, 7191])
    expect(wallAxes([{ ...top, points: [p(x, 0), p(7520, 0)] }, right])).toMatchObject({ error: "collapse" });
});

it("checks the half pitch, written length, derived band and model limits", () => {
  const odd = { ...top, thickness: 210 };
  expect(wallAxes([odd], 10)).toMatchObject({ error: "grid" });
  expect(axes([odd], 5)).toEqual([[p(0, 105), p(7520, 105)]]);
  const line = (y: number, x: number) => ({ ...top, points: [p(-500, y), p(x, y)] });
  expect(axes([line(limit - 720, limit - 500)])[0]![0]).toEqual(p(-500, limit - 360));
  for (const r of [line(limit - 719, 0), line(0, limit - 499), { ...top, points: [p(0, 0), p(limit - 359, 0)] }])
    expect(wallAxes([r])).toMatchObject({ error: "range" });
  for (const q of [p(0, 0), p(1, 1)])
    expect(wallAxes([{ ...top, points: [p(0, 0), q] }])).toMatchObject({ error: "shape" });
});
