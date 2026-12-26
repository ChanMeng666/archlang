/**
 * What reads a wall's body reads a free end where it is drawn, flush on its last point (RM9.600, ADR 0027):
 * the walk, a landing, a column beside the end and the labels. Every expected figure is worked out from the
 * plan's own numbers in the comment beside it. A free end was read half its thickness longer.
 */

import { describe, expect, it } from "vitest";
import { columnParts } from "../src/analyze/column-parts.js";
import type { Point } from "../src/ast.js";
import { wall as wallElement } from "../src/elements/wall.js";
import { facadeProfile } from "../src/facade.js";
import { loopBBox, PointInterner, wallBand } from "../src/geometry/band.js";
import { compile, describe as describePlan, resolvePlan } from "../src/index.js";
import type { RColumn, RWall } from "../src/ir.js";
import { wallQuads } from "../src/label-placement.js";

const plan = (body: string): string => `plan "p" {\n  units mm\n  ${body}\n}\n`;
const irOf = (src: string) => {
  const { ir } = resolvePlan(src);
  expect(ir).toBeTruthy();
  return ir!;
};

describe("the walk goes round a free wall end where it is drawn", () => {
  /** A hall 10 m by 4 m, its door at (0,2000), and a wall 600 mm thick standing from the north side at x 4000. */
  const hall = (points: string): string =>
    plan(`wall id=s exterior thickness 200 { (0,0) (10000,0) (10000,4000) (0,4000) close }
  wall id=w partition thickness 600 { ${points} }
  room id=a at (0,0) size 10000x4000 label "Hall"
  door id=d at (0,2000) width 1000 wall s`);
  const walk = (points: string): number =>
    describePlan(hall(points)).circulation!.rooms.find((r) => r.roomId === "a")!.walkDistanceMm;

  it("each 100 mm of wall is 200 mm of walk, down to and back from its last point", () => {
    // 100 mm cells. From the door's row to the middle of the hall is 4800 mm; the way round goes down to the
    // first row past the wall's end and back: from y 2050 to y 3050 and back for an end at y 3000.
    expect(walk("(4000,0) (4000,3000)")).toBe(4800 + 2 * 1000);
    expect(walk("(4000,0) (4000,3200)")).toBe(4800 + 2 * 1200);
    // Written from the other end it is the same wall.
    expect(walk("(4000,3000) (4000,0)")).toBe(4800 + 2 * 1000);
  });

  it("a vertex just before the end, or the end written twice, changes nothing", () => {
    expect(walk("(4000,0) (4000,2900) (4000,3000)")).toBe(4800 + 2 * 1000);
    expect(walk("(4000,0) (4000,2850) (4000,2920) (4000,3000)")).toBe(4800 + 2 * 1000);
    expect(walk("(4000,0) (4000,3000) (4000,3000)")).toBe(4800 + 2 * 1000);
  });

  it("wherever the plan stands on the sheet", () => {
    // The walk is measured on a copy of the walls moved to the corner of the rooms.
    const moved = hall("(4000,0) (4000,3000)").replaceAll(
      /\((\d+),(\d+)\)/g,
      (_, x: string, y: string) => `(${Number(x) + 12300},${Number(y) - 700})`,
    );
    expect(describePlan(moved).circulation!.rooms[0]!.walkDistanceMm).toBe(4800 + 2 * 1000);
  });

  it("a wall end 200 mm in front of a stair's head leaves the landing open", () => {
    // The wall is 1400 mm thick and the flight 1000 wide: a cap 700 mm long would cover the whole head.
    const storeys = (end: number): string =>
      plan(`level 0 { wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
    room id=h at (0,0) size 8000x8000 label "Hall"
    door id=d at (0,3000) width 1000 wall s
    stair id=st at (3500,2600) size 1000x3000 dir up }
  level 1 { wall id=t exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
    wall id=w partition thickness 1400 { (4000,0) (4000,${end}) }
    room id=up at (0,0) size 8000x8000 label "Hall"
    stair id=st at (3500,2600) size 1000x3000 dir down }`);
    const measured = (end: number): string[] =>
      describePlan(storeys(end)).levels![1]!.circulation!.rooms.map((r) => r.roomId);
    expect(measured(1000)).toEqual(["up"]);
    expect(measured(2400)).toEqual(["up"]);
    // One written over the head still seals it.
    expect(measured(2700)).toEqual([]);
  });
});

