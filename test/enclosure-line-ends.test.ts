/** A wall that ends on the boundary line, in `W_BOUNDARY_NO_WALL` and `W_ROOM_NOT_ENCLOSED` (RM9.1053). */

import { describe as suite, expect, it } from "vitest";
import { edgeWallCover } from "../src/analyze/edge-cover.js";
import type { Point } from "../src/ast.js";
import { mergedLength } from "../src/geometry/rect.js";
import { compile, lint } from "../src/index.js";

const CODES = ["W_BOUNDARY_NO_WALL", "W_ROOM_NOT_ENCLOSED"] as const;
const transforms = [0, 90, 180, 270].flatMap((r) => [`rotate ${r}`, `rotate ${r} mirror x`]);

const plan = (body: string, transform = "rotate 0") => `plan "Line" {
  component c() {
    ${body}
  }
  place c() as k at (20000,20000) ${transform}
}`;

/** What each rule says at a threshold of `limit`: the millimetres it gives, in message order. */
function open(src: string, limit?: number): Record<(typeof CODES)[number], number[]> {
  expect(compile(src).errors).toEqual([]);
  const ds = lint(src, limit === undefined ? {} : { ruleset: { maxUnenclosedMm: limit, maxBoundaryGapMm: limit } });
  expect(ds.filter((d) => d.severity === "error")).toEqual([]);
  const of = (code: string) =>
    ds.filter((d) => d.code === code).map((d) => Number(/(?:open for |meet along |~)(\d+) mm/.exec(d.message)![1]));
  return { W_BOUNDARY_NO_WALL: of(CODES[0]), W_ROOM_NOT_ENCLOSED: of(CODES[1]) };
}

const SHELL = "wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }";
const ROOMS = `room id=a at (0,0) size 3000x4000 uses bedroom
    room id=b at (3000,0) size 3000x4000 uses bath`;
/** The partition on x 3000 leaves y 1200 to 2700 open. */
const SLOT = `wall id=v partition thickness 100 { (3000,0) (3000,1200) }
    wall id=v2 partition thickness 100 { (3000,2700) (3000,4000) }`;
const wall = (thickness: number, from: string, to: string, extra = "") =>
  `wall partition thickness ${thickness} ${extra} { ${from} ${to} }`;
const slot = (walls: string, transform?: string) => plan([ROOMS, SHELL, SLOT, walls].join("\n    "), transform);

