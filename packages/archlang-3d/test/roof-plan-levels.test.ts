/**
 * Levels a roof plan left out while the elevation of the same plan printed them (card RM9.967, from HUNT-62).
 * Every figure here is worked out by hand from the plan's own numbers, in the comment beside it.
 */
import { describe, expect, it } from "vitest";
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
    has(plan(COMMA), { kind: "section", at: "A" }, HEIGHTS);
  });
  it("the elevation, whose cellar is in the earth", () => {
    has(plan(COMMA), { kind: "elevation", side: "top" }, [...HEIGHTS.slice(1, 4), "2743,2", "Nr. 1.5"]);
  });
  it("the roof plan: levels, pitches and the notes that quote them", () => {
    const drawn = has(plan(COMMA), { kind: "roof-plan" }, ["+3,980", "+2,743", "30,5°", "Nr. 1.5"]);
    const notes = drawn.join(" ");
    expect(notes).toContain("Levels in metres from ±0,000");
    expect(notes).toContain("2743,2 mm is taken");
    expect(notes).not.toMatch(/[±+-]\d+\.\d|30\.5/);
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