describe("a column at a free wall end stands clear of the wall", () => {
  const parts = (wall: string, column: string) => {
    const ir = irOf(plan(`wall id=w partition thickness 400 { ${wall} }\n  column at ${column}`));
    const columns = ir.elements.filter((e): e is RColumn => e.kind === "column");
    return columnParts(columns, ir.walls, [], () => true)!.map((p) => p.rect);
  };

  it("past the end it is all in the way, but for a rounding", () => {
    // The wall's end face is y 2000, held 1 mm proud like its sides.
    expect(parts("(4000,0) (4000,2000)", "(3800,2000) size 400x200")).toEqual([{ x: 3800, y: 2001, w: 400, h: 199 }]);
    expect(parts("(4000,2000) (4000,0)", "(3800,2000) size 400x200")).toEqual([{ x: 3800, y: 2001, w: 400, h: 199 }]);
    expect(parts("(0,1000) (2000,1000)", "(1900,800) size 300x400")).toEqual([{ x: 2001, y: 800, w: 199, h: 400 }]);
  });

  it("flush with the end, or a vertex short of it, nothing is", () => {
    expect(parts("(4000,0) (4000,2000)", "(3800,1600) size 400x400")).toEqual([]);
    expect(parts("(4000,0) (4000,1900) (4000,2000)", "(3800,2000) size 400x200")).toEqual([
      { x: 3800, y: 2001, w: 400, h: 199 },
    ]);
  });

  it("where two walls meet the corner is still wall", () => {
    const ir = irOf(
      plan(`wall id=a partition thickness 400 { (0,0) (4000,0) }
  wall id=b partition thickness 400 { (4000,0) (4000,3000) }
  column at (4000,-200) size 200x200`),
    );
    const columns = ir.elements.filter((e): e is RColumn => e.kind === "column");
    expect(columnParts(columns, ir.walls, [], () => true)).toEqual([]);
  });
});

describe("a label stands clear of the wall that is drawn", () => {
  const box = (pts: readonly Point[]) => ({
    minX: Math.min(...pts.map((p) => p.x)),
    minY: Math.min(...pts.map((p) => p.y)),
    maxX: Math.max(...pts.map((p) => p.x)),
    maxY: Math.max(...pts.map((p) => p.y)),
  });

  it("the band a label avoids ends where the wall does", () => {
    const quads = (wall: string) => wallQuads(irOf(plan(`wall id=w partition ${wall}`)));
    expect(box(quads("thickness 400 { (0,0) (4000,0) }").flat())).toEqual({
      minX: 0,
      minY: -200,
      maxX: 4000,
      maxY: 200,
    });
    expect(box(quads("thickness 400 { (0,0) (3900,0) (4000,0) }").flat()).maxX).toBe(4000);
    // 3-4-5: the end faces run 80 by 60 mm either side of the last points.
    const oblique = box(quads("thickness 200 { (0,0) (3000,4000) }").flat());
    expect(oblique.minX).toBeCloseTo(-80, 9);
    expect(oblique.maxY).toBeCloseTo(4060, 9);
    // A quarter circle that leaves (0,0) down the page: its first piece starts square on its own chord, a few
    // degrees off the page, where a cap would start it 100 mm higher.
    const curve = quads("thickness 200 { (0,0) arc (1000,1000) radius 1000 }");
    expect(curve.length).toBeGreaterThan(2);
    expect(Math.min(...curve.flat().map((p) => p.y))).toBeGreaterThan(-20);
  });

  it("a room's name stays in the middle of its room beside a wall that stops short of it", () => {
    const nameAt = (end: number): Point => {
      const { scene, errors } = compile(
        plan(`wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=w partition thickness 400 { (0,2000) (${end},2000) }
  room id=a at (0,0) size 8000x4000 label "Reception hall"
  door id=d at (0,3000) width 900 wall s`),
        { noCache: true },
      );
      expect(errors).toEqual([]);
      const text = scene!.nodes.map((n) => n.prim).find((p) => p.t === "text" && p.value === "Reception hall");
      return (text as { at: Point }).at;
    };
    const alone = nameAt(1000);
    expect(alone.x).toBe(4000);
    // 80 mm further from the name than half its thickness: it was moved 600 mm up, off a cap nobody drew.
    expect(nameAt(2880)).toEqual(alone);
    // Under the name the wall still moves it.
    expect(nameAt(4000)).not.toEqual(alone);
  });
});

describe("readers that never had the half thickness", () => {
  it("a free curve's span on a facade is its drawn band's", () => {
    for (const t of [100, 400]) {
      const [w] = irOf(plan(`wall id=w exterior thickness ${t} { (0,0) arc (3000,0) radius 1700 }`)).walls;
      const [loop] = wallBand(w!, new PointInterner());
      const band = loopBBox(loop!);
      const { lo, hi } = facadeProfile([w!], "h").curves[0]!;
      expect(lo).toBeCloseTo(band.minX, 6);
      expect(hi).toBeCloseTo(band.maxX, 6);
    }
  });

  it("a wall with no outline reaches no further than its points", () => {
    const [lone] = irOf(plan("wall id=w exterior thickness 400 { (0,0) (3000,0) }")).walls;
    const dot: RWall = { ...lone!, points: [{ x: 700, y: 300 }, { x: 700, y: 300 }] }; // biome-ignore format: one line
    expect(wallBand(dot, new PointInterner())).toEqual([]);
    for (const p of wallElement.bounds!(dot)) expect(p).toEqual({ x: 700, y: 300 });
  });
});
