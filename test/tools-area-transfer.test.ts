/** The offline shared-wall replay measures strips between actual faces and counts each storey's floor once. */
import { expect, it, vi } from "vitest";
import { compile, describe, resolvePlan } from "../src/index.js";
// @ts-expect-error plain JavaScript recipe, outside the TypeScript project
import { compareAreas, netCoverage } from "../tools/candidate-comparison/area.mjs";
// @ts-expect-error plain JavaScript recipe
import { areaTrials } from "../tools/candidate-comparison/cases.mjs";
// @ts-expect-error plain JavaScript recipe
import { main } from "../tools/candidate-comparison/replay.mjs";

const plan = (body: string) => `plan "Areas" {\nunits mm\n${body}\n}`;
const shell = "wall exterior thickness 240 { (0,0) (12000,0) (12000,5240) (0,5240) close }";
const door = "door id=link on mid at center width 900";
const pair = (x: number) =>
  plan(`${shell}
wall id=mid partition thickness 120 { (${x},0) (${x},5240) }
room id=a at (0,0) size ${x}x5240 label "West"
room id=b at (${x},0) size ${12000 - x}x5240 label "East"
${door}`);
const before = pair(4500);
const after = pair(4800);

it("moves two different strips across the 120 mm wall and swaps each gain and loss on return", () => {
  const west = { rectMm: [4440, 120, 4740, 5120], areaM2: 1.5 };
  const east = { rectMm: [4560, 120, 4860, 5120], areaM2: 1.5 };
  for (const opening of [true, false]) {
    const a = opening ? before : before.replace(door, "");
    const b = opening ? after : after.replace(door, "");
    expect(describe(a).doors).toHaveLength(Number(opening));
    const result = compareAreas(a, b);
    expect(result).toMatchObject({
      unknown: [],
      deltaM2: 0,
      rows: [
        { id: "a", unit: "m²", added: [west], removed: [], deltaM2: 1.5 },
        { id: "b", unit: "m²", added: [], removed: [east], deltaM2: -1.5 },
      ],
    });
    for (const row of result.rows) {
      for (const [source, span] of [
        [a, row.before.span],
        [b, row.after.span],
      ]) {
        expect(source.slice(span.start, span.end)).toContain(`room id=${row.id}`);
      }
    }
    expect(compareAreas(b, a)).toMatchObject({
      unknown: [],
      deltaM2: 0,
      rows: [
        { id: "a", added: [], removed: [west], deltaM2: -1.5 },
        { id: "b", added: [east], removed: [], deltaM2: 1.5 },
      ],
    });
  }
});

it("replays the 7760 mm clear span before the 5000 mm case, without rounding room rows", () => {
  const run = areaTrials();
  expect(run.gr5).toMatchObject({
    unknown: [],
    before: { coveredM2: 90.3264, rowSumM2: 90.3264 },
    after: { coveredM2: 90.3264, rowSumM2: 90.3264 },
    rows: [
      {
        id: "west",
        before: { centrelineM2: 36, netM2: 33.5232 },
        after: { centrelineM2: 40, netM2: 37.4032 },
        deltaM2: 3.88,
      },
      {
        id: "east",
        before: { centrelineM2: 60, netM2: 56.8032 },
        after: { centrelineM2: 56, netM2: 52.9232 },
        deltaM2: -3.88,
      },
    ],
  });
  expect(run.restored.rows).toMatchObject([{ deltaM2: -3.88 }, { deltaM2: 3.88 }]);
  expect(run.forward.rows).toMatchObject([{ deltaM2: 1.5 }, { deltaM2: -1.5 }]);
  expect(run.reverse.rows).toMatchObject([{ deltaM2: -1.5 }, { deltaM2: 1.5 }]);
  expect(run.overlap).toMatchObject({ rowSumM2: 182.5152, coveredM2: 91.2576 });
  const tiny = pair(4500.25);
  expect(describe(tiny).rooms.map((r) => r.net_area_m2)).toEqual([21.6, 36.6]);
  expect(compareAreas(before, tiny).rows).toMatchObject([{ deltaM2: 0.00125 }, { deltaM2: -0.00125 }]);
});

it("measures the turned drawing and the mirrored move by room identity, independent of order", () => {
  const turned = (y: number) =>
    plan(`wall exterior thickness 240 { (5240,0) (5240,12000) (0,12000) (0,0) close }
wall id=mid partition thickness 120 { (5240,${y}) (0,${y}) }
room id=a at (0,0) size 5240x${y}
room id=b at (0,${y}) size 5240x${12000 - y}
${door}`);
  expect(compareAreas(turned(4500), turned(4800)).rows).toMatchObject([
    { id: "a", deltaM2: 1.5, added: [{ rectMm: [120, 4440, 5120, 4740] }] },
    { id: "b", deltaM2: -1.5, removed: [{ rectMm: [120, 4560, 5120, 4860] }] },
  ]);
  const mirror = (x: number) =>
    pair(12000 - x)
      .replace("id=a ", "id=temp ")
      .replace("id=b ", "id=a ")
      .replace("id=temp ", "id=b ");
  const lines = mirror(4800).split("\n");
  [lines[4], lines[5]] = [lines[5]!, lines[4]!];
  const reordered = lines.join("\n");
  expect(compareAreas(mirror(4500), reordered).rows).toMatchObject([
    { id: "b", deltaM2: -1.5, removed: [{ rectMm: [7140, 120, 7440, 5120] }] },
    { id: "a", deltaM2: 1.5, added: [{ rectMm: [7260, 120, 7560, 5120] }] },
  ]);
});

