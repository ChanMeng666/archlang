/**
 * A room drawn through the outer end of an attic wing (RM9.726). The two 40° roofs
 * have equal eaves. The 5000 mm wing therefore runs 2500 mm past y=3000 on x=4500.
 * Measure the drawn strokes in the original frame, including any gaps.
 */
import { expect, it } from "vitest";
import { compile, resolvePlan } from "../src/index.js";
import { dashedPattern } from "../src/elements/glyph-lib.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { simpleWingWalls } from "../src/geometry/wing-ridge.js";
import { symbolExtent, textBox } from "../src/text-layout.js";
import { isRidge } from "./helpers/roof-storeys-law.js";
import { TURNS, turnedPlan } from "./helpers/turned-plan.js";

const ring = (points: string, thickness = 300) => `wall exterior thickness ${thickness} { ${points} close }`;
const box = ring("(0,4000) (10000,4000) (10000,9000) (0,9000)");
const tee = ring("(0,5000) (3000,5000) (3000,4000) (7000,4000) (7000,5000) (10000,5000) (10000,9000) (0,9000)");
const back = ring("(0,5000) (10000,5000) (10000,9000) (0,9000)");
const nose = ring("(3000,4000) (7000,4000) (7000,5000) (3000,5000)", 200);
const room = (start = 3500, end = 9000) =>
  `room polygon (0,${start}) (10000,${start}) (10000,${end}) (0,${end}) label "" uses living`;
const plan = (walls: string, rooms = room()) => `plan "Attic" {
  units mm
  level 1 "Upper floor" height 2600 {
    wall id=main exterior thickness 300 { (0,3000) (10000,3000) (10000,11000) (0,11000) close }
    wall id=wing exterior thickness 300 { (2000,-2000) (7000,-2000) (7000,3000) (2000,3000) close }
    roof overhang 400 wall main ridge x pitch 40 eaves 2500
    roof overhang 400 wall wing ridge y pitch 40 eaves 2500
  }
  level 2 "Attic" height 4000 {
    ${walls}
    ${rooms}
  }
}
`;

function runs(source: string, turn = TURNS[0]![1]): number[][] {
  const result = compile(turnedPlan(source, turn), { noCache: true, overlays: ["headroom"] });
  expect(result.errors).toEqual([]);
  const page = result.pages!.find((p) => p.level === 2)!;
  const [dx, dy] = turn(0, 1);
  const [x, y] = turn(4500, 0);
  const spans: number[][] = [];
  for (const { prim } of page.scene.nodes.filter(isRidge)) {
    if (prim.t !== "line") throw new Error(prim.t);
    const { a, b } = prim;
    if (dx === 0 ? a.x === x && b.x === x : a.y === y && b.y === y)
      spans.push([a.x * dx + a.y * dy, b.x * dx + b.y * dy].sort((p, q) => p - q));
  }
  return spans.sort((p, q) => p[0]! - q[0]!);
}

it.each(TURNS)("stops at the exposed face, past both shoulders and shared walls, %s", (_, turn) => {
  expect(runs(plan(tee), turn)).toEqual([[4150, 5500]]);
  for (const walls of [back + "\n" + nose, nose + "\n" + back]) {
    expect(runs(plan(walls), turn)).toEqual([[4100, 5500]]);
  }
  // The notch puts the actual front at 4800 even though both sides reach 3500.
  const notch = ring("(0,3500) (3000,3500) (3000,4800) (6000,4800) (6000,3500) (10000,3500) (10000,9000) (0,9000)");
  expect(runs(plan(notch), turn)).toEqual([[4950, 5500]]);
});

it.each(TURNS)("keeps the room behind an opening to a party wall or partition, %s", (_, turn) => {
  const front = box.replace("wall exterior", "wall id=f exterior") + "\n    opening on f at 4500 width 3000";
  const attic =
    'room polygon (3000,3200) (7000,3200) (7000,4000) (10000,4000) (10000,9000) (0,9000) (0,4000) (3000,4000) label "" uses living';
  for (const kind of ["party", "partition"]) {
    const walls = front + `\n    wall ${kind} thickness 200 { (3000,4000) (3000,3200) (7000,3200) (7000,4000) }`;
    expect(runs(plan(walls, attic), turn)).toEqual([[3300, 5500]]);
  }
});

