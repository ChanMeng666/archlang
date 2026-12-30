/** A leaf closes between the two jambs cut through a curved and a straight run (RM9.784). */
import { expect, it } from "vitest";
import { compile, doorLeaves, doorSwing, lint } from "../src/index.js";
import { resolvePlan } from "../src/resolve-full.js";

const plan = (door = "door at (0,0) width 1200 wall w hinge right", extra = "") => `plan "Join" {
  wall id=w exterior thickness 200 { (-1000,1000) arc (0,0) radius 1000 cw (4000,0) }
  ${door}
  ${extra}
}`;

function leaves(src: string) {
  const result = resolvePlan(src);
  expect(result.diagnostics, src).toEqual([]);
  const door = result.ir!.elements.find((e) => e.kind === "door")!;
  return { door, leaves: doorLeaves(door) };
}

it("hangs the drawn and measured leaf on the straight jamb and closes it on the arc", () => {
  // The top of the circle is (0,0). At x=-600 its centreline is
  // y=1000-sqrt(1000²-600²)=200. At x=600 the wall runs along y=0.
  const src = plan();
  const { door } = leaves(src);
  const swing = doorSwing(door)!;
  expect(swing.hinge.x).toBeCloseTo(600, 8);
  expect(swing.hinge.y).toBeCloseTo(0, 8);
  expect(swing.farJamb.x).toBeCloseTo(-600, 8);
  expect(swing.farJamb.y).toBeCloseTo(200, 8);
  expect(swing.radius).toBeCloseTo(Math.hypot(1200, 200), 8);
  expect(swing.leafEnd.x).toBeCloseTo(800, 8);
  expect(swing.leafEnd.y).toBeCloseTo(1200, 8);
  const arc = compile(src).scene!.nodes.find((n) => n.layer === "doors" && n.prim.t === "arc")!.prim;
  expect(arc).toMatchObject({ center: swing.hinge, start: swing.leafEnd, end: swing.farJamb, r: swing.radius });
  // Lint tries other widths on the same host.
  expect(doorSwing({ ...door, width: 800 })!.hinge.x).toBeCloseTo(400, 8);
});

it("uses the tilted jamb 1500 mm along the arc, and both jambs of a double door", () => {
  // The jamb normal makes angle a to the vertical. Its line passes 600 mm
  // from (0,1000), so x cos(a) + 1000 sin(a) = 600 at y=0.
  const a = Math.PI / 2 - 1.5;
  const [leaf] = leaves(plan("door on w at 1500 from start width 1200 hinge right")).leaves;
  expect(leaf!.hinge.x).toBeCloseTo((600 - 1000 * Math.sin(a)) / Math.cos(a), 1);
  expect(leaf!.hinge.y).toBeCloseTo(0, 8);
  const pair = leaves(plan("door double at (0,0) width 1200 wall w")).leaves;
  expect(pair).toHaveLength(2);
  expect(pair[0]!.hinge.y).toBeCloseTo(200, 8);
  expect(pair[1]!.hinge.y).toBeCloseTo(0, 8);
  for (const s of pair) {
    expect(s.farJamb.x).toBeCloseTo(0, 8);
    expect(s.farJamb.y).toBeCloseTo(100, 8);
    expect(s.radius).toBeCloseTo(Math.hypot(600, 100), 8);
  }
});

it("reports furniture swept by the corrected leaf and clears the old tip", () => {
  const hit = (x: number, y: number) =>
    lint(plan(undefined, `furniture box at (${x},${y}) size 40x40`)).some((d) => d.code === "W_SWING_OBSTRUCTED");
  expect(hit(705, 970)).toBe(true);
  expect(hit(530, 1320)).toBe(false);
});

it("follows the curve from a straight host and leaves a jamb exactly at the join alone", () => {
  const reversed = (pos: number) =>
    leaves(`plan "R" {
      wall id=w exterior thickness 200 { (4000,0) (0,0) arc (-1000,1000) radius 1000 ccw }
      door on w at ${pos} width 1200 hinge right
    }`).leaves[0]!;
  expect(reversed(4000).hinge.y).toBeCloseTo(200, 8);
  expect(reversed(3400).hinge).toEqual({ x: 0, y: 0 });
  expect(reversed(3399).hinge).toEqual({ x: 1, y: 0 });
});

it("carries both jambs through two separate instance frames on an upper storey", () => {
  const src = `plan "Two" {
    component bay() {
      wall id=w exterior thickness 200 { (-1000,1000) arc (0,0) radius 1000 cw (4000,0) }
      door at (0,0) width 1200 wall w hinge right
    }
    level 1 { room at (0,0) size 2000x2000 }
    level 2 {
      place bay() as a at (0,0) rotate 90
      place bay() as b at (10000,0) mirror x
    }
  }`;
  const c = compile(src);
  expect(c.errors).toEqual([]);
  const arcs = c.pages![1]!.scene.nodes.flatMap((n) => (n.layer === "doors" && n.prim.t === "arc" ? [n.prim] : []));
  expect(arcs).toHaveLength(2);
  expect(arcs[0]!.center.x).toBeCloseTo(0, 8);
  expect(arcs[0]!.center.y).toBeCloseTo(600, 8);
  expect(arcs[1]!.center.x).toBeCloseTo(9400, 8);
  expect(arcs[1]!.center.y).toBeCloseTo(0, 8);
});