suite("a wall that ends on the line between two rooms", () => {
  it.each(transforms)("closes its thickness of the line, as it does 10 mm past it, under %s", (transform) => {
    for (const end of [3000, 2990, 2999.5]) {
      for (const [from, to] of [
        [`(${end},1950)`, "(4500,1950)"],
        ["(4500,1950)", `(${end},1950)`],
      ] as const) {
        const src = slot(wall(200, from, to), transform);
        // The wall stands on y 1850 to 2050: 650 mm is left on each side, 1300 together.
        expect(open(src)).toEqual({ W_BOUNDARY_NO_WALL: [], W_ROOM_NOT_ENCLOSED: [1300] });
        expect(open(src, 650).W_BOUNDARY_NO_WALL).toEqual([]);
        expect(open(src, 649).W_BOUNDARY_NO_WALL).toEqual([650]);
      }
    }
  });

  it("counts a thin wall, and nothing for an end short of the line or a demolished wall", () => {
    const at = (thickness: number, x: number, extra = "") =>
      open(slot(wall(thickness, `(${x},1950)`, "(4500,1950)", extra)), 700);
    expect(at(50, 3000)).toEqual({ W_BOUNDARY_NO_WALL: [725], W_ROOM_NOT_ENCLOSED: [1450] });
    expect(at(50, 2990)).toEqual(at(50, 3000));
    expect(at(1, 3000).W_ROOM_NOT_ENCLOSED).toEqual([1499]);
    for (const none of [at(200, 3001), at(200, 3000, "status demolish")])
      expect(none).toEqual({ W_BOUNDARY_NO_WALL: [1500], W_ROOM_NOT_ENCLOSED: [1500] });
  });

  it.each(transforms)("counts a wall from each side, at one point or apart, under %s", (transform) => {
    const pair = (y1: number, t1: number, y2: number, t2: number) =>
      open(
        slot(
          `${wall(t1, "(1500," + y1 + ")", `(3000,${y1})`)}\n${wall(t2, `(3000,${y2})`, `(4500,${y2})`)}`,
          transform,
        ),
        400,
      );
    // One point: the thicker wall decides. Apart: 1200-1550, 1650-2150, 2350-2700.
    expect(pair(1950, 100, 1950, 300)).toEqual({ W_BOUNDARY_NO_WALL: [600], W_ROOM_NOT_ENCLOSED: [1200] });
    expect(pair(1600, 100, 2250, 200)).toEqual({ W_BOUNDARY_NO_WALL: [500], W_ROOM_NOT_ENCLOSED: [1200] });
  });

  it.each(transforms)("counts both ends of a wall between two boundaries under %s", (transform) => {
    const body = (from: number, to: number) => `room id=a at (0,0) size 3000x4000 uses bedroom
      room id=b at (3000,0) size 3000x4000 uses office
      room id=c at (6000,0) size 3000x4000 uses bedroom
      wall exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
      for x in [3000, 6000] {
        wall partition thickness 100 { (x,0) (x,1200) }
        wall partition thickness 100 { (x,2700) (x,4000) }
      }
      ${wall(200, `(${from},1950)`, `(${to},1950)`)}`;
    for (const [from, to] of [
      [3000, 6000],
      [6000, 3000],
      [2990, 6010],
    ] as const) {
      expect(open(plan(body(from, to), transform)).W_BOUNDARY_NO_WALL).toEqual([]);
      expect(open(plan(body(from, to), transform), 649).W_BOUNDARY_NO_WALL).toEqual([650, 650]);
    }
    expect(open(plan(body(3001, 5999), transform)).W_BOUNDARY_NO_WALL).toEqual([1500, 1500]);
  });

  it.each(transforms)("measures an open run to the face of a partition that ends at its corner under %s", (t) => {
    // The partition between "b" and "c" ends on the line y 4000, where both runs end.
    const body = (end: number, thickness: number) => `room id=a at (0,0) size 6000x4000 uses office
      room id=b at (0,4000) size 3000x3000 uses bedroom
      room id=c at (3000,4000) size 3000x3000 uses bath
      wall exterior thickness 200 { (0,0) (6000,0) (6000,7000) (0,7000) close }
      ${wall(thickness, `(3000,${end})`, "(3000,7000)")}`;
    for (const end of [4000, 3990]) {
      const got = open(plan(body(end, 300), t));
      // 3000 less 100 of the shell and 150 of the partition.
      expect(got).toEqual({ W_BOUNDARY_NO_WALL: [2750, 2750], W_ROOM_NOT_ENCLOSED: [2750] });
    }
  });

  it.each(transforms)("reads the same where the rooms are drawn to the partition's faces under %s", (transform) => {
    const src = (end: number, extra = "") =>
      plan(
        `room id=a at (100,100) size 2850x3800 uses bedroom
    room id=b at (3050,100) size 2850x3800 uses office
    ${SHELL}
    ${SLOT}
    ${wall(200, `(${end},1950)`, "(4500,1950)", extra)}`,
        transform,
      );
    // The partition's centreline is x 3000, the rooms stop at 2950 and 3050.
    for (const end of [3000, 2990, 2950, 2940]) {
      expect(open(src(end)).W_BOUNDARY_NO_WALL).toEqual([]);
      expect(open(src(end), 649).W_BOUNDARY_NO_WALL).toEqual([650]);
    }
    for (const none of [src(3001), src(3050), src(3000, "status demolish")])
      expect(open(none).W_BOUNDARY_NO_WALL).toEqual([1500]);
  });

  it("keeps the hint at the end of a partition that turns, where the rooms are drawn to its faces", () => {
    const src = `plan "Turn" {
      room id=a at (100,100) size 2850x3800 uses bedroom
      room id=b at (3050,100) size 2850x3800 uses office
      ${SHELL}
      wall id=v partition thickness 100 { (3000,0) (3000,1200) (4500,1200) }
    }`;
    const found = lint(src).filter((d) => d.code === "W_BOUNDARY_NO_WALL");
    expect(found).toHaveLength(1);
    // The turn covers 50 past y 1200, and the room's edge ends at the shell's face.
    expect(found[0]!.message).toContain("open for 2650 mm");
    const stmt = /`(wall [^`]+)`/.exec(found[0]!.hints![0]!)![1]!;
    expect(stmt).toContain("(3000,1200)");
    const closed = src.replace("wall id=v", `${stmt}\n      wall id=v`);
    expect(open(closed, 1).W_BOUNDARY_NO_WALL).toEqual([]);
  });

  it("counts an end where a demolished stretch of the line stops", () => {
    const src = (end: number) =>
      slot(`wall partition thickness 100 status demolish { (3000,1200) (3000,1500) }
        ${wall(200, `(${end},1500)`, "(4500,1500)")}`);
    // The passage is open to y 1500. The wall stands on to 1600, and 1100 mm is left.
    expect(open(src(3000))).toEqual({ W_BOUNDARY_NO_WALL: [1100], W_ROOM_NOT_ENCLOSED: [1100] });
    expect(open(src(2990))).toEqual(open(src(3000)));
  });

  it("gives a hint that closes the stretch beside the wall, and another thickness too", () => {
    for (const thickness of [200, 301]) {
      const src = `plan "Line" {\n${[ROOMS, SHELL, SLOT, wall(thickness, "(3000,1600)", "(4500,1600)")].join("\n")}\n}`;
      const found = lint(src).filter((d) => d.code === "W_BOUNDARY_NO_WALL");
      expect(found).toHaveLength(1);
      const face = 1600 + thickness / 2;
      expect(found[0]!.message).toContain(`open for ${Math.round(2700 - face)} mm`);
      const [, from, to] = /from `([^`]+)` to `([^`]+)`/.exec(found[0]!.hints![0]!)!;
      expect(from).toBe("(3000,2700)");
      // Closing it leaves the 300 mm or less on the other side of the wall.
      expect(open(src.replace(from!, to!), 300)).toEqual({ W_BOUNDARY_NO_WALL: [], W_ROOM_NOT_ENCLOSED: [] });
    }
  });
});

/** Section of a wall rectangle by the x axis, by clipping its four sides: no shared arithmetic with the rule. */
function section(from: Point, to: Point, thickness: number): number {
  const l = Math.hypot(to.x - from.x, to.y - from.y);
  const n = { x: (-(to.y - from.y) / l) * (thickness / 2), y: ((to.x - from.x) / l) * (thickness / 2) };
  const ring = [
    { x: from.x + n.x, y: from.y + n.y },
    { x: to.x + n.x, y: to.y + n.y },
    { x: to.x - n.x, y: to.y - n.y },
    { x: from.x - n.x, y: from.y - n.y },
  ];
  const hits: number[] = [];
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % 4]!;
    if (p.y < 0 !== q.y < 0) hits.push(p.x + ((q.x - p.x) * -p.y) / (q.y - p.y));
  });
  return hits.length ? Math.max(...hits) - Math.min(...hits) : 0;
}

suite("a sloping wall that ends on the line", () => {
  const a = { x: -50000, y: 0 };
  const b = { x: 50000, y: 0 };

  it("reads a square end as 10 mm past the line, and a sloping one by the section that is there", () => {
    let square = 0;
    let sloping = 0;
    for (const degrees of [5, 30, 45, 60, 80, 89, 89.99, 90, 90.01, 91, 100, 135, 175]) {
      const angle = (degrees * Math.PI) / 180;
      const on = (t: number) => ({ x: t * Math.cos(angle), y: t * Math.sin(angle) });
      for (const thickness of [25, 100, 1400]) {
        const past = section(on(-3000), on(10), thickness);
        // At 10 mm past, a square end has the whole thickness over the line.
        const whole = Math.abs(past - thickness / Math.sin(angle)) < 1e-6;
        for (const end of [0, 5, 10]) {
          const expected = whole ? past : section(on(-3000), on(end), thickness);
          if (whole) square++;
          else {
            sloping++;
            // No jump: the last 10 mm add no more than they measure along the line.
            expect(past - expected).toBeLessThanOrEqual(10 / Math.abs(Math.cos(angle)) + 1e-6);
          }
          expect(expected).toBeGreaterThan(thickness / 2);
          for (const [from, to] of [
            [on(-3000), on(end)],
            [on(end), on(-3000)],
          ] as const) {
            for (const [p, q] of [
              [a, b],
              [b, a],
            ] as const) {
              const name = `${degrees} degrees, ${thickness} mm, end ${end}`;
              const s = [{ a: from, b: to, thickness }];
              expect(mergedLength(edgeWallCover(p, q, s, 200)), name).toBeCloseTo(expected, 5);
              const body = { halfGap: 0, slack: 50, endCover: () => false };
              expect(mergedLength(edgeWallCover(p, q, s, 0, body)), name).toBeCloseTo(expected, 5);
            }
          }
        }
      }
    }
    expect(square).toBeGreaterThan(30);
    expect(sloping).toBeGreaterThan(30);
  });

  it.each(transforms)("closes the line in both rules under %s", (transform) => {
    // 3:4:5, 240 mm thick: the faces cut the line 200 mm either side of y 1950. Ending there leaves
    // one half of that, and 10 mm more adds 12.5.
    for (const [end, left] of [
      ["(3000,1950)", 1300],
      ["(2994,1942)", 1288],
    ] as const) {
      const got = open(slot(wall(240, end, "(3900,3150)"), transform));
      expect(got).toEqual({ W_BOUNDARY_NO_WALL: [], W_ROOM_NOT_ENCLOSED: [left] });
    }
  });

  it("counts a wall square to a sloping line whose written end is rounded", () => {
    // The line runs 3:4 from (3000,0). Its point 2500 along is (4500,2000).
    const src = (end: string) =>
      plan(`room id=a polygon (0,0) (3000,0) (6000,4000) (0,4000) uses bedroom
        room id=b polygon (3000,0) (9000,0) (9000,4000) (6000,4000) uses office
        wall exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
        ${wall(100, "(3000,0)", "(4050,1400)")}
        ${wall(100, "(4950,2600)", "(6000,4000)")}
        ${wall(200, "(3700,2600)", end)}`);
    // 1500 mm is open, the wall takes 200 from its middle.
    expect(open(src("(4500,2000)"))).toMatchObject({ W_BOUNDARY_NO_WALL: [] });
    expect(open(src("(4500,2000)"), 649).W_BOUNDARY_NO_WALL).toEqual([650]);
    expect(open(src("(4508,1994)"), 649).W_BOUNDARY_NO_WALL).toEqual([650]);
  });
});