it("checks the whole outward ray for contact with standing wall bands", () => {
  const near = "wall partition thickness 200 { (4600,1000) (4600,3200) }";
  const withWall = (wall: string) => runs(plan(box + "\n" + wall));
  expect(withWall(near)).toEqual([[3500, 5500]]);
  expect(withWall(near.replaceAll("4600", "4601"))).toEqual([[4150, 5500]]);
  expect(withWall(near.replace("200 {", "200 status demolish {"))).toEqual([[4150, 5500]]);
  expect(withWall("wall partition thickness 200 { (3000,-6000) (7000,-6000) }")).toEqual([[3500, 5500]]);
  expect(withWall("wall partition thickness 200 { (3000,3950) (7000,3950) }")).toEqual([[4150, 5500]]);
  expect(withWall("wall partition thickness 200 { (3000,3949) (7000,3949) }")).toEqual([[3500, 5500]]);
  expect(withWall("wall partition thickness 200 { (3500,2000) arc (5500,2000) radius 1800 }")).toEqual([[3500, 5500]]);
  expect(withWall("wall partition thickness 200 { (1000,2000) arc (3000,2000) radius 1800 }")).toEqual([[4150, 5500]]);
});

it.each(TURNS)("ignores an indoor room boundary and joins one room across two roof patches, %s", (_, turn) => {
  expect(runs(plan(box, room(3500, 4800) + "\n" + room(4800)), turn)).toEqual([[4150, 5500]]);
  const overBoth = ring(
    "(0,4000) (3000,4000) (3000,-1000) (6000,-1000) (6000,4000) (10000,4000) (10000,9000) (0,9000)",
  );
  // The area label can break the stroke, depending on the orientation.
  const pieces = runs(plan(overBoth, room(-1500)), turn);
  expect(pieces[0]![0]).toBe(-850);
  expect(pieces.at(-1)![1]).toBe(5500);
});

it("distinguishes a roof seam at the face from two rooms or a second outward run", () => {
  const seam = ring("(0,2850) (10000,2850) (10000,9000) (0,9000)");
  expect(runs(plan(seam, room(2600)))).toEqual([[3000, 5500]]);
  expect(runs(plan(box, room(3500, 4150) + "\n" + room(4150)))).toEqual([[3500, 5500]]);
  expect(runs(plan(box, room(4800) + "\n" + room(3500, 4800)))).toEqual([[4150, 5500]]);
  const split =
    'room polygon (0,3100) (10000,3100) (10000,3300) (2000,3300) (2000,3500) (10000,3500) (10000,9000) (0,9000) label "" uses living';
  expect(runs(plan(box, split))).toEqual([
    [3100, 3300],
    [3500, 5500],
  ]);
});

it.each(TURNS)("preserves a separate room, a room edge and a split section, %s", (_, turn) => {
  expect(runs(plan(box, room(3500, 4000) + "\n" + room(4000)), turn)).toEqual([[3500, 5500]]);
  expect(runs(plan(box, room().replaceAll("10000", "4500")), turn)).toEqual([[3500, 5500]]);
  const court = ring("(4000,4500) (5000,4500) (5000,5000) (4000,5000)");
  expect(runs(plan(box + "\n" + court), turn)).toEqual([[3500, 5500]]);
  const gap = nose.replaceAll(",5000)", ",4999)");
  expect(runs(plan(back + "\n" + gap), turn)).toEqual([[3500, 5500]]);
});

it("respects both faces, a collinear vertex and a window through the front", () => {
  const split = box.replace("(0,4000)", "(0,4000) (4500,4000)");
  for (const start of [3849, 3850, 3851, 4150, 4151]) expect(runs(plan(split, room(start)))).toEqual([[4150, 5500]]);
  const window = box.replace("wall exterior", "wall id=f exterior") + "\n    window on f at 4500 width 1000";
  expect(runs(plan(window))).toEqual([[4150, 5500]]);
});

it.each(TURNS)("follows the inner face through an abutting partition, %s", (_, turn) => {
  const walls = box + "\n    wall partition thickness 200 { (0,4250) (10000,4250) }";
  expect(runs(plan(walls, room(3849)), turn)).toEqual([[4350, 5500]]);
  // The room alone stops inside the partition. It must not replace the visible extension.
  const short = room(3849, 4300).replace('label ""', 'label "A" at (1000,4000)');
  expect(runs(plan(walls, short), turn)).toEqual([[4350, 5500]]);
});

