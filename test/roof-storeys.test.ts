/**
 * The roof of a storey as the ceiling surface of the storeys above it (card RM9.199; the design is
 * `docs/plans/product-roadmap/design/roof-across-storeys.md`): `src/analyze/carried-roof.ts`, read by
 * `describe --facts headroom|woflv` and by the `headroom` and `woflv` overlays.
 *
 * Every expected figure is worked out by hand from the plan, never copied from the output. The one formula: a
 * plane at pitch 37° through height `eaves` at the outer wall face meets a floor `D` above its own at
 * `outer face + (D − eaves) / tan 37°`, `tan 37°` = 0.7535540501; a clear height `h` is `h / tan 37°` further
 * in. Areas are rectangles between such lines, less the walls standing on them, in m².
 *
 * Held here: the four plans of the design's hand table; a storey height unwritten or refused; a storey's own
 * roof over all and over part of a room, its own outline, a canopy over a corner and a neighbour's eaves; the
 * `clear` cap; a roof two storeys down and a floor above the ridge; a mono-pitch; a roof that meets the floor on
 * the wall's centreline; the WoFlV count under a carried lining, with and without a column on the floor; another roof against part of the eaves, as
 * a ring, a polygon and an L, and a porch under the floor; an import placed under every D4 frame; what the
 * overlays draw and name; the edge of 1 mm; the budget; and the record `carriedRoofs` hands a reader outside
 * the core. The byte law is `test/roof-storeys-byte-identity.test.ts`.
 */

import { resolveAll } from "../src/resolve-full.js";
import { describe as suite, expect, it } from "vitest";
import {
  carriedRoofs,
  compile,
  describe,
  type HeadroomRoom,
  lint,
  makeVirtualWorld,
  type Point,
  type ResolvedPlan,
  resolvePlan,
  type SceneSummary,
} from "../src/index.js";
import { headroomFacts, measureHeadroom } from "../src/analyze/headroom.js";
import { toDxf } from "../src/export/dxf.js";
import { makeFrame, tp } from "../src/frame.js";
import { HEADROOM_LAYER } from "../src/overlays/headroom.js";
import { WOFLV_CAPTION, WOFLV_TABLE_LAYER, woflvTableLayer } from "../src/overlays/woflv-table.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { symbolExtent, textBox } from "../src/text-layout.js";
import { NULL_WORLD } from "../src/world.js";
import { dxfEntities } from "./helpers/dxf.js";
import { GABLE_ATTIC, LOW_ATTIC, SECTION_ATTIC, STAIRS_ATTIC, WING_ATTIC } from "./tables/roof-storeys-plans.js";

const ON = { overlays: ["headroom", "woflv"], noCache: true } as const;
/** tan 37°, from a table, not from the code under test. */
const T = 0.7535540501;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** `src` with each `[from, to]` replaced once; a `from` that is not there fails. */
const edit = (src: string, ...pairs: [string, string][]): string =>
  pairs.reduce((s, [from, to]) => {
    expect(s).toContain(from);
    return s.replace(from, to);
  }, src);
/** `src` without the lines that declare these walls. */
const withoutWalls = (src: string, ...ids: string[]): string => {
  const gone = (l: string) => ids.some((id) => l.startsWith(`    wall id=${id} `));
  const lines = src.split("\n");
  expect(lines.filter(gone)).toHaveLength(ids.length);
  return lines.filter((l) => !gone(l)).join("\n");
};

const summary = (src: string, world = makeVirtualWorld({})): SceneSummary => {
  const d = describe(src, { facts: ["headroom", "woflv"], world });
  expect(d.diagnostics.filter((x) => x.severity === "error")).toEqual([]);
  return d;
};
const levelOf = (d: SceneSummary, level = 3) => d.levels!.find((l) => l.level === level)!;
const roomOf = (src: string, id = "attic", level = 3): HeadroomRoom =>
  levelOf(summary(src), level).headroom!.rooms.find((r) => r.id === id)!;
/** Each line as `<threshold>@x,y-x,y`. */
const linesOf = (r: HeadroomRoom): string[] =>
  r.lines!.map((l) => `${l.threshold_mm}@${l.from.x},${l.from.y}-${l.to.x},${l.to.y}`);
/** Each line (all run along x) as its threshold and its y. */
const heightsOf = (r: HeadroomRoom): [number, number][] => r.lines!.map((l) => [l.threshold_mm, l.from.y]);
/** The room without its lines. */
const figures = ({ lines: _, ...r }: HeadroomRoom) => r;
const irsOf = (src: string): ResolvedPlan[] => resolvePlan(src).levels.map((l) => l.ir);

const pageOf = (src: string, level = 3) => {
  const r = compile(src, ON);
  expect(r.errors).toEqual([]);
  return {
    scene: r.pages!.find((p) => p.level === level)!.scene,
    warned: r.diagnostics.filter((d) => d.code === "W_HEADROOM_NOT_DRAWN" && d.level === level),
  };
};
/** The drawn headroom lines as `<line type>@y` (all run along x), and the labels. */
const drawnOf = (src: string) => {
  const on = pageOf(src).scene.nodes.filter((n) => n.layerName === HEADROOM_LAYER);
  return {
    lines: on.flatMap((n) => (n.prim.t === "line" ? [`${n.lineType}@${n.prim.a.y.toFixed(2)}`] : [])),
    labels: on.flatMap((n) => (n.prim.t === "text" ? [{ value: n.prim.value, at: n.prim.at }] : [])),
  };
};
const tableOf = (src: string): string[] =>
  pageOf(src).scene.nodes.flatMap((n) =>
    n.layerName === WOFLV_TABLE_LAYER && n.prim.t === "text" ? [n.prim.value] : [],
  );

const ATTIC_ROOM = "at (0,1552) size 9000x3896";
const ATTIC_WINDOW = "    window id=wa on gw at 1948 width 600 sill 300 head 900\n";
const WING_ROOM = "at (0,6200) size 11500x3940";
const WING_ROOF = "roof overhang 350 wall wing ridge y pitch 20 eaves 2550 ceiling 2100 flat 2240";
const WING_RING = "{ (5900,0) (11500,0) (11500,4400) (5900,4400) close }";
/** The attic written over the whole lower storey: 1551.70 mm of it stands past each line. */
const FULL = edit(GABLE_ATTIC, [ATTIC_ROOM, "at (0,0) size 9000x7000"], [ATTIC_WINDOW, ""]);
/** The main gable's attic written over the whole ring, so the wing stands against part of its south edge. */
const VALLEY = edit(WING_ATTIC, [WING_ROOM, "at (0,4400) size 11500x7540"]);
/** The same with no planes written for the wing's roof, so nothing says how high it is. */
const JUNCTION = edit(VALLEY, [WING_ROOF, "roof overhang 350 wall wing"]);
/** A room whose top edge is a sawtooth of `n` teeth. */
const sawtooth = (n: number): Point[] => [
  ...Array.from({ length: n + 1 }, (_, i) => ({ x: (9000 * i) / n, y: i % 2 ? 2000 : 1900 })),
  { x: 9000, y: 5000 },
  { x: 0, y: 5000 },
];
/** The gable plan's lower storey with a lining that runs on past the attic floor. */
const LINED: [string, string][] = [
  ["slab 250 {", "slab 250 clear 2240 {"],
  [" flat 2240", ""],
];
/** A 9 m × 7 m ring under `roof`, its storey `head`, and an attic over all of it with no walls of its own. */
const level2 = (head: string, roof: string) => `plan "p" {
  units mm
  level 1 ${head} {
    wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    ${roof}
  }
  level 2 { room id=attic at (0,0) size 9000x7000 label "Attic" uses bedroom }
}
`;
const ROUND: [string, string] = [ATTIC_ROOM, "circle at (3000,3500) radius 1200"];

