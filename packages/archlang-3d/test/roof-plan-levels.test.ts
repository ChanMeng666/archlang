/**
 * Levels a roof plan left out while the elevation of the same plan printed them (card RM9.967, from HUNT-62).
 * Every figure here is worked out by hand from the plan's own numbers, in the comment beside it.
 */
import { describe, expect, it } from "vitest";
import { widthOf } from "../src/drawing/style.js";
import { drawView } from "../src/index.js";
import { readSheet, type SvgText } from "./drawing-oracle.js";

type Ask = Parameters<typeof drawView>[1];
function texts(src: string, ask: Ask = { kind: "roof-plan" }): SvgText[] {
  const v = drawView(src, ask);
  if (!v.ok) throw new Error(v.refusal.message);
  return readSheet(v.svg).texts;
}
/** The level figures on a sheet, a wall's with its id, sorted. */
const levels = (src: string, ask?: Ask): string[] =>
  texts(src, ask)
    .map((t) => t.text)
    .filter((t) => /^(?:\w+ )?[+±-]\d+[.,]\d{3}$/.test(t))
    .sort();
const omitted = (src: string): string[] => texts(src).flatMap((t) => (t.text.includes("Labels omitted") ? t.text : []));
const svg = (src: string): string => {
  const v = drawView(src, { kind: "roof-plan" });
  if (!v.ok) throw new Error(v.refusal.message);
  return v.svg;
};