it.each(TURNS)("keeps the wing when a second room lies entirely in the partition, %s", (_, turn) => {
  const walls = box + "\n    wall partition thickness 200 { (0,4250) (10000,4250) }";
  const first = room(3849, 4200).replace('label ""', 'label "A" at (1000,4000)');
  const second = room(4250, 4340).replace('label ""', 'label "B" at (1000,4300)');
  expect(runs(plan(walls, first + "\n    " + second), turn)).toEqual([[4350, 5500]]);
});

it("follows abutting walls in the room fallback but stops at a 1 mm gap", () => {
  const walls = box + "\n    wall partition thickness 200 { (0,4250) (10000,4250) }";
  const chain = walls + "\n    wall party thickness 100 { (0,4400) (10000,4400) }";
  expect(runs(plan(chain, room(3849)))).toEqual([[4450, 5500]]);
  expect(runs(plan(walls, room(3849, 4900)))).toEqual([[4350, 5500]]);
  expect(runs(plan(walls.replaceAll("4250", "4251"), room(3849)))).toEqual([[4150, 5500]]);
});

it.each([
  [4371.3, 5, 9000],
  [4376.2, 9.9, 9000],
  [4376.3, 10, 9000],
  [4600, 233.7, 9000],
  // Only the tip fits in the room itself. The rest of the stroke is an extension.
  [4371.3, 5, 4450],
  [4376.3, 10, 4450],
  // A second 5 mm tip fits between the name and the room end at 4469.
  [4371.3, 5, 4469],
])("checks the trimmed end by a label at y=%s (%s mm left, room to %s)", (y, length, end) => {
  const src = plan(box, room(3500, end).replace('label ""', `label "阁楼" at (4500,${y})`));
  const plain = compile(src, { noCache: true });
  expect(plain.errors).toEqual([]);
  const scene = plain.pages![1]!.scene;
  const labels = scene.nodes.flatMap(({ prim }) => {
    if (prim.t !== "text") return [];
    const box = textBox(prim, symbolExtent(prim).w).box;
    return box.minX < 4500 && box.maxX > 4500 ? [{ value: prim.value, ...box }] : [];
  });
  expect(labels.map((l) => l.value)).toEqual(["阁楼", expect.stringContaining("m²")]);
  const [name, area] = labels;
  expect(name!.minY - 4150).toBeCloseTo(length);
  // The space between the name and its area is shorter than one dash.
  expect(area!.minY - name!.maxY).toBeLessThan(dashedPattern(scene.sizes)[0]);
  const far = [area!.maxY, 5500];
  expect(runs(src)).toEqual(length < 10 ? [far] : [[4150, name!.minY], far]);
});

it("leaves an outside stroke, an open path, a grazing wall and a self-crossing outline alone", () => {
  expect(runs(plan(box, room(3400, 3750)))).toEqual([
    [3400, 3750],
    [4150, 5500],
  ]);
  const loose = "wall exterior thickness 300 { (0,3300) (10000,3300) }";
  const crossing = ring(
    "(0,4000) (10000,4000) (10000,9000) (0,9000) (0,7000) (1200,7000) (1200,8000) (700,8000) (700,6000) (0,6000)",
  );
  const spike = box.replace("(0,4000)", "(0,4000) (1500,4000) (1000,4000)");
  for (const walls of [box + "\n" + loose, box.replaceAll("10000", "4650"), crossing, spike])
    expect(runs(plan(walls))).toEqual([[3500, 5500]]);
  expect(runs(plan(box.replaceAll("10000", "4651")))).toEqual([[4150, 5500]]);
});

it("reserves a visit per wall, point and edge pair before the simplicity check", () => {
  const wall = resolvePlan(plan(box)).levels[1]!.ir.walls[0]!;
  const cost = 1 + 4 + 6;
  expect(withStepMeter(MAX_EVAL_STEPS - cost, () => simpleWingWalls([wall]))).toEqual({
    value: true,
    used: MAX_EVAL_STEPS,
  });
  const points = new Proxy(wall.points, {
    get(target, key, receiver) {
      if (key === "0") throw new Error("read a point before reserving its edge pairs");
      return Reflect.get(target, key, receiver);
    },
  });
  const short = withStepMeter(MAX_EVAL_STEPS - cost + 1, () => simpleWingWalls([{ ...wall, points }]));
  expect("signal" in short).toBe(true);
});