it("ignores labels, sheet orientation and line weight even when the drawing changes", () => {
  for (const edit of [
    before.replace("West", ""),
    before.replace("West", "房间").replace("East", "房间"),
    before.replace("units mm", "units mm\npaper A3 landscape\nnorth right"),
    before.replace("units mm", "units mm\ntheme { lineWeight: 2 }"),
  ]) {
    expect(compile(edit).svg).not.toBe(compile(before).svg);
    expect(compareAreas(before, edit)).toMatchObject({ unknown: [], rows: [], deltaM2: 0 });
  }
});

const middle = plan(`${shell}
wall partition thickness 120 { (4500,0) (4500,5240) }
wall partition thickness 120 { (6000,0) (6000,5240) }
room id=a at (0,0) size 4500x5240
room id=c at (4500,0) size 1500x5240
room id=b at (6000,0) size 6000x5240`);
const level = (n: number) => `level ${n} {\n${shell}\nroom id=a at (0,0) size 12000x5240\n}`;
const stacked = plan(`${level(1)}\n${level(2)}`);
const threeLevels = plan(`${level(1)}\n${level(2)}\n${level(3)}`);

it.each([
  ["third room", middle, "after: expected one or two rooms per storey"],
  ["different partition", after.replace("thickness 120", "thickness 140"), "wall thickness changed"],
  ["different exterior", after.replace("thickness 240", "thickness 200"), "wall thickness changed"],
  ["new outline", after.replaceAll("5240", "5400"), "outer contour changed"],
  ["open shell", after.replace(" close", ""), "after: expected a closed rectangle and a straight wall"],
  [
    "wrong wall",
    after.replace("(4800,0) (4800,5240)", "(4500,0) (4500,5240)"),
    "after: expected one rectangular floor",
  ],
  ["renamed", after.replace("id=b ", "id=c "), "missing or changed room mapping"],
  ["positional", after.replace("id=b ", ""), "after: expected an explicit id and a rectangular room"],
  ["levels", stacked, "after: expected a single storey"],
  [
    "curve",
    after.replace("at (0,0) size 4800x5240", "circle at (2400,2620) radius 2400"),
    "after: expected one rectangular floor",
  ],
  [
    "concavity",
    after.replace("at (0,0) size 4800x5240", "polygon (0,0) (4800,0) (4800,5240) (2000,5240) (2000,4000) (0,4000)"),
    "after: expected one rectangular floor",
  ],
])("leaves a gap for %s instead of assigning an area", (_, edited, reason) => {
  expect(describe(edited).ok).toBe(true);
  const forward = compareAreas(before, edited);
  const reverse = compareAreas(edited, before);
  expect(forward.unknown).toEqual([reason]);
  expect(reverse.unknown).toEqual([reason.replace("after: ", "before: ")]);
  for (const result of [forward, reverse]) {
    expect(result.rows).toEqual([]);
    expect(result).not.toHaveProperty("deltaM2");
  }
});

it("rejects matching positional ids when neither draft names its rooms", () => {
  const anonymous = (source: string) => source.replace("id=a ", "").replace("id=b ", "");
  const a = anonymous(before);
  const b = anonymous(after);
  expect(describe(a).rooms.map((r) => r.id)).toEqual(["room_1", "room_2"]);
  expect(describe(b).rooms.map((r) => r.id)).toEqual(["room_1", "room_2"]);
  expect(compareAreas(a, b)).toEqual({ rows: [], unknown: ["before: expected an explicit id and a rectangular room"] });
});

it("admits two storeys and withholds both totals for three", () => {
  expect(netCoverage(stacked).unknown).toEqual([]);
  expect(netCoverage(threeLevels)).toEqual({
    unknown: ["expected at most two storeys"],
    rowSumM2: null,
    coveredM2: null,
  });
});

it("admits 128-character room ids and refuses 129", () => {
  const named = (n: number) => before.replace("id=a ", `id=${"a".repeat(n)} `);
  expect(netCoverage(named(128))).toMatchObject({ unknown: [], coveredM2: 58.2 });
  expect(netCoverage(named(129))).toEqual({
    unknown: ["room id exceeds 128 characters"],
    rowSumM2: null,
    coveredM2: null,
  });
});

it("counts resolved elements up to 16 and reports the 17th", () => {
  const extra = (n: number) =>
    after.replace(door, `${door}\nfor i in 0..${n} {\ncolumn at (100+i*250,500) size 100x100\n}`);
  const allowed = extra(11);
  const over = extra(12);
  expect(resolvePlan(allowed).ir?.elements).toHaveLength(16);
  expect(resolvePlan(over).ir?.elements).toHaveLength(17);
  expect(compareAreas(before, allowed).rows).toMatchObject([{ deltaM2: 1.5 }, { deltaM2: -1.5 }]);
  expect(compareAreas(before, over)).toEqual({ rows: [], unknown: ["after: expected at most 16 resolved elements"] });
});