describe("the high side of a mono-pitch roof written with `edges`", () => {
  const plan = (roof: string) => `plan "Mono" {
  units mm
  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000 label "R"
  roof polygon (-100,-100) (6100,-100) (6100,4100) (-100,4100) ${roof}
}`;
  // Eaves at the storey's 3000. Up 4200 mm of slope: 3000 + 4200 × tan 10° = 3740.6. Up 6200 mm: 4093.2.
  it.each([
    ["down", "edges eave verge verge verge pitch 10", "+3.741"],
    ["up", "edges verge verge eave verge pitch 10", "+3.741"],
    ["right", "edges verge verge verge eave pitch 10", "+4.093"],
    ["left", "edges verge eave verge verge pitch 10", "+4.093"],
  ])("rising %s: the level is written, on the sheet `rise` draws", (rise, edges, high) => {
    expect(levels(plan(edges))).toEqual(["+3.000", high]);
    expect(svg(plan(edges))).toBe(svg(plan(`rise ${rise} pitch 10`)));
  });
  it("a gable's sloping verges get none", () => {
    // Ridge half way, 2100 mm up the slope: 3000 + 2100 × tan 10° = 3370.3.
    expect(levels(plan("edges eave verge eave verge pitch 10"))).toEqual(["+3.000", "+3.000", "+3.370"]);
  });

  /** A roof and the walls under it on the same ring, its eaves written 3000. */
  const on = (ring: string, edges: string, pitch = 10) => `plan "Turned" {
  units mm
  wall id=s exterior thickness 200 { ${ring} close }
  room id=r polygon ${ring}
  roof polygon ${ring} edges ${edges} pitch ${pitch} eaves 3000
}`;
  // A 6200 × 4200 rectangle turned, its corners in whole millimetres, which leaves the far side's two ends up to 1.4 mm
  // apart up the slope. Each level is 3000 + d × tan(pitch), d the farther end's distance from the eaves' line:
  // 4200.108 at 20°, 110°, 200° and 290°, 4199.932 at 33°, 4200.322 at 7°, 4200.977 at 71° and 4201.024 at 48°.
  it.each([
    [7, "(0,0) (6154,756) (5642,4924) (-512,4169)", "+3.741", "+6.524", "+10.275"],
    [20, "(0,0) (5826,2121) (4390,6067) (-1436,3947)", "+3.741", "+6.524", "+10.275"],
    [33, "(0,0) (5200,3377) (2912,6899) (-2287,3522)", "+3.741", "+6.524", "+10.274"],
    [48, "(0,0) (4149,4607) (1027,7418) (-3121,2810)", "+3.741", "+6.525", "+10.276"],
    [71, "(0,0) (2019,5862) (-1953,7230) (-3971,1367)", "+3.741", "+6.525", "+10.276"],
    [110, "(0,0) (-2121,5826) (-6067,4390) (-3947,-1436)", "+3.741", "+6.524", "+10.275"],
    [200, "(0,0) (-5826,-2121) (-4390,-6067) (1436,-3947)", "+3.741", "+6.524", "+10.275"],
    [290, "(0,0) (2121,-5826) (6067,-4390) (3947,1436)", "+3.741", "+6.524", "+10.275"],
  ])("turned %i°: written at 10°, 40° and 60°, from its higher end", (_, ring, ...high) => {
    const drawn = [10, 40, 60].map((pitch) => levels(on(ring, "eave verge verge verge", pitch)));
    expect(drawn).toEqual(high.map((h) => ["+3.000", h].sort()));
  });
  it("turned 20°, at 50°: its ends 1.1 mm apart in height", () => {
    // 3000 + 4199.168 × tan 50° = 8004.4 and 3000 + 4200.108 × tan 50° = 8005.5 (8005.493).
    const ring = "(0,0) (5826,2121) (4390,6067) (-1436,3947)";
    expect(levels(on(ring, "eave verge verge verge", 50))).toEqual(["+3.000", "+8.005"]);
  });
  it.each([10, 40, 60])("a long side 50 mm off square is no high side at %i°", (pitch) => {
    // Under 1 % of its length, so only the limit on the corners' rounding, 3 mm on plan, tells it from a level one.
    const ring = "(0,0) (6000,0) (6000,3950) (0,4000)";
    expect(levels(on(ring, "eave verge verge verge", pitch))).toEqual(["+3.000"]);
  });
  // 4000 mm up the slope: 3000 + 4000 × tan 10° = 3705.3. The notch's edge half way up is a low one.
  it.each([
    ["(0,0) (6000,0) (6000,2000) (3000,2000) (3000,4000) (0,4000)"],
    ["(0,4000) (6000,4000) (6000,2000) (3000,2000) (3000,0) (0,0)"],
  ])("a notch's low edge gets none: %s", (ring) => {
    expect(levels(on(ring, "verge verge verge verge eave verge"))).toEqual(["+3.000", "+3.705"]);
  });
  it("nor does a slanting edge, short or long", () => {
    // The corner cut off is 5 mm long and climbs 3 × tan 10° = 0.5 mm, less than the last digit printed.
    const cut = on("(0,0) (6000,0) (6000,3997) (5996,4000) (0,4000)", "eave verge verge verge verge");
    expect(levels(cut)).toEqual(["+3.000", "+3.705"]);
    expect(levels(on("(0,0) (6000,0) (6000,3500) (0,4000)", "eave verge verge verge"))).toEqual(["+3.000"]);
  });
});

