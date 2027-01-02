/**
 * What reads a wall's body reads a free end where it is drawn, flush on its last point (RM9.600, ADR 0027):
 * the walk, a landing, a column beside the end and the labels. Every expected figure is worked out from the
 * plan's own numbers in the comment beside it. A free end was read half its thickness longer.
 */

import { describe, expect, it } from "vitest";
import { navExtent, rasteriseWallSegments } from "../src/analyze/circulation.js";
import { columnParts } from "../src/analyze/column-parts.js";
import type { Point } from "../src/ast.js";
import { wall as wallElement } from "../src/elements/wall.js";
import { facadeProfile } from "../src/facade.js";
import { loopBBox, PointInterner, wallBand } from "../src/geometry/band.js";
import { compile, describe as describePlan, resolvePlan } from "../src/index.js";
import type { RColumn, RRoom, RWall } from "../src/ir.js";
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

  /** Whether the walk grid blocks the cell round (x, y), for a wall in a 6 m room on 100 mm cells. */
  const blocks = (wall: string): ((x: number, y: number) => boolean) => {
    const ir = irOf(plan(`wall id=w partition ${wall}\n  room id=a at (0,0) size 6000x6000 label "Hall"`));
    const grid = navExtent(ir.elements.filter((e): e is RRoom => e.kind === "room"))!;
    expect(grid.cell).toBe(100);
    const cells = new Set<number>();
    rasteriseWallSegments(grid, ir.walls, (k) => cells.add(k));
    return (x, y) => cells.has(Math.floor(y / 100) * grid.nx + Math.floor(x / 100));
  };

  it("a short last piece after a curve, and a short last curve after a straight run, end the wall where they end", () => {
    // Half a circle that comes back up the page to (3000,3000), and 50 mm more: the wall ends on y 2950.
    const hook = blocks("thickness 600 { (1000,3000) arc (3000,3000) radius 1000 (3000,2950) }");
    expect([hook(3050, 2950), hook(2850, 2950), hook(3050, 2850), hook(3050, 2750)]).toEqual([
      true,
      true,
      false,
      false,
    ]);
    // A run along y 3000 to x 3000, then 100 mm of a circle of 505 whose centre is (3000,3505). The end face
    // passes (3100,3010) along that radius: at y 2850 it is at x 3132, at y 3100 at x 3082. So the wall stands in
    // the cell from (3100,2800), and stops short of the one from (3100,3100).
    const lip = blocks("thickness 600 { (1000,3000) (3000,3000) arc (3100,3010) radius 505 cw }");
    expect([lip(3050, 2850), lip(3050, 3150), lip(3150, 2850), lip(3150, 3150), lip(3250, 2950)]).toEqual([true, true, true, false, false]); // biome-ignore format: a cell and its answer
  });

  it("a cell centre on a curve's end face answers alike in a plan and its mirror image", () => {
    // The end (2450,4150) of the curve is itself a cell centre, on the end radius to the last bit or not.
    const cells = (mirrored: boolean): boolean[] => {
      const x = (v: number): number => (mirrored ? 6000 - v : v);
      const way = mirrored ? "cw" : "ccw";
      const at = blocks(`thickness 300 { (${x(2050)},3350) arc (${x(2450)},4150) radius 1000 ${way} }`);
      return [2250, 2350, 2450, 2550].flatMap((c) => [4050, 4150, 4250].map((r) => at(x(c), r)));
    };
    expect(cells(true)).toEqual(cells(false));
    expect(cells(false)[7]).toBe(true);
  });

  it("passes a gap at the wall's end that is drawn, however narrow", () => {
    // One open hall, and a partition that stops at y 210: the shell's face is at y 100, so 110 mm are drawn open.
    const open = (end: number) =>
      describePlan(
        plan(`wall id=s exterior thickness 200 { (0,0) (10100,0) (10100,4100) (0,4100) close }
  wall id=w partition thickness 200 { (4000,4100) (4000,${end}) }
  room id=a at (0,0) size 10100x4100 label "Hall"
  door id=d at (0,2050) width 1000 wall s`),
      ).circulation!.rooms[0]!;
    // The door and the middle of the hall are both on the row of cells at y 2050, 4900 mm apart from x 150 to
    // x 5050. The way through is the row at y 150, 1900 mm up and as far back.
    expect(open(210).walkDistanceMm).toBe(4900 + 2 * 1900);
    // Closed on the shell, the hall is measured to the near side of the partition.
    expect(open(100).walkDistanceMm).toBeLessThan(4800);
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

  it("an end point written twice leaves no strip of its own across the column", () => {
    const whole = [{ x: 3800, y: 2001, w: 400, h: 199 }];
    expect(parts("(4000,0) (4000,2000) (4000,2000)", "(3800,2000) size 400x200")).toEqual(whole);
    expect(parts("(4000,2000) (4000,2000) (4000,0)", "(3800,2000) size 400x200")).toEqual(whole);
    expect(parts("(0,1000) (2000,1000) (2000,1000)", "(1900,800) size 300x400")).toEqual([{ x: 2001, y: 800, w: 199, h: 400 }]); // biome-ignore format: as above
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