suite("the design's hand table", () => {
  interface Hand {
    D: number;
    eaves: number;
    /** The outer faces of the two eaves walls. */
    faces: [number, number];
    zero: [number, number];
    one?: [number, number];
    ridge: number;
    /** The inside of a sealed chimney is off the floor, and stays in the net area. */
    floor: number;
    net: number;
    /** From 2 m, 1 to 2 m, under 1 m. */
    bands: [number, number, number];
    /** Every line of the room, where they are not just the two of `zero` and of `one`. */
    lines?: string[];
  }
  const HAND: [string, string, Hand][] = [
    [
      // 1320 / tan 37° = 1751.70 in from −200; 1 m is 1327.05 further.
      "a 37° gable",
      GABLE_ATTIC,
      {
        D: 2570,
        eaves: 1250,
        faces: [-200, 7200],
        zero: [1551.7, 5448.3],
        one: [2878.74, 4121.26],
        ridge: 1468.15,
        floor: 33.06,
        net: 33.24,
        bands: [0, 10.69, 22.37],
      },
    ],
    [
      // The same plane from a face at 4190. The attic stops 258.3 mm inside its lines, so it has none. The wing's roof
      // is over 1 m on 415.14 of its width, up to the south line, 1068.74 from the room's edge: 0.44 m² (RM9.475).
      "the gable with a wing",
      WING_ATTIC,
      {
        D: 2570,
        eaves: 1250,
        faces: [4190, 12150],
        zero: [5941.7, 10398.3],
        one: [7268.74, 9071.26],
        ridge: 1679.15,
        floor: 43.66,
        net: 43.66,
        bands: [0, 20.42, 23.24],
        lines: [
          "1000@210,7268.74-8492.43,7268.74",
          "1000@210,9071.26-11290,9071.26",
          "1000@8492.43,6200-8492.43,7268.74",
          "1000@8907.57,6200-8907.57,7268.74",
          "1000@8907.57,7268.74-11290,7268.74",
        ],
      },
    ],
    [
      // 1320 / tan 37° = 1751.70 in from −210. Net 8580 × (5998 − 1542); over 1 m 8580 × (4671.26 − 2868.74).
      "the house of a measured section",
      SECTION_ATTIC,
      {
        D: 2570,
        eaves: 1250,
        faces: [-210, 7750],
        zero: [1541.7, 5998.3],
        one: [2868.74, 4671.26],
        ridge: 1679.15,
        floor: 38.23,
        net: 38.23,
        bands: [0, 15.47, 22.77],
      },
    ],
    [
      // 1850 / tan 37° = 2455.03 in from −200. The ridge is under 1 m above the floor, so no 1 m line. Net
      // 8600 × (4744 − 2256).
      "a low attic",
      LOW_ATTIC,
      {
        D: 2750,
        eaves: 900,
        faces: [-200, 7200],
        zero: [2255.03, 4744.97],
        ridge: 938.15,
        floor: 21.4,
        net: 21.4,
        bands: [0, 0, 21.4],
      },
    ],
  ];

  it.each(HAND)("%s: its 0 m lines, 1 m lines, ridge and bands", (_, src, want) => {
    // The table against its own formula.
    const line = want.faces[0] + (want.D - want.eaves) / T;
    expect([r2(line), r2(want.faces[0] + want.faces[1] - line)]).toEqual(want.zero);
    if (want.one) expect(r2(line + 1000 / T)).toBe(want.one[0]);
    expect(r2(want.eaves + ((want.faces[1] - want.faces[0]) / 2) * T - want.D)).toBe(want.ridge);

    // The record: where the surface of the roof over the attic meets its floor, and its ridge above it.
    const c = carriedRoofs(irsOf(src))[0]!;
    expect([c.drop, c.unlined, ...c.lines.map((l) => r2(l.at))]).toEqual([want.D, true, ...want.zero]);
    expect(r2(Math.max(...c.surfaces.flatMap((s) => s.z)))).toBe(want.ridge);

    const r = roomOf(src);
    expect(figures(r)).toEqual({
      id: "attic",
      unlined: true,
      floor_m2: want.floor,
      bands: { from_2_m2: want.bands[0], from_1_to_2_m2: want.bands[1], under_1_m2: want.bands[2] },
    });
    expect(levelOf(summary(src)).rooms[0]!.net_area_m2).toBe(want.net);
    if (want.lines) expect(linesOf(r)).toEqual(want.lines);
    else expect(heightsOf(r)).toEqual([...want.zero, ...(want.one ?? [])].map((y, i) => [i < 2 ? 0 : 1000, y]));
  });

  it("the areas of the first two by hand, walls and chimney taken off", () => {
    // The chimney's walls are a frame 720 × 620 outside and 480 × 380 inside, from y 4240 on: past 4121.26, so
    // none of it stands where the height is over 1 m. The room is 3896 deep between gable faces 8600 apart.
    expect(r2(((4121.26 - 2878.74) * 8600) / 1e6)).toBe(10.69);
    expect(r2((3896 * 8600 - (720 * 620 - 480 * 380)) / 1e6)).toBe(33.24);
    // The floor and the band under 1 m leave out the flue too (card RM9.312; owner ruling RM-D353). With its
    // inside counted they were 33.24 and 22.56 here, and in the tests below 24.08 and 22.56 with the lining
    // that runs on, 33.25 in the full plan and 33.24 under a ceiling cap.
    expect(r2((3896 * 8600 - 720 * 620) / 1e6)).toBe(33.06);
    // The wing plan's attic: 3940 deep between gable faces 11080 apart.
    expect(r2((3940 * 11080) / 1e6)).toBe(43.66);
    expect(r2(((9071.26 - 7268.74) * 11080) / 1e6)).toBe(19.97);
    // The wing's plane, 2550 at its outer faces x 5690 and 11710, is 3570 at 1020 / tan 20° in from each.
    const in1 = 1020 / Math.tan((20 * Math.PI) / 180);
    expect([r2(5690 + in1), r2(11710 - in1)]).toEqual([8492.43, 8907.57]);
    expect(r2(((9071.26 - 7268.74) * 11080 + (6020 - 2 * in1) * (7268.74 - 6200)) / 1e6)).toBe(20.42);
  });

  it("a mono-pitch has one line, along either axis", () => {
    const mono = (side: string) =>
      level2(`height 3000`, `roof overhang 400 wall main rise ${side} pitch 30 eaves 2400`);
    // 600 / tan 30° = 1039.23 in from the low side's outer face, 200 outside the ring; 1 m is 1732.05 further.
    expect([r2(600 * Math.sqrt(3)), r2(1000 * Math.sqrt(3))]).toEqual([1039.23, 1732.05]);
    const down = roomOf(mono("down"), "attic", 2);
    expect(linesOf(down)).toEqual([
      "0@0,839.23-9000,839.23",
      "1000@0,2571.28-9000,2571.28",
      "2000@0,4303.33-9000,4303.33",
    ]);
    // 9 m wide: 7000 − 4303.33, 1732.05, 1732.05 and 839.23 deep.
    expect(figures(down)).toEqual({
      id: "attic",
      unlined: true,
      floor_m2: 55.45,
      bands: { from_2_m2: 24.27, from_1_to_2_m2: 15.59, under_1_m2: 15.59 },
      no_headroom_m2: 7.55,
    });
    const left = roomOf(mono("left"), "attic", 2);
    expect(linesOf(left)).toEqual([
      "0@8160.77,0-8160.77,7000",
      "1000@6428.72,0-6428.72,7000",
      "2000@4696.67,0-4696.67,7000",
    ]);
    // 7 m deep: 4696.67, 1732.05, 1732.05 and 839.23 wide.
    expect(figures(left)).toEqual({
      id: "attic",
      unlined: true,
      floor_m2: 57.13,
      bands: { from_2_m2: 32.88, from_1_to_2_m2: 12.12, under_1_m2: 12.12 },
      no_headroom_m2: 5.87,
    });
  });

  it("a roof that meets the floor on the wall's own centreline has its line there, with nothing past it", () => {
    // 45° from 2400 at the outer face, y −200: 2600 at y 0, 2601 at y 1.
    const at = (height: number) =>
      level2(`height ${height}`, "roof overhang 400 wall main ridge x pitch 45 eaves 2400");
    for (const [height, y] of [
      [2600, 0],
      [2601, 1],
    ] as const) {
      const r = roomOf(at(height), "attic", 2);
      expect(linesOf(r).slice(0, 2), `${height}`).toEqual([`0@0,${y}-9000,${y}`, `0@0,${7000 - y}-9000,${7000 - y}`]);
      expect([r.no_headroom_m2, r.uncovered_m2], `${height}`).toEqual([y ? 0.02 : undefined, undefined]);
    }
    const [c] = carriedRoofs(irsOf(at(2600)));
    expect(c!.strips).toEqual([
      [0, 0, 9000, 0],
      [0, 7000, 9000, 7000],
    ]);
    const drawn = compile(at(2600), ON).pages![1]!.scene.nodes;
    expect(drawn.filter((n) => n.layerName === HEADROOM_LAYER && n.prim.t === "line")).toHaveLength(2);
  });

  it("the lines run between the gables' inner faces, at the true position", () => {
    expect(linesOf(roomOf(GABLE_ATTIC)).slice(0, 2)).toEqual(["0@200,1551.7-8800,1551.7", "0@200,5448.3-8800,5448.3"]);
  });

  it("a lining that runs on past the floor carries instead: 533 mm further in, and no `unlined`", () => {
    const src = edit(GABLE_ATTIC, ...LINED);
    // The lining is 1150 at the inner face, y 200: 200 + 1420 / tan 37°; 1 m is 1327.05 further.
    expect([r2(200 + 1420 / T), r2(200 + 2420 / T)]).toEqual([2084.4, 3411.45]);
    const r = roomOf(src);
    expect(figures(r)).toEqual({
      id: "attic",
      // 8600 × (4915.60 − 2084.40), less the chimney's 0.45.
      floor_m2: 23.9,
      // 8600 × (3588.55 − 3411.45).
      bands: { from_2_m2: 0, from_1_to_2_m2: 1.52, under_1_m2: 22.38 },
      // 33.06 less 23.90.
      no_headroom_m2: 9.16,
    });
    expect(heightsOf(r)).toEqual([
      [0, 2084.4],
      [0, 4915.6],
      [1000, 3411.45],
      [1000, 3588.55],
    ]);
    // The lining stops at the inner faces, 200 in; carried, it runs on to the gables' centrelines.
    expect(carriedRoofs(irsOf(src))[0]!.lines.map((l) => l.runs)).toEqual([[[0, 9000]], [[0, 9000]]]);
  });

  it("floor past a line is `no_headroom_m2`, in no band", () => {
    const r = roomOf(FULL);
    // 2 × 1551.70 × 9000, less the four gable ends there: 200 of each lies in the room, and the wall's square
    // end reaches 200 past its last point, 1552, so 199.70 past the line.
    expect(r2((2 * 1551.7 * 9000 - 4 * 200 * 199.7) / 1e6)).toBe(27.77);
    expect(r.no_headroom_m2).toBe(27.77);
    // 33.06 and the two strips 0.30 mm deep that the cut room leaves out.
    expect(r.floor_m2).toBe(33.06);
    expect(linesOf(r).slice(0, 2)).toEqual(["0@200,1551.7-8800,1551.7", "0@200,5448.3-8800,5448.3"]);
  });

  it("a steeper roof moves the facts and `W_ROOM_PAST_ROOF`, and no default summary, drawing or other finding of the attic", () => {
    const steep = edit(FULL, ["pitch 37", "pitch 38"]);
    expect(roomOf(steep)).not.toEqual(roomOf(FULL));
    expect(describe(steep)).toEqual(describe(FULL));
    expect(compile(steep).pages![1]!.svg).toBe(compile(FULL).pages![1]!.svg);
    const past = (s: string) => lint(s).filter((d) => d.code === "W_ROOM_PAST_ROOF");
    const others = (s: string) =>
      lint(s)
        .filter((d) => d.code !== "W_ROOM_PAST_ROOF")
        .map((d) => [d.code, d.message]);
    expect(others(steep)).toEqual(others(FULL));
    expect(others(FULL)).not.toEqual([]);
    const said = (s: string) => past(s).map((d) => /on the lines (.*), and the room's floor/.exec(d.message)?.[1]);
    expect(said(FULL)).toEqual(["y 1551.7 (x 0 to 9000) and y 5448.3 (x 0 to 9000)"]);
    // The wall's outer face is at -200: -200 + (1551.7 + 200) × tan 37° / tan 38° = 1489.52.
    expect(said(steep)).toEqual(["y 1489.52 (x 0 to 9000) and y 5510.48 (x 0 to 9000)"]);
  });
});

suite("which storeys", () => {
  const NONE = { id: "attic", omitted: "no-lining" };

  it("an unwritten storey height carries nothing: the default would be a guess; the plan's own `height` is a written one", () => {
    const bare: [string, string] = ["height 2570 slab 250", "slab 250"];
    expect(roomOf(edit(GABLE_ATTIC, bare))).toEqual(NONE);
    expect(roomOf(edit(GABLE_ATTIC, bare, ["  units mm", "  units mm\n  height 2570"]))).toEqual(roomOf(GABLE_ATTIC));
  });

  it("a refused storey height carries nothing either", () => {
    // Not through `resolvePlan`, which hands no storey of a plan with an error on.
    const ast = parse(edit(GABLE_ATTIC, ["height 2570", "height 0"])).plan!;
    const { levels, diagnostics } = resolveAll(ast, BUILTIN_REGISTRY, NULL_WORLD);
    expect(diagnostics.map((d) => d.code)).toContain("E_HEIGHT_RANGE");
    const irs = levels.map((l) => l.ir);
    expect(irs).toHaveLength(2);
    expect(irs[0]!._heightWritten).toBeUndefined();
    expect(measureHeadroom(irs)[1]).toEqual([NONE]);
    expect(carriedRoofs(irs)).toEqual([]);
  });

  /** A storey put between the two, and the attic room cut at `y0` inside its moved lines. */
  const between = (height: number | undefined, y0: number) =>
    edit(
      GABLE_ATTIC,
      ["  level 2 ", "  level 1 "],
      [
        "  level 3 ",
        `  level 2 "Mid" ${height === undefined ? "" : `height ${height} `}slab 200 { room id=mid at (0,0) size 9000x7000 label "Mid" }\n  level 3 `,
      ],
      [ATTIC_ROOM, `at (0,${y0}) size 9000x${7000 - 2 * y0}`],
    );

  it("a roof two storeys down carries, lowered by both heights, and the storey between reads it too", () => {
    expect(r2(-200 + 1720 / T)).toBe(2082.52);
    expect(heightsOf(roomOf(between(400, 2083))).slice(0, 2)).toEqual([
      [0, 2082.52],
      [0, 4917.48],
    ]);
    expect(heightsOf(roomOf(between(400, 2083), "mid", 2)).slice(0, 2)).toEqual([
      [0, 1551.7],
      [0, 5448.3],
    ]);
  });

  it("one unwritten height between them stops it for the storeys above that one only", () => {
    const src = between(undefined, 2083);
    expect(roomOf(src)).toEqual(NONE);
    expect(roomOf(src, "mid", 2).unlined).toBe(true);
  });

  it("a floor above the ridge has no surface", () => {
    // The ridge stands 1468.15 above the storey between.
    expect(roomOf(between(1468, 3400)).unlined).toBe(true);
    expect(roomOf(between(1469, 3400))).toEqual(NONE);
  });

  it("`clear` caps the surface, written on the top storey or derived from the slab above it", () => {
    const capped = { from_2_m2: 0, from_1_to_2_m2: 0, under_1_m2: 33.06 };
    const written = roomOf(edit(GABLE_ATTIC, ["slab 220 {", "slab 220 clear 900 {"]));
    expect(written.bands).toEqual(capped);
    expect(written.lines!.map((l) => l.threshold_mm)).toEqual([0, 0]);
    const loft = `${GABLE_ATTIC.trimEnd().slice(0, -1)}  level 4 "Loft" height 1000 slab 600 { room id=loft at (0,3000) size 9000x1000 }\n}\n`;
    expect(levelOf(summary(loft)).heights!.clear_height).toBe(900);
    expect(roomOf(loft).bands).toEqual(capped);
  });
});

suite("a roof of the room's own storey settles it", () => {
  /** The full attic, without its gables and chimney, with `body` added to its storey. */
  const own = (body: string) =>
    withoutWalls(edit(FULL, ["    room id=attic", `${body}    room id=attic`]), "gw", "ge", "ch3");
  const ring = (x1: number) =>
    `    wall id=r3 exterior thickness 400 { (0,0) (${x1},0) (${x1},7000) (0,7000) close }\n`;
  const LINING = "    roof overhang 300 wall r3 ridge x pitch 45 eaves 600 ceiling 500\n";

  it("over the whole room, with a lining: read without the lower roof", () => {
    const r = roomOf(own(ring(9000) + LINING));
    // 500 at the inner face, y 200, rising 1 in 1: 1 m at 700 and 2 m at 1700, 8600 wide.
    expect(figures(r)).toEqual({
      id: "attic",
      floor_m2: 56.76,
      bands: { from_2_m2: 30.96, from_1_to_2_m2: 17.2, under_1_m2: 8.6 },
    });
    expect(heightsOf(r)).toEqual([
      [1000, 700],
      [1000, 6300],
      [2000, 1700],
      [2000, 5300],
    ]);
  });

  it("over part of it: the rest is uncovered, and the lower roof does not fill it in", () => {
    const r = roomOf(own(ring(5000) + LINING));
    // Covered 4600 × 6600; uncovered from the ring's outer face, x 5200, to 9000, 7000 deep.
    expect([r.floor_m2, r.uncovered_m2, r.uncovered_reason]).toEqual([30.36, 26.6, "no-lining"]);
    expect([r.no_headroom_m2, r.unlined]).toEqual([undefined, undefined]);
  });

  it("an outline without planes says `roof-outline`, planes without a lining `no-lining`: a storey standing up through the roof", () => {
    // The outline keeps the roof below from the room, which is the reason; planes of its own with no lining are not.
    for (const [body, omitted] of [
      [`${ring(9000)}    roof overhang 300 wall r3\n`, "roof-outline"],
      [`${ring(9000)}    roof overhang 300 wall r3 ridge x pitch 45 eaves 600\n`, "no-lining"],
      ["    roof polygon (-300,-300) (9300,-300) (9300,7300) (-300,7300)\n", "roof-outline"],
      // Two that cover it only together.
      [
        "    roof polygon (-300,-300) (4500,-300) (4500,7300) (-300,7300)\n" +
          "    roof polygon (4500,-300) (9300,-300) (9300,7300) (4500,7300)\n",
        "roof-outline",
      ],
    ])
      expect(roomOf(own(body!)), body).toEqual({ id: "attic", omitted });
  });

  it("a canopy over one corner, and a neighbour's eaves over the edge, change nothing", () => {
    const plain = roomOf(own(""));
    expect(plain.unlined).toBe(true);
    expect(roomOf(own("    roof polygon (-500,-500) (2000,-500) (2000,2000) (-500,2000)\n"))).toEqual(plain);
    // The annex's ring starts at x 9200, its eaves outline at 9200 − 200 − 600 = 8400, over the attic.
    const annex = own(
      "    wall id=an exterior thickness 400 { (9200,0) (12200,0) (12200,4000) (9200,4000) close }\n" +
        "    roof overhang 600 wall an ridge y pitch 45 eaves 2000 ceiling 1900\n" +
        "    room id=annex at (9200,0) size 3000x4000\n",
    );
    expect(
      irsOf(annex)[1]!.elements.flatMap((e) => (e.kind === "roof" ? [(e as { ring: Point[] }).ring[0]!.x] : [])),
    ).toEqual([8400]);
    expect(roomOf(annex)).toEqual(plain);
    // The annex's own lining: 1900 at its inner faces, 2 m 100 further in. 2400 × 3600 of 2600 × 3600.
    expect(roomOf(annex, "annex").bands).toEqual({ from_2_m2: 8.64, from_1_to_2_m2: 0.72, under_1_m2: 0 });
  });

  it("its ring counts by its shape: a room in the notch of an L is under the lower roof", () => {
    const src = own(
      "    wall id=l3 exterior thickness 100 { (0,0) (9000,0) (9000,1000) (1000,1000) (1000,7000) (0,7000) close }\n" +
        "    roof overhang 100 wall l3\n",
    );
    const at = 'at (0,0) size 9000x7000 label "Attic"';
    // Over the L's arms the outline settles it, keeping the roof below from it; in its notch, inside its box, it does not.
    expect(roomOf(src)).toEqual({ id: "attic", omitted: "roof-outline" });
    expect(roomOf(edit(src, [at, 'at (2000,2000) size 2000x2000 label "Attic"'])).unlined).toBe(true);
  });
});

suite("another roof against the eaves", () => {
  it("of unknown height over part of the edge: no line and no figure there, the rest as usual", () => {
    const r = roomOf(JUNCTION);
    // The wing's outer face is x 5900 − 210 = 5690. Past the south line, 1541.70 deep, 5810 of the edge is
    // against the wing and 5690 is not; past the north line, 11500 × 1541.70.
    expect([r2((5810 * 1541.7) / 1e6), r2(((5690 + 11500) * 1541.7) / 1e6)]).toEqual([8.96, 26.5]);
    expect([r.uncovered_m2, r.uncovered_reason, r.no_headroom_m2]).toEqual([8.96, "roof-junction", 26.5]);
    // Between the lines 11500 × 4456.60, less the gables' 2 × 210 × 4360 (3940 and a square end of 210 each way).
    expect(r2((11500 * 4456.6 - 2 * 210 * 4360) / 1e6)).toBe(49.42);
    expect(r.floor_m2).toBe(49.42);
    expect(linesOf(r).slice(0, 2)).toEqual(["0@0,5941.7-5690,5941.7", "0@0,10398.3-11500,10398.3"]);
  });

  it("a wing's that runs into the main roof is read there: its own 0 m line, and floor inside it", () => {
    const r = roomOf(VALLEY);
    // The wing's plane is 2550 at x 5690 and 2570 at 20 / tan 20° in; it is over the floor on to the room's edge,
    // x 11500, 210 short of its other face.
    const wing = 5690 + 20 / Math.tan((20 * Math.PI) / 180);
    expect(r2(wing)).toBe(5744.95);
    expect(r2(((wing + 11500) * 1541.7) / 1e6)).toBe(26.59);
    expect([r.uncovered_m2, r.uncovered_reason, r.no_headroom_m2]).toEqual([undefined, undefined, 26.59]);
    // Between the lines as with the junction, and past the south one the wing's floor.
    expect(r2((11500 * 4456.6 - 2 * 210 * 4360 + (11500 - wing) * 1541.7) / 1e6)).toBe(58.29);
    expect(r.floor_m2).toBe(58.29);
    expect(linesOf(r).filter((l) => l.startsWith("0@"))).toEqual([
      "0@0,5941.7-5744.95,5941.7",
      "0@0,10398.3-11500,10398.3",
      "0@5744.95,4400-5744.95,5941.7",
    ]);
  });

  it("a `roof polygon` counts the same, by its outline", () => {
    const outline = "roof polygon (5340,-560) (12060,-560) (12060,4960) (5340,4960) ridge y pitch 20 eaves 2550";
    const r = roomOf(edit(VALLEY, [WING_ROOF, outline]));
    expect(linesOf(r)[0]).toBe("0@0,5941.7-5340,5941.7");
    // 6160 of the south strip, and the other 5340 with the north one.
    expect([r2((6160 * 1541.7) / 1e6), r2(((5340 + 11500) * 1541.7) / 1e6)]).toEqual([9.5, 25.96]);
    expect([r.uncovered_m2, r.no_headroom_m2]).toEqual([9.5, 25.96]);
  });

  it("an L counts by its shape, not its box: only its arm reaches the edge", () => {
    const r = roomOf(
      edit(
        VALLEY,
        [WING_RING, "{ (5900,0) (11500,0) (11500,4400) (8000,4400) (8000,2000) (5900,2000) close }"],
        [WING_ROOF, "roof overhang 350 wall wing"],
        ["at (5900,0) size 5600x4400", "at (8000,0) size 3500x4400"],
        ["    door id=d2 on wing at 13000 width 900\n", ""],
      ),
    );
    // The arm's outer face is x 8000 − 210.
    expect(linesOf(r)[0]).toBe("0@0,5941.7-7790,5941.7");
  });

  it("a porch that tops out under the attic floor changes nothing; one without planes cannot say it does", () => {
    // 1400 + 3010 · tan 20° = 2495.55, under 2570.
    const low = roomOf(edit(VALLEY, [WING_ROOF, "roof overhang 350 wall wing ridge y pitch 20 eaves 1400"]));
    expect(linesOf(low)[0]).toBe("0@0,5941.7-11500,5941.7");
    expect(r2((2 * 11500 * 1541.7) / 1e6)).toBe(35.46);
    expect([low.uncovered_m2, low.no_headroom_m2]).toEqual([undefined, 35.46]);
    expect(roomOf(JUNCTION)).toMatchObject({
      uncovered_m2: 8.96,
      uncovered_reason: "roof-junction",
      no_headroom_m2: 26.5,
    });
  });

  it("the reach is 1 mm: a wing that stops short of the eaves wall's outer face stands apart", () => {
    // The main eaves wall's outer face is y 4190; the wing's north wall, 210 half thick, ends there at 3980.
    const upTo = (y: number) =>
      edit(
        VALLEY,
        [WING_RING, WING_RING.replaceAll("4400", `${y}`)],
        ["at (5900,0) size 5600x4400", "at (5900,0) size 5600x3000"],
      );
    expect(roomOf(upTo(3979)).uncovered_reason).toBe("roof-junction");
    expect(roomOf(upTo(3978)).uncovered_reason).toBeUndefined();
  });

  it("a neighbour at the gable end covers none of the edge", () => {
    const side =
      "    wall id=side exterior thickness 400 { (9000,-3000) (12000,-3000) (12000,9000) (9000,9000) close }\n" +
      "    roof overhang 300 wall side ridge y pitch 40 eaves 2400\n";
    expect(roomOf(edit(FULL, ["    roof overhang 400 wall main", `${side}    roof overhang 400 wall main`]))).toEqual(
      roomOf(FULL),
    );
  });

  it("floor of both kinds gives both reasons", () => {
    const r = roomOf(edit(JUNCTION, ["at (0,4400) size 11500x7540", "at (-1000,4400) size 12500x7540"]));
    expect(r.uncovered_reason).toEqual(["no-lining", "roof-junction"]);
    // 8.96 against the wing, and 1000 × 7540 past the gable, less the gable's outer half, 210 × 4360.
    expect(r2((5810 * 1541.7 + 1000 * 7540 - 210 * 4360) / 1e6)).toBe(15.58);
    expect(r.uncovered_m2).toBe(15.58);
    expect(r.uncovered_by_reason_m2).toEqual({ "no-lining": 6.62, "roof-junction": 8.96 });
    expect(roomOf(JUNCTION)).not.toHaveProperty("uncovered_by_reason_m2");
    const pastGable = roomOf(edit(WING_ATTIC, [WING_ROOM, "at (-1000,6200) size 12500x3940"]));
    expect(pastGable.uncovered_reason).toBe("no-lining");
    expect(pastGable).not.toHaveProperty("uncovered_by_reason_m2");
  });

  it("two carried roofs over one floor: `overlapping-ceilings`, and the overlay says so", () => {
    const second = "    roof overhang 400 wall main rise up pitch 30 eaves 1250\n";
    const src = edit(FULL, ["    roof overhang 400 wall main", `${second}    roof overhang 400 wall main`]);
    expect(roomOf(src)).toEqual({ id: "attic", omitted: "overlapping-ceilings" });
    expect(pageOf(src).warned.map((w) => w.message)).toEqual([
      'The headroom is not drawn in room "Attic" on level 3: two roofs of a storey below cover the same floor in it',
    ]);
  });
});

suite("the line at a room's edge", () => {
  it("is there where the room reaches within 1 mm of it, not where it stops further in", () => {
    for (const [y0, lines] of [
      [1500, 1],
      [1552, 1],
      [1552.5, 1],
      [1553, 0],
      [1800, 0],
    ] as const) {
      const src = edit(GABLE_ATTIC, [ATTIC_ROOM, `at (0,${y0}) size 9000x${5448 - y0}`], [ATTIC_WINDOW, ""]);
      expect(
        heightsOf(roomOf(src)).filter(([t, y]) => t === 0 && y === 1551.7),
        `from ${y0}`,
      ).toHaveLength(lines);
    }
  });

  it("a room wholly past the line has no floor in any band, all of it without headroom", () => {
    const src = edit(withoutWalls(FULL, "gw", "ge"), ['size 9000x7000 label "Attic"', 'size 9000x1000 label "Attic"']);
    expect(roomOf(src)).toEqual({
      id: "attic",
      unlined: true,
      floor_m2: 0,
      bands: { from_2_m2: 0, from_1_to_2_m2: 0, under_1_m2: 0 },
      no_headroom_m2: 9,
      lines: [],
    });
  });
});

suite("frames", () => {
  const world = makeVirtualWorld({
    "l.arch": `plan "L" {
  units mm
  wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
  wall id=wing exterior thickness 400 { (5000,-4000) (9000,-4000) (9000,0) (5000,0) close }
  room id=living at (0,0) size 9000x7000 label "Living"
  roof overhang 400 wall main ridge x pitch 37 eaves 1250
  roof overhang 300 wall wing
}
`,
    // The wing's roof written with its planes, so it runs into the main one.
    "joined.arch": `plan "L" {
  units mm
  wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
  wall id=wing exterior thickness 400 { (5000,-4000) (9000,-4000) (9000,0) (5000,0) close }
  room id=living at (0,0) size 9000x7000 label "Living"
  roof overhang 400 wall main ridge x pitch 37 eaves 1250
  roof overhang 300 wall wing ridge y pitch 30 eaves 2500
}
`,
    "u.arch": 'plan "U" {\n  units mm\n  room id=attic at (0,0) size 9000x7000 label "Attic"\n}\n',
    "wide.arch": 'plan "Wide" {\n  units mm\n  room id=attic at (-1008,0) size 10008x7000 label "Attic"\n}\n',
  });
  const key = (t: number, a: Point, b: Point) =>
    `${t}:${[a, b]
      .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
      .sort()
      .join("-")}`;

  it("an imported house and its attic placed turned and mirrored: the same areas, each line carried by the frame", () => {
    // Nothing stands on the attic's floor. The wing's outer face is x 4800: 4200 of the south edge is against it.
    expect([r2((9000 * 3896.6) / 1e6), r2(((4800 + 9000) * 1551.7) / 1e6), r2((4200 * 1551.7) / 1e6)]).toEqual([
      35.07, 21.41, 6.52,
    ]);
    for (const rotate of [0, 90, 180, 270] as const)
      for (const mirror of [undefined, "x", "y"] as const) {
        const extra = `${rotate ? ` rotate ${rotate}` : ""}${mirror ? ` mirror ${mirror}` : ""}`;
        const src = `plan "W" {
  units mm
  import "l.arch" as l
  import "u.arch" as u
  level 1 height 2570 { place l() as a at (1300, -700)${extra} }
  level 2 { place u() as b at (1300, -700)${extra} }
}
`;
        const r = levelOf(summary(src, world), 2).headroom!.rooms[0]!;
        // Extend the attic 1.008 × 7 m past the gable. The junction still measures 4.2 × 1.5517 m.
        // 7.056 + 6.51714 rounds to 13.57, though the two printed areas add to 13.58.
        const wide = levelOf(summary(edit(src, ["u.arch", "wide.arch"]), world), 2).headroom!.rooms[0]!;
        expect(wide, extra).toMatchObject({
          uncovered_m2: 13.57,
          uncovered_reason: ["no-lining", "roof-junction"],
          uncovered_by_reason_m2: { "no-lining": 7.06, "roof-junction": 6.52 },
        });
        expect(r, extra).not.toHaveProperty("uncovered_by_reason_m2");
        expect([r.floor_m2, r.no_headroom_m2, r.uncovered_m2, r.uncovered_reason, r.unlined], extra).toEqual([
          35.07,
          21.41,
          6.52,
          "roof-junction",
          true,
        ]);
        const f = makeFrame({
          origin: { x: 1300, y: -700 },
          rotate,
          ...(mirror ? { mirror } : {}),
          prefix: "b",
          component: "u",
        });
        const want = [
          [0, 1551.7, 4800],
          [0, 5448.3, 9000],
          [1000, 2878.74, 9000],
          [1000, 4121.26, 9000],
        ] as const;
        expect(r.lines!.map((l) => key(l.threshold_mm, l.from, l.to)).sort(), extra).toEqual(
          want.map(([t, y, x]) => key(t, tp(f, { x: 0, y }), tp(f, { x, y }))).sort(),
        );
        // The wing's plane, 2500 at x 4800 and 9200, is on the floor 70 / tan 30° in and 1 m up 1070 / tan 30° in:
        // 4078.76 × 1551.7 more floor on the south side, and its own lines there.
        const joined = levelOf(summary(edit(src, ["l.arch", "joined.arch"]), world), 2).headroom!.rooms[0]!;
        expect([joined.floor_m2, joined.no_headroom_m2, joined.uncovered_m2, joined.unlined], extra).toEqual([
          r2((9000 * 3896.6 + 4078.76 * 1551.7) / 1e6),
          r2(((4921.24 + 9000) * 1551.7) / 1e6),
          undefined,
          true,
        ]);
        const own = [
          [0, 0, 1551.7, 4921.24, 1551.7],
          [0, 4921.24, 0, 4921.24, 1551.7],
          [0, 0, 5448.3, 9000, 5448.3],
          [1000, 0, 2878.74, 6653.29, 2878.74],
          [1000, 6653.29, 0, 6653.29, 2878.74],
          [1000, 7346.71, 0, 7346.71, 2878.74],
          [1000, 7346.71, 2878.74, 9000, 2878.74],
          [1000, 0, 4121.26, 9000, 4121.26],
        ] as const;
        expect(joined.lines!.map((l) => key(l.threshold_mm, l.from, l.to)).sort(), extra).toEqual(
          own.map(([t, x0, y0, x1, y1]) => key(t, tp(f, { x: x0, y: y0 }), tp(f, { x: x1, y: y1 }))).sort(),
        );
        const page = compile(src, { ...ON, world });
        expect(page.errors).toEqual([]);
        const drawn = page.pages![1]!.scene.nodes.filter((n) => n.layerName === HEADROOM_LAYER && n.prim.t === "line");
        expect(drawn, extra).toHaveLength(2);
      }
  });
});

suite("what the overlays draw and name", () => {
  it("under the roof's outer surface only the 0.00 m lines, solid, labelled on the side with headroom, and one warning", () => {
    for (const src of [GABLE_ATTIC, FULL]) {
      const { lines, labels } = drawnOf(src);
      expect(lines).toEqual(["continuous@1551.70", "continuous@5448.30"]);
      expect(labels.map((l) => l.value)).toEqual(["0.00 m", "0.00 m"]);
      expect(labels[0]!.at.y).toBeGreaterThan(1551.7);
      expect(labels[1]!.at.y).toBeLessThan(5448.3);
      const { warned } = pageOf(src);
      expect(warned).toHaveLength(1);
      expect(warned[0]!.message).toMatch(/^The headroom is not drawn in room "Attic" on level 3: .*no lining/);
      expect(warned[0]!.hints![0]).toContain("`attic`");
      expect(src.slice(warned[0]!.span!.start, warned[0]!.span!.end)).toContain("room id=attic");
    }
    // A room that stops short of its lines is named too.
    expect(drawnOf(WING_ATTIC).lines).toEqual([]);
    expect(pageOf(WING_ATTIC).warned).toHaveLength(1);
  });

  it("under a lining carried up, its 1.00 m lines too, and no warning", () => {
    const src = edit(GABLE_ATTIC, ...LINED);
    // Each from gable to gable. The upper 1.00 m line runs through the room's name and is broken there and nowhere else
    // (RM9.201): its two pieces and the name's width are the whole line, end to end.
    const { nodes } = pageOf(src).scene;
    const ys = [2084.4, 4915.6, 3411.45, 3588.55];
    const across = nodes.flatMap(({ prim }) => {
      if (prim.t !== "text") return [];
      const { box } = textBox(prim, symbolExtent(prim).w);
      return ys.flatMap((y) => (box.minY < y && y < box.maxY ? [{ value: prim.value, y, box }] : []));
    });
    expect(across.map(({ value, y }) => [value, y])).toEqual([["Attic", 3411.45]]);
    const { minX, maxX } = across[0]!.box;
    expect([200 < minX, maxX < 8800]).toEqual([true, true]);
    const whole: [string, number, number, number][] = [
      ["continuous", 2084.4, 200, 8800],
      ["continuous", 4915.6, 200, 8800],
      ["center", 3411.45, 200, minX],
      ["center", 3411.45, maxX, 8800],
      ["center", 3588.55, 200, 8800],
    ];
    const at = (type: string | undefined, y: number, from: number, to: number) =>
      `${type}@${y.toFixed(2)} ${from.toFixed(2)}-${to.toFixed(2)}`;
    const drawn = nodes.flatMap(({ layerName, lineType, prim }) =>
      layerName === HEADROOM_LAYER && prim.t === "line" ? [at(lineType, prim.a.y, prim.a.x, prim.b.x)] : [],
    );
    expect(drawn).toEqual(whole.map((l) => at(...l)));
    expect(pageOf(src).warned).toEqual([]);
  });

  it("the DXF names the solid linetype, the layer's own being dashed", () => {
    const on = dxfEntities(toDxf(pageOf(GABLE_ATTIC).scene)).filter((e) => e.layer === HEADROOM_LAYER);
    expect(on.filter((e) => e.type === "LINE").map((e) => e.body.find(([k]) => k === 6)?.[1])).toEqual([
      "CONTINUOUS",
      "CONTINUOUS",
    ]);
  });

  it("off, nothing is drawn or named; on, every other node of the page stays as it was", () => {
    const off = compile(FULL, { noCache: true });
    expect(off.diagnostics.some((d) => d.code === "W_HEADROOM_NOT_DRAWN")).toBe(false);
    const { nodes } = off.pages![1]!.scene;
    expect(nodes.some((n) => n.layerName === HEADROOM_LAYER)).toBe(false);
    expect(pageOf(FULL).scene.nodes.slice(0, nodes.length)).toEqual(nodes);
  });

  it("a round attic room is named, not passed over; with no roof over it, it stays quiet", () => {
    const round = edit(GABLE_ATTIC, ROUND);
    expect(roomOf(round)).toEqual({ id: "attic", omitted: "curved-room" });
    expect(pageOf(round).warned.map((w) => w.message)).toEqual([
      'The headroom is not drawn in room "Attic" on level 3: it is round or has an arc edge, which the headroom is not measured over',
    ]);
    expect(pageOf(edit(round, ["circle at (3000,3500)", "circle at (23000,3500)"])).warned).toEqual([]);
  });

  it("the WoFlV fact withholds an `unlined` room and every total; its table is not drawn where every room is one", () => {
    expect(levelOf(summary(GABLE_ATTIC)).woflv).toEqual({
      profile: "WoFlV §4",
      rooms: [
        {
          id: "attic",
          bands: { from_2_m2: 0, from_1_to_2_m2: 10.69, under_1_m2: 22.37 },
          withheld: "coverage",
          withheld_by: ["unlined"],
        },
      ],
      totals: {},
      withheld_rooms: ["attic"],
      totals_withheld: "rooms",
    });
    expect(tableOf(GABLE_ATTIC)).toEqual([]);
  });

  it("under a lining carried up WoFlV counts; a column stands in the way only on floor the bands hold", () => {
    const src = edit(FULL, ...LINED, ['label "Attic" uses storage', 'label "Attic" uses bedroom']);
    const counted = (column: string) => {
      const w = levelOf(summary(edit(src, ["    room id=attic", `${column}    room id=attic`]))).woflv!;
      return [w.rooms[0]!.counted_m2, w.totals.counted_m2, w.rooms[0]!.withheld, w.rooms[0]!.withheld_by];
    };
    const at = (y: number) => `    column id=c at (2000,${y}) size 300x300\n`;
    // Half of the 1.52 between 1 m and 2 m; the line is at 2084.40.
    const whole = [0.76, 0.76, undefined, undefined];
    expect(counted("")).toEqual(whole);
    expect(counted(at(600))).toEqual(whole);
    expect(counted(at(1784))).toEqual(whole);
    // To 2110: 25.60 × 300, 0.008 m² of it on floor with headroom.
    expect(counted(at(1810))).toEqual([undefined, undefined, "deduction", ["c"]]);
    expect(counted(at(3000))).toEqual([undefined, undefined, "deduction", ["c"]]);
  });

  /** The table's cells on the upper storey of `src`, once `change` has been made to that storey. */
  const tableWith = (src: string, change: (ir: ResolvedPlan) => ResolvedPlan): string[] => {
    const { scene } = compile(src, { noCache: true }).pages![1]!;
    const [low, high] = irsOf(src) as [ResolvedPlan, ResolvedPlan];
    const layer = woflvTableLayer(
      [low, change(high)].map((ir, i) => ({ ir, level: i + 2 })),
      undefined,
    );
    layer.draw!(1, scene);
    return scene.nodes.flatMap((n) => (n.layerName === WOFLV_TABLE_LAYER && n.prim.t === "text" ? [n.prim.value] : []));
  };
  const ANNEX =
    "    wall id=an exterior thickness 400 { (9400,0) (12400,0) (12400,3000) (9400,3000) close }\n" +
    "    roof overhang 100 wall an ridge y pitch 45 eaves 2100 ceiling 2100\n" +
    '    room id=annex at (9400,0) size 3000x3000 label "Annex" uses bedroom\n';

  it("past WoFlV's own step budget an `unlined` room's upper limits stay off the table", () => {
    const src = edit(FULL, ["    room id=attic", `${ANNEX}    room id=attic`]);
    // A stair too long to read stops the deduction scan; the bands are measured before it.
    const stair = {
      kind: "stair",
      id: "s",
      flights: new Array(10_000_000),
    } as unknown as ResolvedPlan["elements"][number];
    const cells = tableWith(src, (ir) => ({ ...ir, elements: [...ir.elements, stair] }));
    expect(cells.slice(6, 16)).toEqual([
      ...["Annex", "6.76", "0.00", "0.00", "(b)"],
      ...["Attic", "(c)", "(c)", "(c)", "(c)"],
    ]);
  }, 30_000);

  it("past the measurement's budget a room under its own lining keeps its storey's table", () => {
    const src = edit(withoutWalls(FULL, "gw", "ge", "ch3"), [
      "    room id=attic",
      "    wall id=r3 exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }\n" +
        "    roof overhang 300 wall r3 ridge x pitch 45 eaves 600 ceiling 500\n    room id=attic",
    ]);
    const spent = (ir: ResolvedPlan): ResolvedPlan => ({
      ...ir,
      elements: ir.elements.map((e) => (e.kind === "room" ? { ...e, poly: sawtooth(12000) } : e)),
    });
    expect(measureHeadroom([irsOf(src)[0]!, spent(irsOf(src)[1]!)])[1]).toMatchObject([{ omitted: "budget" }]);
    expect(tableWith(src, spent).slice(6, 11)).toEqual(["Attic", "(b)", "(b)", "(b)", "(b)"]);
    // With no lining of its own over it, nothing says one reaches it.
    expect(tableWith(FULL, spent)).toEqual([]);
  }, 30_000);

  it("the hint says what that roof's lining needs, by what the roof declares", () => {
    const second = (roof: string) => {
      const d = compile(level2("height 2600", roof), ON).diagnostics.filter((x) => x.code === "W_HEADROOM_NOT_DRAWN");
      expect(d).toHaveLength(1);
      return d[0]!.hints![1];
    };
    const R = "roof overhang 400 wall main ridge x pitch 45 eaves 2000";
    const none = second(R);
    expect(none).toContain("`ceiling <mm>`");
    expect(none).not.toContain("flat");
    expect(second(`${R} ceiling 1500 flat 2240`)).toContain("instead of the roof's `flat <mm>`");
    // 1200 at the inner face and 1 in 4 from there tops out at 2025.
    const low = second(`${R} ceiling 1200 slope 1/4`);
    expect(low).toContain("`slope <rise/run>`");
    expect(low).not.toContain("flat");
  });

  it("beside a room with a lining of its own, an `unlined` room's row prints no figure", () => {
    const cells = tableOf(edit(FULL, ["    room id=attic", `${ANNEX}    room id=attic`]));
    expect(cells[0]).toBe(WOFLV_CAPTION);
    // The annex, 2600 × 2600 inside its walls, is over 2 m throughout.
    expect(cells.slice(6, 21)).toEqual([
      ...["Annex", "6.76", "0.00", "0.00", "6.76"],
      ...["Attic", "(c)", "(c)", "(c)", "(c)"],
      ...["TOTAL", "(t)", "(t)", "(t)", "(t)"],
    ]);
  });

  it("a round room under a carried lining puts its storey's table on the page; under the outer surface it does not", () => {
    expect(tableOf(edit(GABLE_ATTIC, ROUND))).toEqual([]);
    expect(tableOf(edit(GABLE_ATTIC, ROUND, ...LINED)).slice(6, 11)).toEqual(["Attic", "(c)", "(c)", "(c)", "(c)"]);
  });
});

suite("#1734: the ridge on every storey the roof covers", () => {
  /** The ridges the overlay draws on the page of `level`, each as `[ax, ay, bx, by]`. */
  const ridgesOn = (src: string, level = 3, opts: object = ON): number[][] =>
    compile(src, { noCache: true, ...opts })
      .pages!.find((p) => p.level === level)!
      .scene.nodes.flatMap((n) =>
        n.overlay && n.layerName === "A-ROOF" && n.prim.t === "line"
          ? [[n.prim.a.x, n.prim.a.y, n.prim.b.x, n.prim.b.y]]
          : [],
      );

  /** The box of the text `value` on the page of `level` without the overlay, so a gap cannot pass by moving a label. */
  const label = (src: string, level: number, value: string) => {
    const nodes = compile(src, { noCache: true }).pages!.find((p) => p.level === level)!.scene.nodes;
    const prim = nodes.find((n) => n.prim.t === "text" && n.prim.value === value)?.prim;
    if (prim?.t !== "text") throw new Error(value);
    return textBox(prim, symbolExtent(prim).w).box;
  };
  /** One ridge along x at `y` from `start` to `end`, broken at each of `values`, all of which it would cross. */
  const broken = (src: string, level: number, values: string[], start = 200, end = 8800, y = 3500) => {
    const boxes = values.map((v) => label(src, level, v));
    for (const b of boxes) expect(b.minY < y && b.maxY > y).toBe(true);
    const at = [start, ...boxes.flatMap((b) => [b.minX, b.maxX]), end];
    return at.flatMap((x, i) => (i % 2 ? [] : [[x, y, at[i + 1]!, y]]));
  };

  it("on the attic page too, over the rooms under the roof, from inner wall face to inner wall face, broken at text and stairs", () => {
    // A `ridge x` gable's ridge is midway between the outer wall faces: (−200 + 7200) / 2 = 3500 for the 400 mm
    // walls on y 0 and 7000. The 400 mm gables on x 0 and 9000 leave x 200 to 8800 on both storeys.
    expect(ridgesOn(GABLE_ATTIC, 2)).toEqual(broken(GABLE_ATTIC, 2, ["Living"]));
    expect(ridgesOn(GABLE_ATTIC)).toEqual(broken(GABLE_ATTIC, 3, ["Attic"]));
    // The middle stair stands x 2950 to 6050.
    for (const level of [2, 3])
      expect(ridgesOn(STAIRS_ATTIC, level)).toEqual([
        [200, 3500, 2950, 3500],
        [6050, 3500, 8800, 3500],
      ]);
    // The main roof's 420 mm walls on y 4400 and 11940: (4190 + 12150) / 2 = 8170; inner faces x 210 to 11290.
    // The wing's ends where its two valleys meet the main roof (RM9.314; it was drawn to the wing's own outline, y 4960):
    // 2550 + 3010 · tan 20° high, so that much over 1250 up the 37° slope from y 4190.
    const own = ridgesOn(WING_ATTIC, 2);
    const tan = (deg: number) => Math.tan((deg * Math.PI) / 180);
    expect(own.slice(0, 3)).toEqual(broken(WING_ATTIC, 2, ["Living", "Hall"], 210, 11290, 8170));
    // Between the name and the area there is less than one dash, and nothing is drawn.
    expect(own[3]).toEqual([8700, 210, 8700, label(WING_ATTIC, 2, "Bedroom").minY]);
    expect(own[4]!.slice(0, 3)).toEqual([8700, label(WING_ATTIC, 2, "20.6 m²").maxY, 8700]);
    expect(own[4]![3]).toBeCloseTo(4190 + (1300 + 3010 * tan(20)) / tan(37), 6);
    expect(own).toHaveLength(5);
    // The wing's roof runs into the main one, so its ridge is drawn on the attic too (RM9.485, decision on #2299): from
    // the room's edge, y 6200, to that same end, 4190 + (1300 + 3010 · tan 20°) / tan 37° = 7369.00.
    const [left, right, run, ...more] = ridgesOn(WING_ATTIC);
    expect([left, right]).toEqual(broken(WING_ATTIC, 3, ["Attic"], 210, 11290, 8170));
    expect(more).toEqual([]);
    expect(run!.slice(0, 3)).toEqual([8700, 6200, 8700]);
    expect(run![3]).toBeCloseTo(4190 + (1300 + 3010 * tan(20)) / tan(37), 6);
  });

  it("no further than the carried surface: a room written past the gables' centreline", () => {
    // The surface carried up stops at the ring's centreline box, x 0 to 9000; the room's 500 past it has none.
    const wide = edit(GABLE_ATTIC, [ATTIC_ROOM, "at (0,1552) size 9500x3896"]);
    expect(ridgesOn(wide)).toEqual(broken(wide, 3, ["Attic"]));
    // With no gable wall to stop at, that is where it stops.
    const bare = withoutWalls(edit(wide, [ATTIC_WINDOW, ""]), "gw", "ge");
    expect(ridgesOn(bare)).toEqual(broken(bare, 3, ["Attic"], 0, 9000));
    expect(roomOf(wide).uncovered_reason).toBe("no-lining");
  });

  it("not where no room of the storey is under it: the wing's ridge starts at the attic room's edge, though its roof reaches further", () => {
    expect(carriedRoofs(irsOf(WING_ATTIC)).map((c) => [c.roof._follows, c.onto])).toEqual([
      ["main", 1],
      ["wing", 1],
    ]);
    const wing = ridgesOn(WING_ATTIC).filter(([ax, , bx]) => ax === 8700 && bx === 8700);
    // The attic room starts at y 6200, and the wing's roof at y 0: one ridge, and none of it outside the room.
    expect(wing).toHaveLength(1);
    expect(Math.min(wing[0]![1]!, wing[0]![3]!)).toBe(6200);
  });

  it("drawn once where two rooms meet on it, and joined where they meet across it", () => {
    const ROOM = 'room id=attic at (0,1552) size 9000x3896 label "Attic" uses storage';
    // Split at the ridge, y 3500: the edge on the line counts for the room above it in y.
    const along = edit(GABLE_ATTIC, [
      ROOM,
      'room id=attic at (0,1552) size 9000x1948 label "Attic"\n    room id=loft at (0,3500) size 9000x1948 label "Loft"',
    ]);
    expect(ridgesOn(along)).toEqual([[200, 3500, 8800, 3500]]);
    const across = edit(GABLE_ATTIC, [
      ROOM,
      'room id=attic at (0,1552) size 4500x3896 label "Attic"\n    room id=loft at (4500,1552) size 4500x3896 label "Loft"',
    ]);
    expect(ridgesOn(across)).toEqual(broken(across, 3, ["Attic", "Loft"]));
  });

  it("two storeys up, on the storey between and on the attic", () => {
    const src = edit(
      GABLE_ATTIC,
      ["  level 2 ", "  level 1 "],
      [
        "  level 3 ",
        '  level 2 "Mid" height 400 slab 200 { room id=mid at (0,0) size 9000x7000 label "Mid" }\n  level 3 ',
      ],
      [ATTIC_ROOM, "at (0,2083) size 9000x2834"],
    );
    expect(ridgesOn(src, 1)).toEqual(broken(src, 1, ["Living"]));
    // No wall is drawn on this storey.
    expect(ridgesOn(src, 2)).toEqual(broken(src, 2, ["Mid"], 0, 9000));
    expect(ridgesOn(src)).toEqual(broken(src, 3, ["Attic"]));
  });

  it("none on a storey the roof does not cover: above the ridge, over an unwritten height, or under a roof of its own", () => {
    // The ridge stands 1468.15 above the attic floor, so a storey 1469 higher is above it, and one 1468 higher is not.
    const above = (height: number) =>
      edit(
        GABLE_ATTIC,
        ['  level 3 "Attic" height 1500', `  level 3 "Attic" height ${height}`],
        ["\n}\n", '\n  level 4 "Top" height 2000 slab 200 { room id=top at (0,2000) size 9000x3000 }\n}\n'],
      );
    expect(ridgesOn(above(1468), 4)).toEqual(broken(above(1468), 4, ["27.0 m²"], 0, 9000));
    const high = above(1469);
    expect(ridgesOn(high)).toEqual(broken(high, 3, ["Attic"]));
    expect(ridgesOn(high, 4)).toEqual([]);
    expect(ridgesOn(edit(GABLE_ATTIC, ["height 2570 slab 250", "slab 250"]))).toEqual([]);
    // The attic's own lined roof settles the room: only its own ridge, inside its own 400 mm walls.
    const own = withoutWalls(
      edit(FULL, [
        "    room id=attic",
        "    wall id=r3 exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }\n" +
          "    roof overhang 300 wall r3 ridge x pitch 45 eaves 600 ceiling 500\n    room id=attic",
      ]),
      "gw",
      "ge",
    );
    expect(ridgesOn(own)).toEqual(broken(own, 3, ["Attic"]));
  });

  it("off, no ridge on any page", () => {
    for (const src of [GABLE_ATTIC, WING_ATTIC, STAIRS_ATTIC])
      for (const level of [2, 3]) expect(ridgesOn(src, level, { overlays: [] })).toEqual([]);
  });
});

suite("#1733: an outline that keeps the roof below from the attic", () => {
  const POLYGON = "roof polygon (-400,-400) (9400,-400) (9400,7400) (-400,7400)";
  const outlined = edit(GABLE_ATTIC, ["    room id=attic", `    ${POLYGON}\n    room id=attic`]);

  it("has a reason of its own in the facts, not `no-lining`", () => {
    expect(roomOf(outlined)).toEqual({ id: "attic", omitted: "roof-outline" });
    expect(levelOf(summary(outlined)).woflv!.rooms).toEqual([
      { id: "attic", withheld: "coverage", withheld_by: ["roof-outline"] },
    ]);
    // Without it, the roof below is read.
    expect(roomOf(GABLE_ATTIC).unlined).toBe(true);
  });

  it("the overlay names the room and the statement, its id in the hint and the statement in a note", () => {
    const { warned } = pageOf(outlined);
    expect(warned.map((w) => w.message)).toEqual([
      'The headroom is not drawn in room "Attic" on level 3: the `roof polygon` on level 3 has no pitched face and stands over it, so the roof of level 2 is not read as its ceiling',
    ]);
    expect(warned[0]!.hints).toEqual([
      'The room is `attic`; `describe --facts headroom` reports it with `omitted: "roof-outline"`.',
      "A roof with no planes says that its storey stands up through the roof below. Where that roof is this room's ceiling, take the outline out; where the outline is the storey's own roof, give it its planes and its `ceiling <mm>`.",
    ]);
    expect(warned[0]!.relatedSpans!.map((r) => [outlined.slice(r.span.start, r.span.end), r.message])).toEqual([
      [POLYGON, "this roof has no planes"],
    ]);
    expect(drawnOf(outlined).lines).toEqual([]);
    expect(tableOf(outlined)).toEqual([]);
  });

  /** The gable plan with a storey 400 high between, an outline on it, and `top` on the attic's storey. */
  const between = (...top: [string, string][]) =>
    edit(
      GABLE_ATTIC,
      ["  level 2 ", "  level 1 "],
      [
        "  level 3 ",
        `  level 2 "Mid" height 400 slab 200 {\n    ${POLYGON}\n    room id=mid at (0,0) size 9000x7000 label "Mid"\n  }\n  level 3 `,
      ],
      [ATTIC_ROOM, "at (0,2083) size 9000x2834"],
      ...top,
    );
  const OTHER = "roof polygon (-300,-300) (9300,-300) (9300,7300) (-300,7300)";

  it("an outline on the storey between hides the roof from the storeys above it, and says on which storey it is", () => {
    const src = between();
    expect(roomOf(src)).toEqual({ id: "attic", omitted: "roof-outline" });
    expect(pageOf(src).warned.map((w) => w.message)).toEqual([
      'The headroom is not drawn in room "Attic" on level 3: the `roof polygon` on level 2 has no pitched face and stands over it, so the roof of level 1 is not read as its ceiling',
    ]);
  });

  it("names each spelling and storey once, and the verb agrees with what it names", () => {
    // Two outlines of one spelling on one storey: one statement named, so `has` and `stands`; both in notes.
    const two = edit(outlined, ["    room id=attic", `    ${OTHER}\n    room id=attic`]);
    const { warned } = pageOf(two);
    expect(warned.map((w) => w.message)).toEqual([
      'The headroom is not drawn in room "Attic" on level 3: the `roof polygon` on level 3 has no pitched face and stands over it, so the roof of level 2 is not read as its ceiling',
    ]);
    expect(warned[0]!.relatedSpans!.map((r) => two.slice(r.span.start, r.span.end))).toEqual([POLYGON, OTHER]);
    // On two storeys: both named, nearest first, so `have` and `stand`.
    const src = between(["    room id=attic", `    ${OTHER}\n    room id=attic`]);
    expect(pageOf(src).warned.map((w) => w.message)).toEqual([
      'The headroom is not drawn in room "Attic" on level 3: the `roof polygon` on level 3 and the `roof polygon` on level 2 have no pitched face and stand over it, so the roof of level 1 is not read as its ceiling',
    ]);
  });

  it("an outline drawn about a wall ring is named `roof overhang`", () => {
    const src = withoutWalls(
      edit(FULL, [
        "    room id=attic",
        "    wall id=r3 exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }\n" +
          "    roof overhang 300 wall r3\n    room id=attic",
      ]),
      "gw",
      "ge",
      "ch3",
    );
    const { warned } = pageOf(src);
    expect(warned.map((w) => w.message)).toEqual([
      'The headroom is not drawn in room "Attic" on level 3: the `roof overhang` on level 3 has no pitched face and stands over it, so the roof of level 2 is not read as its ceiling',
    ]);
    expect(warned[0]!.relatedSpans!.map((r) => src.slice(r.span.start, r.span.end))).toEqual([
      "roof overhang 300 wall r3",
    ]);
  });

  it("`no-lining` where it is the true reason: nothing would be carried without the outline, or the outline has planes", () => {
    const none = { id: "attic", omitted: "no-lining" };
    // An unwritten storey height carries nothing, outline or not.
    const unwritten = edit(outlined, ["height 2570 slab 250", "slab 250"]);
    expect(roomOf(unwritten)).toEqual(none);
    expect(pageOf(unwritten).warned).toEqual([]);
    // The same outline over a room beyond the lower ring.
    const beyond = edit(
      GABLE_ATTIC,
      ["    room id=attic", "    roof polygon (9600,-400) (14400,-400) (14400,7400) (9600,7400)\n    room id=attic"],
      [ATTIC_ROOM, "at (10000,1552) size 4000x3896"],
    );
    expect(roomOf(beyond)).toEqual(none);
    expect(pageOf(beyond).warned).toEqual([]);
    // Planes with no lining: the attic's own roof declares none.
    expect(roomOf(edit(outlined, [POLYGON, `${POLYGON} ridge x pitch 37 eaves 1250`]))).toEqual(none);
  });
});

suite("the record, the budget and purity", () => {
  it("two slivers too small to print alone keep both reasons, each with the area it prints", () => {
    // 4,000 + 4,000 mm² print together as 0.01 m², and each alone as 0.
    const room = { id: "attic", bandsMm2: [0, 0, 1e6], lines: [], uncoveredMm2: 8000, junctionMm2: 4000 };
    expect(headroomFacts([[room]])[0]!.rooms[0]).toMatchObject({
      uncovered_m2: 0.01,
      uncovered_reason: ["no-lining", "roof-junction"],
      uncovered_by_reason_m2: { "no-lining": 0, "roof-junction": 0 },
    });
  });

  it("reports only the storeys past the budget, once each, and keeps the other roofs", () => {
    const [low, high] = irsOf(GABLE_ATTIC) as [ResolvedPlan, ResolvedPlan];
    // Too many elements even to start the scan. Both storeys above need it, then an unwritten
    // height stops the search and the next pair can read their own gable.
    const huge = { ...low, elevation: -9000, elements: new Array(400_000_000) };
    const stop = { ...high, elevation: -3000 };
    delete stop._heightWritten;
    const storeys = [huge, { ...high, elevation: -6000 }, stop, low, high];
    const skipped: number[] = [];
    const got = carriedRoofs(storeys, (i) => skipped.push(i));
    expect(skipped).toEqual([1, 2]);
    expect(got.map((r) => [r.from, r.onto])).toEqual([[3, 4]]);
    expect(got).toEqual(carriedRoofs(storeys));
  }, 30_000);

  it("carriedRoofs: each roof, its storey, the storey it covers, the drop, and the surface cut at the floor", () => {
    const got = carriedRoofs(irsOf(VALLEY));
    expect(got.map((c) => [c.roof._follows, c.from, c.onto, c.drop, c.unlined, c.box])).toEqual([
      ["main", 0, 1, 2570, true, [0, 4400, 11500, 11940]],
      ["wing", 0, 1, 2570, true, [5900, 0, 11500, 4400]],
    ]);
    const main = got[0]!;
    expect(main.lines.map((l) => [l.axis, l.up, l.runs])).toEqual([
      ["y", 1, [[0, 5690]]],
      ["y", -1, [[0, 11500]]],
    ]);
    expect(main.junctions.map((b) => b.map(r2))).toEqual([[5690, 4400, 11500, 5941.7]]);
    // Exactly 0 at the line, and nowhere below it.
    for (const s of main.surfaces) expect(Math.min(...s.z)).toBe(0);
    expect(carriedRoofs([irsOf(VALLEY)[0]!])).toEqual([]);
  });

  it("the resolved plan is read, never written", () => {
    const irs = irsOf(VALLEY);
    const before = JSON.stringify(irs);
    measureHeadroom(irs);
    carriedRoofs(irs);
    expect(JSON.stringify(irs)).toBe(before);
  });

  it("past the step budget a room and those after it read `budget`, marked where a carried roof reaches them", () => {
    const [low, high] = irsOf(GABLE_ATTIC) as [ResolvedPlan, ResolvedPlan];
    const attic = high.elements.find((e) => e.kind === "room")!;
    const rooms = [
      { ...attic, poly: sawtooth(12000) },
      { ...attic, id: "after" },
      { ...attic, id: "far", at: { x: 90000, y: 0 } },
    ];
    const rest = high.elements.filter((e) => e.kind !== "room");
    const out = measureHeadroom([low, { ...high, elements: [...rest, ...rooms] }]);
    expect(out[1]).toEqual([
      { id: "attic", omitted: "budget", carried: "unlined" },
      { id: "after", omitted: "budget", carried: "unlined" },
      { id: "far", omitted: "budget" },
    ]);
    // The storey below has its own meter.
    expect(out[0]).toEqual(measureHeadroom([low])[0]);
  }, 30_000);

  it("roofs past the budget themselves: every room above is marked, none thrown", () => {
    const [low, high] = irsOf(GABLE_ATTIC) as [ResolvedPlan, ResolvedPlan];
    const roof = low.elements.find((e) => e.kind === "roof")!;
    const many = { ...low, elements: [...low.elements, ...Array.from({ length: 4000 }, () => ({ ...roof }))] };
    expect(measureHeadroom([many, high])[1]).toEqual([{ id: "attic", omitted: "budget", carried: "lined" }]);
    expect(carriedRoofs([many, high])).toEqual([]);
  }, 30_000);
});
