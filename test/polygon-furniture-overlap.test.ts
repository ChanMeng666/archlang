/** Furniture overlap on the drawn footprint (RM9.959). */
import { describe, expect, it } from "vitest";
import { compile, lint, repair } from "../src/index.js";
import { withStepMeter } from "../src/expr.js";
import { polygonsOverlapCost } from "../src/geometry/polygon-extra.js";
import { polygonsOverlap } from "../src/geometry/polygon.js";
import { interiorsMeet } from "./helpers/interiors-meet.js";

const plan = (body: string) => `plan "Kitchen" {\n${body}\n}`;
const placed = (body: string, frame: number) =>
  plan(
    `component kit() {\n${body}\n}\nplace kit() as u at (5000,5000) rotate ${(frame % 4) * 90}${frame >= 4 ? " mirror x" : ""}`,
  );
const outline = (corners: string, reverse: boolean) =>
  `polygon ${reverse ? corners.split(" ").reverse().join(" ") : corners}`;
function overlaps(src: string) {
  expect(compile(src).errors).toEqual([]);
  return lint(src).filter((d) => d.code === "W_FURNITURE_OVERLAP");
}

describe("islands sharing a worktop and touching at their returns", () => {
  const left = "(0,0) (1800,0) (1800,600) (600,600) (600,1200) (0,1200)";
  const right = "(600,0) (1800,0) (1800,600) (1200,600) (1200,1200) (600,1200)";
  const islands = (a: boolean, b: boolean) =>
    `furniture island id=a ${outline(left, a)}\nfurniture island id=b ${outline(right, b)}`;
  const tiled = `furniture island at (0,0) size 1800x600
furniture island at (0,600) size 600x600
furniture island at (600,0) size 1200x600
furniture island at (600,600) size 600x600`;

  it("reports one overlap and keeps both fixed outlines in repair", () => {
    const src = plan(islands(false, false));
    expect(overlaps(plan(tiled))).toHaveLength(1);
    expect(overlaps(src)).toHaveLength(1);
    const result = repair(src);
    expect(result.changes).toEqual([]);
    expect(result.unresolved.map((u) => u.id).sort()).toEqual(["a", "b"]);
  });

  it("also warns for the same floors, including a retraced boundary", () => {
    for (const a of [left, left.replace("(1800,600)", "(1800,600) (1800,1000) (1800,600)")]) {
      const src = plan(`room id=a polygon ${a}\nroom id=b polygon ${right}`);
      const result = compile(src);
      expect(result.errors).toEqual([]);
      expect(result.diagnostics.filter((d) => d.code === "W_ROOM_OVERLAP")).toHaveLength(1);
    }
  });

  it("agrees with the pieces in every frame and either winding", () => {
    for (let frame = 0; frame < 8; frame++) {
      expect(overlaps(placed(tiled, frame))).toHaveLength(1);
      for (const a of [false, true])
        for (const b of [false, true]) expect(overlaps(placed(islands(a, b), frame))).toHaveLength(1);
    }
  });

  it("finds the common interior off the grid, including a split edge", () => {
    const ring = (xy: number[][]) => xy.map(([x, y]) => ({ x: 0.75 + 4 * x! - 3 * y!, y: -0.5 + 3 * x! + 4 * y! }));
    const a = ring([
      [0, 0],
      [360, 0],
      [360, 120],
      [120, 120],
      [120, 240],
      [0, 240],
    ]);
    const b = ring([
      [120, 0],
      [180, 0],
      [360, 0],
      [360, 120],
      [240, 120],
      [240, 240],
      [120, 240],
    ]);
    const notch = ring([
      [120, 120],
      [360, 120],
      [360, 240],
      [120, 240],
    ]);
    for (const other of [b, notch]) {
      const expected = interiorsMeet(a, other);
      expect(expected).toBe(other === b);
      for (const eps of [0, 1e-6, 1]) {
        const run = withStepMeter(0, () => polygonsOverlap(a, other, eps));
        expect(run.used).toBe(polygonsOverlapCost(a, other, eps));
        expect(run).toMatchObject({ value: expected });
        expect(polygonsOverlap([...other].reverse(), a, eps)).toBe(expected);
      }
    }
  });
});

describe("a TV above a console", () => {
  const unit = "furniture tv_unit id=i ";
  const corners = "(0,0) (1000,0) (1000,600) (0,600)";
  const symbol = unit + "at (0,0) size 1000x600";
  const tv = "furniture tv at (100,100) size 600x300";

  it("offers a move for a plain outline and keeps the duplicate hint for the fitted symbol", () => {
    const host = unit + outline(corners, false);
    expect(compile(plan(host)).scene?.nodes.map((n) => n.prim.t)).toEqual(["polygon"]);
    expect(compile(plan(symbol)).scene?.nodes.some((n) => n.prim.t !== "polygon")).toBe(true);
    for (let frame = 0; frame < 8; frame++) {
      const body = (piece: string) => placed(frame % 2 ? `${tv}\n${piece}` : `${piece}\n${tv}`, frame);
      expect(overlaps(body(symbol))[0]?.hints?.[0]).toContain("already draws");
      for (const reverse of [true, false]) {
        const found = overlaps(body(unit + outline(corners, reverse)));
        expect(found).toHaveLength(1);
        expect(found[0]?.hints).toEqual([
          "Move or resize one piece so they don't intersect; leave a walkway between them.",
        ]);
      }
    }
  });

  it("clears the warning when the TV moves and when a sideboard is used under it", () => {
    for (const x of [1400, 1800])
      expect(overlaps(plan(`${unit}${outline(corners, false)}\nfurniture tv at (${x},100) size 600x300`))).toEqual([]);
    expect(overlaps(plan(`${symbol.replace("tv_unit", "sideboard")}\n${tv}`))).toEqual([]);
  });
});