describe("the high side of a mono-pitch roof written `wall` (card RM9.1007)", () => {
  const shell = (roof: string) => `plan "Lean-to" {
  units mm
  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000 label "R"
  roof ${roof}
}`;
  const RECT = "(-100,-100) (6100,-100) (6100,4100) (-100,4100)";
  // As above: 3000 + 4200 x tan 10 = 3740.6, and 3000 + 6200 x tan 10 = 4093.2.
  it.each([
    ["down", "eave verge wall verge", "+3.741"],
    ["up", "wall verge eave verge", "+3.741"],
    ["right", "verge wall verge eave", "+4.093"],
    ["left", "verge eave verge wall", "+4.093"],
    ["down, every free side a wall", "eave wall wall wall", "+3.741"],
  ])("rising %s: the level is written, on the sheet `verge` draws", (_, words, high) => {
    const src = shell(`polygon ${RECT} edges ${words} pitch 10`);
    expect(levels(src)).toEqual(["+3.000", high]);
    expect(svg(src)).toBe(svg(src.replace(/wall(?= |$)(?=[a-z ]* pitch)/g, "verge")));
  });
  it("written the other way round, turned 20 degrees, and off the whole millimetre", () => {
    const other = "(6100,-100) (-100,-100) (-100,4100) (6100,4100)";
    expect(levels(shell(`polygon ${other} edges eave verge wall verge pitch 10`))).toEqual(["+3.000", "+3.741"]);
    // The ring the `verge` test turns: 3000 + 4200.108 x tan 40 = 6524.3.
    const turned = "(0,0) (5826,2121) (4390,6067) (-1436,3947)";
    expect(levels(shell(`polygon ${turned} edges eave verge wall verge pitch 40 eaves 3000`))).toEqual([
      "+3.000",
      "+6.524",
    ]);
    // 2500.5 + 4201 x tan 10.5 = 3279.1.
    const parts = "(-100.5,-100.25) (6100,-100.25) (6100,4100.75) (-100.5,4100.75)";
    expect(levels(shell(`polygon ${parts} edges eave verge wall verge pitch 10.5 eaves 2500.5`))).toEqual([
      "+2.501",
      "+3.279",
    ]);
  });
  it("in feet", () => {
    // 13 ft up the slope is 3962.4, 9 ft is 2743.2: 2743.2 + 3962.4 x tan 10 = 3441.9.
    const src = shell("polygon (0,0) (20ft,0) (20ft,13ft) (0,13ft) edges eave verge wall verge pitch 10 eaves 9ft");
    expect(levels(src)).toEqual(["+2.743", "+3.442"]);
  });
  // The shell's faces are 4200 and 6200 apart; the roof goes 400 past each: 3000 + 4600 x tan 10 = 3811.1.
  it.each(["", "rotate 90", "mirror x", "mirror y", "rotate 270 mirror x"])(
    "over a wall a component places (%s)",
    (pose) => {
      const src = `plan "Placed" {
  units mm
  component Shed() {
    wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=r at (0,0) size 6000x4000
  }
  place Shed() as a at (9000,9000) ${pose}
  roof overhang 400 wall a.s edges eave verge wall verge pitch 10 eaves 3000
}`;
      expect(levels(src)).toEqual(["+3.000", "+3.811"]);
    },
  );
  // One straight high side, 7000 long and 3000 up the slope from the eave, a point every so often along it, turned and
  // mirrored: 3000 + 3000 x tan 30 = 4732.1, once.
  const TURNS: ReadonlyArray<readonly [string, (x: number, y: number) => readonly [number, number]]> = [
    ["as written", (x, y) => [x, y]],
    ["turned 90", (x, y) => [-y, x]],
    ["turned 180", (x, y) => [-x, -y]],
    ["mirrored", (x, y) => [-x, y]],
    ["mirrored and turned 90", (x, y) => [y, x]],
    ["turned by 3-4-5", (x, y) => [0.8 * x - 0.6 * y, 0.6 * x + 0.8 * y]],
  ];
  const PARTS: ReadonlyArray<readonly [string, readonly number[]]> = [
    ["wall verge", [2000]],
    ["verge wall", [2000]],
    ["verge verge", [2000]],
    ["wall verge wall verge", [1000, 2500, 5000]],
  ];
  /** The ring from corner `from` on, so that the high side can run over its end, with the side's points at `cuts`. */
  const split = (words: string, cuts: readonly number[], turn: (typeof TURNS)[number][1], from = 0) => {
    const ring = [[-500, -500], ...cuts.map((x) => [x, -500]), [6500, -500], [6500, 2500], [-500, 2500]];
    const edges = [...words.split(" "), "verge", "eave", "verge"];
    const round = <T>(list: readonly T[]): T[] => [...list.slice(from), ...list.slice(0, from)];
    const points = round(ring).map(([x, y]) => `(${turn(x as number, y as number).join(",")})`);
    const box = [
      [0, 0],
      [6000, 0],
      [6000, 2000],
      [0, 2000],
    ];
    const shell = box.map(([x, y]) => `(${turn(x as number, y as number).join(",")})`);
    return `plan "Parts" {
  units mm
  grid 0
  wall id=s exterior thickness 200 { ${shell.join(" ")} close }
  roof polygon ${points.join(" ")} edges ${round(edges).join(" ")} pitch 30 eaves 3000
}`;
  };
  it.each(PARTS.flatMap(([words, cuts]) => TURNS.map(([name, turn]) => [words, name, cuts, turn] as const)))(
    "one high side in parts, %s, %s: one level",
    (words, _, cuts, turn) => {
      for (let from = 0; from < cuts.length + 1; from++)
        expect(levels(split(words, cuts, turn, from)), `from ${from}`).toEqual(["+3.000", "+4.732"]);
    },
  );
  it("the level stands on the longest part", () => {
    const at = (words: string, cuts: readonly number[]) =>
      texts(split(words, cuts, (x, y) => [x, y])).find((t) => t.text === "+4.732")?.x as number;
    // The long part is right of the cut at 2000 and left of the one at 4000.
    expect(at("wall verge", [2000])).toBeGreaterThan(at("wall verge", [4000]));
    expect(at("verge wall", [2000])).toBeGreaterThan(at("verge wall", [4000]));
  });
  /** A lean-to whose high side stands `y` down the sheet, against a house whose near face is at 3900. */
  const lean = (y: number, high: number) => `plan "House" {
  units mm
  wall id=h exterior thickness 200 height ${high} { (0,4000) (6000,4000) (6000,9000) (0,9000) close }
  wall id=s exterior thickness 200 { (0,4000) (0,0) (6000,0) (6000,4000) }
  room id=r at (0,0) size 6000x4000
  room id=g at (0,4000) size 6000x5000
  roof polygon (-100,-100) (6100,-100) (6100,${y}) (-100,${y}) edges eave verge wall verge pitch 10 eaves 3000
}`;
  it("against a house: written up to its face, not where the roof's edge is inside the taller wall", () => {
    // 3000 + 4000 x tan 10 = 3705.3; over a house 3500 high the roof is seen to the centreline, 4100 up: 3722.9.
    expect(levels(lean(3900, 6000))).toEqual(["+3.000", "+3.705", "h +6.000"]);
    expect(levels(lean(3901, 6000))).toEqual(["+3.000", "h +6.000"]);
    expect(levels(lean(4000, 6000))).toEqual(["+3.000", "h +6.000"]);
    expect(levels(lean(4000, 3500))).toEqual(["+3.000", "+3.723", "h +3.500"]);
  });
  it("a sloping side and a notch's low edge get none", () => {
    expect(levels(shell(`polygon ${RECT} edges eave wall eave wall pitch 10`))).toEqual(["+3.000", "+3.000", "+3.370"]);
    const slant = "(0,0) (6000,0) (6000,3500) (0,4000)";
    expect(levels(shell(`polygon ${slant} edges eave verge wall verge pitch 10 eaves 3000`))).toEqual(["+3.000"]);
    const notch = "(0,0) (6000,0) (6000,2000) (3000,2000) (3000,4000) (0,4000)";
    expect(levels(shell(`polygon ${notch} edges wall wall wall wall eave wall pitch 10 eaves 3000`))).toEqual([
      "+3.000",
      "+3.705",
    ]);
  });
});