it("keeps the full wall-band transfer when a column and stair occupy the strip", () => {
  const occupied = (s: string) =>
    s.replace(
      door,
      `${door}
column at (4650,500) size 100x100
stair id=t at (4500,3000) size 700x1700 dir up width 700`,
    );
  expect(compareAreas(occupied(before), occupied(after))).toMatchObject({
    unknown: [],
    rows: [{ deltaM2: 1.5 }, { deltaM2: -1.5 }],
  });
});

it("prints the area gap and exits 1 even when candidate selection agrees", () => {
  const agreed = { falseDrops: [], falseAccepts: [] };
  const area = areaTrials();
  const out = vi.fn();
  const run = (trials: object) => main([], out, vi.fn(), () => ({ window: agreed, hall: agreed, area: trials }));
  expect(run(area)).toBe(0);
  const missing = compareAreas(before, middle);
  expect(run({ ...area, forward: missing })).toBe(1);
  expect(JSON.parse(out.mock.calls[1]![0]).area.forward.unknown).toEqual([
    "after: expected one or two rooms per storey",
  ]);
  expect(run({ ...area, overlap: netCoverage(threeLevels) })).toBe(1);
  expect(JSON.parse(out.mock.calls[2]![0]).area.overlap.unknown).toEqual(["expected at most two storeys"]);
});

it("subtracts the common floor once per storey, including only the positive part of a partial overlap", () => {
  const rooms = (start: number) =>
    plan(`${shell}
room id=a at (0,0) size 7000x5240
room id=b at (${start},0) size ${12000 - start}x5240`);
  for (const start of [6000, 7000, 8000]) {
    const overlap = Math.max(0, 7000 - start);
    const gap = Math.max(0, start - 7000);
    expect(netCoverage(rooms(start))).toMatchObject({
      unknown: [],
      rowSumM2: ((11760 + overlap - gap) * 5000) / 1e6,
      coveredM2: ((11760 - gap) * 5000) / 1e6,
    });
  }
  expect(netCoverage(stacked)).toMatchObject({
    unknown: [],
    levels: [
      { level: 1, coveredM2: 58.8 },
      { level: 2, coveredM2: 58.8 },
    ],
    rowSumM2: 117.6,
    coveredM2: 117.6,
  });
});

it.each([
  [445, "budget"],
  [600, "net-area"],
] as const)("keeps an omitted floor unknown with %i walls", (n, reason) => {
  const source = plan(`room id=big at (0,0) size 20000x1000
for i in 0..${n} {
  wall partition thickness 10 { (i * 30 + 10,95) (i * 30 + 10,205) }
}`);
  expect(netCoverage(source)).toMatchObject({
    unknown: [`net floor omitted: ${reason}`],
    coveredM2: null,
    rowSumM2: null,
  });
});

it("cross-checks face strips against the unrounded clear span on the same upper storey", () => {
  const upper = (x: number, level = 2) =>
    pair(x)
      .replace("units mm", `units mm\nlevel ${level} {`)
      .replaceAll("5240", "8000")
      .replace("thickness 240", "thickness 200")
      .replace("thickness 120", "thickness 100")
      .concat("\n}");
  const a = upper(4500);
  const b = upper(5000);
  expect(compareAreas(a, b)).toMatchObject({
    check: { shiftMm: 500, axis: "x", clearSpanMm: 7800 },
    rows: [
      { level: 2, deltaM2: 3.9 },
      { level: 2, deltaM2: -3.9 },
    ],
  });
  expect(compareAreas(a, upper(5000, 3)).unknown).toEqual(["different storeys"]);
  // Moving past the first usable face by a fraction of a millimetre
  // exercises cancellation at different magnitudes on the two sides.
  const moved = compareAreas(pair(180.1), pair(240.9));
  expect(moved.unknown).toEqual([]);
  expect(moved.rows[0].deltaM2).toBeCloseTo(0.304, 12);
  expect(moved.deltaM2).toBe(0);
  expect(compareAreas(before, pair(180)).unknown).toEqual(["after: expected one rectangular floor"]);
});

it("withholds coverage for a cut floor and never copies a long label into the report", () => {
  const split = plan(`room id=a at (0,0) size 4000x5000
wall partition thickness 100 { (2000,0) (2000,5000) }`);
  expect(describe(split).ok).toBe(true);
  expect(netCoverage(split)).toMatchObject({ coveredM2: null, unknown: ["expected one rectangular floor"] });
  const withLabel = after.replace("East", "廊".repeat(60000));
  const result = compareAreas(before, withLabel);
  expect(result.rows).toMatchObject([{ deltaM2: 1.5 }, { deltaM2: -1.5 }]);
  expect(JSON.stringify(result).length).toBeLessThan(2000);
});
