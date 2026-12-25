/**
 * An opening written a little beside its wall's line opens the wall right through (card RM8.8d).
 *
 * The cut was centred on the opening's own point, so a door 1 mm off the line left a 1 mm skin of wall
 * and the plan drew the outside face straight across the doorway, with no diagnostic. The joined outline
 * of such a plan is now the outline of the plan with the opening ON the line.
 */
import { describe, expect, it } from "vitest";
import type { Point } from "../src/ast.js";
import { type EdgeLoop, edgeStart, loopWinding } from "../src/geometry/band.js";
import { compile, describe as describePlan } from "../src/index.js";
import { resolveAll } from "../src/ir.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { type Face, facesOf } from "../src/view/extrude.js";
import { joinWallSet } from "../src/wall-lowering.js";

const outlineOf = (src: string): EdgeLoop[] => {
  const { scene, diagnostics } = compile(src);
  expect(
    diagnostics.filter((d) => d.severity === "error"),
    src,
  ).toEqual([]);
  return joinWallSet(scene!.walls!, [])!.result.outline;
};
/** The outline's corners, to 0.001 mm, in an order of their own. */
const corners = (src: string): string[] =>
  outlineOf(src)
    .flat()
    .map((e) => {
      const p = edgeStart(e);
      return `${(Math.round(p.x * 1000) / 1000 + 0).toFixed(3)},${(Math.round(p.y * 1000) / 1000 + 0).toFixed(3)}`;
    })
    .sort();
const solid = (loops: readonly EdgeLoop[], p: Point): boolean => loops.reduce((n, l) => n + loopWinding(l, p), 0) !== 0;

const RING = "wall id=w exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }";
const plan = (body: string): string => `plan "P" {\n units mm\n grid 0\n ${body}\n}`;
const KINDS = ["door", "window", "opening"] as const;

describe("an opening beside its wall's line", () => {
  it("cuts the wall as one on the line does, on every side, for every kind", () => {
    for (const kind of KINDS) {
      for (const [x, y, nx, ny] of [
        [2500, 0, 0, 1],
        [5000, 2000, 1, 0],
        [2500, 4000, 0, 1],
        [0, 2000, 1, 0],
      ] as const) {
        const at = (v: number): string => plan(`${RING}\n ${kind} at (${x + nx * v},${y + ny * v}) width 900`);
        const on = corners(at(0));
        expect(on).toHaveLength(12);
        for (const v of [0.02, 1, -1, 50, -120, 300]) expect(corners(at(v)), `${kind} ${x},${y} ${v}`).toEqual(on);
      }
    }
  });

  it("does so on an oblique open wall, in a mirrored and turned instance, and with two openings in one wall", () => {
    const oblique = (v: number): string =>
      plan(
        `wall id=w partition thickness 100 { (0,0) (3000,4000) }\n door at (${1500 - 0.8 * v},${2000 + 0.6 * v}) width 900`,
      );
    expect(corners(oblique(0))).toHaveLength(8);
    expect(corners(oblique(5))).toEqual(corners(oblique(0)));

    const placed = (v: number): string =>
      plan(
        `component cell() {\n ${RING}\n door at (1500,${v}) width 900\n window at (3500,${-v}) width 900\n }\n` +
          " place cell() as c at (0,0) rotate 90 mirror x",
      );
    expect(corners(placed(0))).toHaveLength(16);
    expect(corners(placed(1))).toEqual(corners(placed(0)));
  });

  it("does so on every storey", () => {
    const src = (v: number): string =>
      plan(
        [1, 2]
          .map(
            (n) =>
              `level ${n} "L${n}" {\n wall id=w${n} exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }\n door id=d${n} at (2500,${v}) width 900\n }`,
          )
          .join("\n "),
      );
    const outlines = (v: number): string[] =>
      compile(src(v)).pages!.map((p) => JSON.stringify(joinWallSet(p.scene!.walls!, [])!.result.outline));
    expect(outlines(1)).toHaveLength(2);
    expect(outlines(1)).toEqual(outlines(0));
  });

  it("leaves a wall alone that the opening is warned to be off", () => {
    for (const [kind, code] of [
      ["door", "W_DOOR_OFF_WALL"],
      ["window", "W_WINDOW_OFF_WALL"],
      ["opening", "W_OPENING_OFF_WALL"],
    ] as const) {
      const src = plan(`${RING}\n ${kind} at (2500,301) width 900`);
      expect(compile(src).diagnostics.map((d) => d.code)).toContain(code);
      expect(solid(outlineOf(src), { x: 2500, y: 0 })).toBe(true);
    }
  });

  it("puts the glass of the drawn view in the hole, whatever its breadth", () => {
    const glass = (v: number): Face[] => {
      const { ir } = resolveAll(parse(plan(`${RING}\n window at (2500,${v}) width 900`)).plan!, BUILTIN_REGISTRY);
      return facesOf([{ ir, index: 0 }]).filter((f) => f.kind === "glaz");
    };
    expect(glass(0).length).toBeGreaterThan(0);
    // 90 mm is past what a wall as thin as the glass would reach: the host's own thickness decides.
    for (const v of [1, 90]) expect(glass(v)).toEqual(glass(0));
  });

  it("moves no measurement: the plan is described as it was written", () => {
    const src = (v: number): string =>
      plan(`${RING}\n room id=r at (0,0) size 5000x4000\n door at (2500,${v}) width 900`);
    expect(describePlan(src(1)).totals).toEqual(describePlan(src(0)).totals);
  });
});