describe("the ridge's level beside a roof window", () => {
  const plan = (windows: string) => `plan "P" {
  units mm
  wall id=s exterior thickness 230 { (0,0) (9150,0) (9150,6300) (0,6300) close }
  room id=r at (0,0) size 9150x6300 label "R"
  roof overhang 550 ridge y pitch 29 eaves 2890 right eaves 1730
  ${windows}
}`;
  const LEFT = "roof_window id=a at (2686,2930) width 990 length 900";
  const RIGHT = "roof_window id=b at (4300,2930) width 990 length 900";
  // Faces 9380 mm apart, tan 29° = 0.554309: the slopes meet (1730 - 2890 + 9380 × 0.554309) / (2 × 0.554309)
  // = 3643.7 mm in from the left face, at 2890 + 3643.7 × 0.554309 = 4909.7.
  const LEVELS = ["+1.730", "+2.890", "+4.910"];
  it.each([
    ["no window", ""],
    ["a window left of the ridge", LEFT],
    ["a window right of it", RIGHT],
  ])("%s: written, with nothing omitted", (_, windows) => {
    expect(levels(plan(windows))).toEqual(LEVELS);
    expect(omitted(plan(windows))).toEqual([]);
  });
  it("stands on the free side of the ridge", () => {
    const at = (windows: string) => texts(plan(windows)).find((t) => t.text === "+4.910")?.x as number;
    // The ridge runs up the sheet; the window on its left sends the figure to its right.
    expect(at(LEFT)).toBeGreaterThan(at(RIGHT));
  });
});

describe("the top of a parapet that runs up the sheet", () => {
  const plan = (side: "left" | "right", thickness: number) => `plan "P" {
  units mm
  wall id=s exterior thickness 300 { (0,0) (5000,0) (5000,6000) (0,6000) close }
  wall id=par exterior thickness ${thickness} height 1000 { ${
    side === "right" ? "(5000,0) (10000,0) (10000,6000) (5000,6000)" : "(0,0) (-5000,0) (-5000,6000) (0,6000)"
  } }
  room id=a at (0,0) size 5000x6000 label "S"
  roof polygon (-400,-400) (5400,-400) (5400,6400) (-400,6400) ridge y pitch 30
}`;
  // The wall is 1000 high on ±0.000. The ridge is 2900 mm in: 3000 + 2900 × tan 30° = 4674.3; eaves at the storey's 3000.
  it.each([
    ["right", 100],
    ["right", 200],
    ["right", 300],
    ["left", 200],
    ["left", 300],
  ] as const)("on the %s, %i mm thick: written", (side, thickness) => {
    expect(levels(plan(side, thickness))).toEqual(["+3.000", "+3.000", "+4.674", "par +1.000"]);
    expect(omitted(plan(side, thickness))).toEqual([]);
  });
  it.each(["right", "left"] as const)("on the %s, 200 mm thick: over the terrace, just clear of the wall", (side) => {
    const v = drawView(plan(side, 200), { kind: "roof-plan" });
    if (!v.ok) throw new Error(v.refusal.message);
    const { denom, lines, texts: words } = readSheet(v.svg);
    expect(denom).toBe(50);
    const up = lines.filter((l) => l.name === "wall-top" && l.x0 === l.x1).map((l) => l.x0);
    const t = words.find((w) => w.text === "par +1.000") as SvgText;
    const half = widthOf(t.text, t.size) / 2;
    // At 1:50 the wall is 4 mm wide; the figure stands 0.8 mm inside its inner face.
    const gap = side === "right" ? Math.max(...up) - 4 - (t.x + half) : t.x - half - (Math.min(...up) + 4);
    expect(gap).toBeCloseTo(0.8, 2);
  });
});

describe("the decimal mark of `sheet text` on the other sheets", () => {
  // A cellar 2450.5 deep, ±0.000 on the storey above it, the ground 250 under that.
  const plan = (mark: string) => `plan "Nr. 1.5" {
  units mm
  ${mark}
  datum level 1
  site { ground -250 }
  section A (3000,-900)->(3000,4900) look east
  level 0 "K 1.0" height 2450.5 {
    wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=r at (0,0) size 6000x4000
  }
  level 1 "EG" height 2743.2 {
    wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=r at (0,0) size 6000x4000
    roof overhang 300 ridge x pitch 30.5
  }
}`;
  const COMMA = 'sheet text { decimal "," }';
  const has = (src: string, ask: Ask, want: readonly string[]) => {
    const drawn = texts(src, ask).map((t) => t.text);
    for (const text of want) expect(drawn, text).toContain(text);
    return drawn;
  };
  // Eaves at the storey's 2743.2, the ridge 2100 mm up the slope: 2743.2 + 2100 × tan 30.5° = 3980.2.
  /** No figure on a sheet keeps its point, the plan's own names and title apart. */
  const noPoint = (drawn: readonly string[]) =>
    expect(drawn.map((t) => t.replace("K 1.0", "K").replace("Nr. 1.5", "Nr")).filter((t) => /\d\.\d/.test(t))).toEqual(
      [],
    );
  const HEIGHTS = [
    "-2,451 K 1.0",
    "±0,000 EG",
    "-0,250 室外地面 Ground",
    "+3,980 顶 Top",
    "2450,5",
    "2743,2",
    "Nr. 1.5",
  ];
  it("the section: levels and storey heights with a comma, the plan's own names as written", () => {
    noPoint(has(plan(COMMA), { kind: "section", at: "A" }, HEIGHTS));
  });
  it("the elevation, whose cellar is in the earth", () => {
    noPoint(has(plan(COMMA), { kind: "elevation", side: "top" }, [...HEIGHTS.slice(1, 4), "2743,2", "Nr. 1.5"]));
  });
  it("the roof plan: levels, pitches and the notes that quote them", () => {
    const drawn = has(plan(COMMA), { kind: "roof-plan" }, ["+3,980", "+2,743", "30,5°", "Nr. 1.5"]);
    const notes = drawn.join(" ");
    expect(notes).toContain("Levels in metres from ±0,000");
    expect(notes).toContain("2743,2 mm is taken");
    noPoint(drawn);
  });
  const GABLE = "roof overhang 300 ridge x pitch 30.5";
  /** One storey, 3000 high, and its notes in both languages. */
  const notesOf = (site: string, roof: string, ask: Ask) => {
    const v = drawView(
      `plan "N" {
  units mm
  ${COMMA}
  ${site}
  section A (3000,-900)->(3000,4900) look east
  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000
  ${roof}
}`,
      ask,
    );
    if (!v.ok) throw new Error(v.refusal.message);
    noPoint(readSheet(v.svg).texts.map((t) => t.text));
    return v.notes.flatMap((n) => [n.zh, n.en]);
  };
  it("the note on the terrain gives the ground with a comma", () => {
    const site = "site { ground -300 terrain { tri (-5000,-5000,-300) (12000,-5000,-300) (0,12000,-300) } }";
    const notes = notesOf(site, GABLE, { kind: "elevation", side: "top" });
    expect(notes).toContain("未画地形；室外地面按 -0,300 画平。");
    expect(notes).toContain("Not drawn: the terrain. The ground is drawn level at -0,300.");
  });
  it("so does the one on a ground the plan does not write", () => {
    const notes = notesOf("", GABLE, { kind: "section", at: "A" });
    expect(notes).toContain("平面图没有写室外地面标高，按 ±0,000 画。");
    expect(notes).toContain("The plan gives no ground level; it is taken as ±0,000.");
  });
  it("the gap under the floor slab, in millimetres", () => {
    // The slab is 200 thick and the ground 250.5 down: 50.5 between them.
    const notes = notesOf("site { ground -250.5 }", GABLE, { kind: "section", at: "A" });
    expect(notes).toContain("未画楼板与室外地面之间的部分（50,5 mm）。");
    expect(notes).toContain("Not drawn: what stands between the floor slab and the ground (50,5 mm).");
  });
  it("the top of a flat roof on the roof plan", () => {
    const roofs = `roof polygon (-300,-300) (3000,-300) (3000,4300) (-300,4300) ridge y pitch 30
  roof polygon (3000,-300) (6300,-300) (6300,4300) (3000,4300) eaves 3200`;
    const notes = notesOf("", roofs, { kind: "roof-plan" });
    expect(notes).toContain("屋面 roof_2 是平屋面，顶标高 +3,200：只画轮廓，不参与遮挡。");
    expect(notes).toContain("Roof roof_2 is flat, its top at +3,200: its outline only, and it hides nothing.");
  });
  it('without the setting, and with `decimal "."`, every sheet is the same', () => {
    for (const ask of [
      { kind: "section", at: "A" },
      { kind: "elevation", side: "top" },
      { kind: "roof-plan" },
    ] as const) {
      const of = (mark: string) => {
        const v = drawView(plan(mark), ask);
        if (!v.ok) throw new Error(v.refusal.message);
        return v.svg;
      };
      expect(of('sheet text { decimal "." }')).toBe(of(""));
      expect(of("")).not.toMatch(/[±+-]\d+,\d{3}/);
    }
  });
});
